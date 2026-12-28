<?php
// V974 - Machine Requests (Spare / Oil / Fuel)
//
// Technician (machine card) -> Store Keeper checks live stock + balance -> Technician selects what he
// needs and asks the HOD (Workshop Manager) for approval -> HOD approves what is in stock or sends the
// rest to Procurement -> Procurement records the purchase (price / litres) -> Store Keeper issues.
// Every issue is written to usage_logs, so the Machinery Cost Report and machine reports see it.
//
//   GET  ?action=list&scope=mine|store|hod|procurement|all&machineId=
//   GET  ?action=stock&partNumber=&description=
//   POST ?action=create            { machineId, note, items:[{kind,partNumber,description,quantity,unit}] }
//   POST ?action=store-check&id=   { items:[{id,storeStatus,storeBalance,storeNote}] }       Store Keeper
//   POST ?action=request-approval&id= { itemIds:[], note }                                  Technician
//   POST ?action=decide&id=        { decisions:[{itemId,decision:APPROVE|PROCUREMENT|REJECT,note}] }  HOD
//   POST ?action=purchase&id=      { items:[{itemId,supplier,quantity,totalCost}] }          Procurement
//   POST ?action=issue&id=         { items:[{itemId,quantity}] }                            Store Keeper
//   GET  ?action=report&machineId=&from=&to=&format=json|csv|pdf
require_once __DIR__ . '/../config/helpers.php';
require_once __DIR__ . '/table_pdf_helper.php';

// V977: one workflow for both sides. BELM staff work against the BELM store and BELM procurement;
// a customer's own people (owner/admin, Workshop Manager = HOD, Technician, Store Keeper, Procurement)
// work against the CUSTOMER's own store and purchases. The two never see or touch each other's data.
$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];
$action = strtolower(trim((string)($_GET['action'] ?? 'list')));
$tokenPayload = current_token_payload() ?: [];
$operatorSide = ($tokenPayload['type'] ?? '') === 'operator';
$customerSide = ($tokenPayload['type'] ?? '') === 'customer';
if ($operatorSide) {
    // V1007: a machine Operator may ask for spares / oil / fuel for his own machine(s). He only requests and follows his own
    // requests; the Store Keeper, HOD and Procurement steps stay with the customer's people.
    if (empty($tokenPayload['customerId']) || empty($tokenPayload['id'])) json_error('Not authenticated', 401);
    require_customer_department((string)$tokenPayload['customerId'], 'operator', 'Machine Operator Department');
    $user = ['id' => (string)$tokenPayload['customerId'], 'actorType' => 'operator', 'actorId' => (string)$tokenPayload['id'],
             'actorName' => (string)($tokenPayload['name'] ?? 'Operator'), 'name' => (string)($tokenPayload['name'] ?? 'Operator'),
             'customerRole' => 'operator', 'workshopModuleActive' => true];
    $customerSide = true;
}
elseif (!$customerSide) { $user = require_auth(); if (!empty($user['isCustomerManaged'])) { $user = require_customer_auth(); $customerSide = true; } }
elseif ($customerSide) $user = require_customer_auth();
$ctx = ['scope' => 'BELM', 'customerId' => null, 'uid' => (string)($user['id'] ?? ''), 'bypassStore' => false, 'bypassProcurement' => false];
if ($customerSide) {
    $cid = (string)($user['id'] ?? '');
    $actorType = strtolower((string)($user['actorType'] ?? 'owner'));
    $crole = strtolower(trim((string)($user['customerRole'] ?? ($actorType === 'owner' ? 'owner' : 'assistant'))));
    $admin = $actorType === 'owner' || in_array($crole, ['admin', 'customer_admin', 'owner'], true);
    $dTech = belm_customer_department_enabled($cid, 'technical');
    $dStore = belm_customer_department_enabled($cid, 'store') && !empty($user['workshopModuleActive']);
    $dProc = belm_customer_department_enabled($cid, 'procurement');
    $ctx = ['scope' => 'CUSTOMER', 'customerId' => $cid, 'uid' => $actorType === 'owner' ? $cid : (string)($user['actorId'] ?? $cid),
            'bypassStore' => !$dStore, 'bypassProcurement' => !$dProc, 'admin' => $admin, 'crole' => $crole, 'dTech' => $dTech, 'dStore' => $dStore, 'dProc' => $dProc];
    $user['name'] = (string)($user['actorName'] ?? $user['name'] ?? 'Customer');
    $role = 'customer ' . $crole;
} else {
    $role = strtolower(trim((string)($user['roleName'] ?? '')));
}
// The router includes this file inside a function, so helpers read the context through $GLOBALS.
$GLOBALS['mr_ctx'] = $ctx; $GLOBALS['mr_role'] = $role;

const MR_KINDS = ['SPARE', 'OIL', 'FUEL'];

function mr_ensure(PDO $pdo): void {
    $pdo->exec("CREATE TABLE IF NOT EXISTS machine_requisitions (
        id VARCHAR(36) PRIMARY KEY, ref_no VARCHAR(40) NOT NULL,
        machine_id VARCHAR(36) NOT NULL REFERENCES machines(id), customer_id VARCHAR(36) NOT NULL REFERENCES customers(id),
        status VARCHAR(30) NOT NULL DEFAULT 'STORE_CHECK', note VARCHAR(1000) NULL,
        requested_by_id VARCHAR(36) NULL, requested_by_name VARCHAR(255) NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
        store_checked_by VARCHAR(255) NULL, store_checked_at TIMESTAMPTZ NULL,
        approval_requested_at TIMESTAMPTZ NULL, approval_note VARCHAR(1000) NULL
    )");
    $pdo->exec("CREATE TABLE IF NOT EXISTS machine_requisition_items (
        id VARCHAR(36) PRIMARY KEY, requisition_id VARCHAR(36) NOT NULL REFERENCES machine_requisitions(id) ON DELETE CASCADE,
        kind VARCHAR(10) NOT NULL, part_number VARCHAR(120) NULL, description VARCHAR(500) NOT NULL,
        quantity NUMERIC(14,2) NOT NULL, unit VARCHAR(20) NOT NULL DEFAULT 'pcs',
        spare_part_id VARCHAR(36) NULL, store_status VARCHAR(20) NOT NULL DEFAULT 'PENDING', store_balance NUMERIC(14,2) NULL, store_note VARCHAR(500) NULL,
        selected SMALLINT NOT NULL DEFAULT 1,
        hod_decision VARCHAR(20) NULL, hod_note VARCHAR(500) NULL, hod_by VARCHAR(255) NULL, hod_at TIMESTAMPTZ NULL,
        procurement_status VARCHAR(20) NULL, supplier VARCHAR(255) NULL, purchase_qty NUMERIC(14,2) NULL, purchase_total NUMERIC(14,2) NULL,
        unit_cost NUMERIC(14,4) NULL, purchased_by VARCHAR(255) NULL, purchased_at TIMESTAMPTZ NULL,
        issued_qty NUMERIC(14,2) NULL, issued_cost NUMERIC(14,2) NULL, cost_source VARCHAR(20) NULL, issued_by VARCHAR(255) NULL, issued_at TIMESTAMPTZ NULL,
        usage_log_id VARCHAR(36) NULL
    )");
    $pdo->exec("CREATE TABLE IF NOT EXISTS machine_requisition_events (
        id VARCHAR(36) PRIMARY KEY, requisition_id VARCHAR(36) NOT NULL REFERENCES machine_requisitions(id) ON DELETE CASCADE,
        item_id VARCHAR(36) NULL, action VARCHAR(40) NOT NULL, note VARCHAR(1000) NULL, actor_name VARCHAR(255) NOT NULL, actor_role VARCHAR(60) NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )");
    $pdo->exec("ALTER TABLE machine_requisitions ADD COLUMN IF NOT EXISTS scope VARCHAR(10) NOT NULL DEFAULT 'BELM'");
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_machine_requisitions_machine ON machine_requisitions(machine_id, created_at DESC)');
    $pdo->exec('CREATE INDEX IF NOT EXISTS idx_machine_requisition_items_req ON machine_requisition_items(requisition_id)');
}

