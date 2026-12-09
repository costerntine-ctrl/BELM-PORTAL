<?php
// V982 - Operator Daily Check: a SHORT checklist of the basic things an Operator can check himself.
// (The long machine-type template stays for the Technician.) Works for a customer Operator login
// (machine / PIN token) and for a customer-assistant account with the Operator role.
//
//   GET  ?machineId=            -> machine, the customer's machines, the 10 items, last check today
//   POST { machineId, hourMeter, comment, items:[{key,status:OK|ATTENTION|STOP,note}] }
//
// A result that is not all OK is saved as an Operator report (so it shows in Maintenance alerts, the
// Operator reports and the breakdown workflow) and the workshop is told, exactly like the old quick check-up.
require_once __DIR__ . '/../config/helpers.php';

const OBC_ITEMS = [
    ['key' => 'engine_oil',      'label' => 'Engine oil level',            'hint' => 'Dipstick between MIN and MAX',            'icon' => '🛢️'],
    ['key' => 'coolant',         'label' => 'Coolant level',               'hint' => 'Reservoir between MIN and MAX',           'icon' => '🌡️'],
    ['key' => 'hydraulic_oil',   'label' => 'Hydraulic oil level',         'hint' => 'Sight glass or dipstick',                 'icon' => '💧'],
    ['key' => 'fuel',            'label' => 'Fuel level',                  'hint' => 'Enough for the whole shift',              'icon' => '⛽'],
    ['key' => 'leaks',           'label' => 'Leaks under / around machine', 'hint' => 'Oil, fuel, water or hydraulic leaks',    'icon' => '🔍'],
    ['key' => 'tyres',           'label' => 'Tyres / tracks & wheel nuts', 'hint' => 'Cuts, wear, pressure, loose nuts',         'icon' => '⚙️'],
    ['key' => 'brakes_steering', 'label' => 'Brakes & steering',           'hint' => 'Test before you start working',           'icon' => '🛑'],
    ['key' => 'lights_horn',     'label' => 'Lights, horn & reverse alarm', 'hint' => 'All working',                             'icon' => '💡'],
    ['key' => 'safety_gear',     'label' => 'Seat belt, mirrors & fire extinguisher', 'hint' => 'Present and in good condition', 'icon' => '🦺'],
    ['key' => 'warnings',        'label' => 'Dashboard warning lights / fault codes', 'hint' => 'None showing when engine runs', 'icon' => '⚠️'],
];
const OBC_STATUS = ['OK', 'ATTENTION', 'STOP'];

$p = current_token_payload();
if (!$p) json_error('Not authenticated', 401);
$method = $_SERVER['REQUEST_METHOD'];
$pdo = db();

