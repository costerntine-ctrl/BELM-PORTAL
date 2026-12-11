<?php
// V967: Workshop Schedule planning board for BELM workshop roles.
// One card per machine that has a reported fault (operator report, checklist warning, malfunction report)
// or an approaching/overdue service, so the Workshop Manager can plan the work and assign a Technician early.
require_once __DIR__.'/../config/helpers.php';
require_once __DIR__.'/checklist_reports_helpers.php';
if ($_SERVER['REQUEST_METHOD'] !== 'GET') json_error('Method not allowed', 405);
$u = require_auth();
$role = strtolower(trim((string)$u['roleName']));
if (!empty($u['isCustomerManaged']) || !in_array($role, ['super admin', 'general manager', 'workshop manager', 'engineer'], true)) {
    json_error('Workshop Schedule is available to BELM workshop management only.', 403);
}
const WS_PLANNING_WINDOW_HOURS = 100; // show services coming up inside this many hours so they can be planned early

$machines = db()->query(
    "SELECT m.id, m.customer_id, m.brand, m.model, m.fleet_number, m.serial_number, m.location AS machine_location, c.address AS customer_address, c.name AS customer
     FROM machines m JOIN customers c ON c.id = m.customer_id
     WHERE m.deleted_at IS NULL AND c.deleted_at IS NULL AND c.is_active = 1 AND COALESCE(c.is_machinery_admin,0) = 0
     ORDER BY c.name, m.fleet_number, m.brand"
)->fetchAll();