function mr_is(string $role, array $names): bool { return in_array($role, $names, true); }
function mr_actor(array $user): string { return trim((string)($user['name'] ?? $user['actorName'] ?? $user['fullName'] ?? $user['email'] ?? 'Staff')) ?: 'Staff'; }
function mr_event(PDO $pdo, string $reqId, ?string $itemId, string $action, ?string $note, array $user, string $role): void {
    $pdo->prepare('INSERT INTO machine_requisition_events(id,requisition_id,item_id,action,note,actor_name,actor_role,created_at) VALUES(?,?,?,?,?,?,?,NOW())')
        ->execute([uuid(), $reqId, $itemId, $action, $note !== null && $note !== '' ? mb_substr($note, 0, 1000) : null, mr_actor($user), $role]);
}
function mr_num($v): ?float { return $v === null || $v === '' ? null : (float)$v; }

// Live store lookup (part number first, then name). BELM scope = BELM inventory (spares only; oil / fuel balance is entered
// by the Store Keeper). CUSTOMER scope = that customer's own store, for spares, oil and fuel alike.
function mr_stock_lookup(PDO $pdo, string $partNumber, string $description, string $scope = 'BELM', ?string $customerId = null): ?array {
    $partNumber = trim($partNumber); $description = trim($description);
    if ($scope === 'CUSTOMER') {
        if (!$customerId) return null;
        $sel = 'SELECT id,part_number,description AS name,qty_on_hand AS stock_qty,average_unit_cost AS purchase_price,unit FROM customer_store_items WHERE customer_id=? AND ';
        if ($partNumber !== '') { $q = $pdo->prepare($sel . 'LOWER(part_number)=LOWER(?) LIMIT 1'); $q->execute([$customerId, $partNumber]); $r = $q->fetch(); if ($r) return $r; }
        if ($description !== '') { $q = $pdo->prepare($sel . 'LOWER(description)=LOWER(?) LIMIT 1'); $q->execute([$customerId, $description]); $r = $q->fetch(); if ($r) return $r; }
        return null;
    }
    if ($partNumber !== '') {
        $q = $pdo->prepare('SELECT id,part_number,name,stock_qty,purchase_price FROM spare_parts WHERE deleted_at IS NULL AND (LOWER(part_number)=LOWER(?) OR LOWER(COALESCE(reference_number,\'\'))=LOWER(?)) LIMIT 1');
        $q->execute([$partNumber, $partNumber]); $r = $q->fetch();
        if ($r) return $r;
    }
    if ($description !== '') {
        $q = $pdo->prepare('SELECT id,part_number,name,stock_qty,purchase_price FROM spare_parts WHERE deleted_at IS NULL AND LOWER(name)=LOWER(?) LIMIT 1');
        $q->execute([$description]); $r = $q->fetch();
        if ($r) return $r;
    }
    return null;
}
// The store row for one requisition item, in the scope (BELM / CUSTOMER) of its requisition.
function mr_item_stock(PDO $pdo, array $i, string $scope, ?string $customerId): ?array {
    if ($scope === 'CUSTOMER') return mr_stock_lookup($pdo, (string)$i['part_number'], (string)$i['description'], 'CUSTOMER', $customerId);
    return $i['kind'] === 'SPARE' ? mr_stock_lookup($pdo, (string)$i['part_number'], (string)$i['description']) : null;
}
function mr_stock_status(float $balance, float $qty): string { return $balance >= $qty ? 'IN_STOCK' : ($balance > 0 ? 'LOW' : 'OUT'); }

// Latest procurement price per unit (litre) for an oil / fuel description.
function mr_procurement_unit_cost(PDO $pdo, string $kind, string $description, string $scope = 'BELM', ?string $customerId = null): ?array {
    $q = $pdo->prepare("SELECT i.unit_cost FROM machine_requisition_items i JOIN machine_requisitions r ON r.id=i.requisition_id WHERE i.kind=? AND i.unit_cost IS NOT NULL AND i.unit_cost>0 AND LOWER(i.description)=LOWER(?) AND r.scope=? AND (?::text='' OR r.customer_id=?) ORDER BY i.purchased_at DESC NULLS LAST LIMIT 1");
    $q->execute([$kind, $description, $scope, (string)$customerId, (string)$customerId]); $v = $q->fetchColumn();
    if ($v !== false && $v !== null) return ['cost' => (float)$v, 'source' => 'PROCUREMENT'];
    if ($scope === 'CUSTOMER') return null;
    try {
        $q = $pdo->prepare("SELECT unit_price FROM belm_procurement_consumables WHERE category=? AND unit_price>0 ORDER BY (LOWER(description)=LOWER(?)) DESC, usage_date DESC, created_at DESC LIMIT 1");
        $q->execute([$kind, $description]); $v = $q->fetchColumn();
        if ($v !== false && $v !== null) return ['cost' => (float)$v, 'source' => 'PROCUREMENT'];
    } catch (Throwable $e) {}
    return null;
}

// V1100: whoever only asks for spares (Technician, Operator) never receives prices or costs - not in the
// items, not inside the timeline text. Admin, HOD, Store Keeper and Procurement still get them.
function mr_without_prices(array $reqs): array {
    foreach ($reqs as &$r) {
        unset($r['totalCost']);
        foreach ($r['items'] as &$i) unset($i['unit_cost'], $i['purchase_total'], $i['issued_cost'], $i['cost_source']);
        unset($i);
        $r['events'] = array_values(array_filter($r['events'], static fn($e) => $e['action'] !== 'PRICED'));
        foreach ($r['events'] as &$e) if (in_array($e['action'], ['PURCHASED', 'ISSUED'], true)) {
            $e['note'] = preg_replace(['/ for TZS [\d,.]+ \(TZS [\d,.]+ per [^)]*\)/', '/ - cost TZS [\d,.]+( \(no price recorded\))?/'], '', (string)$e['note']);
        }
        unset($e);
    }
    unset($r);
    return $reqs;
}

