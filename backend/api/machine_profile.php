<?php
// GET /api/machine-profile?id=<machineId>
// Full-page machine data: registration, today's live status, recent check-ups and reports.
require_once __DIR__.'/../config/helpers.php';
$isRecommend = $_SERVER['REQUEST_METHOD'] === 'POST' && ($_GET['action'] ?? '') === 'recommend-spare';
if ($_SERVER['REQUEST_METHOD'] !== 'GET' && !$isRecommend) json_error('Method not allowed', 405);
$p = current_token_payload(); if (!$p) json_error('Not authenticated', 401);
$ids = [trim((string)($_GET['id'] ?? ''))];
if ($ids[0] === '') json_error('Machine id required', 422);

$where = ['m.deleted_at IS NULL']; $args = [];
$in = implode(',', array_fill(0, count($ids), '?')); $where[] = "m.id IN ($in)"; $args = $ids;
if ($p['type'] === 'staff') {
    $u = require_auth(); $role = strtolower(trim((string)$u['roleName']));
    $belm = empty($u['isCustomerManaged']);
    if (!$belm) { $cid = (string)($u['assignedCustomerId'] ?? ''); if ($cid === '') json_error('No assigned customer', 403); $where[] = 'm.customer_id=?'; $args[] = $cid; }
    elseif ($role === 'technician') {
        $where[] = "(EXISTS (SELECT 1 FROM machine_technician_assignments a WHERE a.machine_id=m.id AND a.technician_id=? AND a.ended_at IS NULL) OR EXISTS (SELECT 1 FROM digital_job_cards j WHERE j.machine_id=m.id AND j.technician_id=? AND j.status NOT IN ('COMPLETED','CANCELLED')) OR (?::text<>'' AND m.customer_id::text=?::text))";
        $args[] = (string)$u['id']; $args[] = (string)$u['id']; $hc=(string)($u['assignedCustomerId'] ?? ''); $args[] = $hc; $args[] = $hc;
    }
} elseif ($p['type'] === 'customer') {
    $u = require_customer_auth(); $where[] = 'm.customer_id=?'; $args[] = (string)$u['id'];
} elseif ($p['type'] === 'operator') {
    $s = db()->prepare('SELECT machine_id, customer_id FROM machine_operators WHERE id=?'); $s->execute([$p['id'] ?? '']); $row = $s->fetch();
    if (!$row) json_error('Operator unavailable', 401);
    // Operator may see every machine of his own customer (multi-machine fleets); default = his registered machine.
    $where[] = '(m.id=? OR m.customer_id=?)'; $args[] = $row['machine_id']; $args[] = $row['customer_id'];
} else json_error('Not allowed', 403);

$s = db()->prepare('SELECT m.*, c.name AS customer_name, c.address AS customer_address FROM machines m JOIN customers c ON c.id=m.customer_id WHERE ' . implode(' AND ', $where));
$s->execute($args);
$m = $s->fetch();
if (!$m) json_error('Machine not found or not available for your account', 404);
$id = $m['id'];

