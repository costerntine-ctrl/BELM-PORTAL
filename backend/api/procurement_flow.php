<?php
// V1102 - One purchase process for BELM, shared by every role that takes part in it.
//
//   Procurement: supplier quotations (proforma) -> choose one -> submit to Finance
//   Finance    : approve, or return with a reason
//   Procurement: issue the Purchase Order -> mark in transit
//   Store      : receive (full or part) -> the source request is updated and HOD / Technician are told
//   HOD, Admin : follow every step (Admin may do any step)
//
// Requests keep living in their own tables; this file only adds the purchase steps on top of them:
//   job-card -> breakdown_spare_requests, inventory -> spare_part_requests, machine -> machine_requisition_items
//
//   GET  ?action=list                       GET ?action=item&source=&id=
//   GET  ?action=quote-file&quoteId=        GET ?action=po-pdf&source=&id=
//   GET  ?action=chat-file&fileId=          GET ?action=payment-file&fileId=
//   POST ?action=quote|quote-remove|submit|approve|return|order|ship|receive  { source, id, ... }
//   POST ?action=chat|chat-remove (supplier messages)  costs|progress (import only)  payment|payment-remove (Finance)
require_once __DIR__ . '/../config/helpers.php';
require_once __DIR__ . '/table_pdf_helper.php';
require_once __DIR__ . '/spare_sync_helper.php';

// The server clock is UTC. "Today" here is today in Dar es Salaam, also between midnight and 03:00.
date_default_timezone_set('Africa/Dar_es_Salaam');
$user = require_auth();
$pdo = db();
$method = $_SERVER['REQUEST_METHOD'];
$action = strtolower(trim((string)($_GET['action'] ?? 'list')));

$isAdmin = belm_user_has_named_role($user, ['Super Admin']);
$can = [
    'procure' => $isAdmin || belm_user_has_named_role($user, ['Procurement']),
    'approve' => $isAdmin || belm_user_has_named_role($user, ['Finance / Accounts']),
    'receive' => $isAdmin || belm_user_has_named_role($user, ['Store Keeper']),
];
$canView = in_array(true, $can, true) || belm_user_has_named_role($user, ['Workshop Manager', 'Engineer']);
if (!$canView) json_error('The purchase process is for Procurement, Finance, Store Keeper, HOD and Admin.', 403);
$actor = trim((string)($user['name'] ?? '')) ?: 'BELM Staff';

const PF_ORDER = ['SOURCING' => 0, 'APPROVAL' => 1, 'APPROVED' => 2, 'ORDERED' => 3, 'IN_TRANSIT' => 4, 'RECEIVED' => 5];
// Where an imported purchase is while it is "in transit".
const PF_SHIP = ['SHIPPED' => 'Shipped by supplier', 'AT_PORT' => 'Arrived in Dar', 'CUSTOMS' => 'In customs clearing', 'TO_STORE' => 'Cleared, on the way to Store'];
const PF_CHANNEL = ['WECHAT' => 'WeChat', 'WHATSAPP' => 'WhatsApp', 'EMAIL' => 'Email', 'PHONE' => 'Phone call', 'OTHER' => 'Other'];
const PF_KIND = ['CHAT' => 'Chat', 'PROFORMA' => 'Proforma', 'PART_PHOTO' => 'Photo of the part', 'PAY_SLIP' => 'Payment slip', 'TRANSPORT_DOC' => 'Bill of Lading / Airway Bill', 'INVOICE' => 'Commercial invoice', 'PACKING_LIST' => 'Packing list', 'CUSTOMS_DOC' => 'Customs document'];

function pf_label(array $r): string { return trim(($r['part_number'] ? $r['part_number'] . ' - ' : '') . $r['item']); }
// Screenshot, photo, PDF, voice note or exported chat. The content decides the type, not the name.
function pf_file(string $data, string $name): array {
    if (preg_match('#^data:(image/|application/pdf)#', $data)) return validate_receipt_upload($data, $name);
    $raw = preg_match('#^data:[^,]*;base64,(.+)$#s', $data, $m) ? base64_decode($m[1], true) : false;
    if ($raw === false || $raw === '') json_error('The file could not be read.', 422);
    if (strlen($raw) > 4 * 1024 * 1024) json_error('Each file must be 4 MB or smaller.', 422);
    $mime = str_starts_with($raw, 'OggS') ? 'audio/ogg' : (substr($raw, 4, 4) === 'ftyp' && str_starts_with($data, 'data:audio/') ? 'audio/mp4'
        : (str_starts_with($raw, 'ID3') || (ord($raw[0]) === 0xFF && (ord($raw[1] ?? "\0") & 0xE0) === 0xE0) ? 'audio/mpeg'
        : (str_starts_with($data, 'data:text/plain') && !str_contains($raw, "\0") && mb_check_encoding($raw, 'UTF-8') ? 'text/plain; charset=utf-8' : null)));
    if (!$mime) json_error('Use a photo or screenshot, PDF, voice note (MP3, M4A, OGG) or an exported chat (TXT).', 422);
    return [base64_encode($raw), $mime, mb_substr(preg_replace('/[^A-Za-z0-9._-]+/', '-', $name ?: 'file'), -120)];
}
function pf_send_file(PDO $pdo, string $table, string $id): never {
    $q = $pdo->prepare("SELECT file_data,file_mime,file_name FROM $table WHERE id=? AND file_data IS NOT NULL AND removed_at IS NULL"); $q->execute([$id]); $f = $q->fetch();
    if (!$f) json_error('The file was not found.', 404);
    header('Content-Type: ' . $f['file_mime']); header('X-Content-Type-Options: nosniff');
    header('Content-Disposition: attachment; filename="' . preg_replace('/[^A-Za-z0-9._-]+/', '-', (string)$f['file_name']) . '"');
    echo base64_decode((string)$f['file_data']); exit;
}
function pf_qty(float $q): string { return rtrim(rtrim(number_format($q, 2, '.', ''), '0'), '.'); }