function mr_recompute_status(PDO $pdo, string $reqId): string {
    $items = $pdo->prepare('SELECT * FROM machine_requisition_items WHERE requisition_id=?'); $items->execute([$reqId]); $items = $items->fetchAll();
    $r = $pdo->prepare('SELECT * FROM machine_requisitions WHERE id=?'); $r->execute([$reqId]); $r = $r->fetch();
    $status = 'STORE_CHECK';
    $pendingStore = array_filter($items, fn($i) => $i['store_status'] === 'PENDING');
    if (!$pendingStore) $status = 'STORE_CHECKED';
    if (!$pendingStore && !empty($r['approval_requested_at'])) {
        $sel = array_values(array_filter($items, fn($i) => (int)$i['selected'] === 1));
        $undecided = array_filter($sel, fn($i) => $i['hod_decision'] === null);
        $needBuy = array_filter($sel, fn($i) => $i['hod_decision'] === 'PROCUREMENT' && $i['procurement_status'] !== 'PURCHASED');
        $notIssued = array_filter($sel, fn($i) => in_array($i['hod_decision'], ['APPROVE', 'PROCUREMENT'], true) && $i['issued_at'] === null);
        if ($undecided) $status = 'HOD_APPROVAL';
        elseif ($needBuy) $status = 'PROCUREMENT';
        elseif ($notIssued) $status = 'APPROVED';
        else $status = 'COMPLETED';
    }
    $pdo->prepare('UPDATE machine_requisitions SET status=?,updated_at=NOW() WHERE id=?')->execute([$status, $reqId]);
    return $status;
}

function mr_load(PDO $pdo, array $where, array $args, int $limit = 200): array {
    $ctx = $GLOBALS['mr_ctx']; $role = $GLOBALS['mr_role'];
    // Isolation: customer people see only their own company's requests; BELM staff only BELM requests (Super Admin sees both).
    if ($ctx['scope'] === 'CUSTOMER') { $where[] = "r.scope='CUSTOMER'"; $where[] = 'r.customer_id=?'; $args[] = $ctx['customerId']; }
    elseif ($role !== 'super admin') $where[] = "r.scope='BELM'";
    $sql = "SELECT r.*,m.brand,m.model,m.machine_type,m.fleet_number,c.name AS customer_name
            FROM machine_requisitions r JOIN machines m ON m.id=r.machine_id JOIN customers c ON c.id=r.customer_id";
    if ($where) $sql .= ' WHERE ' . implode(' AND ', $where);
    $sql .= ' ORDER BY r.created_at DESC LIMIT ' . (int)$limit;
    $q = $pdo->prepare($sql); $q->execute($args); $reqs = $q->fetchAll();
    if (!$reqs) return [];
    $ids = array_column($reqs, 'id'); $in = implode(',', array_fill(0, count($ids), '?'));
    $iq = $pdo->prepare("SELECT * FROM machine_requisition_items WHERE requisition_id IN ($in) ORDER BY kind,description"); $iq->execute($ids);
    $byReq = [];
    $rm = []; foreach ($reqs as $rr) $rm[$rr['id']] = $rr;
    foreach ($iq->fetchAll() as $i) {
        // Live stock is re-read every time so HOD and Store Keeper never see a stale balance.
        $live = null; $rq = $rm[$i['requisition_id']];
        $s = mr_item_stock($pdo, $i, (string)$rq['scope'], $rq['customer_id']);
        if ($s) $live = (float)$s['stock_qty'];
        elseif ($i['store_balance'] !== null) $live = (float)$i['store_balance'];
        $i['live_balance'] = $live;
        $i['live_status'] = $live === null ? 'UNKNOWN' : mr_stock_status($live, (float)$i['quantity']);
        $byReq[$i['requisition_id']][] = $i;
    }
    $eq = $pdo->prepare("SELECT * FROM machine_requisition_events WHERE requisition_id IN ($in) ORDER BY created_at"); $eq->execute($ids);
    $ev = []; foreach ($eq->fetchAll() as $e) $ev[$e['requisition_id']][] = $e;
    foreach ($reqs as &$r) {
        $r['machine'] = trim(trim((string)$r['brand']) . ' ' . trim((string)$r['model'])) ?: (string)$r['machine_type'];
        $r['items'] = $byReq[$r['id']] ?? []; $r['events'] = $ev[$r['id']] ?? [];
    }
    return $reqs;
}