// V1025: a technician recommends a spare for this machine to the Store Keeper (role message, saved + alerted).
if ($isRecommend) {
    if ($p['type'] !== 'staff' || strcasecmp((string)($u['roleName'] ?? ''), 'Technician') !== 0) json_error('Only a Technician can recommend a spare.', 403);
    $b = body();
    $name = trim((string)($b['spareName'] ?? ''));
    $partNo = strtoupper(trim((string)($b['partNumber'] ?? '')));
    $qty = trim((string)($b['quantity'] ?? ''));
    $why = trim((string)($b['reason'] ?? ''));
    if ($name === '') json_error('Write the spare name you recommend.', 422);
    $label = trim(implode(' ', array_filter([(string)$m['brand'], (string)$m['model'], (string)($m['fleet_number'] ?? '')]))) ?: (string)($m['machine_type'] ?? 'Machine');
    $text = 'Technician ' . ($u['name'] ?? '') . ' recommends a spare for the store.'
        . "\nCustomer: " . $m['customer_name'] . "\nMachine: " . $label
        . "\nSpare: " . mb_substr($name, 0, 200) . ($partNo !== '' ? "\nPart number: " . mb_substr($partNo, 0, 80) : '')
        . ($qty !== '' ? "\nSuggested quantity: " . mb_substr($qty, 0, 40) : '')
        . ($why !== '' ? "\nWhy: " . mb_substr($why, 0, 1000) : '');
    belm_role_communication_insert(
        (string)$m['customer_id'], 'BELM', 'staff:' . (string)($u['id'] ?? ''), (string)($u['name'] ?? 'Technician'), 'technician',
        'BELM', 'store_keeper', 'SPARE RECOMMENDATION - ' . $name, $text, 'NORMAL',
        'spare_recommendation', $id, $id, '/spare-parts-manager/?view=requests&module=inventory'
    );
    log_activity($u, 'created', 'spareRecommendation', $id, ['spareName' => $name, 'partNumber' => $partNo]);
    json_out(['ok' => true, 'message' => 'Recommendation sent to the Store Keeper.']);
}
$tz = 'Africa/Dar_es_Salaam';
$c = db()->prepare("SELECT id, overall_status, hour_meter_reading, filled_by, created_at,
    ((created_at AT TIME ZONE '$tz')::date = (NOW() AT TIME ZONE '$tz')::date) AS is_today
    FROM checklist_reports WHERE machine_id=? ORDER BY created_at DESC LIMIT 15");
$c->execute([$id]); $checks = $c->fetchAll();
$o = db()->prepare("SELECT o.name, s.signed_in_at FROM machine_operator_shifts s JOIN machine_operators o ON o.id=s.operator_id
    WHERE s.machine_id=? AND s.signed_out_at IS NULL AND s.status='OPEN' ORDER BY s.signed_in_at DESC LIMIT 1");
$o->execute([$id]); $op = $o->fetch() ?: null;
$r = db()->prepare("SELECT r.id, r.description, r.status, r.reporter_name, r.created_at, j.job_card_no
    FROM machine_malfunction_reports r LEFT JOIN digital_job_cards j ON j.id=r.job_card_id
    WHERE r.machine_id=? ORDER BY r.created_at DESC LIMIT 15");
$r->execute([$id]); $reports = $r->fetchAll();
$last = $checks[0] ?? null;

// V946: Check Up tab = the checklist template for this machine's type, with the latest
// check-up's answers lined up against each template item (same template the check-up forms use).
$template = null;
try {
    $key = static function ($v): string { return preg_replace('/[^a-z0-9]+/', '', strtolower(trim((string)$v))) ?: ''; };
    $typeKey = $key($m['machine_type'] ?? '');
    $hasMaster = (bool)db()->query("SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='checklist_templates' AND column_name='is_master' LIMIT 1")->fetchColumn();
    $cands = db()->query('SELECT id, name, machine_type, service_type, created_at FROM checklist_templates WHERE deleted_at IS NULL AND is_active=1' . ($hasMaster ? ' AND is_master=1' : '') . ' ORDER BY created_at DESC')->fetchAll();
    $pick = null;
    foreach ($cands as $cand) { if ($typeKey !== '' && $key($cand['machine_type']) === $typeKey) { $pick = $cand; break; } }
    if ($pick) {
        $it = db()->prepare('SELECT id, label, input_type, safety_level, options, "order" FROM checklist_template_items WHERE template_id=? ORDER BY "order" ASC, id ASC');
        $it->execute([$pick['id']]);
        $items = $it->fetchAll();
        $ans = [];
        if ($last) {
            $as = db()->prepare('SELECT template_item_id, value, safety_level, note FROM checklist_answers WHERE report_id=?');
            $as->execute([$last['id']]);
            foreach ($as->fetchAll() as $a) $ans[$a['template_item_id']] = $a;
        }
        $template = ['id' => $pick['id'], 'name' => $pick['name'], 'serviceType' => $pick['service_type'], 'machineType' => $pick['machine_type'], 'items' => array_map(static function ($i) use ($ans) {
            $a = $ans[$i['id']] ?? null;
            return ['id' => $i['id'], 'label' => $i['label'], 'inputType' => $i['input_type'], 'value' => $a['value'] ?? null, 'level' => $a ? strtoupper((string)$a['safety_level']) : null, 'note' => $a['note'] ?? null];
        }, $items)];
    }
} catch (Throwable $e) { $template = null; }
json_out([
    'machine' => [
        'id' => $id, 'customer' => $m['customer_name'], 'customerAddress' => $m['customer_address'],
        'type' => $m['machine_type'], 'brand' => $m['brand'], 'model' => $m['model'],
        'fleet' => $m['fleet_number'], 'serial' => $m['serial_number'], 'reg' => $m['reg_number'],
        'capacity' => $m['capacity'] ?? null, 'location' => $m['location'] ?? null, 'serviceKit' => $m['service_kit'] ?? 'OK',
        'operationalStatus' => $m['operational_status'] ?? null, 'operationalNote' => $m['operational_status_note'] ?? null,
        'serviceIntervalHours' => $m['service_interval_hours'], 'lastServiceHours' => $m['last_service_hours'],
    ],
    'live' => [
        'hourMeter' => $last ? (float)$last['hour_meter_reading'] : null,
        'condition' => $last ? strtoupper((string)$last['overall_status']) : null,
        'checkedAt' => $last['created_at'] ?? null, 'checkedBy' => $last['filled_by'] ?? null,
        'checkedToday' => $last ? (bool)$last['is_today'] : false,
        'operatorOnShift' => $op['name'] ?? null, 'shiftStartedAt' => $op['signed_in_at'] ?? null,
    ],
    'template' => $template,
    'checkups' => $checks,
    'reports' => $reports,
]);
