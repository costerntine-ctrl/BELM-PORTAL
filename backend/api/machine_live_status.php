<?php
// GET /api/machine-live-status?ids=a,b,c
// Live "today" panel for machine cards: registration facts (capacity, location) plus
// today's check-up (hour meter + condition) and the operator currently on shift.
require_once __DIR__.'/../config/helpers.php';
if ($_SERVER['REQUEST_METHOD'] !== 'GET') json_error('Method not allowed', 405);
$p = current_token_payload(); if (!$p) json_error('Not authenticated', 401);
$ids = array_values(array_filter(array_unique(array_map('trim', explode(',', (string)($_GET['ids'] ?? ''))))));
$ids = array_slice($ids, 0, 100);
if (!$ids) json_out(['machines' => new stdClass()]);

$where = ['m.deleted_at IS NULL']; $args = [];
$in = implode(',', array_fill(0, count($ids), '?')); $where[] = "m.id IN ($in)"; $args = $ids;
if ($p['type'] === 'staff') {
    $u = require_auth(); $role = strtolower(trim((string)$u['roleName']));
    $belm = empty($u['isCustomerManaged']);
    if (!$belm) { $cid = (string)($u['assignedCustomerId'] ?? ''); if ($cid === '') json_error('No assigned customer', 403); $where[] = 'm.customer_id=?'; $args[] = $cid; }
    elseif ($role === 'technician') {
        $where[] = "(EXISTS (SELECT 1 FROM machine_technician_assignments a WHERE a.machine_id=m.id AND a.technician_id=? AND a.ended_at IS NULL) OR EXISTS (SELECT 1 FROM digital_job_cards j WHERE j.machine_id=m.id AND j.technician_id=? AND j.status NOT IN ('COMPLETED','CANCELLED')) OR (?::text<>'' AND m.customer_id::text=?::text))";
        // V1085: same scope as machine_profile.php - every machine of the technician's assigned customer.
        $args[] = (string)$u['id']; $args[] = (string)$u['id']; $hc = (string)($u['assignedCustomerId'] ?? ''); $args[] = $hc; $args[] = $hc;
    }
} elseif ($p['type'] === 'customer') {
    $u = require_customer_auth(); $where[] = 'm.customer_id=?'; $args[] = (string)$u['id'];
} elseif ($p['type'] === 'operator') {
    $s = db()->prepare('SELECT machine_id, customer_id FROM machine_operators WHERE id=?'); $s->execute([$p['id'] ?? '']); $row = $s->fetch();
    if (!$row) json_error('Operator unavailable', 401);
    // Operator may see every machine of his own customer (multi-machine fleets); default = his registered machine.
    $where[] = '(m.id=? OR m.customer_id=?)'; $args[] = $row['machine_id']; $args[] = $row['customer_id'];
} else json_error('Not allowed', 403);

$s = db()->prepare('SELECT m.id, m.machine_type, m.capacity, m.location FROM machines m WHERE ' . implode(' AND ', $where));
$s->execute($args);
$out = [];
$tz = "Africa/Dar_es_Salaam";
foreach ($s->fetchAll() as $m) {
    $id = $m['id'];
    $c = db()->prepare("SELECT overall_status, hour_meter_reading, filled_by, created_at,
        ((created_at AT TIME ZONE '$tz')::date = (NOW() AT TIME ZONE '$tz')::date) AS is_today
        FROM checklist_reports WHERE machine_id=? ORDER BY created_at DESC LIMIT 1");
    $c->execute([$id]); $chk = $c->fetch() ?: null;
    $o = db()->prepare("SELECT o.name, s.signed_in_at FROM machine_operator_shifts s JOIN machine_operators o ON o.id=s.operator_id
        WHERE s.machine_id=? AND s.signed_out_at IS NULL AND s.status='OPEN' ORDER BY s.signed_in_at DESC LIMIT 1");
    $o->execute([$id]); $op = $o->fetch() ?: null;
    $out[$id] = [
        'machineType' => trim((string)($m['machine_type'] ?? '')) ?: null,
        'capacity' => $m['capacity'] !== null && $m['capacity'] !== '' ? $m['capacity'] : null,
        'location' => $m['location'] !== null && $m['location'] !== '' ? $m['location'] : null,
        'hourMeter' => $chk ? (float)$chk['hour_meter_reading'] : null,
        'condition' => $chk ? strtoupper((string)$chk['overall_status']) : null,
        'checkedAt' => $chk['created_at'] ?? null,
        'checkedBy' => $chk['filled_by'] ?? null,
        'checkedToday' => $chk ? (bool)$chk['is_today'] : false,
        'operatorOnShift' => $op['name'] ?? null,
        'shiftStartedAt' => $op['signed_in_at'] ?? null,
    ];
}
json_out(['machines' => $out]);
