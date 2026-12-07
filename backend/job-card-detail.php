<?php
require_once __DIR__ . '/config/helpers.php';

$method = $_SERVER['REQUEST_METHOD'];
$payload = current_token_payload();
if (!$payload) json_error('Not authenticated', 401);

$id = trim((string)($_GET['id'] ?? ''));
$jobCardNo = trim((string)($_GET['jobCardNo'] ?? ''));
if ($id === '' && $jobCardNo === '') json_error('Job Card id or number is required.', 422);

function jc_detail_context(array $payload): array {
    if (($payload['type'] ?? '') === 'customer') {
        $customer = require_customer_auth();
        $isOwner = ($customer['actorType'] ?? '') === 'owner';
        $role = strtolower(trim((string)($customer['customerRole'] ?? ($isOwner ? 'owner' : ''))));
        return [
            'kind' => 'customer',
            'customerId' => (string)($customer['id'] ?? ''),
            'actorId' => (string)($customer['actorId'] ?? $customer['id'] ?? ''),
            'actorName' => (string)($customer['actorName'] ?? $customer['name'] ?? 'Customer User'),
            'role' => $role,
            'isOwner' => $isOwner,
            'isTechnician' => $role === 'technician',
        ];
    }

    $user = require_auth();
    $roleName = trim((string)($user['roleName'] ?? ''));
    $isTechnician = strcasecmp($roleName, 'Technician') === 0;
    if (!$isTechnician) require_any_page_access($user, ['job-cards','service-requests']);
    return [
        'kind' => 'belm',
        'customerId' => (string)($user['assignedCustomerId'] ?? ''),
        'actorId' => (string)($user['id'] ?? ''),
        'actorName' => (string)($user['name'] ?? 'BELM'),
        'role' => strtolower($roleName),
        'roleName' => $roleName,
        'isOwner' => false,
        'isTechnician' => $isTechnician,
    ];
}

function jc_detail_load(string $id, string $jobCardNo): array {
    $sql = "SELECT j.*,
                   bc.current_stage,bc.current_department,bc.status AS case_status,bc.blocker_reason,
                   bc.source_type,bc.source_id,bc.opened_at AS case_opened_at,
                   c.name AS customer_name,c.address AS customer_address,c.is_machinery_admin,
                   m.brand,m.model,m.machine_type,m.serial_number,m.fleet_number,m.reg_number
            FROM digital_job_cards j
            JOIN breakdown_cases bc ON bc.id=j.case_id
            JOIN customers c ON c.id=j.customer_id
            JOIN machines m ON m.id=j.machine_id
            WHERE c.deleted_at IS NULL AND m.deleted_at IS NULL AND ";
    if ($id !== '') {
        $stmt = db()->prepare($sql . 'j.id=? LIMIT 1');
        $stmt->execute([$id]);
    } else {
        $stmt = db()->prepare($sql . 'UPPER(j.job_card_no)=UPPER(?) LIMIT 1');
        $stmt->execute([$jobCardNo]);
    }
    $job = $stmt->fetch();
    if (!$job) json_error('Job Card not found.', 404);
    return $job;
}


/** One clean line per procedure - never repeats, built from the Job Card's own stage timestamps. */
function jc_process_status(array $j): string {
    $st = strtoupper((string)($j['status'] ?? ''));
    $ms = strtoupper((string)($j['maintenance_status'] ?? ''));
    if ($st === 'COMPLETED') return 'Maintenance completed';
    if ($st === 'CANCELLED') return 'Job Card cancelled';
    if ($st === 'PENDING_APPROVAL') return 'Maintenance completed - awaiting approval';
    if (trim((string)($j['test_result'] ?? '')) !== '') return 'Testing completed - ready to complete maintenance';
    if (trim((string)($j['work_done'] ?? '')) !== '' || $ms !== '') {
        if ($ms === 'GROUNDED') return 'Maintenance - Machine grounded';
        if ($ms === 'WAITING_SPARE') return 'Maintenance - Waiting spare';
        return trim((string)($j['work_done'] ?? '')) !== '' ? 'Test on progress' : 'Maintenance on progress';
    }
    if (trim((string)($j['diagnosis'] ?? '')) !== '') return 'Diagnosis / Inspection report saved';
    if (!empty($j['started_at'])) return 'Diagnosis / Inspection on progress';
    if (!empty($j['received_at'])) return 'Maintenance on process';
    if (trim((string)($j['technician_id'] ?? '')) !== '') return 'Assigned - waiting for Technician to receive';
    return 'Job Card generated';
}