// ---- who is checking
$cid = ''; $actorName = 'Operator'; $operatorId = null; $defaultMachine = '';
if (($p['type'] ?? '') === 'operator') {
    $q = $pdo->prepare('SELECT o.id,o.name,o.customer_id,o.machine_id FROM machine_operators o JOIN machines m ON m.id=o.machine_id JOIN customers c ON c.id=o.customer_id
                        WHERE o.id=? AND m.id=? AND m.deleted_at IS NULL AND c.deleted_at IS NULL AND c.is_active=1');
    $q->execute([(string)($p['id'] ?? ''), (string)($p['machineId'] ?? '')]);
    $op = $q->fetch();
    if (!$op) json_error('This Operator session is no longer active.', 401);
    $cid = (string)$op['customer_id']; $actorName = (string)($op['name'] ?: 'Operator'); $operatorId = (string)$op['id']; $defaultMachine = (string)$op['machine_id'];
} else {
    $u = require_customer_auth();
    if (strtolower((string)($u['customerRole'] ?? '')) !== 'operator') json_error('The short Operator check is for the Machine Operator role.', 403);
    if (is_array($u['permissions'] ?? null) && !in_array('check-up', $u['permissions'], true)) json_error('Your role does not include Check Up.', 403);
    $cid = (string)$u['id']; $actorName = (string)($u['actorName'] ?? $u['name'] ?? 'Operator');
}
require_customer_department($cid, 'operator', 'Machine Operator Department');
$cf = $pdo->prepare('SELECT coordinator_features FROM customers WHERE id=? AND deleted_at IS NULL LIMIT 1'); $cf->execute([$cid]);
$feat = json_decode((string)($cf->fetchColumn() ?: '{}'), true) ?: [];
if (strtolower((string)($feat['machineCardButtons']['operator']['checkup'] ?? 'enabled')) !== 'enabled') json_error('This Operator action is not enabled by Coordinator.', 403);

// ---- machines of this customer (the Operator may check any of them)
$ms = $pdo->prepare('SELECT id,brand,model,machine_type,fleet_number FROM machines WHERE customer_id=? AND deleted_at IS NULL ORDER BY fleet_number,brand,model');
$ms->execute([$cid]);
$machines = []; $byId = [];
foreach ($ms->fetchAll() as $m) {
    $row = ['id' => (string)$m['id'], 'label' => trim(trim((string)$m['brand']) . ' ' . trim((string)$m['model'])) ?: (string)$m['machine_type'], 'fleetNumber' => (string)($m['fleet_number'] ?? '')];
    $machines[] = $row; $byId[$row['id']] = $row;
}
if (!$machines) json_error('No machine is registered for this company yet.', 404);
$b = $method === 'POST' ? body() : [];
$machineId = trim((string)($method === 'POST' ? ($b['machineId'] ?? '') : ($_GET['machineId'] ?? '')));
if ($machineId === '' || !isset($byId[$machineId])) $machineId = ($defaultMachine !== '' && isset($byId[$defaultMachine])) ? $defaultMachine : $machines[0]['id'];

// ---- read
if ($method === 'GET') {
    $cn = $pdo->prepare('SELECT name FROM customers WHERE id=?'); $cn->execute([$cid]);
    $last = $pdo->prepare("SELECT status,operator_name,created_at,message FROM operator_reports WHERE machine_id=? AND customer_id=? AND message LIKE 'OPERATOR CHECK UP%' AND created_at::date=CURRENT_DATE ORDER BY created_at DESC LIMIT 1");
    $last->execute([$machineId, $cid]); $l = $last->fetch();
    $hm = $pdo->prepare('SELECT hour_meter_reading FROM checklist_reports WHERE machine_id=? ORDER BY created_at DESC LIMIT 1'); $hm->execute([$machineId]); $h = $hm->fetchColumn();
    json_out(['machine' => $byId[$machineId], 'customer' => (string)$cn->fetchColumn(), 'operator' => $actorName, 'machines' => $machines, 'items' => OBC_ITEMS,
              'lastHourMeter' => $h !== false && $h !== null ? (float)$h : null,
              'today' => $l ? ['status' => $l['status'] === 'OPEN' ? (stripos((string)$l['message'], 'DO NOT OPERATE') !== false ? 'RED' : 'YELLOW') : 'GREEN', 'by' => $l['operator_name'], 'at' => $l['created_at']] : null]);
}
if ($method !== 'POST') json_error('Method not allowed', 405);

// ---- submit
$labels = []; foreach (OBC_ITEMS as $it) $labels[$it['key']] = $it['label'];
$answers = [];
foreach ((array)($b['items'] ?? []) as $a) {
    $k = (string)($a['key'] ?? ''); $st = strtoupper(trim((string)($a['status'] ?? '')));
    if (!isset($labels[$k])) json_error('Unknown check item.', 422);
    if (!in_array($st, OBC_STATUS, true)) json_error($labels[$k] . ': choose OK, Attention or Stop.', 422);
    $answers[$k] = ['status' => $st, 'note' => mb_substr(trim((string)($a['note'] ?? '')), 0, 200)];
}
foreach ($labels as $k => $lb) if (!isset($answers[$k])) json_error('Answer every item - missing: ' . $lb . '.', 422);
$hours = trim((string)($b['hourMeter'] ?? ''));
if ($hours !== '' && (!is_numeric($hours) || (float)$hours < 0 || (float)$hours > 9999999)) json_error('Machine hours are not valid.', 422);
$comment = mb_substr(trim((string)($b['comment'] ?? '')), 0, 500);

$stops = 0; $attn = 0; $lines = ['OPERATOR CHECK UP'];
if ($hours !== '') $lines[] = 'Machine hours: ' . rtrim(rtrim(number_format((float)$hours, 1, '.', ''), '0'), '.');
foreach ($labels as $k => $lb) {
    $a = $answers[$k];
    if ($a['status'] === 'STOP') $stops++; elseif ($a['status'] === 'ATTENTION') $attn++;
    $lines[] = $lb . ': ' . ($a['status'] === 'STOP' ? 'STOP' : ($a['status'] === 'ATTENTION' ? 'ATTENTION' : 'OK')) . ($a['note'] !== '' && $a['status'] !== 'OK' ? ' - ' . $a['note'] : '');
}
if ($stops > 0) $lines[] = 'DO NOT OPERATE';
if ($comment !== '') $lines[] = 'Operator comment: ' . $comment;
$message = implode("\n", $lines);
$abnormal = ($stops + $attn) > 0;
$overall = $stops > 0 ? 'RED' : ($attn > 0 ? 'YELLOW' : 'GREEN');

$reportId = uuid();
$pdo->prepare("INSERT INTO operator_reports (id,machine_id,customer_id,operator_id,operator_name,operator_contact,message,status,notify_belm,report_type,created_at) VALUES (?,?,?,?,?,?,?,?,?,'PROBLEM',NOW())")
    ->execute([$reportId, $machineId, $cid, $operatorId, $actorName, null, $message, $abnormal ? 'OPEN' : 'CHECKED', $abnormal ? 1 : 0]);

$whatsapp = null;
if ($abnormal) {
    try { belm_ensure_breakdown_case_from_operator_report($reportId, $actorName); } catch (Throwable $e) { error_log('operator check case: ' . $e->getMessage()); }
    try {
        $mc = $pdo->prepare('SELECT c.name AS customer_name,m.brand,m.model,m.machine_type,m.serial_number,m.reg_number FROM machines m JOIN customers c ON c.id=m.customer_id WHERE m.id=? AND c.id=?');
        $mc->execute([$machineId, $cid]); $x = $mc->fetch() ?: [];
        $ml = $byId[$machineId]['label'];
        $subject = ($stops > 0 ? 'OPERATOR CHECK UP - DO NOT OPERATE - ' : 'OPERATOR CHECK UP ALERT - ') . $ml;
        $bodyText = ($stops > 0 ? "OPERATOR CHECK UP: MACHINE MUST NOT BE OPERATED\n\n" : "OPERATOR CHECK UP REQUIRES ATTENTION\n\n")
            . 'Customer: ' . ($x['customer_name'] ?? 'Customer') . "\nOperator: $actorName\nMachine: $ml\nSerial / Reg: " . (($x['serial_number'] ?? '') ?: (($x['reg_number'] ?? '') ?: 'Not recorded')) . "\n\n" . $message;
        $whatsapp = belm_send_operator_message_whatsapp_group($cid, $subject, $bodyText);
        try { customer_send_team_alert($cid, ['operator-reports', 'report-problem'], $subject, $bodyText, true); } catch (Throwable $ignored) {}
    } catch (Throwable $e) { $whatsapp = ['sent' => 0, 'failed' => 0, 'pending' => 0, 'skipped' => 0, 'recipients' => []]; }
}
json_out(['ok' => true, 'id' => $reportId, 'overall' => $overall, 'stop' => $stops, 'attention' => $attn, 'message' => $message, 'whatsappDelivery' => $whatsapp], 201);
