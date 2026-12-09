<?php
require_once __DIR__ . '/../config/helpers.php';

$user = require_auth();
if (!belm_user_has_named_role($user, ['Super Admin', 'Engineer', 'Workshop Manager'])) {
    require_page_access($user, 'customers');
}

$pdo = db();

// One definition per dashboard button: the number on the card and the list behind it use the SAME rule.
$st = "UPPER(COALESCE(dj.status,''))";
$rules = [
    'open'      => "$st NOT IN ('COMPLETED','CANCELLED','REJECTED')",
    'progress'  => "$st IN ('PROGRESS','IN_PROGRESS','DIAGNOSIS','REPAIR','PARTS_READY')",
    'waiting'   => "$st IN ('WAITING','WAITING_FOR_SPARE','WAITING FOR SPARE','WAITING_FOR_PARTS','WAITING_BOSS_APPROVAL')",
    'testing'   => "$st IN ('TESTING','REPORT_REVIEW')",
    'completed' => "$st='COMPLETED' AND dj.completed_at >= date_trunc('month', CURRENT_DATE)",
    // V1007: an open Job Card older than 24 hours (or past its due date) is OVERDUE; older than 30 days it is GROUNDED.
    'overdue'   => "$st NOT IN ('COMPLETED','CANCELLED','REJECTED','PENDING_APPROVAL') AND ((dj.due_date IS NOT NULL AND dj.due_date < CURRENT_DATE) OR dj.created_at < NOW() - INTERVAL '24 hours')",
    'grounded'  => "$st NOT IN ('COMPLETED','CANCELLED','REJECTED','PENDING_APPROVAL') AND dj.created_at < NOW() - INTERVAL '30 days'",
];
$base = "FROM digital_job_cards dj JOIN customers c ON c.id=dj.customer_id JOIN machines m ON m.id=dj.machine_id WHERE c.deleted_at IS NULL AND m.deleted_at IS NULL";

$listMode = strtolower(trim((string)($_GET['list'] ?? '')));
if ($listMode !== '') {
    if (!isset($rules[$listMode])) json_error('Unknown list', 400);
    $rows = $pdo->query(
        "SELECT dj.id,dj.case_id,dj.job_card_no,dj.title,dj.fault_description,dj.status,dj.priority,dj.technician_id,dj.technician_name,dj.due_date,
                dj.created_at,dj.updated_at,dj.completed_at,c.name AS customer_name,m.brand,m.model,m.machine_type,m.fleet_number
         $base AND ({$rules[$listMode]}) ORDER BY dj.updated_at DESC,dj.created_at DESC LIMIT 500"
    )->fetchAll();
    json_out(['ok'=>true,'list'=>$listMode,'count'=>count($rows),'jobCards'=>array_map(static function(array $r): array {
        $machine = trim((string)($r['brand'] ?? '') . ' ' . (string)($r['model'] ?? ''));
        if ($machine === '') $machine = (string)($r['machine_type'] ?? 'Machine');
        return [
            'id'=>(string)($r['case_id'] ?: $r['id']),'jobCardId'=>(string)$r['id'],'jobCardNo'=>(string)$r['job_card_no'],
            'customerName'=>(string)$r['customer_name'],'machineLabel'=>$machine,'fleetNumber'=>(string)($r['fleet_number'] ?? ''),
            'technicianId'=>(string)($r['technician_id'] ?? ''),'technicianName'=>(string)($r['technician_name'] ?? ''),'description'=>(string)($r['fault_description'] ?: $r['title']),
            'priority'=>(string)($r['priority'] ?: 'NORMAL'),'jobStatus'=>(string)$r['status'],'dueDate'=>$r['due_date'],
            'createdAt'=>$r['created_at'],'updatedAt'=>$r['updated_at'],'completedAt'=>$r['completed_at'],
        ];
    }, $rows)]);
}

$parts = [];
foreach ($rules as $k => $rule) $parts[] = "COUNT(*) FILTER (WHERE $rule) AS {$k}_count";
$countStmt = $pdo->query("SELECT " . implode(',', $parts) . " $base");
$c = $countStmt->fetch() ?: [];

$recent = $pdo->query(
    "SELECT dj.id,dj.job_card_no,dj.title,dj.fault_description,dj.status,dj.technician_name,dj.created_at,dj.updated_at,
            c.name AS customer_name,m.brand,m.model,m.machine_type,m.fleet_number
       FROM digital_job_cards dj
       JOIN customers c ON c.id=dj.customer_id
       JOIN machines m ON m.id=dj.machine_id
      WHERE c.deleted_at IS NULL AND m.deleted_at IS NULL
      ORDER BY dj.updated_at DESC,dj.created_at DESC
      LIMIT 12"
)->fetchAll();

$recentRows = array_map(static function(array $r): array {
    $machine = trim((string)($r['brand'] ?? '') . ' ' . (string)($r['model'] ?? ''));
    if ($machine === '') $machine = (string)($r['machine_type'] ?? 'Machine');
    $fleet = trim((string)($r['fleet_number'] ?? ''));
    if ($fleet !== '') $machine .= ' · ' . $fleet;
    return [
        'id'=>(string)($r['id'] ?? ''),
        'jobCardNo'=>(string)($r['job_card_no'] ?? ''),
        'customer'=>(string)($r['customer_name'] ?? ''),
        'machine'=>$machine,
        'issue'=>(string)($r['fault_description'] ?? $r['title'] ?? ''),
        'status'=>(string)($r['status'] ?? 'OPEN'),
        'technicianName'=>(string)($r['technician_name'] ?? ''),
        'date'=>$r['created_at'] ?? null,
        'updatedAt'=>$r['updated_at'] ?? null,
    ];
}, $recent);

$techStmt = $pdo->query(
    "SELECT u.id,u.name,
            COUNT(dj.id) FILTER (WHERE UPPER(COALESCE(dj.status,'')) NOT IN ('COMPLETED','CANCELLED')) AS assigned_jobs
       FROM users u
       JOIN roles r ON r.id=u.role_id
       LEFT JOIN digital_job_cards dj ON dj.technician_id=u.id
      WHERE u.deleted_at IS NULL AND u.is_active=1
        AND LOWER(r.name) IN ('technician','engineer','workshop manager')
      GROUP BY u.id,u.name
      ORDER BY u.name"
);
$technicians = array_map(static fn(array $r): array => [
    'id'=>(string)$r['id'],
    'name'=>(string)$r['name'],
    'assignedJobs'=>(int)($r['assigned_jobs'] ?? 0),
], $techStmt->fetchAll());

$serviceDue = (int)$pdo->query(
    "SELECT COUNT(*) FROM service_due_alerts
      WHERE UPPER(COALESCE(status,'')) NOT IN ('COMPLETED','CANCELLED','CLOSED','RESOLVED')"
)->fetchColumn();

json_out([
    'ok'=>true,
    'generatedAt'=>date(DATE_ATOM),
    'jobCards'=>[
        'open'=>(int)($c['open_count'] ?? 0),
        'inProgress'=>(int)($c['progress_count'] ?? 0),
        'waitingForSpare'=>(int)($c['waiting_count'] ?? 0),
        'testing'=>(int)($c['testing_count'] ?? 0),
        'completed'=>(int)($c['completed_count'] ?? 0),
        'completedThisMonth'=>(int)($c['completed_count'] ?? 0),
        'overdue'=>(int)($c['overdue_count'] ?? 0),
        'grounded'=>(int)($c['grounded_count'] ?? 0),
    ],
    'alerts'=>['serviceDue'=>$serviceDue],
    'recentJobCards'=>$recentRows,
    'technicians'=>$technicians,
]);