// Every purchase, from the three places a purchase can start. $only = [source, id] loads one.
function pf_rows(PDO $pdo, ?array $only = null): array {
    $pick = static fn(string $src): bool => $only === null || $only[0] === $src;
    $rows = [];
    $flowSql = "f.stage flow_stage,f.quote_id,f.choice_reason,f.submitted_by_id,f.submitted_by_name,f.submitted_at,f.approved_by_name,f.approved_at,f.returned_note,
        f.po_number,f.ordered_by_name flow_ordered_by,f.ordered_at flow_ordered_at,f.expected_at flow_expected_at,f.shipped_at,f.tracking_ref,f.transport,f.ship_step,f.ship_step_at,f.received_qty,f.received_by_name,f.received_at";
    $machine = "NULLIF(TRIM(CONCAT(m.brand,' ',m.model)),'') machine,m.fleet_number,m.id machine_id,c.id customer_id,c.name customer";
    if ($pick('job-card')) {
        $q = $pdo->prepare("SELECT 'job-card' source,b.id,b.spare_name item,b.part_number,b.quantity,b.unit,b.status src_status,b.requested_by_name requested_by,b.requested_at,b.reason,
                jc.job_card_no reference,jc.priority,jc.due_date required_at,b.job_card_id,b.case_id,NULL::varchar spare_part_id,NULL::varchar procurement_request_id,
                s.name old_supplier,b.procurement_ordered_at old_ordered_at,b.procurement_expected_at old_expected_at,$machine,$flowSql
            FROM breakdown_spare_requests b JOIN breakdown_cases bc ON bc.id=b.case_id JOIN customers c ON c.id=bc.customer_id
            LEFT JOIN machines m ON m.id=bc.machine_id LEFT JOIN digital_job_cards jc ON jc.id=b.job_card_id LEFT JOIN suppliers s ON s.id=b.procurement_supplier_id
            LEFT JOIN procurement_flow f ON f.source='job-card' AND f.source_id=b.id
            WHERE (c.is_machinery_admin=0 OR bc.source_type='SERVICE_REQUEST')
              AND (b.status IN ('PROCUREMENT_REQUIRED','PI_WAITING_ACCOUNTS','ORDERED') OR f.id IS NOT NULL OR (b.status='PARTS_READY' AND b.procurement_ordered_at IS NOT NULL))
              AND (?::text='' OR b.id=?) ORDER BY b.requested_at DESC LIMIT 400");
        $q->execute([$only[1] ?? '', $only[1] ?? '']); $rows = array_merge($rows, $q->fetchAll());
    }
    if ($pick('inventory')) {
        $q = $pdo->prepare("SELECT 'inventory' source,r.id,COALESCE(sp.name,r.description,'Spare') item,sp.part_number,r.quantity,'PC' unit,
                CASE WHEN r.status='PURCHASE_REQUIRED' AND r.procurement_order_status='ORDERED' THEN 'ORDERED' ELSE r.status END src_status,
                r.requested_by_name requested_by,r.created_at requested_at,r.description reason,COALESCE(r.reference_number,'STORE') reference,NULL::varchar priority,NULL::date required_at,
                NULL::varchar job_card_id,NULL::varchar case_id,r.spare_part_id,r.procurement_request_id,
                s.name old_supplier,r.procurement_ordered_at old_ordered_at,r.procurement_expected_at old_expected_at,$machine,$flowSql
            FROM spare_part_requests r LEFT JOIN spare_parts sp ON sp.id=r.spare_part_id LEFT JOIN machines m ON m.id=r.machine_id LEFT JOIN customers c ON c.id=m.customer_id
            LEFT JOIN suppliers s ON s.id=r.procurement_supplier_id LEFT JOIN procurement_flow f ON f.source='inventory' AND f.source_id=r.id
            WHERE (r.status='PURCHASE_REQUIRED' OR f.id IS NOT NULL OR (r.status='ADDED' AND r.procurement_ordered_at IS NOT NULL))
              AND (?::text='' OR r.id=?) ORDER BY r.created_at DESC LIMIT 400");
        $q->execute([$only[1] ?? '', $only[1] ?? '']); $rows = array_merge($rows, $q->fetchAll());
    }
    // The machine request tables are created on first use of that page.
    if ($pick('machine') && $pdo->query("SELECT to_regclass('public.machine_requisition_items') IS NOT NULL")->fetchColumn()) {
        $q = $pdo->prepare("SELECT 'machine' source,i.id,i.description item,i.part_number,i.quantity,i.unit,
                CASE WHEN i.procurement_status='PURCHASED' THEN 'RECEIVED' ELSE 'REQUESTED' END src_status,
                r.requested_by_name requested_by,COALESCE(i.hod_at,r.created_at) requested_at,COALESCE(i.hod_note,r.note) reason,r.ref_no reference,NULL::varchar priority,NULL::date required_at,
                NULL::varchar job_card_id,r.id case_id,NULL::varchar spare_part_id,NULL::varchar procurement_request_id,
                i.supplier old_supplier,i.purchased_at old_ordered_at,NULL::date old_expected_at,$machine,$flowSql
            FROM machine_requisition_items i JOIN machine_requisitions r ON r.id=i.requisition_id JOIN machines m ON m.id=r.machine_id JOIN customers c ON c.id=r.customer_id
            LEFT JOIN procurement_flow f ON f.source='machine' AND f.source_id=i.id
            WHERE r.scope='BELM' AND i.selected=1 AND i.hod_decision='PROCUREMENT' AND (?::text='' OR i.id=?) ORDER BY r.created_at DESC LIMIT 400");
        $q->execute([$only[1] ?? '', $only[1] ?? '']); $rows = array_merge($rows, $q->fetchAll());
    }
    if (!$rows) return [];
    $quotes = [];
    $sql = "SELECT q.id,q.source,q.source_id,q.supplier_id,s.name supplier,s.location,s.verified,q.currency,q.amount,q.rate,q.amount_tzs,q.is_import,q.incoterm,q.pay_terms,q.freight,q.insurance,q.duty_tzs,q.vat_tzs,q.clearing_tzs,q.landed_tzs,q.lead_days,q.reference,q.note,q.file_name,q.created_by_name,q.created_at
            FROM procurement_quotes q JOIN suppliers s ON s.id=q.supplier_id WHERE q.removed_at IS NULL" . ($only ? ' AND q.source=? AND q.source_id=?' : '') . ' ORDER BY q.landed_tzs,q.created_at';
    $q = $pdo->prepare($sql); $q->execute($only ?: []);
    foreach ($q->fetchAll() as $x) {
        foreach (['amount', 'rate', 'amount_tzs', 'freight', 'insurance', 'duty_tzs', 'vat_tzs', 'clearing_tzs', 'landed_tzs'] as $k) $x[$k] = (float)$x[$k];
        $x['is_import'] = (bool)$x['is_import']; $quotes[$x['source'] . '|' . $x['source_id']][] = $x;
    }
    $q = $pdo->prepare('SELECT source,source_id,SUM(amount) paid FROM procurement_payments WHERE removed_at IS NULL' . ($only ? ' AND source=? AND source_id=?' : '') . ' GROUP BY source,source_id'); $q->execute($only ?: []);
    $paid = []; foreach ($q->fetchAll() as $x) $paid[$x['source'] . '|' . $x['source_id']] = (float)$x['paid'];
    foreach ($rows as &$r) {
        $r['quotes'] = $quotes[$r['source'] . '|' . $r['id']] ?? [];
        $r['quote'] = null;
        foreach ($r['quotes'] as $x) if ($x['id'] === $r['quote_id']) $r['quote'] = $x;
        $r['paid'] = $paid[$r['source'] . '|' . $r['id']] ?? 0.0;
        $r['stage'] = pf_stage($r);
        $r['supplier'] = $r['quote']['supplier'] ?? $r['old_supplier'];
        $r['ordered_at'] = $r['flow_ordered_at'] ?: $r['old_ordered_at'];
        $r['expected_at'] = $r['flow_expected_at'] ?: $r['old_expected_at'];
        $r['quantity'] = (float)$r['quantity']; $r['received_qty'] = (float)($r['received_qty'] ?? 0);
        $r['urgent'] = in_array(strtoupper((string)$r['priority']), ['URGENT', 'BREAKDOWN', 'HIGH', 'CRITICAL'], true) && $r['stage'] !== 'RECEIVED';
        $r['overdue'] = in_array($r['stage'], ['ORDERED', 'IN_TRANSIT'], true) && $r['expected_at'] && substr((string)$r['expected_at'], 0, 10) < date('Y-m-d');
        foreach (['flow_stage', 'src_status', 'old_supplier', 'old_ordered_at', 'old_expected_at', 'flow_ordered_at', 'flow_expected_at'] as $k) unset($r[$k]);
    }
    unset($r);
    return $rows;
}

// The purchase step, never behind what the source request already says (older orders, direct purchases).
function pf_stage(array $r): string {
    $stage = $r['flow_stage'] ?: 'SOURCING';
    $src = strtoupper((string)$r['src_status']);
    if (in_array($src, ['PARTS_READY', 'ADDED', 'RECEIVED'], true)) return 'RECEIVED';
    if ($src === 'ORDERED' && PF_ORDER[$stage] < PF_ORDER['ORDERED']) return 'ORDERED';
    return $stage;
}

function pf_one(PDO $pdo, string $source, string $id): array {
    if (!in_array($source, ['job-card', 'inventory', 'machine'], true) || $id === '') json_error('Choose a purchase request.', 422);
    $rows = pf_rows($pdo, [$source, $id]);
    if (!$rows) json_error('Purchase request not found.', 404);
    return $rows[0];
}

function pf_event(PDO $pdo, array $r, string $action, string $note, array $user, string $actor): void {
    $pdo->prepare('INSERT INTO procurement_flow_events(id,source,source_id,action,note,actor_name,actor_role,created_at) VALUES(?,?,?,?,?,?,?,NOW())')
        ->execute([uuid(), $r['source'], $r['id'], $action, mb_substr($note, 0, 1000) ?: null, $actor, (string)($user['roleName'] ?? '')]);
}
function pf_set(PDO $pdo, array $r, array $fields): void {
    $pdo->prepare('INSERT INTO procurement_flow(id,source,source_id) VALUES(?,?,?) ON CONFLICT (source,source_id) DO NOTHING')->execute([uuid(), $r['source'], $r['id']]);
    $set = implode(',', array_map(static fn($k) => "$k=?", array_keys($fields)));
    $pdo->prepare("UPDATE procurement_flow SET $set,updated_at=NOW() WHERE source=? AND source_id=?")->execute([...array_values($fields), $r['source'], $r['id']]);
}
// The Job Card timeline moves together with the purchase, so HOD and Technician see where the work waits.
function pf_case(PDO $pdo, array $r, string $stage, string $dept, ?string $blocker, string $action, array $user, string $actor): void {
    if ($r['source'] !== 'job-card') return;
    $pdo->prepare("UPDATE breakdown_cases SET current_stage=?,current_department=?,blocker_reason=?,stage_started_at=NOW(),updated_at=NOW() WHERE id=? AND status<>'COMPLETED'")->execute([$stage, $dept, $blocker, $r['case_id']]);
    $pdo->prepare("INSERT INTO breakdown_case_events(id,case_id,stage,department,action,note,actor_type,actor_id,actor_name,created_at) VALUES(?,?,?,?,?,?,'belm',?,?,NOW())")
        ->execute([uuid(), $r['case_id'], $stage, $dept, $action, $blocker, $user['id'] ?? null, $actor]);
}
function pf_tell(array $r, array $roles, string $subject, string $message, array $user, string $actor, string $priority = 'ATTENTION'): void {
    $from = str_replace([' / ', ' & ', ' '], '_', strtolower((string)($user['roleName'] ?? 'staff')));
    foreach ($roles as $to) {
        // A Technician cannot open the purchase page; he goes to his Job Cards. No prices are ever put in these messages.
        $url = $to === 'technician' ? ($r['source'] === 'machine' ? '/machine-requests/?actor=tech' : '/technician-job-cards/') : '/procurement-flow/?source=' . $r['source'] . '&id=' . $r['id'];
        belm_role_communication_insert($r['customer_id'] ?: null, 'BELM', 'staff:' . (string)($user['id'] ?? ''), $actor, $from, 'BELM', $to,
            $subject . ' - ' . pf_label($r), $message, $r['urgent'] ? 'URGENT' : $priority, 'procurement_flow', $r['source'] . ':' . $r['id'], $r['machine_id'] ?: null, $url);
    }
}
function pf_what(array $r): string {
    return pf_label($r) . ' x ' . pf_qty((float)$r['quantity']) . ' ' . $r['unit'] . "\nFor: " . trim(($r['customer'] ?: 'BELM stock') . ($r['machine'] ? ' - ' . $r['machine'] . ($r['fleet_number'] ? ' #' . $r['fleet_number'] : '') : '')) . "\nReference: " . $r['reference'];
}

if ($method === 'GET' && $action === 'list') {
    $rows = pf_rows($pdo);
    $rank = ['SOURCING' => 0, 'APPROVED' => 1, 'APPROVAL' => 2, 'IN_TRANSIT' => 3, 'ORDERED' => 4, 'RECEIVED' => 9];
    usort($rows, static fn($a, $b) => [$rank[$a['stage']] === 9 ? 1 : 0, $a['urgent'] || $a['overdue'] ? 0 : 1, $rank[$a['stage']], (string)$a['requested_at']] <=> [$rank[$b['stage']] === 9 ? 1 : 0, $b['urgent'] || $b['overdue'] ? 0 : 1, $rank[$b['stage']], (string)$b['requested_at']]);
    $counts = array_fill_keys(array_keys(PF_ORDER), 0); $overdue = 0;
    foreach ($rows as $r) { $counts[$r['stage']]++; if ($r['overdue']) $overdue++; }
    json_out(['items' => $rows, 'counts' => $counts, 'overdue' => $overdue, 'can' => $can]);
}
if ($method === 'GET' && $action === 'item') {
    $r = pf_one($pdo, (string)($_GET['source'] ?? ''), (string)($_GET['id'] ?? ''));
    $q = $pdo->prepare('SELECT action,note,actor_name,actor_role,created_at FROM procurement_flow_events WHERE source=? AND source_id=? ORDER BY created_at'); $q->execute([$r['source'], $r['id']]);
    $suppliers = $can['procure'] ? $pdo->query('SELECT id,name,location,verified,whatsapp,phone,wechat FROM suppliers WHERE deleted_at IS NULL ORDER BY verified DESC,name')->fetchAll() : [];
    $events = $q->fetchAll();
    $q = $pdo->prepare('SELECT c.id,c.supplier_id,s.name supplier,c.channel,c.direction,c.kind,c.message,c.said_on,c.file_name,c.file_mime,c.created_by_name,c.created_at FROM procurement_chat c JOIN suppliers s ON s.id=c.supplier_id WHERE c.source=? AND c.source_id=? AND c.removed_at IS NULL ORDER BY c.said_on,c.created_at'); $q->execute([$r['source'], $r['id']]); $chat = $q->fetchAll();
    $q = $pdo->prepare('SELECT id,kind,amount,currency,paid_on,reference,file_name,file_mime,created_by_name FROM procurement_payments WHERE source=? AND source_id=? AND removed_at IS NULL ORDER BY paid_on,created_at'); $q->execute([$r['source'], $r['id']]);
    json_out(['item' => $r, 'events' => $events, 'chat' => $chat, 'payments' => $q->fetchAll(), 'suppliers' => $suppliers, 'can' => $can, 'me' => (string)($user['id'] ?? ''), 'isAdmin' => $isAdmin]);
}
if ($method === 'GET' && $action === 'chat-file') pf_send_file($pdo, 'procurement_chat', (string)($_GET['fileId'] ?? ''));
if ($method === 'GET' && $action === 'payment-file') pf_send_file($pdo, 'procurement_payments', (string)($_GET['fileId'] ?? ''));
if ($method === 'GET' && $action === 'quote-file') {
    $q = $pdo->prepare('SELECT file_data,file_mime,file_name FROM procurement_quotes WHERE id=? AND file_data IS NOT NULL'); $q->execute([(string)($_GET['quoteId'] ?? '')]); $f = $q->fetch();
    if (!$f) json_error('No proforma file is attached.', 404);
    header('Content-Type: ' . $f['file_mime']); header('X-Content-Type-Options: nosniff');
    header('Content-Disposition: attachment; filename="' . preg_replace('/[^A-Za-z0-9._-]+/', '-', (string)$f['file_name']) . '"');
    echo base64_decode((string)$f['file_data']); exit;
}
if ($method === 'GET' && $action === 'po-pdf') {
    $r = pf_one($pdo, (string)($_GET['source'] ?? ''), (string)($_GET['id'] ?? ''));
    if (!$r['po_number'] || !$r['quote']) json_error('No Purchase Order was issued for this request.', 409);
    $x = $r['quote'];
    output_table_pdf($r['po_number'] . '.pdf', 'Purchase Order ' . $r['po_number'], [
        'BELM General Tech Service Limited - Dar es Salaam, Tanzania', 'Supplier: ' . $x['supplier'] . ($x['location'] ? ', ' . $x['location'] : ''), 'Supplier proforma: ' . ($x['reference'] ?: '-'),
        'Order date: ' . date('d/m/Y', strtotime((string)$r['ordered_at'])), 'Expected delivery: ' . ($r['expected_at'] ? date('d/m/Y', strtotime((string)$r['expected_at'])) : '-'),
        'Ordered by: ' . ($r['flow_ordered_by'] ?: '-'), 'Payment terms: ' . ($x['pay_terms'] ?: '-') . ($x['is_import'] ? '   Delivery terms: ' . $x['incoterm'] : ''), 'Approved by (Finance): ' . ($r['approved_by_name'] ?: '-')],
        [['PART NUMBER', 'DESCRIPTION', 'QTY', 'UNIT PRICE', 'AMOUNT'],
         [$r['part_number'] ?: '-', $r['item'], pf_qty($r['quantity']) . ' ' . $r['unit'], $x['currency'] . ' ' . number_format((float)$x['amount'] / max(0.01, $r['quantity']), 2), $x['currency'] . ' ' . number_format((float)$x['amount'], 2)],
         ['TOTAL', $x['currency'] . ' ' . number_format((float)$x['amount'], 2)]]);
    exit;
}
if ($method !== 'POST') json_error('Unknown purchase action.', 404);

$b = body();
$need = ['quote' => 'procure', 'quote-remove' => 'procure', 'submit' => 'procure', 'order' => 'procure', 'ship' => 'procure', 'approve' => 'approve', 'return' => 'approve', 'receive' => 'receive',
    'chat' => 'procure', 'chat-remove' => 'procure', 'costs' => 'procure', 'progress' => 'procure', 'payment' => 'approve', 'payment-remove' => 'approve'][$action] ?? null;
if ($need === null) json_error('Unknown purchase action.', 404);
if (!$can[$need]) json_error(['procure' => 'Only Procurement can do this step.', 'approve' => 'Only Finance / Accounts can do this step.', 'receive' => 'Only the Store Keeper can receive goods.'][$need], 403);
$text = static function (string $k, int $max) use ($b): string { $v = trim((string)($b[$k] ?? '')); if (mb_strlen($v) > $max) json_error('The text is too long (max ' . $max . ' characters).', 422); return $v; };
$date = static function (string $k) use ($b): ?string { $v = trim((string)($b[$k] ?? '')); if ($v === '') return null; $d = DateTime::createFromFormat('!Y-m-d', $v); if (!$d || $d->format('Y-m-d') !== $v) json_error('Enter a valid date.', 422); return $v; };

$money = static function (string $k) use ($b): float { $v = trim((string)($b[$k] ?? '')); if ($v === '') return 0.0; if (!is_numeric($v) || (float)$v < 0 || (float)$v >= 1e12) json_error('Check the cost figures. They must be numbers, not below 0.', 422); return round((float)$v, 2); };
$costs = static function () use ($money): array { return ['freight' => $money('freight'), 'insurance' => $money('insurance'), 'duty_tzs' => $money('dutyTzs'), 'vat_tzs' => $money('vatTzs'), 'clearing_tzs' => $money('clearingTzs')]; };
$landed = static fn(array $c, float $goodsTzs, float $rate): float => round($goodsTzs + ($c['freight'] + $c['insurance']) * $rate + $c['duty_tzs'] + $c['vat_tzs'] + $c['clearing_tzs'], 2);

$pdo->beginTransaction();
try {
    // Two people pressing at the same moment: the second one waits, then sees the new step.
    $pdo->prepare('SELECT pg_advisory_xact_lock(hashtext(?))')->execute(['pf:' . ($b['source'] ?? '') . ':' . ($b['id'] ?? '')]);
    $r = pf_one($pdo, (string)($b['source'] ?? ''), (string)($b['id'] ?? ''));
    $stage = $r['stage']; $tell = [];
    $must = static function (array $ok, string $msg) use ($stage): void { if (!in_array($stage, $ok, true)) json_error($msg, 409); };

    if ($action === 'quote') {
        $must(['SOURCING'], 'Quotations can only be changed before the purchase is submitted to Finance.');
        $q = $pdo->prepare('SELECT name FROM suppliers WHERE id=? AND deleted_at IS NULL'); $q->execute([(string)($b['supplierId'] ?? '')]); $supplier = $q->fetchColumn();
        if (!$supplier) json_error('Choose a supplier.', 422);
        $cur = strtoupper(trim((string)($b['currency'] ?? 'TZS')));
        if (!in_array($cur, ['TZS', 'USD', 'EUR', 'GBP', 'CNY', 'ZAR', 'AED', 'KES'], true)) json_error('Choose a currency.', 422);
        $amount = (float)($b['amount'] ?? 0); $rate = $cur === 'TZS' ? 1.0 : (float)($b['rate'] ?? 0);
        if ($amount <= 0) json_error('Enter the total price of the quotation.', 422);
        if ($rate <= 0) json_error('Enter how many TZS one ' . $cur . ' is.', 422);
        if ($amount * $rate >= 1e13) json_error('The price is too large. Check the amount and the rate.', 422);
        $lead = trim((string)($b['leadDays'] ?? '')); if ($lead !== '' && (!ctype_digit($lead) || (int)$lead > 730)) json_error('Lead time must be days, 0 to 730.', 422);
        $import = !empty($b['import']); $term = $import ? strtoupper(trim((string)($b['incoterm'] ?? ''))) : null;
        $c = $import ? $costs() : ['freight' => 0.0, 'insurance' => 0.0, 'duty_tzs' => 0.0, 'vat_tzs' => 0.0, 'clearing_tzs' => 0.0];
        if ($import && !in_array($term, ['EXW', 'FOB', 'CFR', 'CIF', 'DAP', 'DDP'], true)) json_error('Choose the delivery terms (EXW, FOB, CIF ...).', 422);
        if ($import && $term !== 'DDP' && $c['duty_tzs'] + $c['vat_tzs'] + $c['clearing_tzs'] <= 0) json_error('Enter the estimated duty, VAT and clearing cost, so this price can be compared with a local one.', 422);
        if ($import && in_array($term, ['EXW', 'FOB'], true) && $c['freight'] <= 0) json_error('With ' . $term . ' BELM pays the freight. Enter the estimated freight.', 422);
        $goods = round($amount * $rate, 2); $total = $landed($c, $goods, $rate);
        $file = [null, null, null];
        if (trim((string)($b['file'] ?? '')) !== '') $file = validate_receipt_upload((string)$b['file'], (string)($b['fileName'] ?? 'proforma'));
        $pdo->prepare('INSERT INTO procurement_quotes(id,source,source_id,supplier_id,currency,amount,rate,amount_tzs,lead_days,reference,note,file_data,file_mime,file_name,created_by_name,is_import,incoterm,pay_terms,freight,insurance,duty_tzs,vat_tzs,clearing_tzs,landed_tzs) VALUES(' . implode(',', array_fill(0, 24, '?')) . ')')
            ->execute([uuid(), $r['source'], $r['id'], (string)$b['supplierId'], $cur, $amount, $rate, $goods, $lead === '' ? null : (int)$lead, $text('reference', 120) ?: null, $text('note', 500) ?: null, $file[0], $file[1], $file[2], $actor,
                $import ? 1 : 0, $term, $text('payTerms', 200) ?: null, $c['freight'], $c['insurance'], $c['duty_tzs'], $c['vat_tzs'], $c['clearing_tzs'], $total]);
        pf_set($pdo, $r, ['stage' => 'SOURCING']);
        pf_event($pdo, $r, 'QUOTATION', $supplier . ': ' . $cur . ' ' . number_format($amount, 2) . ($import ? ' ' . $term . ', cost to Store TZS ' . number_format($total, 0) : '') . ($lead !== '' ? ', ' . (int)$lead . ' days' : ''), $user, $actor);
    } elseif ($action === 'quote-remove') {
        $must(['SOURCING'], 'Quotations can only be changed before the purchase is submitted to Finance.');
        $q = $pdo->prepare('UPDATE procurement_quotes SET removed_at=NOW() WHERE id=? AND source=? AND source_id=? AND removed_at IS NULL'); $q->execute([(string)($b['quoteId'] ?? ''), $r['source'], $r['id']]);
        if (!$q->rowCount()) json_error('Quotation not found.', 404);
        pf_event($pdo, $r, 'QUOTATION_REMOVED', '', $user, $actor);
    } elseif ($action === 'submit') {
        $must(['SOURCING'], 'This purchase was already submitted.');
        $pick = null; foreach ($r['quotes'] as $x) if ($x['id'] === ($b['quoteId'] ?? '')) $pick = $x;
        if (!$pick) json_error('Choose the quotation to submit.', 422);
        $reason = $text('reason', 500);
        if ($pick['landed_tzs'] > $r['quotes'][0]['landed_tzs'] && $reason === '') json_error('This is not the lowest cost to Store. Write why you chose it.', 422);
        $q = $pdo->prepare("SELECT 1 FROM procurement_chat WHERE source=? AND source_id=? AND supplier_id=? AND direction='IN' AND removed_at IS NULL LIMIT 1"); $q->execute([$r['source'], $r['id'], $pick['supplier_id']]);
        if (!$pick['file_name'] && !$q->fetchColumn()) json_error('Finance needs proof of the price. Attach the proforma to the quotation, or save the reply of ' . $pick['supplier'] . ' in Supplier chat.', 422);
        pf_set($pdo, $r, ['stage' => 'APPROVAL', 'quote_id' => $pick['id'], 'choice_reason' => $reason ?: null, 'returned_note' => null, 'submitted_by_id' => $user['id'] ?? null, 'submitted_by_name' => $actor, 'submitted_at' => date('c')]);
        if ($r['source'] === 'job-card') $pdo->prepare("UPDATE breakdown_spare_requests SET status='PI_WAITING_ACCOUNTS',updated_at=NOW() WHERE id=?")->execute([$r['id']]);
        pf_case($pdo, $r, 'ACCOUNTS', 'Accounts', 'Waiting Finance approval of the spare purchase.', 'Purchase submitted to Finance', $user, $actor);
        pf_event($pdo, $r, 'SUBMITTED', $pick['supplier'] . ' chosen from ' . count($r['quotes']) . ' quotation(s)' . ($reason !== '' ? ' - ' . $reason : ''), $user, $actor);
        $tell[] = [['finance_accounts'], 'PURCHASE APPROVAL NEEDED', pf_what($r) . "\nSupplier: " . $pick['supplier'] . "\nNext: check the proforma, then approve or return it."];
    } elseif ($action === 'approve') {
        $must(['APPROVAL'], 'This purchase is not waiting for approval.');
        if (!$r['quote']) json_error('There is no quotation to approve. Return it to Procurement.', 409);
        if (!$isAdmin && (string)$r['submitted_by_id'] === (string)($user['id'] ?? '')) json_error('The person who submitted a purchase cannot approve it.', 403);
        pf_set($pdo, $r, ['stage' => 'APPROVED', 'approved_by_name' => $actor, 'approved_at' => date('c')]);
        if ($r['source'] === 'job-card') $pdo->prepare("UPDATE breakdown_spare_requests SET status='PROCUREMENT_REQUIRED',updated_at=NOW() WHERE id=?")->execute([$r['id']]);
        pf_case($pdo, $r, 'PROCUREMENT', 'Procurement', 'Finance approved; Procurement to issue the Purchase Order.', 'Purchase approved by Finance', $user, $actor);
        pf_event($pdo, $r, 'APPROVED', $text('note', 500), $user, $actor);
        $tell[] = [['procurement'], 'PURCHASE APPROVED', pf_what($r) . "\nFinance approved it. Next: issue the Purchase Order."];
    } elseif ($action === 'return') {
        $must(['APPROVAL'], 'This purchase is not waiting for approval.');
        $note = $text('note', 500); if ($note === '') json_error('Write why it is returned, so Procurement knows what to correct.', 422);
        pf_set($pdo, $r, ['stage' => 'SOURCING', 'quote_id' => null, 'returned_note' => $note]);
        if ($r['source'] === 'job-card') $pdo->prepare("UPDATE breakdown_spare_requests SET status='PROCUREMENT_REQUIRED',updated_at=NOW() WHERE id=?")->execute([$r['id']]);
        pf_case($pdo, $r, 'PROCUREMENT', 'Procurement', 'Finance returned the purchase to Procurement.', 'Purchase returned by Finance', $user, $actor);
        pf_event($pdo, $r, 'RETURNED', $note, $user, $actor);
        $tell[] = [['procurement'], 'PURCHASE RETURNED BY FINANCE', pf_what($r) . "\nReason: " . $note . "\nNext: correct it and submit again."];
    } elseif ($action === 'order') {
        $must(['APPROVED'], $stage === 'SOURCING' || $stage === 'APPROVAL' ? 'Finance must approve the purchase first.' : 'The Purchase Order was already issued.');
        $exp = $date('expectedAt'); if ($exp === null) json_error('Enter the expected delivery date.', 422);
        if ($exp < date('Y-m-d')) json_error('The expected delivery date is in the past.', 422);
        $po = 'PO-' . date('Y') . '-' . str_pad((string)$pdo->query("SELECT nextval('procurement_po_seq')")->fetchColumn(), 4, '0', STR_PAD_LEFT);
        $x = $r['quote'];
        pf_set($pdo, $r, ['stage' => 'ORDERED', 'po_number' => $po, 'ordered_by_name' => $actor, 'ordered_at' => date('c'), 'expected_at' => $exp]);
        // BOUGHT_TSH is what Purchase Records and the reports already read the price from.
        $args = [$x['supplier_id'], $po, 'BOUGHT_TSH: ' . $x['landed_tzs'], $exp, $actor, $r['id']];
        if ($r['source'] === 'job-card') $pdo->prepare("UPDATE breakdown_spare_requests SET status='ORDERED',procurement_supplier_id=?,procurement_supplier_reference=?,procurement_note=?,procurement_ordered_at=NOW(),procurement_expected_at=?,procurement_ordered_by_name=?,updated_at=NOW() WHERE id=?")->execute($args);
        if ($r['source'] === 'inventory') $pdo->prepare("UPDATE spare_part_requests SET procurement_order_status='ORDERED',procurement_supplier_id=?,procurement_supplier_reference=?,procurement_note=?,procurement_ordered_at=NOW(),procurement_expected_at=?,procurement_ordered_by_name=? WHERE id=?")->execute($args);
        pf_case($pdo, $r, 'PROCUREMENT', 'Procurement', 'Spare ordered (' . $po . '); expected ' . date('d/m/Y', strtotime($exp)) . '.', 'Spare ordered', $user, $actor);
        pf_event($pdo, $r, 'ORDERED', $po . ' to ' . $x['supplier'] . ', expected ' . date('d/m/Y', strtotime($exp)), $user, $actor);
        $tell[] = [['store_keeper', 'workshop_manager'], 'ORDERED ' . $po, pf_what($r) . "\nSupplier: " . $x['supplier'] . "\nExpected: " . date('d/m/Y', strtotime($exp)) . "\nStore Keeper receives it when it arrives."];
        $tell[] = [['finance_accounts'], 'SUPPLIER PAYMENT - ' . $po, pf_what($r) . "\nSupplier: " . $x['supplier'] . "\nPayment terms: " . ($x['pay_terms'] ?: 'not written') . "\nNext: record each payment on the purchase, with the slip."];
    } elseif ($action === 'ship') {
        $must(['ORDERED'], 'Only an ordered purchase can be marked in transit.');
        $exp = $date('expectedAt') ?: substr((string)$r['expected_at'], 0, 10); $ref = $text('trackingRef', 120);
        $by = strtoupper(trim((string)($b['transport'] ?? ''))); if ($by !== '' && !in_array($by, ['SEA', 'AIR', 'COURIER', 'ROAD'], true)) json_error('Choose how the goods travel.', 422);
        $import = $r['quote'] && $r['quote']['is_import'];
        pf_set($pdo, $r, ['stage' => 'IN_TRANSIT', 'shipped_at' => date('c'), 'tracking_ref' => $ref ?: null, 'expected_at' => $exp ?: null, 'transport' => $by ?: null, 'ship_step' => $import ? 'SHIPPED' : null, 'ship_step_at' => $import ? date('c') : null]);
        pf_event($pdo, $r, 'IN_TRANSIT', trim(($by !== '' ? ucfirst(strtolower($by)) . '. ' : '') . ($exp ? 'Expected ' . date('d/m/Y', strtotime($exp)) : '') . ($ref !== '' ? ' - tracking ' . $ref : '')), $user, $actor);
        $tell[] = [['store_keeper', 'workshop_manager'], 'ON THE WAY', pf_what($r) . ($exp ? "\nExpected: " . date('d/m/Y', strtotime($exp)) : '') . ($ref !== '' ? "\nTracking: " . $ref : '')];
    } elseif ($action === 'progress') {
        $must(['IN_TRANSIT'], 'Mark the goods in transit first.');
        $to = (string)($b['step'] ?? ''); $order = array_keys(PF_SHIP);
        if (!isset(PF_SHIP[$to]) || !$r['ship_step']) json_error('This step is only for imported goods.', 422);
        if (array_search($to, $order, true) <= array_search($r['ship_step'], $order, true)) json_error('The goods are already at that step or past it.', 409);
        $exp = $date('expectedAt') ?: substr((string)$r['expected_at'], 0, 10);
        pf_set($pdo, $r, ['ship_step' => $to, 'ship_step_at' => date('c'), 'expected_at' => $exp ?: null]);
        pf_event($pdo, $r, 'PROGRESS', PF_SHIP[$to] . ($exp ? ', expected ' . date('d/m/Y', strtotime($exp)) : ''), $user, $actor);
        $tell[] = [['store_keeper', 'workshop_manager'], strtoupper(PF_SHIP[$to]), pf_what($r) . ($exp ? "\nExpected: " . date('d/m/Y', strtotime($exp)) : '')];
    } elseif ($action === 'costs') {
        $must(['ORDERED', 'IN_TRANSIT'], 'Import costs can be corrected after the order and before the Store receives the goods.');
        $x = $r['quote']; if (!$x || !$x['is_import']) json_error('This is not an import purchase.', 409);
        $c = $costs(); $total = $landed($c, $x['amount_tzs'], $x['rate']);
        $pdo->prepare('UPDATE procurement_quotes SET freight=?,insurance=?,duty_tzs=?,vat_tzs=?,clearing_tzs=?,landed_tzs=? WHERE id=?')->execute([...array_values($c), $total, $x['id']]);
        foreach (['job-card' => 'breakdown_spare_requests', 'inventory' => 'spare_part_requests'] as $src => $table) if ($r['source'] === $src) $pdo->prepare("UPDATE $table SET procurement_note=? WHERE id=?")->execute(['BOUGHT_TSH: ' . $total, $r['id']]);
        pf_event($pdo, $r, 'COSTS', 'Cost to Store TZS ' . number_format($x['landed_tzs'], 0) . ' changed to TZS ' . number_format($total, 0), $user, $actor);
        $tell[] = [['finance_accounts'], 'IMPORT COSTS CHANGED', pf_what($r) . "\nProcurement entered the real import costs. Open the purchase to see them."];
    } elseif ($action === 'payment') {
        $must(['ORDERED', 'IN_TRANSIT', 'RECEIVED'], 'A payment is recorded after the Purchase Order is issued.');
        $x = $r['quote']; if (!$x || !$r['po_number']) json_error('This purchase was not ordered through a Purchase Order.', 409);
        $amount = $money('amount'); $left = round($x['amount'] - $r['paid'], 2); $on = $date('paidOn'); $kind = strtoupper((string)($b['kind'] ?? ''));
        if (!in_array($kind, ['DEPOSIT', 'BALANCE', 'FULL', 'PART'], true)) json_error('Choose what the payment is for.', 422);
        if ($amount <= 0) json_error('Enter the amount paid.', 422);
        if ($amount > $left) json_error('Only ' . $x['currency'] . ' ' . number_format($left, 2) . ' is still owed to the supplier.', 422);
        if (!$on || $on > date('Y-m-d')) json_error('Enter the date it was paid. It cannot be in the future.', 422);
        $file = trim((string)($b['file'] ?? '')) !== '' ? validate_receipt_upload((string)$b['file'], (string)($b['fileName'] ?? 'slip')) : [null, null, null];
        $pdo->prepare('INSERT INTO procurement_payments(id,source,source_id,kind,amount,currency,paid_on,reference,file_data,file_mime,file_name,created_by_name) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
            ->execute([uuid(), $r['source'], $r['id'], $kind, $amount, $x['currency'], $on, $text('reference', 120) ?: null, $file[0], $file[1], $file[2], $actor]);
        pf_event($pdo, $r, 'PAYMENT', ucfirst(strtolower($kind)) . ' ' . $x['currency'] . ' ' . number_format($amount, 2) . ' to ' . $x['supplier'] . '. Still owed: ' . number_format($left - $amount, 2), $user, $actor);
        $tell[] = [['procurement'], 'SUPPLIER PAID', pf_what($r) . "\nSupplier: " . $x['supplier'] . "\nNext: send the payment slip to the supplier and ask for progress."];
    } elseif ($action === 'payment-remove') {
        $note = $text('note', 300); if ($note === '') json_error('Write why the payment is removed.', 422);
        $q = $pdo->prepare('UPDATE procurement_payments SET removed_at=NOW() WHERE id=? AND source=? AND source_id=? AND removed_at IS NULL RETURNING currency,amount'); $q->execute([(string)($b['paymentId'] ?? ''), $r['source'], $r['id']]); $x = $q->fetch();
        if (!$x) json_error('Payment not found.', 404);
        pf_event($pdo, $r, 'PAYMENT_REMOVED', $x['currency'] . ' ' . number_format((float)$x['amount'], 2) . ' - ' . $note, $user, $actor);
    } elseif ($action === 'chat') {
        $q = $pdo->prepare('SELECT name FROM suppliers WHERE id=? AND deleted_at IS NULL'); $q->execute([(string)($b['supplierId'] ?? '')]); $supplier = $q->fetchColumn();
        if (!$supplier) json_error('Choose the supplier you talked to.', 422);
        $ch = (string)($b['channel'] ?? ''); $dir = (string)($b['direction'] ?? ''); $kind = (string)($b['kind'] ?? 'CHAT');
        if (!isset(PF_CHANNEL[$ch], PF_KIND[$kind]) || !in_array($dir, ['IN', 'OUT'], true)) json_error('Choose where the message came from.', 422);
        $msg = $text('message', 20000); $on = $date('saidOn') ?: date('Y-m-d'); if ($on > date('Y-m-d')) json_error('The message date cannot be in the future.', 422);
        $files = is_array($b['files'] ?? null) ? array_values($b['files']) : [];
        if ($msg === '' && !$files) json_error('Paste the message or attach a file.', 422);
        if (count($files) > 4) json_error('Attach up to 4 files at a time.', 422);
        $ins = $pdo->prepare('INSERT INTO procurement_chat(id,source,source_id,supplier_id,channel,direction,kind,message,said_on,file_data,file_mime,file_name,created_by_name,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,clock_timestamp())');
        foreach ($files ?: [null] as $i => $f) {
            $file = $f ? pf_file((string)($f['file'] ?? ''), (string)($f['fileName'] ?? '')) : [null, null, null];
            $ins->execute([uuid(), $r['source'], $r['id'], (string)$b['supplierId'], $ch, $dir, $kind, $i === 0 ? ($msg ?: null) : null, $on, $file[0], $file[1], $file[2], $actor]);
        }
        pf_event($pdo, $r, $dir === 'IN' ? 'CHAT_IN' : 'CHAT_OUT', $supplier . ' on ' . PF_CHANNEL[$ch] . ($kind !== 'CHAT' ? ': ' . PF_KIND[$kind] : '') . ($files ? ' (' . count($files) . ' file' . (count($files) > 1 ? 's' : '') . ')' : ''), $user, $actor);
    } elseif ($action === 'chat-remove') {
        $must(['SOURCING'], 'The supplier chat is proof of this purchase. It cannot be removed after it was submitted to Finance.');
        $q = $pdo->prepare('UPDATE procurement_chat SET removed_at=NOW() WHERE id=? AND source=? AND source_id=? AND removed_at IS NULL'); $q->execute([(string)($b['chatId'] ?? ''), $r['source'], $r['id']]);
        if (!$q->rowCount()) json_error('Message not found.', 404);
        pf_event($pdo, $r, 'CHAT_REMOVED', '', $user, $actor);
    } else { // receive
        $must(['ORDERED', 'IN_TRANSIT'], $stage === 'RECEIVED' ? 'These goods were already received.' : 'There is no order to receive yet.');
        $left = round($r['quantity'] - $r['received_qty'], 2); $qty = round((float)($b['quantity'] ?? 0), 2); $note = $text('note', 500);
        if ($qty <= 0) json_error('Enter the quantity received.', 422);
        if ($qty > $left) json_error('Only ' . pf_qty($left) . ' ' . $r['unit'] . ' are still expected.', 422);
        if ($r['source'] === 'inventory' && floor($qty) !== $qty) json_error('Inventory is counted in whole pieces.', 422);
        $done = $qty >= $left; $total = $r['received_qty'] + $qty; $unit = $r['quote'] ? round($r['quote']['landed_tzs'] / max(0.01, $r['quantity']), 2) : 0.0;
        pf_set($pdo, $r, ['received_qty' => $total] + ($done ? ['stage' => 'RECEIVED', 'received_by_name' => $actor, 'received_at' => date('c')] : []));
        if ($r['source'] === 'inventory') {
            if ($r['spare_part_id']) {
                $q = $pdo->prepare('UPDATE spare_parts SET stock_qty=stock_qty+?,purchase_price=CASE WHEN ?::numeric>0 THEN ?::numeric ELSE purchase_price END WHERE id=? RETURNING name,part_number,stock_qty');
                $q->execute([(int)$qty, $unit, $unit, $r['spare_part_id']]); $sp = $q->fetch();
                if ($sp) log_activity($user, 'spare-part-edited', 'sparePart', $r['spare_part_id'], ['name' => $sp['name'], 'partNumber' => $sp['part_number'], 'stockBefore' => (int)$sp['stock_qty'] - (int)$qty, 'stockAfter' => (int)$sp['stock_qty'], 'stockDelta' => (int)$qty, 'reason' => 'Received ' . $r['po_number']]);
            }
            if ($done) $pdo->prepare("UPDATE spare_part_requests SET status='ADDED',resolved_at=NOW() WHERE id=?")->execute([$r['id']]);
        } elseif ($done && $r['source'] === 'job-card') {
            $pdo->prepare("UPDATE breakdown_spare_requests SET status='PARTS_READY',fulfilled_by_name=?,fulfilled_at=NOW(),updated_at=NOW() WHERE id=?")->execute([$actor, $r['id']]);
            // The repair continues only when no other spare of the same Job Card is still missing.
            $q = $pdo->prepare("SELECT COUNT(*) FROM breakdown_spare_requests WHERE case_id=? AND id<>? AND status NOT IN ('PARTS_READY','STORE_AVAILABLE','REJECTED')"); $q->execute([$r['case_id'], $r['id']]); $wait = (int)$q->fetchColumn();
            if ($wait === 0) {
                if ($r['job_card_id']) $pdo->prepare("UPDATE digital_job_cards SET status='IN_PROGRESS',updated_at=NOW() WHERE id=? AND status='WAITING_FOR_PARTS'")->execute([$r['job_card_id']]);
                pf_case($pdo, $r, 'REPAIR', 'Technician', null, 'Parts ready - Technician can continue repair', $user, $actor);
            } else pf_case($pdo, $r, 'PROCUREMENT', 'Procurement', 'Waiting for ' . $wait . ' more spare(s).', 'Spare received by Store', $user, $actor);
        } elseif ($done) { // machine request: the Store can now issue it
            $x = $r['quote'];
            $pdo->prepare("UPDATE machine_requisition_items SET procurement_status='PURCHASED',supplier=?,purchase_qty=?,purchase_total=?,unit_cost=?,purchased_by=?,purchased_at=NOW() WHERE id=?")
                ->execute([$x['supplier'], $r['quantity'], $x['landed_tzs'], $unit, $actor, $r['id']]);
            $pdo->prepare("INSERT INTO machine_requisition_events(id,requisition_id,item_id,action,note,actor_name,actor_role,created_at) VALUES(?,?,?,'PURCHASED',?,?,?,NOW())")
                ->execute([uuid(), $r['case_id'], $r['id'], $r['item'] . ': bought ' . pf_qty($r['quantity']) . ' ' . $r['unit'] . ' for TZS ' . number_format($x['landed_tzs'], 0) . ' (TZS ' . number_format($unit, 2) . ' per ' . $r['unit'] . ') from ' . $x['supplier'], $actor, strtolower((string)($user['roleName'] ?? ''))]);
            $q = $pdo->prepare("SELECT COUNT(*) FROM machine_requisition_items WHERE requisition_id=? AND selected=1 AND (hod_decision IS NULL OR (hod_decision='PROCUREMENT' AND COALESCE(procurement_status,'')<>'PURCHASED'))"); $q->execute([$r['case_id']]);
            if (!(int)$q->fetchColumn()) $pdo->prepare("UPDATE machine_requisitions SET status='APPROVED',updated_at=NOW() WHERE id=? AND status='PROCUREMENT'")->execute([$r['case_id']]);
        }
        $txt = 'Received ' . pf_qty($qty) . ' of ' . pf_qty($r['quantity']) . ' ' . $r['unit'];
        pf_event($pdo, $r, $done ? 'RECEIVED' : 'PART_RECEIVED', $txt . ($note !== '' ? ' - ' . $note : ''), $user, $actor);
        $msg = pf_what($r) . "\n" . $txt . ' by ' . $actor . ($note !== '' ? "\nNote: " . $note : '');
        $tell[] = [['procurement', 'finance_accounts'], $done ? 'GOODS RECEIVED' : 'PART DELIVERY RECEIVED', $msg . ($done ? "\nFinance: the supplier invoice for " . ($r['po_number'] ?: 'this order') . ' can be settled.' : '')];
        if ($done) $tell[] = [$r['source'] === 'inventory' ? ['workshop_manager'] : ['workshop_manager', 'technician'], $r['source'] === 'machine' ? 'ARRIVED - STORE WILL ISSUE' : 'PARTS READY', $msg];
    }
    log_activity($user, 'purchase-' . $action, 'procurementFlow', $r['id'], ['source' => $r['source'], 'item' => pf_label($r)]);
    $pdo->commit();
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log('procurement_flow ' . $action . ': ' . $e->getMessage());
    json_error('The step could not be saved. Refresh and try again.', 500);
}
if ($action === 'receive' && ($done ?? false) && !empty($r['procurement_request_id'])) {
    try { sync_customer_procurement_from_belm((string)$r['procurement_request_id'], $actor); } catch (Throwable $e) { error_log('procurement_flow sync: ' . $e->getMessage()); }
}
foreach ($tell as [$roles, $subject, $message]) pf_tell($r, $roles, $subject, $message, $user, $actor);
json_out(['ok' => true, 'item' => pf_one($pdo, $r['source'], $r['id'])]);