$cards = [];
foreach ($machines as $m) {
    $id = (string)$m['id']; $cid = (string)$m['customer_id'];
    if (!belm_customer_privacy_allows($cid, 'maintenanceRecords', $id)) continue;
    $items = []; $critical = false; $warning = false;

    $s = db()->prepare("SELECT id, message, created_at FROM operator_reports WHERE machine_id=? AND customer_id=? AND report_type='PROBLEM' AND status='OPEN' AND notify_belm=1 ORDER BY created_at DESC LIMIT 5");
    $s->execute([$id, $cid]);
    foreach ($s->fetchAll() as $r) {
        $isCritical = (bool)preg_match('/DO NOT OPERATE|CRITICAL/i', (string)$r['message']);
        $items[] = ['kind' => 'operator', 'title' => $isCritical ? 'Operator report - DO NOT OPERATE' : 'Operator fault report', 'detail' => (string)$r['message'], 'at' => $r['created_at'], 'severity' => $isCritical ? 'critical' : 'warning'];
        $isCritical ? $critical = true : $warning = true;
    }
    $s = db()->prepare("SELECT id, description, created_at FROM machine_malfunction_reports WHERE machine_id=? AND customer_id=? AND status IN ('OPEN','JOB_CARD_CREATED') ORDER BY created_at DESC LIMIT 5");
    $s->execute([$id, $cid]);
    foreach ($s->fetchAll() as $r) {
        $isCritical = stripos((string)$r['description'], 'DO NOT OPERATE') !== false;
        $items[] = ['kind' => 'fault', 'title' => $isCritical ? 'Breakdown - DO NOT OPERATE' : 'Reported machine fault', 'detail' => (string)$r['description'], 'at' => $r['created_at'], 'severity' => $isCritical ? 'critical' : 'warning'];
        $isCritical ? $critical = true : $warning = true;
    }
    $s = db()->prepare('SELECT id, overall_status, filled_by, created_at FROM checklist_reports WHERE machine_id=? ORDER BY created_at DESC LIMIT 1');
    $s->execute([$id]);
    $ck = $s->fetch();
    if ($ck && in_array($ck['overall_status'], ['RED', 'YELLOW'], true)) {
        $red = $ck['overall_status'] === 'RED';
        $items[] = ['kind' => 'checklist', 'title' => $red ? 'Checklist - DO NOT OPERATE' : 'Checklist warning', 'detail' => 'Latest checklist by ' . (string)$ck['filled_by'] . ' reported ' . ($red ? 'a critical' : 'an attention') . ' item.', 'at' => $ck['created_at'], 'severity' => $red ? 'critical' : 'warning'];
        $red ? $critical = true : $warning = true;
    }
    $service = null;
    try { $service = compute_service_status_helper($id); } catch (Throwable $e) { $service = null; }
    if ($service && ((float)$service['hoursRemaining'] <= WS_PLANNING_WINDOW_HOURS) && (float)$service['totalHours'] > 0) {
        $rem = (float)$service['hoursRemaining'];
        $sev = $rem <= 0 ? 'critical' : ($rem <= 60 ? 'warning' : 'planned');
        $items[] = ['kind' => 'service', 'title' => $rem < 0 ? 'Service overdue' : ($rem == 0 ? 'Service due now' : 'Service coming up'), 'detail' => (string)$service['serviceType'] . ' at ' . (int)$service['dueHour'] . ' h - ' . ($rem < 0 ? abs($rem) . ' h overdue' : $rem . ' h remaining'), 'at' => null, 'severity' => $sev];
        if ($sev === 'critical') $critical = true; elseif ($sev === 'warning') $warning = true;
    }
    if (!$items) continue;

    $s = db()->prepare("SELECT id, job_card_no, status, technician_name, technician_id FROM digital_job_cards WHERE machine_id=? AND status NOT IN ('COMPLETED','CANCELLED') ORDER BY created_at DESC LIMIT 1");
    $s->execute([$id]);
    $jc = $s->fetch();
    // V1027: a machine with no problem must not appear: only service-coming-up (not yet due) and no open job card = hidden.
    $hasProblem = false;
    foreach ($items as $it) { if (($it['kind'] ?? '') !== 'service') { $hasProblem = true; break; } }
    if (!$hasProblem && $service && (float)$service['hoursRemaining'] <= 0) $hasProblem = true;
    if (!$hasProblem && !$jc) continue;
    $job = $jc ? ['id' => $jc['id'], 'jobCardNo' => $jc['job_card_no'], 'status' => $jc['status'], 'technicianName' => trim((string)($jc['technician_name'] ?? '')) ?: null, 'hasTechnician' => trim((string)($jc['technician_name'] ?? '')) !== '' || trim((string)($jc['technician_id'] ?? '')) !== ''] : null;

    $cards[] = [
        'machineId' => $id, 'customerId' => $cid, 'customer' => $m['customer'],
        'machine' => trim(trim((string)$m['brand'] . ' ' . (string)$m['model'])), 'fleetNumber' => $m['fleet_number'], 'serialNumber' => $m['serial_number'], 'location' => trim((string)($m['machine_location'] ?: ($m['customer_address'] ?? ''))),
        'urgency' => $critical ? 'critical' : ($warning ? 'warning' : 'planned'),
        'items' => $items,
        'service' => $service ? ['serviceType' => $service['serviceType'], 'dueHour' => (int)$service['dueHour'], 'currentHours' => (float)$service['totalHours'], 'hoursRemaining' => (float)$service['hoursRemaining'], 'percent' => (int)$service['pct']] : null,
        'job' => $job,
        'needsTechnician' => !$job || !$job['hasTechnician'],
    ];
}
$rank = ['critical' => 0, 'warning' => 1, 'planned' => 2];
usort($cards, function ($a, $b) use ($rank) {
    if ($a['needsTechnician'] !== $b['needsTechnician']) return $a['needsTechnician'] ? -1 : 1;
    if ($rank[$a['urgency']] !== $rank[$b['urgency']]) return $rank[$a['urgency']] <=> $rank[$b['urgency']];
    return strcmp((string)$a['customer'] . $a['machine'], (string)$b['customer'] . $b['machine']);
});
json_out(['cards' => $cards, 'planningWindowHours' => WS_PLANNING_WINDOW_HOURS, 'generatedAt' => date('c')]);