function mr_machine_access(PDO $pdo, array $user, string $role, string $machineId): array {
    $q = $pdo->prepare('SELECT id,customer_id,brand,model,machine_type,fleet_number FROM machines WHERE id=? AND deleted_at IS NULL');
    $q->execute([$machineId]); $m = $q->fetch();
    if (!$m) json_error('Machine not found.', 404);
    $ctx = $GLOBALS['mr_ctx'];
    if ($ctx['scope'] === 'CUSTOMER') {
        if ((string)$m['customer_id'] !== (string)$ctx['customerId']) json_error('This machine does not belong to your company.', 403);
        if (($ctx['crole'] ?? '') === 'operator') {
            $tp = current_token_payload() ?: [];
            $o = $pdo->prepare('SELECT 1 FROM machine_operators WHERE machine_id=? AND customer_id=? AND (id=? OR LOWER(name)=LOWER(?)) LIMIT 1');
            $o->execute([$machineId, $ctx['customerId'], (string)($tp['id'] ?? ''), (string)($tp['name'] ?? '')]);
            if (!$o->fetchColumn() && (string)($tp['machineId'] ?? '') !== $machineId) json_error('This machine is not assigned to you.', 403);
        }
        return $m;
    }
    if ($role === 'technician') {
        $uid = (string)$ctx['uid']; $hc = (string)($user['assignedCustomerId'] ?? '');
        $c = $pdo->prepare("SELECT 1 WHERE EXISTS (SELECT 1 FROM machine_technician_assignments a WHERE a.machine_id=? AND a.technician_id=? AND a.ended_at IS NULL)
                               OR EXISTS (SELECT 1 FROM digital_job_cards j WHERE j.machine_id=? AND j.technician_id=?)
                               OR (?::text<>'' AND ?::text=?::text)");
        $c->execute([$machineId, $uid, $machineId, $uid, $hc, $hc, (string)$m['customer_id']]);
        if (!$c->fetchColumn()) json_error('This machine is not assigned to you.', 403);
    }
    return $m;
}

mr_ensure($pdo);
$id = trim((string)($_GET['id'] ?? ''));
if ($ctx['scope'] === 'CUSTOMER') {
    // Customer side mirrors BELM, with the customer's own people. Owner / Admin can act in every step (bypass), and when BELM
    // switches the Store or Procurement department off, that step is bypassed: the HOD (or Admin) does it instead.
    $isTech = in_array($ctx['crole'], ['technician', 'operator'], true);
    $isManager = $ctx['admin'] || ($ctx['crole'] === 'workshop_manager' && $ctx['dTech']);
    $isStore = $ctx['admin'] || ($ctx['crole'] === 'store_keeper' && $ctx['dStore']) || ($ctx['bypassStore'] && $isManager);
    $isProc = $ctx['admin'] || ($ctx['crole'] === 'procurement' && $ctx['dProc']) || ($ctx['bypassProcurement'] && $isManager);
} else {
    $isTech = $role === 'technician';
    $isManager = mr_is($role, ['workshop manager', 'super admin']);
    $isStore = mr_is($role, ['store keeper', 'super admin']);
    $isProc = mr_is($role, ['procurement', 'super admin']);
}

// The Technician asks; the HOD (Workshop Manager) approves. Only the Technician - and the Admin who can act in every step -
// may start a request or send it for approval. A HOD never requests from the Store Keeper himself.
$isAdminBypass = $ctx['scope'] === 'CUSTOMER' ? !empty($ctx['admin']) : $role === 'super admin';
$canRequest = $isTech || $isAdminBypass;
$hidePrices = !$isManager && !$isStore && !$isProc;

// ---------------------------------------------------------------- stock lookup
if ($method === 'GET' && $action === 'stock') {
    $s = mr_stock_lookup($pdo, (string)($_GET['partNumber'] ?? ''), (string)($_GET['description'] ?? ''), $ctx['scope'], $ctx['customerId']);
    json_out($s ? ['found' => true, 'partNumber' => (string)$s['part_number'], 'description' => (string)$s['name'], 'balance' => (float)$s['stock_qty']] : ['found' => false]);
}

// ---------------------------------------------------------------- machines the person may request for
if ($method === 'GET' && $action === 'machines') {
    if (($ctx['crole'] ?? '') === 'operator') { $tp = current_token_payload() ?: []; $q = $pdo->prepare('SELECT id,brand,model,machine_type,fleet_number FROM machines WHERE customer_id=? AND deleted_at IS NULL AND (id=? OR id IN (SELECT machine_id FROM machine_operators WHERE customer_id=? AND (id=? OR LOWER(name)=LOWER(?)))) ORDER BY fleet_number,brand LIMIT 500'); $q->execute([$ctx['customerId'], (string)($tp['machineId'] ?? ''), $ctx['customerId'], (string)($tp['id'] ?? ''), (string)($tp['name'] ?? '')]); }
    elseif ($ctx['scope'] === 'CUSTOMER') { $q = $pdo->prepare('SELECT id,brand,model,machine_type,fleet_number FROM machines WHERE customer_id=? AND deleted_at IS NULL ORDER BY fleet_number,brand LIMIT 500'); $q->execute([$ctx['customerId']]); }
    elseif ($role === 'technician') { $q = $pdo->prepare("SELECT DISTINCT m.id,m.brand,m.model,m.machine_type,m.fleet_number FROM machines m WHERE m.deleted_at IS NULL AND m.customer_id IN (SELECT id FROM customers WHERE deleted_at IS NULL) AND (EXISTS (SELECT 1 FROM machine_technician_assignments a WHERE a.machine_id=m.id AND a.technician_id=? AND a.ended_at IS NULL) OR EXISTS (SELECT 1 FROM digital_job_cards j WHERE j.machine_id=m.id AND j.technician_id=?) OR (?::text<>'' AND m.customer_id=?::text)) ORDER BY m.fleet_number LIMIT 500"); $hc = (string)($user['assignedCustomerId'] ?? ''); $q->execute([$ctx['uid'], $ctx['uid'], $hc, $hc]); }
    else { $q = $pdo->query('SELECT id,brand,model,machine_type,fleet_number FROM machines WHERE deleted_at IS NULL AND customer_id IN (SELECT id FROM customers WHERE deleted_at IS NULL) ORDER BY fleet_number LIMIT 500'); }
    $out = [];
    foreach ($q->fetchAll() as $m) $out[] = ['id' => $m['id'], 'label' => trim(trim((string)$m['brand']) . ' ' . trim((string)$m['model'])) ?: (string)$m['machine_type'], 'fleetNumber' => (string)($m['fleet_number'] ?? '')];
    json_out(['machines' => $out]);
}

// ---------------------------------------------------------------- list
if ($method === 'GET' && $action === 'list') {
    $scope = strtolower(trim((string)($_GET['scope'] ?? 'mine')));
    $where = []; $args = [];
    $machineId = trim((string)($_GET['machineId'] ?? ''));
    if ($machineId !== '') { $where[] = 'r.machine_id=?'; $args[] = $machineId; }
    if ($scope === 'mine') { if ($isTech || (!$isStore && !$isProc && !$isManager)) { $where[] = 'r.requested_by_id=?'; $args[] = (string)$ctx['uid']; } }
    elseif ($scope === 'store') { if (!$isStore && !$isManager) json_error('Store Keeper only.', 403); $where[] = "r.status IN ('STORE_CHECK','STORE_CHECKED','APPROVED','PROCUREMENT','HOD_APPROVAL')"; }
    elseif ($scope === 'hod') { if (!$isManager) json_error('HOD (Workshop Manager) only.', 403); $where[] = "r.status IN ('HOD_APPROVAL','APPROVED','PROCUREMENT')"; }
    elseif ($scope === 'procurement') { if (!$isProc && !$isManager) json_error('Procurement only.', 403); $where[] = "r.status IN ('PROCUREMENT','APPROVED')"; }
    elseif ($scope === 'all') { if (!$isManager && !$isStore && !$isProc) $where[] = 'r.requested_by_id=' . $pdo->quote((string)$ctx['uid']); }
    $rows = mr_load($pdo, $where, $args);
    if ($hidePrices) $rows = mr_without_prices($rows);
    $role_flags = ['technician' => $isTech, 'store' => $isStore, 'hod' => $isManager, 'procurement' => $isProc, 'canRequest' => $canRequest, 'pricesVisible' => !$hidePrices];
    json_out(['requisitions' => $rows, 'roles' => $role_flags, 'side' => $ctx['scope'], 'bypass' => ['store' => $ctx['bypassStore'], 'procurement' => $ctx['bypassProcurement']]]);
}

// ---------------------------------------------------------------- create
if ($method === 'POST' && $action === 'create') {
    if (!$canRequest) json_error('Only the Technician requests spares, oil or fuel. The HOD approves the request.', 403);
    $b = body(); $machineId = trim((string)($b['machineId'] ?? ''));
    $m = mr_machine_access($pdo, $user, $role, $machineId);
    $items = is_array($b['items'] ?? null) ? $b['items'] : [];
    if (!$items) json_error('Add at least one item.', 422);
    $clean = [];
    foreach ($items as $it) {
        $kind = strtoupper(trim((string)($it['kind'] ?? ''))); $qty = (float)($it['quantity'] ?? 0);
        $desc = trim((string)($it['description'] ?? '')); $pn = trim((string)($it['partNumber'] ?? ''));
        if (!in_array($kind, MR_KINDS, true)) json_error('Invalid item type.', 422);
        if ($qty <= 0) json_error('Quantity must be more than zero.', 422);
        if ($kind === 'SPARE' && $pn === '' && $desc === '') json_error('Spare: fill the part number and description.', 422);
        if ($kind === 'OIL' && $desc === '') json_error('Oil: choose the oil type.', 422);
        if ($kind === 'FUEL' && $desc === '') $desc = 'Diesel';
        $unit = trim((string)($it['unit'] ?? '')) ?: ($kind === 'SPARE' ? 'pcs' : 'L');
        $clean[] = [$kind, $pn, $desc ?: $pn, $qty, mb_substr($unit, 0, 20)];
    }
    $reqId = uuid(); $today = date('dmy');
    $cnt = $pdo->prepare("SELECT COUNT(*) FROM machine_requisitions WHERE ref_no LIKE ?"); $cnt->execute(['MR-' . $today . '-%']);
    $ref = 'MR-' . $today . '-' . str_pad((string)((int)$cnt->fetchColumn() + 1), 2, '0', STR_PAD_LEFT);
    $pdo->beginTransaction();
    try {
        $pdo->prepare("INSERT INTO machine_requisitions(id,ref_no,machine_id,customer_id,status,note,requested_by_id,requested_by_name,scope) VALUES(?,?,?,?, 'STORE_CHECK',?,?,?,?)")
            ->execute([$reqId, $ref, $machineId, $m['customer_id'], trim((string)($b['note'] ?? '')) ?: null, (string)$ctx['uid'], mr_actor($user), $ctx['scope']]);
        foreach ($clean as [$kind, $pn, $desc, $qty, $unit]) {
            $stock = ($ctx['scope'] === 'CUSTOMER' || $kind === 'SPARE') ? mr_stock_lookup($pdo, $pn, $desc, $ctx['scope'], $ctx['customerId']) : null;
            // Found in the store = balance shown automatically; otherwise the Store Keeper enters it. With the Store role
            // switched off (bypass) nobody checks it, so the system records what the store shows (or 0 = not in store).
            $stSt = 'PENDING'; $stBal = $stock ? (float)$stock['stock_qty'] : null; $stNote = null;
            if ($ctx['bypassStore']) { $stBal = $stBal ?? 0.0; $stSt = mr_stock_status($stBal, (float)$qty); $stNote = 'Store role is off - recorded by system'; }
            $pdo->prepare('INSERT INTO machine_requisition_items(id,requisition_id,kind,part_number,description,quantity,unit,spare_part_id,store_status,store_balance,store_note) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
                ->execute([uuid(), $reqId, $kind, $pn ?: ($stock['part_number'] ?? null), $desc, $qty, $unit, $stock['id'] ?? null, $stSt, $stBal, $stNote]);
        }
        if ($ctx['bypassStore']) $pdo->prepare('UPDATE machine_requisitions SET store_checked_by=?,store_checked_at=NOW() WHERE id=?')->execute(['System (Store role is off)', $reqId]);
        $toHod = !empty($b['submitToHod']) && !$ctx['bypassStore'];
        if ($toHod) {
            // V1030: from Service Parts - the store balance is read from the store automatically and the request goes straight to the HOD.
            $its = $pdo->prepare('SELECT id,quantity,store_balance FROM machine_requisition_items WHERE requisition_id=?'); $its->execute([$reqId]);
            foreach ($its->fetchAll() as $row) {
                $bal = (float)($row['store_balance'] ?? 0);
                $pdo->prepare("UPDATE machine_requisition_items SET store_balance=?,store_status=?,store_note='Auto-read from store stock',selected=1 WHERE id=?")->execute([$bal, mr_stock_status($bal, (float)$row['quantity']), $row['id']]);
            }
            $pdo->prepare("UPDATE machine_requisitions SET store_checked_by='System (auto stock check)',store_checked_at=NOW(),approval_requested_at=NOW(),approval_note=? WHERE id=?")->execute([trim((string)($b['note'] ?? '')) ?: null, $reqId]);
        }
        mr_event($pdo, $reqId, null, 'REQUESTED', count($clean) . ' item(s) requested from machine card' . (trim((string)($b['note'] ?? '')) !== '' ? ' - ' . trim((string)$b['note']) : ''), $user, $role);
        $pdo->commit();
    } catch (Throwable $e) { if ($pdo->inTransaction()) $pdo->rollBack(); error_log('mr create: ' . $e->getMessage()); json_error('Request could not be saved.', 500); }
    mr_recompute_status($pdo, $reqId);
    if (!empty($b['submitToHod']) && !$ctx['bypassStore']) {
        mr_event($pdo, $reqId, null, 'APPROVAL_REQUESTED', count($clean) . ' item(s) submitted from Service Parts and sent to HOD for approval', $user, $role);
        mr_recompute_status($pdo, $reqId);
        $rr = ['id' => $reqId, 'ref_no' => $ref, 'machine_id' => $machineId, 'customer_id' => $m['customer_id'], 'scope' => $ctx['scope'], 'requested_by_name' => mr_actor($user)];
        $lines = []; foreach ($clean as [$k2, $p2, $d2, $q2, $u2]) $lines[] = '- ' . $d2 . ($p2 ? ' (P/N ' . $p2 . ')' : '') . ' x ' . $q2 . ' ' . $u2;
        $txt = mr_actor($user) . " submitted a service-parts request:\n" . implode("\n", $lines) . (trim((string)($b['note'] ?? '')) !== '' ? "\nNote: " . trim((string)$b['note']) : '');
        mr_handoff($rr, ['workshop_manager'], 'APPROVAL NEEDED', $txt . "\nWhy you: HOD approves, then the Store Keeper issues (or Procurement buys what is not in store).");
        mr_handoff($rr, array_merge(['store_keeper'], $ctx['scope'] === 'BELM' ? ['super_admin'] : []), 'NEW SERVICE PARTS REQUEST', $txt . "\nFor your information. The Store Keeper will issue after the HOD approves.");
        json_out(['ok' => true, 'id' => $reqId, 'refNo' => $ref], 201);
    }
    $rr = ['id' => $reqId, 'ref_no' => $ref, 'machine_id' => $machineId, 'customer_id' => $m['customer_id'], 'scope' => $ctx['scope'], 'requested_by_name' => mr_actor($user)];
    mr_handoff($rr, [$ctx['bypassStore'] ? 'workshop_manager' : 'store_keeper'], 'NEW MACHINE REQUEST', mr_actor($user) . ' requested ' . count($clean) . " item(s).\n" . ($ctx['bypassStore'] ? 'Store role is off, so it comes to you for the next step.' : 'Why you: please check stock and confirm balances so the Technician can ask the HOD for approval.') . (trim((string)($b['note'] ?? '')) !== '' ? "\nNote: " . trim((string)$b['note']) : ''));
    json_out(['ok' => true, 'id' => $reqId, 'refNo' => $ref], 201);
}

// V1030: which of these spares / oils are in the store now? { items:[{partNumber,description,quantity}] } -> inStock, stockQty per item
if ($method === 'POST' && $action === 'stock-lookup') {
    $b = body(); $out = [];
    foreach (array_slice((array)($b['items'] ?? []), 0, 100) as $it) {
        $pn = trim((string)($it['partNumber'] ?? '')); $ds = trim((string)($it['description'] ?? '')); $need = (float)($it['quantity'] ?? 0);
        $st = mr_stock_lookup($pdo, $pn, $ds, $ctx['scope'], $ctx['customerId']);
        $q = $st ? (float)$st['stock_qty'] : 0.0;
        $out[] = ['partNumber' => $pn, 'description' => $ds, 'found' => (bool)$st, 'stockQty' => $q, 'inStock' => $st !== null && $q >= $need && $q > 0];
    }
    json_out(['items' => $out]);
}

// All remaining actions work on one requisition.
function mr_get(PDO $pdo, string $id): array {
    $q = $pdo->prepare('SELECT * FROM machine_requisitions WHERE id=?'); $q->execute([$id]); $r = $q->fetch();
    if (!$r) json_error('Request not found.', 404);
    $ctx = $GLOBALS['mr_ctx']; $role = $GLOBALS['mr_role'];
    if ($ctx['scope'] === 'CUSTOMER' ? ($r['scope'] !== 'CUSTOMER' || (string)$r['customer_id'] !== (string)$ctx['customerId']) : ($role !== 'super admin' && $r['scope'] !== 'BELM')) json_error('Request not found.', 404);
    return $r;
}
function mr_item(PDO $pdo, string $reqId, string $itemId): array {
    $q = $pdo->prepare('SELECT * FROM machine_requisition_items WHERE id=? AND requisition_id=?'); $q->execute([$itemId, $reqId]); $i = $q->fetch();
    if (!$i) json_error('Item not found.', 404);
    return $i;
}

// V1029: hand-off messages so every role sees where a request moved, to whom and why (Role Communication inbox).
function mr_handoff(array $r, array $toRoles, string $subject, string $message): void {
    try {
        $ctx = $GLOBALS['mr_ctx']; $role = $GLOBALS['mr_role']; $user = current_token_payload() ?: [];
        $cust = $r['scope'] === 'CUSTOMER';
        $tab = ['store_keeper' => 'store', 'workshop_manager' => 'hod', 'procurement' => 'procurement'];
        $name = mr_actor($user);
        foreach (array_unique($toRoles) as $to) {
            $url = '/machine-requests/?' . ($cust ? 'actor=customer&' : '') . 'tab=' . ($tab[$to] ?? 'mine');
            belm_role_communication_insert($cust ? (string)$r['customer_id'] : (string)($r['customer_id'] ?? ''), $cust ? 'CUSTOMER' : 'BELM', 'mr:' . (string)($ctx['uid'] ?? ''), $name,
                str_replace(' ', '_', $role), $cust ? 'CUSTOMER' : 'BELM', $to, $subject . ' - ' . $r['ref_no'], $message, 'ATTENTION', 'machine_requisition', (string)$r['id'], (string)($r['machine_id'] ?? ''), $url);
        }
    } catch (Throwable $e) { error_log('mr_handoff: ' . $e->getMessage()); }
}
function mr_who(array $r): string { return $r['ref_no'] . ' (' . $r['requested_by_name'] . ')'; }

// ---------------------------------------------------------------- store check
if ($method === 'POST' && $action === 'store-check') {
    if (!$isStore) json_error('Store Keeper only.', 403);
    $r = mr_get($pdo, $id); $b = body();
    foreach ((array)($b['items'] ?? []) as $x) {
        $i = mr_item($pdo, $id, (string)($x['id'] ?? ''));
        $bal = isset($x['storeBalance']) && $x['storeBalance'] !== '' ? (float)$x['storeBalance'] : ($i['store_balance'] !== null ? (float)$i['store_balance'] : 0.0);
        $s = mr_item_stock($pdo, $i, (string)$r['scope'], $r['customer_id']);
        if ($s) { if (!isset($x['storeBalance']) || $x['storeBalance'] === '') $bal = (float)$s['stock_qty']; }
        elseif ($i['kind'] !== 'SPARE' && (!isset($x['storeBalance']) || $x['storeBalance'] === '') && $i['store_balance'] === null) json_error('Enter the store balance for ' . $i['description'] . '.', 422);
        $st = mr_stock_status($bal, (float)$i['quantity']);
        $pdo->prepare('UPDATE machine_requisition_items SET store_status=?,store_balance=?,store_note=? WHERE id=?')
            ->execute([$st, $bal, trim((string)($x['storeNote'] ?? '')) ?: null, $i['id']]);
        mr_event($pdo, $id, $i['id'], 'STORE_CHECKED', $i['description'] . ': ' . ($st === 'IN_STOCK' ? 'in stock' : ($st === 'LOW' ? 'low stock' : 'not in stock')) . ', balance ' . $bal . ' ' . $i['unit'], $user, $role);
    }
    $left = $pdo->prepare("SELECT COUNT(*) FROM machine_requisition_items WHERE requisition_id=? AND store_status='PENDING'"); $left->execute([$id]);
    if ((int)$left->fetchColumn() > 0) json_error('Check every item (enter the balance for oil / fuel).', 422);
    $pdo->prepare('UPDATE machine_requisitions SET store_checked_by=?,store_checked_at=NOW() WHERE id=?')->execute([mr_actor($user), $id]);
    mr_event($pdo, $id, null, 'STORE_CHECK_DONE', 'Store Keeper confirmed stock and balances', $user, $role);
    mr_handoff($r, ['technician'], 'STOCK CHECKED', mr_actor($user) . " confirmed stock and balances.\nNext: choose the items you need and press 'Request approval from HOD'.");
    json_out(['ok' => true, 'status' => mr_recompute_status($pdo, $id)]);
}

// ---------------------------------------------------------------- technician asks HOD
if ($method === 'POST' && $action === 'request-approval') {
    $r = mr_get($pdo, $id);
    if (!$isAdminBypass && !($isTech && (string)$r['requested_by_id'] === (string)$ctx['uid'])) json_error('Only the requesting Technician can ask the HOD for approval.', 403);
    if (!in_array($r['status'], ['STORE_CHECKED', 'HOD_APPROVAL'], true) || empty($r['store_checked_at'])) json_error('The Store Keeper must check stock first.', 409);
    if (!empty($r['approval_requested_at'])) json_error('Approval was already requested.', 409);
    $b = body(); $sel = array_map('strval', (array)($b['itemIds'] ?? []));
    if (!$sel) json_error('Select at least one item.', 422);
    $pdo->prepare('UPDATE machine_requisition_items SET selected=0 WHERE requisition_id=?')->execute([$id]);
    $n = 0;
    foreach ($sel as $iid) { mr_item($pdo, $id, $iid); $pdo->prepare('UPDATE machine_requisition_items SET selected=1 WHERE id=?')->execute([$iid]); $n++; }
    $pdo->prepare('UPDATE machine_requisitions SET approval_requested_at=NOW(),approval_note=? WHERE id=?')->execute([trim((string)($b['note'] ?? '')) ?: null, $id]);
    mr_event($pdo, $id, null, 'APPROVAL_REQUESTED', $n . ' item(s) sent to HOD for approval' . (trim((string)($b['note'] ?? '')) !== '' ? ' - ' . trim((string)$b['note']) : ''), $user, $role);
    mr_handoff($r, ['workshop_manager'], 'APPROVAL NEEDED', mr_who($r) . ' asks for approval of ' . $n . " item(s) after the Store check.\nWhy you: only the HOD can approve from store or send to Procurement." . (trim((string)($b['note'] ?? '')) !== '' ? "\nNote: " . trim((string)$b['note']) : ''));
    json_out(['ok' => true, 'status' => mr_recompute_status($pdo, $id)]);
}

// ---------------------------------------------------------------- HOD decision
if ($method === 'POST' && $action === 'decide') {
    if (!$isManager) json_error('Only the HOD (Workshop Manager) can approve.', 403);
    $r = mr_get($pdo, $id); if (empty($r['approval_requested_at'])) json_error('No approval was requested.', 409);
    $b = body(); $hodApp = []; $hodProc = []; $hodRej = [];
    foreach ((array)($b['decisions'] ?? []) as $d) {
        $i = mr_item($pdo, $id, (string)($d['itemId'] ?? ''));
        if ((int)$i['selected'] !== 1) json_error('This item was not selected for approval.', 409);
        $dec = strtoupper(trim((string)($d['decision'] ?? ''))); $note = trim((string)($d['note'] ?? ''));
        if (!in_array($dec, ['APPROVE', 'PROCUREMENT', 'REJECT'], true)) json_error('Invalid decision.', 422);
        if ($dec === 'APPROVE') {
            $live = null; $s = mr_item_stock($pdo, $i, (string)$r['scope'], $r['customer_id']);
            if ($s) $live = (float)$s['stock_qty']; elseif ($i['store_balance'] !== null) $live = (float)$i['store_balance'];
            if ($live === null || $live < (float)$i['quantity']) json_error($i['description'] . ' is not fully in stock (balance ' . ($live ?? 0) . '). Send it to Procurement.', 409);
        }
        $pdo->prepare('UPDATE machine_requisition_items SET hod_decision=?,hod_note=?,hod_by=?,hod_at=NOW(),procurement_status=? WHERE id=?')
            ->execute([$dec, $note ?: null, mr_actor($user), $dec === 'PROCUREMENT' ? 'REQUESTED' : null, $i['id']]);
        if ($dec === 'APPROVE') $hodApp[] = $i['description']; elseif ($dec === 'PROCUREMENT') $hodProc[] = $i['description']; else $hodRej[] = $i['description'] . ($note !== '' ? ' (' . $note . ')' : '');
        mr_event($pdo, $id, $i['id'], $dec === 'APPROVE' ? 'HOD_APPROVED' : ($dec === 'PROCUREMENT' ? 'SENT_TO_PROCUREMENT' : 'HOD_REJECTED'), $i['description'] . ' x ' . $i['quantity'] . ' ' . $i['unit'] . ($note !== '' ? ' - ' . $note : ''), $user, $role);
    }
    if ($hodApp) mr_handoff($r, ['store_keeper'], 'APPROVED - ISSUE FROM STORE', 'HOD approved: ' . implode(', ', $hodApp) . ".\nNext: issue the approved items to " . $r['requested_by_name'] . '.');
    if ($hodProc) mr_handoff($r, ['procurement'], 'PLEASE PURCHASE', 'HOD sent to Procurement: ' . implode(', ', $hodProc) . ".\nWhy: not enough in store. Next: buy and enter supplier, quantity and cost.");
    mr_handoff($r, ['technician'], 'HOD DECISION', 'Approved: ' . ($hodApp ? implode(', ', $hodApp) : 'none') . '. Sent to Procurement: ' . ($hodProc ? implode(', ', $hodProc) : 'none') . '. Rejected: ' . ($hodRej ? implode(', ', $hodRej) : 'none') . '.');
    json_out(['ok' => true, 'status' => mr_recompute_status($pdo, $id)]);
}

// ---------------------------------------------------------------- procurement purchase
if ($method === 'POST' && $action === 'purchase') {
    if (!$isProc) json_error('Procurement only.', 403);
    $r = mr_get($pdo, $id); $b = body(); $bought = [];
    foreach ((array)($b['items'] ?? []) as $x) {
        $i = mr_item($pdo, $id, (string)($x['itemId'] ?? ''));
        if (!in_array($i['hod_decision'], ['PROCUREMENT', 'APPROVE'], true)) json_error('This item has no HOD decision yet.', 409);
        if ($i['issued_at'] !== null) json_error($i['description'] . ' was already issued.', 409);
        if ($r['scope'] === 'BELM') { // V1102: never buy twice what is already in the Finance-approved purchase process
            $pf = $pdo->prepare("SELECT 1 FROM procurement_flow WHERE source='machine' AND source_id=? AND stage IN ('APPROVAL','APPROVED','ORDERED','IN_TRANSIT')"); $pf->execute([$i['id']]);
            if ($pf->fetchColumn()) json_error($i['description'] . ' is already in the Purchase Process. Continue it there.', 409);
        }
        $isBuy = $i['hod_decision'] === 'PROCUREMENT';
        $qty = (float)($x['quantity'] ?? 0); $total = (float)($x['totalCost'] ?? 0);
        if ($qty <= 0 || $total <= 0) json_error('Enter the quantity bought and the total purchase cost.', 422);
        $unitCost = round($total / $qty, 4);
        $pdo->prepare("UPDATE machine_requisition_items SET procurement_status=?,supplier=?,purchase_qty=?,purchase_total=?,unit_cost=?,purchased_by=?,purchased_at=NOW() WHERE id=?")
            ->execute([$isBuy ? 'PURCHASED' : 'PRICED', trim((string)($x['supplier'] ?? '')) ?: null, $qty, $total, $unitCost, mr_actor($user), $i['id']]);
        mr_event($pdo, $id, $i['id'], $isBuy ? 'PURCHASED' : 'PRICED', $i['description'] . ($isBuy ? ': bought ' : ': store stock price - purchased ') . $qty . ' ' . $i['unit'] . ' for TZS ' . number_format($total, 0) . ' (TZS ' . number_format($unitCost, 2) . ' per ' . $i['unit'] . ')' . (trim((string)($x['supplier'] ?? '')) !== '' ? ' from ' . trim((string)$x['supplier']) : ''), $user, $role);
        $bought[] = $i['description'] . ' x ' . $qty . ' ' . $i['unit']; // no price: the Technician receives this message too
    }
    if ($bought) mr_handoff($r, ['store_keeper', 'workshop_manager', 'technician'], 'PURCHASED - READY TO ISSUE', 'Procurement completed: ' . implode('; ', $bought) . ".\nNext: Store Keeper issues to " . $r['requested_by_name'] . '.');
    json_out(['ok' => true, 'status' => mr_recompute_status($pdo, $id)]);
}

// ---------------------------------------------------------------- store issue
if ($method === 'POST' && $action === 'issue') {
    if (!$isStore) json_error('Store Keeper only.', 403);
    $r = mr_get($pdo, $id); $b = body();
    $m = $pdo->prepare('SELECT customer_id FROM machines WHERE id=?'); $m->execute([$r['machine_id']]); $custId = (string)$m->fetchColumn(); $issuedNow = [];
    foreach ((array)($b['items'] ?? []) as $x) {
        $i = mr_item($pdo, $id, (string)($x['itemId'] ?? ''));
        if ($i['issued_at'] !== null) json_error($i['description'] . ' was already issued.', 409);
        $ok = $i['hod_decision'] === 'APPROVE' || ($i['hod_decision'] === 'PROCUREMENT' && $i['procurement_status'] === 'PURCHASED');
        if (!$ok) json_error($i['description'] . ' is not approved / purchased yet.', 409);
        $qty = isset($x['quantity']) && $x['quantity'] !== '' ? (float)$x['quantity'] : (float)$i['quantity'];
        if ($qty <= 0) json_error('Issue quantity must be more than zero.', 422);
        // Cost: oil / fuel = litres x procurement price per litre (purchase cost / litres bought);
        // a spare taken from the store uses the store purchase price.
        $unitCost = null; $source = 'UNKNOWN';
        if ($i['unit_cost'] !== null && (float)$i['unit_cost'] > 0) { $unitCost = (float)$i['unit_cost']; $source = 'PROCUREMENT'; }
        else {
            $s = mr_item_stock($pdo, $i, (string)$r['scope'], $r['customer_id']);
            if ($s && (float)$s['purchase_price'] > 0) { $unitCost = (float)$s['purchase_price']; $source = 'STORE_PRICE'; }
            elseif ($i['kind'] !== 'SPARE' || $r['scope'] === 'CUSTOMER') { $pc = mr_procurement_unit_cost($pdo, $i['kind'], (string)$i['description'], (string)$r['scope'], $r['customer_id']); if ($pc) { $unitCost = $pc['cost']; $source = $pc['source']; } }
        }
        $cost = round(($unitCost ?? 0) * $qty, 2);
        $pdo->beginTransaction();
        try {
            // Only stock leaves the store: goods bought by Procurement go straight to the machine.
            if ($i['hod_decision'] === 'APPROVE') {
                $s = mr_item_stock($pdo, $i, (string)$r['scope'], $r['customer_id']);
                if ($s && $r['scope'] === 'CUSTOMER') {
                    $nb = $pdo->prepare('UPDATE customer_store_items SET qty_on_hand=GREATEST(0,qty_on_hand-?),updated_at=NOW() WHERE id=? AND customer_id=? RETURNING qty_on_hand');
                    $nb->execute([$qty, $s['id'], $r['customer_id']]); $after = (float)$nb->fetchColumn();
                    $pdo->prepare("INSERT INTO customer_store_movements(id,customer_id,store_item_id,machine_id,movement_type,quantity,unit_cost,balance_after,actor_name,received_by,note,created_at) VALUES(?,?,?,?, 'ISSUE',?,?,?,?,?,?,NOW())")
                        ->execute([uuid(), $r['customer_id'], $s['id'], $r['machine_id'], $qty, (float)($unitCost ?? 0), $after, mr_actor($user), $r['requested_by_name'], 'Machine request ' . $r['ref_no']]);
                } elseif ($s) {
                    $pdo->prepare('UPDATE spare_parts SET stock_qty=GREATEST(0,stock_qty-?) WHERE id=?')->execute([(int)ceil($qty), $s['id']]);
                } elseif ($i['store_balance'] !== null) {
                    $pdo->prepare('UPDATE machine_requisition_items SET store_balance=GREATEST(0,store_balance-?) WHERE id=?')->execute([$qty, $i['id']]);
                }
            }
            $logId = uuid();
            $cat = $i['kind'] === 'SPARE' ? 'SPARE_PART' : $i['kind'];
            $pdo->prepare('INSERT INTO usage_logs(id,customer_id,machine_id,date,category,description,part_number,quantity,unit,unit_price,cost,logged_by,created_at) VALUES(?,?,?,CURRENT_DATE,?,?,?,?,?,?,?,?,NOW())')
                ->execute([$logId, $custId, $r['machine_id'], $cat, mb_substr($i['description'], 0, 500), $i['part_number'] ?: null, $qty, $i['unit'], $unitCost, $cost, mr_actor($user)]);
            $pdo->prepare('UPDATE machine_requisition_items SET issued_qty=?,issued_cost=?,cost_source=?,issued_by=?,issued_at=NOW(),usage_log_id=? WHERE id=?')
                ->execute([$qty, $cost, $source, mr_actor($user), $logId, $i['id']]);
            mr_event($pdo, $id, $i['id'], 'ISSUED', $i['description'] . ': issued ' . $qty . ' ' . $i['unit'] . ' to ' . $r['requested_by_name'] . ' - cost TZS ' . number_format($cost, 0) . ($source === 'UNKNOWN' ? ' (no price recorded)' : ''), $user, $role);
            $issuedNow[] = $i['description'] . ' x ' . $qty . ' ' . $i['unit'];
            $pdo->commit();
        } catch (Throwable $e) { if ($pdo->inTransaction()) $pdo->rollBack(); error_log('mr issue: ' . $e->getMessage()); json_error('Issue could not be saved.', 500); }
    }
    if ($issuedNow) mr_handoff($r, ['technician', 'workshop_manager'], 'ITEMS ISSUED', mr_actor(current_token_payload() ?: []) . ' issued: ' . implode('; ', $issuedNow) . ' to ' . $r['requested_by_name'] . ".\nCost is recorded in the machine report.");
    json_out(['ok' => true, 'status' => mr_recompute_status($pdo, $id)]);
}

// ---------------------------------------------------------------- report
if ($method === 'GET' && $action === 'report') {
    $where = []; $args = [];
    $machineId = trim((string)($_GET['machineId'] ?? ''));
    if ($machineId !== '') { $where[] = 'r.machine_id=?'; $args[] = $machineId; }
    foreach (['from' => '>=', 'to' => '<='] as $k => $op) {
        $v = trim((string)($_GET[$k] ?? ''));
        if ($v !== '') { if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $v)) json_error(ucfirst($k) . ' date must use YYYY-MM-DD.', 422); $where[] = "r.created_at::date $op ?"; $args[] = $v; }
    }
    if (!$isManager && !$isStore && !$isProc) { $where[] = 'r.requested_by_id=?'; $args[] = (string)$ctx['uid']; }
    $reqs = mr_load($pdo, $where, $args, 500);
    $tot = ['SPARE' => 0.0, 'OIL' => 0.0, 'FUEL' => 0.0]; $litres = ['OIL' => 0.0, 'FUEL' => 0.0];
    foreach ($reqs as &$r) {
        $r['totalCost'] = 0.0;
        foreach ($r['items'] as $i) if ($i['issued_at'] !== null) {
            $r['totalCost'] += (float)$i['issued_cost']; $tot[$i['kind']] += (float)$i['issued_cost'];
            if (isset($litres[$i['kind']])) $litres[$i['kind']] += (float)$i['issued_qty'];
        }
    }
    unset($r);
    $out = ['requisitions' => $reqs, 'totals' => ['spare' => $tot['SPARE'], 'oil' => $tot['OIL'], 'fuel' => $tot['FUEL'], 'all' => array_sum($tot), 'oilLitres' => $litres['OIL'], 'fuelLitres' => $litres['FUEL']]];
    if ($hidePrices) {
        $reqs = mr_without_prices($reqs);
        $out = ['requisitions' => $reqs, 'totals' => ['oilLitres' => $litres['OIL'], 'fuelLitres' => $litres['FUEL']]];
    }
    $out['pricesVisible'] = !$hidePrices;
    $format = strtolower(trim((string)($_GET['format'] ?? 'json')));
    if ($format === 'json') json_out($out);
    $lines = [['REQUEST', 'MACHINE', 'STEP / ITEM', 'DETAIL', 'BY', 'DATE']];
    foreach ($reqs as $r) {
        $mach = trim($r['machine'] . ' ' . ($r['fleet_number'] ? '#' . $r['fleet_number'] : '')) . ' (' . $r['customer_name'] . ')';
        foreach ($r['events'] as $e) $lines[] = [$r['ref_no'], $mach, $e['action'], (string)$e['note'], $e['actor_name'], substr((string)$e['created_at'], 0, 16)];
        if (!$hidePrices) foreach ($r['items'] as $i) if ($i['issued_at'] !== null) $lines[] = [$r['ref_no'], $mach, 'COST ' . $i['kind'], $i['description'] . ' ' . $i['issued_qty'] . ' ' . $i['unit'] . ' @ ' . number_format((float)$i['issued_cost'] / max(0.0001, (float)$i['issued_qty']), 2), 'TZS ' . number_format((float)$i['issued_cost'], 0), ''];
    }
    if ($hidePrices) $lines[] = ['TOTAL', '', 'Oil ' . $litres['OIL'] . ' L | Fuel ' . $litres['FUEL'] . ' L', '', '', ''];
    else $lines[] = ['TOTAL', '', 'Spares ' . number_format($tot['SPARE'], 0) . ' | Oil ' . number_format($tot['OIL'], 0) . ' (' . $litres['OIL'] . ' L) | Fuel ' . number_format($tot['FUEL'], 0) . ' (' . $litres['FUEL'] . ' L)', 'TZS ' . number_format(array_sum($tot), 0), '', ''];
    if ($format === 'csv') {
        header('Content-Type: text/csv; charset=utf-8'); header('Content-Disposition: attachment; filename="BELM-machine-requests-report.csv"');
        foreach ($lines as $l) echo implode(',', array_map(fn($v) => '"' . str_replace('"', '""', (string)$v) . '"', $l)) . "\r\n";
        exit;
    }
    output_table_pdf('BELM-machine-requests-report.pdf', 'Machine Requests Report', ['Requests: ' . count($reqs), 'Generated: ' . date('d/m/Y H:i')], $lines);
    exit;
}

json_error('Unknown action.', 404);