function jc_dar_time($v): ?DateTimeImmutable {
    if ($v === null || trim((string)$v) === '') return null;
    try { return (new DateTimeImmutable((string)$v))->setTimezone(new DateTimeZone('Africa/Dar_es_Salaam')); }
    catch (Throwable $e) { return null; }
}
/** Display ID in the Job Card's own generation time, e.g. 10/11/2026-10PM-JC. */
function jc_display_id(array $j): string {
    $d = jc_dar_time($j['issued_at'] ?? null) ?: jc_dar_time($j['created_at'] ?? null);
    return $d ? $d->format('d/m/Y') . '-' . $d->format('gA') . '-JC' : (string)($j['job_card_no'] ?? '');
}
/** Earliest recorded event time matching an action (real time the step happened). */
function jc_event_time(array $events, callable $match, bool $last = false): ?string {
    $found = null;
    foreach ($events as $e) { if ($match(strtoupper((string)($e['action'] ?? '')))) { $found = (string)$e['created_at']; if (!$last) return $found; } }
    return $found;
}
function jc_milestones(array $j, array $events): array {
    $tech = trim((string)($j['technician_name'] ?? ''));
    $genAt = $j['issued_at'] ?: $j['created_at'];
    $m = [];
    $m[] = ['key' => 'generated', 'title' => 'Job Card generated', 'note' => jc_display_id($j), 'at' => $genAt];
    if (trim((string)($j['technician_id'] ?? '')) !== '') {
        $assignedAt = jc_event_time($events, fn($a) => str_contains($a, 'ASSIGN') && !str_contains($a, 'RECEIVED'), true) ?: $genAt;
        $m[] = ['key' => 'assigned', 'title' => 'Assigned to ' . ($tech ?: 'Technician'), 'note' => '', 'at' => $assignedAt];
    }
    if (!empty($j['received_at'])) {
        $recAt = jc_event_time($events, fn($a) => $a === 'JOB_CARD_RECEIVED') ?: $j['received_at'];
        $m[] = ['key' => 'received', 'title' => 'Job Card received - Maintenance on process', 'note' => '', 'at' => $recAt];
    }
    if (!empty($j['started_at'])) {
        $openAt = jc_event_time($events, fn($a) => str_contains($a, 'TECHNICIAN OPENED JOB CARD')) ?: $j['started_at'];
        $m[] = ['key' => 'diagnosis', 'title' => 'Diagnosis / Inspection on progress', 'note' => '', 'at' => $openAt];
    }
    if (!empty($j['diagnosis_at']) || trim((string)($j['diagnosis'] ?? '')) !== '') $m[] = ['key' => 'report', 'title' => 'Diagnosis / Inspection report saved', 'note' => '', 'at' => $j['diagnosis_at'] ?: $j['updated_at']];
    if (!empty($j['maintenance_at'])) {
        $ms = strtoupper((string)($j['maintenance_status'] ?? ''));
        $label = $ms === 'GROUNDED' ? 'Maintenance - Machine grounded' : ($ms === 'WAITING_SPARE' ? 'Maintenance - Waiting spare' : 'Maintenance on progress');
        $m[] = ['key' => 'maintenance', 'title' => $label, 'note' => '', 'at' => $j['maintenance_at']];
    }
    if (!empty($j['testing_at'])) $m[] = ['key' => 'testing', 'title' => 'Test on progress - result recorded', 'note' => '', 'at' => $j['testing_at']];
    if (in_array(strtoupper((string)($j['status'] ?? '')), ['PENDING_APPROVAL', 'COMPLETED'], true)) {
        $m[] = ['key' => 'completed', 'title' => 'Maintenance completed - Maintenance Report saved', 'note' => '', 'at' => $j['technician_submitted_at'] ?: ($j['completed_at'] ?: $j['updated_at'])];
    }
    // Keep the sequence consistent: a later step is never dated before the step before it
    // (older cards only have approximate stamps), then order by date.
    $prev = null;
    foreach ($m as $i => $row) {
        $t = $row['at'] ? strtotime((string)$row['at']) : false;
        if ($t === false) { if ($prev !== null) { $m[$i]['at'] = date('c', $prev); $t = $prev; } else { continue; } }
        if ($prev !== null && $t < $prev) { $m[$i]['at'] = date('c', $prev); $t = $prev; }
        $prev = $t;
    }
    foreach ($m as $i => $row) $m[$i]['_o'] = $i;
    usort($m, fn($a, $b) => (strtotime((string)$a['at']) ?: 0) <=> (strtotime((string)$b['at']) ?: 0) ?: $a['_o'] <=> $b['_o']);
    foreach ($m as $i => $row) unset($m[$i]['_o']);
    return $m;
}
function jc_detail_access(array $ctx, array $job): void {
    if ($ctx['kind'] === 'customer') {
        if ((string)$job['customer_id'] !== (string)$ctx['customerId']) json_error('Not allowed.', 403);
        if (!empty($ctx['isTechnician']) && (string)$job['technician_id'] !== (string)$ctx['actorId']) {
            json_error('This Job Card is not assigned to this Technician.', 403);
        }
        return;
    }
    if (!empty($ctx['isTechnician'])) {
        if ((string)$job['technician_id'] !== (string)$ctx['actorId']) {
            json_error('This Job Card is not assigned to this Technician.', 403);
        }
        return;
    }
    // Same boundary as job_card_workflow_v814.php and job-process-auto.php: BELM
    // staff only see Job Cards of customers BELM maintains, or official support
    // requests, never a customer's own internal maintenance team.
    $officialSupport = strtoupper((string)($job['source_type'] ?? '')) === 'SERVICE_REQUEST';
    if (!empty($job['is_machinery_admin']) && !$officialSupport) {
        json_error('This customer is using its own maintenance team.', 403);
    }
}

