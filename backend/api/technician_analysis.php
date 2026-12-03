<?php
// GET /api/technician-analysis?days=90&technicianId=...
// Technician performance: timeliness (due dates, turnaround) and quality (repeat issues, documentation, testing).
require_once __DIR__.'/../config/helpers.php';
if ($_SERVER['REQUEST_METHOD'] !== 'GET') json_error('Method not allowed', 405);
$u = require_auth();
$role = strtolower(trim((string)$u['roleName']));
if (!empty($u['isCustomerManaged'])) json_error('Not allowed', 403);
$manager = in_array($role, ['super_admin','belm super admin','workshop manager','workshop_manager','general manager','general_manager'], true);
$days = max(7, min(730, (int)($_GET['days'] ?? 90)));
$techId = (string)$u['id'];
if ($manager && !empty($_GET['technicianId'])) $techId = (string)$_GET['technicianId'];
elseif (!$manager && $role !== 'technician') json_error('Not allowed', 403);

$tz = 'Africa/Dar_es_Salaam';
$pdo = db();
$list = [];
if ($manager) {
    $list = $pdo->query("SELECT DISTINCT technician_id AS id, technician_name AS name FROM digital_job_cards WHERE technician_id IS NOT NULL ORDER BY technician_name")->fetchAll();
}
$from = date('Y-m-d H:i:s', time() - $days * 86400);
$st = $pdo->prepare("SELECT id, job_card_no, title, status, due_date, priority, repeat_issue, diagnosis, work_done, test_result,
    created_at, received_at, started_at, completed_at, technician_submitted_at
    FROM digital_job_cards WHERE technician_id=? AND created_at >= ? AND status <> 'CANCELLED' ORDER BY created_at DESC");
$st->execute([$techId, $from]);
$rows = $st->fetchAll();

$ts = fn($v) => $v ? strtotime((string)$v) : null;
$today = (new DateTime('now', new DateTimeZone($tz)))->format('Y-m-d');
$total = count($rows); $completed = 0; $open = 0; $overdueOpen = 0;
$withDue = 0; $onTime = 0; $late = 0; $lateHours = [];
$resp = []; $repair = []; $repeat = 0; $doc = 0; $tested = 0; $trend = []; $recent = [];
foreach ($rows as $r) {
    $done = $r['status'] === 'COMPLETED';
    $created = $ts($r['created_at']); $recv = $ts($r['received_at']); $start = $ts($r['started_at']); $end = $ts($r['completed_at']);
    $month = date('Y-m', $created);
    $trend[$month] = $trend[$month] ?? ['month' => $month, 'assigned' => 0, 'completed' => 0, 'onTime' => 0, 'withDue' => 0];
    $trend[$month]['assigned']++;
    $firstTouch = $recv ?: $start;
    if ($firstTouch && $created && $firstTouch >= $created) $resp[] = ($firstTouch - $created) / 3600;
    if ($done) {
        $completed++; $trend[$month]['completed']++;
        if ($start && $end && $end >= $start) $repair[] = ($end - $start) / 3600;
        if (!empty($r['due_date'])) {
            $withDue++; $trend[$month]['withDue']++;
            $endDay = (new DateTime('@'.$end))->setTimezone(new DateTimeZone($tz))->format('Y-m-d');
            if ($endDay <= $r['due_date']) { $onTime++; $trend[$month]['onTime']++; }
            else { $late++; $lateHours[] = (strtotime($endDay) - strtotime($r['due_date'])) / 86400; }
        }
        if (trim((string)$r['diagnosis']) !== '' && trim((string)$r['work_done']) !== '') $doc++;
        if (trim((string)$r['test_result']) !== '') $tested++;
        if ((int)$r['repeat_issue'] === 1) $repeat++;
    } else {
        $open++;
        if (!empty($r['due_date']) && $r['due_date'] < $today) $overdueOpen++;
    }
}
$avg = fn($a) => $a ? round(array_sum($a) / count($a), 1) : null;
$pct = fn($n, $d) => $d > 0 ? round($n * 100 / $d) : null;
$onTimeRate = $pct($onTime, $withDue);
$docRate = $pct($doc, $completed); $testRate = $pct($tested, $completed);
$repeatRate = $pct($repeat, $completed);
$noRepeat = $repeatRate === null ? null : 100 - $repeatRate;
$q = array_filter([$docRate, $testRate, $noRepeat], fn($x) => $x !== null);
$qualityScore = $q ? round(array_sum($q) / count($q)) : null;
$shareDone = $pct($completed, $completed + $overdueOpen);
$timeScore = $onTimeRate !== null ? (int)round(($onTimeRate * 0.7) + ($shareDone ?? 100) * 0.3) : $shareDone;
$overall = ($timeScore !== null && $qualityScore !== null) ? round(($timeScore + $qualityScore) / 2) : ($timeScore ?? $qualityScore);
ksort($trend);
foreach (array_slice($rows, 0, 10) as $r) {
    $recent[] = ['id' => $r['id'], 'jobCardNo' => $r['job_card_no'], 'title' => $r['title'], 'status' => $r['status'], 'dueDate' => $r['due_date'],
        'completedAt' => $r['completed_at'], 'repeat' => (int)$r['repeat_issue'] === 1,
        'late' => $r['status'] === 'COMPLETED' ? (!empty($r['due_date']) && $r['completed_at'] && date('Y-m-d', strtotime($r['completed_at'])) > $r['due_date'])
                  : (!empty($r['due_date']) && $r['due_date'] < $today)];
}
json_out(['ok' => true, 'days' => $days, 'technicianId' => $techId, 'isManager' => $manager, 'technicians' => $list,
    'timeliness' => ['score' => $timeScore, 'onTimeRate' => $onTimeRate, 'onTime' => $onTime, 'late' => $late, 'withDue' => $withDue,
        'overdueOpen' => $overdueOpen, 'avgDaysLate' => $avg($lateHours), 'avgResponseHours' => $avg($resp), 'avgRepairHours' => $avg($repair)],
    'quality' => ['score' => $qualityScore, 'documentedRate' => $docRate, 'testedRate' => $testRate, 'repeatRate' => $repeatRate, 'repeatIssues' => $repeat],
    'workload' => ['assigned' => $total, 'completed' => $completed, 'open' => $open],
    'overall' => $overall, 'trend' => array_values($trend), 'recent' => $recent]);