function jc_detail_can_cancel(array $ctx, array $job): bool {
    $status = strtoupper(trim((string)($job['status'] ?? '')));
    if (in_array($status, ['COMPLETED','CANCELLED'], true)) return false;
    if (!empty($ctx['isTechnician'])) return (string)$job['technician_id'] === (string)$ctx['actorId'];
    if ($ctx['kind'] === 'customer') return !empty($ctx['isOwner']) || in_array($ctx['role'], ['admin','workshop_manager'], true);
    return in_array(strtolower((string)($ctx['roleName'] ?? '')), ['super admin','workshop manager','engineer'], true);
}

$ctx = jc_detail_context($payload);
belm_heal_job_card_received($id !== '' ? $id : null);
$job = jc_detail_load($id, $jobCardNo);
jc_detail_access($ctx, $job);

if ($method === 'PUT') {
    $b = body();
    $action = strtolower(trim((string)($b['action'] ?? '')));
    if ($action !== 'cancel') json_error('Unsupported Job Card action.', 422);
    if (!jc_detail_can_cancel($ctx, $job)) json_error('You are not allowed to cancel this Job Card.', 403);
    $reason = trim((string)($b['reason'] ?? ''));
    if ($reason === '') json_error('Cancellation reason is required.', 422);

    $pdo = db();
    $pdo->beginTransaction();
    try {
        $pdo->prepare("UPDATE digital_job_cards SET status='CANCELLED',updated_at=NOW() WHERE id=?")
            ->execute([(string)$job['id']]);
        $pdo->prepare(
            'INSERT INTO breakdown_case_events
             (id,case_id,stage,department,action,note,actor_type,actor_id,actor_name,created_at)
             VALUES (?,?,?,?,?,?,?,?,?,NOW())'
        )->execute([
            uuid(), (string)$job['case_id'], (string)($job['current_stage'] ?: 'WORKSHOP_REVIEW'), 'Workshop',
            'JOB_CARD_CANCELLED', $reason, $ctx['kind'], $ctx['actorId'] ?: null, $ctx['actorName']
        ]);

        $active = $pdo->prepare("SELECT COUNT(*) FROM digital_job_cards WHERE case_id=? AND status NOT IN ('COMPLETED','CANCELLED')");
        $active->execute([(string)$job['case_id']]);
        if ((int)$active->fetchColumn() === 0) {
            $pdo->prepare("UPDATE breakdown_cases
                          SET current_stage='WORKSHOP_REVIEW',current_department='Workshop',status='OPEN',
                              blocker_reason=?,stage_started_at=NOW(),updated_at=NOW(),closed_at=NULL
                          WHERE id=?")
                ->execute(['Job Card cancelled - Workshop review / reassignment required. Reason: '.$reason, (string)$job['case_id']]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
    json_out(['ok'=>true,'status'=>'CANCELLED','jobCardNo'=>$job['job_card_no']]);
}

if ($method !== 'GET') json_error('Method not allowed.', 405);

$eventsStmt = db()->prepare('SELECT stage,department,action,note,actor_name,created_at FROM breakdown_case_events WHERE case_id=? ORDER BY created_at ASC');
$eventsStmt->execute([(string)$job['case_id']]);
$events = $eventsStmt->fetchAll();

// Assigned Technicians receive the maintenance history needed to do the job,
// but not unrelated Finance/Accounts commentary from the case.
if (!empty($ctx['isTechnician'])) {
    $events = array_values(array_filter($events, static function(array $event): bool {
        $department = strtoupper((string)($event['department'] ?? ''));
        $action = strtoupper((string)($event['action'] ?? ''));
        if (str_contains($department, 'ACCOUNTS')) return false;
        return str_contains($department, 'TECHNICIAN')
            || str_contains($department, 'WORKSHOP')
            || str_contains($department, 'PROCUREMENT')
            || str_contains($department, 'STORE')
            || str_contains($action, 'JOB_CARD')
            || str_contains($action, 'SPARE')
            || str_contains($action, 'PARTS')
            || str_contains($action, 'TEST')
            || str_contains($action, 'DIAGNOSIS')
            || str_contains($action, 'REPAIR');
    }));
}

$sparesStmt = db()->prepare('SELECT spare_name,part_number,quantity,unit,status,requested_by_name,requested_at,updated_at FROM breakdown_spare_requests WHERE job_card_id=? ORDER BY requested_at ASC');
$sparesStmt->execute([(string)$job['id']]);
$spares = $sparesStmt->fetchAll();

$job['machineLabel'] = trim((string)($job['brand'] ?? '').' '.(string)($job['model'] ?? '')) ?: (string)($job['machine_type'] ?? 'Machine');
$job['jobLocation'] = trim((string)($job['job_location'] ?? '')) ?: trim((string)($job['customer_address'] ?? ''));
$job['technicianName'] = trim((string)($job['technician_name'] ?? '')) ?: 'Unassigned';
$job['jobCardNo'] = (string)$job['job_card_no'];
$job['displayId'] = jc_display_id($job);
$job['customerName'] = (string)$job['customer_name'];
$job['fleetNumber'] = (string)($job['fleet_number'] ?? '');
$job['serialNumber'] = (string)($job['serial_number'] ?? '');
$job['requestedBy'] = trim((string)($job['issued_by_name'] ?? '')) ?: trim((string)($job['generated_by_name'] ?? '')) ?: 'BELM / Customer';

// Admin / Super Admin / Workshop Manager may act for the assigned Technician (not for unassigned cards).
$jcProxy = ($ctx['kind']==='belm') && empty($ctx['isTechnician']) && in_array(strtolower((string)($ctx['role']??'')),['super admin','admin','administrator','workshop manager','engineer'],true) && trim((string)($job['technician_id']??''))!=='';
$job['processStatus'] = jc_process_status($job);
$maintenanceReport = null;
try {
    $mr = db()->prepare('SELECT report_json,generated_at FROM job_card_maintenance_reports WHERE job_card_id=?');
    $mr->execute([(string)$job['id']]);
    if ($row = $mr->fetch()) { $maintenanceReport = json_decode((string)$row['report_json'], true); }
} catch (Throwable $e) {}
json_out([
    'job'=>$job,
    'milestones'=>jc_milestones($job,$events),
    'maintenanceReport'=>$maintenanceReport,
    'spares'=>$spares,
    'events'=>$events,
    'permissions'=>[
        'canCancel'=>jc_detail_can_cancel($ctx,$job),
        'canReceive'=>(!empty($ctx['isTechnician']) || $jcProxy) && empty($job['received_at']) && !in_array(strtoupper((string)$job['status']), ['PENDING_APPROVAL','COMPLETED','CANCELLED'], true),
        'canWork'=>(!empty($ctx['isTechnician']) || $jcProxy) && !in_array(strtoupper((string)$job['status']), ['PENDING_APPROVAL','COMPLETED','CANCELLED'], true),
        'proxy'=>$jcProxy,
        'canDispatch'=>empty($ctx['isTechnician']) && $ctx['kind']==='belm',
    ],
]);
