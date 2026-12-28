<?php
// V1038 - Spare Parts Request Report (BELM staff).
// One report for: (1) spares requested by technicians, (2) spares issued for a job / service,
// (3) spares bought (Procurement purchase or Petty Cash). The cost of the spares USED is calculated
// automatically from the Procurement purchase price, the store price and the Petty Cash records.
//
//   GET ?customer=&machine=&technician=&from=&to=&format=json|csv|pdf
require_once __DIR__ . '/../config/helpers.php';
require_once __DIR__ . '/table_pdf_helper.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') json_error('Method not allowed.', 405);
$user = require_auth();
if (!empty($user['isCustomerManaged'])) json_error('Not allowed.', 403);
$role = strtolower(trim((string)($user['roleName'] ?? '')));
if (!in_array($role, ['super admin', 'workshop manager', 'technician', 'store keeper', 'procurement'], true)) json_error('Not allowed to view spare request reports.', 403);
$pdo = db();
$have = static function (string $t) use ($pdo): bool { $q = $pdo->prepare("SELECT to_regclass(?) IS NOT NULL"); $q->execute(['public.' . $t]); return (bool)$q->fetchColumn(); };
$haveMr = $have('machine_requisition_items'); $havePetty = $have('belm_workshop_petty_cash_entries'); $haveJob = $have('breakdown_spare_requests');

$fCustomer = strtolower(trim((string)($_GET['customer'] ?? '')));
$fMachine = strtolower(trim((string)($_GET['machine'] ?? '')));
$fTech = strtolower(trim((string)($_GET['technician'] ?? '')));
$from = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)($_GET['from'] ?? '')) ? (string)$_GET['from'] : '';
$to = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)($_GET['to'] ?? '')) ? (string)$_GET['to'] : '';
$ownOnly = $role === 'technician' ? strtolower(trim((string)($user['name'] ?? ''))) : '';

$mlabel = static fn(array $r): string => trim(trim((string)($r['brand'] ?? '')) . ' ' . trim((string)($r['model'] ?? ''))) . (!empty($r['fleet_number']) ? ' #' . $r['fleet_number'] : '');
$inDate = static function ($d) use ($from, $to): bool { $d = substr((string)$d, 0, 10); return !($from !== '' && $d < $from) && !($to !== '' && $d > $to); };
$passes = static function (string $cust, string $mach, string $tech) use ($fCustomer, $fMachine, $fTech, $ownOnly): bool {
    if ($fCustomer !== '' && !str_contains(strtolower($cust), $fCustomer)) return false;
    if ($fMachine !== '' && !str_contains(strtolower($mach), $fMachine)) return false;
    if ($fTech !== '' && !str_contains(strtolower($tech), $fTech)) return false;
    if ($ownOnly !== '' && strtolower($tech) !== $ownOnly) return false;
    return true;
};
$srcLabel = ['PROCUREMENT' => 'Procurement price', 'STORE_PRICE' => 'Store price', 'UNKNOWN' => 'No price recorded'];

$requested = []; $issued = []; $purchased = [];
$tot = ['procurement' => 0.0, 'store' => 0.0, 'petty' => 0.0, 'noPrice' => 0];

// ---- Machine Requests (Service Parts / spares-oil-fuel asked from the machine card)
if ($haveMr) {
    $st = $pdo->query("SELECT i.*, r.ref_no, r.requested_by_name, r.created_at AS req_at, r.scope, c.name AS customer_name, m.brand, m.model, m.fleet_number
        FROM machine_requisition_items i JOIN machine_requisitions r ON r.id=i.requisition_id
        JOIN machines m ON m.id=r.machine_id JOIN customers c ON c.id=r.customer_id
        WHERE r.scope='BELM' AND i.kind IN ('SPARE','OIL') ORDER BY r.created_at DESC LIMIT 3000");
    foreach ($st->fetchAll() as $i) {
        $mach = $mlabel($i); $tech = (string)$i['requested_by_name'];
        if (!$passes((string)$i['customer_name'], $mach, $tech)) continue;
        $qtyTxt = rtrim(rtrim(number_format((float)$i['quantity'], 2, '.', ''), '0'), '.') . ' ' . $i['unit'];
        $status = $i['issued_at'] !== null ? 'Issued' : ($i['hod_decision'] === 'REJECT' ? 'Rejected by HOD' : ($i['procurement_status'] === 'PURCHASED' ? 'Bought - waiting issue' : ($i['hod_decision'] === 'PROCUREMENT' ? 'With Procurement' : ($i['hod_decision'] === 'APPROVE' ? 'Approved - issue from store' : ($i['store_status'] === 'PENDING' ? 'Store check' : 'Waiting HOD')))));
        if ($inDate($i['req_at'])) $requested[] = ['date' => substr((string)$i['req_at'], 0, 10), 'source' => 'Machine request', 'ref' => $i['ref_no'], 'customer' => $i['customer_name'], 'machine' => $mach, 'technician' => $tech, 'spare' => $i['description'], 'partNumber' => (string)$i['part_number'], 'quantity' => $qtyTxt, 'status' => $status];
        if ($i['issued_at'] !== null && $inDate($i['issued_at'])) {
            $cost = (float)$i['issued_cost']; $src = (string)($i['cost_source'] ?: 'UNKNOWN');
            if ($src === 'PROCUREMENT') $tot['procurement'] += $cost; elseif ($src === 'STORE_PRICE') $tot['store'] += $cost; else { $tot['noPrice']++; }
            $issued[] = ['date' => substr((string)$i['issued_at'], 0, 10), 'source' => 'Machine request', 'ref' => $i['ref_no'], 'customer' => $i['customer_name'], 'machine' => $mach, 'technician' => $tech, 'spare' => $i['description'], 'partNumber' => (string)$i['part_number'],
                'quantity' => rtrim(rtrim(number_format((float)$i['issued_qty'], 2, '.', ''), '0'), '.') . ' ' . $i['unit'], 'issuedBy' => (string)$i['issued_by'], 'costSource' => $srcLabel[$src] ?? $src, 'cost' => $cost];
        }
        if ($i['purchased_at'] !== null && $i['procurement_status'] === 'PURCHASED' && $inDate($i['purchased_at'])) {
            $purchased[] = ['date' => substr((string)$i['purchased_at'], 0, 10), 'source' => 'Procurement', 'ref' => $i['ref_no'], 'customer' => $i['customer_name'], 'machine' => $mach, 'technician' => $tech, 'spare' => $i['description'], 'partNumber' => (string)$i['part_number'],
                'quantity' => rtrim(rtrim(number_format((float)$i['purchase_qty'], 2, '.', ''), '0'), '.') . ' ' . $i['unit'], 'supplier' => (string)$i['supplier'], 'boughtBy' => (string)$i['purchased_by'], 'cost' => (float)$i['purchase_total']];
        }
    }
}

// ---- Job Card spare requests (no price is stored on these; they are listed by status)
if ($haveJob) {
    $st = $pdo->query("SELECT s.spare_name,s.part_number,s.quantity,s.unit,s.status,s.requested_at,s.fulfilled_at,s.fulfilled_by_name,s.procurement_ordered_at,s.procurement_ordered_by_name,s.procurement_supplier_reference,
            jc.job_card_no,jc.technician_name,c.name AS customer_name,m.brand,m.model,m.fleet_number,sup.name AS supplier_name
        FROM breakdown_spare_requests s JOIN breakdown_cases bc ON bc.id=s.case_id JOIN customers c ON c.id=bc.customer_id LEFT JOIN machines m ON m.id=bc.machine_id
        LEFT JOIN digital_job_cards jc ON jc.id=s.job_card_id LEFT JOIN suppliers sup ON sup.id=s.procurement_supplier_id
        ORDER BY s.requested_at DESC LIMIT 3000");
    foreach ($st->fetchAll() as $s) {
        $mach = $mlabel($s); $tech = (string)($s['technician_name'] ?? '');
        if (!$passes((string)$s['customer_name'], $mach, $tech)) continue;
        $stat = strtoupper((string)$s['status']);
        $qtyTxt = rtrim(rtrim(number_format((float)$s['quantity'], 2, '.', ''), '0'), '.') . ' ' . $s['unit'];
        $label = ucfirst(strtolower(str_replace('_', ' ', $stat)));
        if ($inDate($s['requested_at'])) $requested[] = ['date' => substr((string)$s['requested_at'], 0, 10), 'source' => 'Job card', 'ref' => (string)$s['job_card_no'], 'customer' => $s['customer_name'], 'machine' => $mach, 'technician' => $tech, 'spare' => $s['spare_name'], 'partNumber' => (string)$s['part_number'], 'quantity' => $qtyTxt, 'status' => $label];
        if ($stat === 'PARTS_READY' && $s['fulfilled_at'] !== null && $inDate($s['fulfilled_at'])) {
            $tot['noPrice']++;
            $issued[] = ['date' => substr((string)$s['fulfilled_at'], 0, 10), 'source' => 'Job card', 'ref' => (string)$s['job_card_no'], 'customer' => $s['customer_name'], 'machine' => $mach, 'technician' => $tech, 'spare' => $s['spare_name'], 'partNumber' => (string)$s['part_number'], 'quantity' => $qtyTxt, 'issuedBy' => (string)$s['fulfilled_by_name'], 'costSource' => 'No price recorded', 'cost' => 0.0];
        }
        if ($s['procurement_ordered_at'] !== null && $inDate($s['procurement_ordered_at'])) {
            $purchased[] = ['date' => substr((string)$s['procurement_ordered_at'], 0, 10), 'source' => 'Procurement (job card)', 'ref' => (string)$s['job_card_no'], 'customer' => $s['customer_name'], 'machine' => $mach, 'technician' => $tech, 'spare' => $s['spare_name'], 'partNumber' => (string)$s['part_number'], 'quantity' => $qtyTxt, 'supplier' => (string)($s['supplier_name'] ?? ''), 'boughtBy' => (string)$s['procurement_ordered_by_name'], 'cost' => null];
        }
    }
}

// ---- Petty Cash: spares bought with petty cash for a machine (every item that names a machine)
if ($havePetty) {
    // V1094: items_json was added later by Workshop Petty Cash; add it here too so this report never fails with a 500.
    try { $pdo->exec('ALTER TABLE belm_workshop_petty_cash_entries ADD COLUMN IF NOT EXISTS items_json TEXT NULL'); } catch (Throwable $ignored) {}
    $mach = []; foreach ($pdo->query('SELECT m.id,m.brand,m.model,m.fleet_number,c.name AS customer_name FROM machines m JOIN customers c ON c.id=m.customer_id')->fetchAll() as $m) $mach[$m['id']] = $m;
    $st = $pdo->query("SELECT id,reference,transaction_date,created_at,created_by_name,items_json,machine_id,customer_id,amount,category,description FROM belm_workshop_petty_cash_entries WHERE entry_type='EXPENSE' ORDER BY COALESCE(transaction_date,created_at::date) DESC LIMIT 3000");
    foreach ($st->fetchAll() as $e) {
        $items = json_decode((string)($e['items_json'] ?? ''), true) ?: [];
        $date = substr((string)($e['transaction_date'] ?: $e['created_at']), 0, 10);
        if (!$items) { if (!empty($e['machine_id']) && preg_match('/spare|part|filter|oil/i', (string)$e['category'])) $items = [['category' => (string)$e['category'], 'description' => (string)$e['description'], 'partNumber' => '', 'qty' => 1, 'total' => (float)$e['amount'], 'machineId' => (string)$e['machine_id'], 'purpose' => '']]; }
        foreach ($items as $it) {
            if (!in_array((string)($it['category'] ?? ''), ['Spares', 'Filters', 'Oil', 'Grease', 'Coolant'], true)) continue;
            $mid = (string)($it['machineId'] ?? ''); if ($mid === '' || !isset($mach[$mid])) continue;
            $m = $mach[$mid]; $ml = $mlabel($m);
            if (!$passes((string)$m['customer_name'], $ml, (string)$e['created_by_name']) || !$inDate($date)) continue;
            $total = (float)($it['total'] ?? 0); $tot['petty'] += $total;
            $purchased[] = ['date' => $date, 'source' => 'Petty cash', 'ref' => (string)$e['reference'], 'customer' => $m['customer_name'], 'machine' => $ml, 'technician' => (string)$e['created_by_name'], 'spare' => (string)($it['description'] ?? ''), 'partNumber' => (string)($it['partNumber'] ?? ''),
                'quantity' => rtrim(rtrim(number_format((float)($it['qty'] ?? 0), 2, '.', ''), '0'), '.'), 'supplier' => (string)($it['purpose'] ?? ''), 'boughtBy' => (string)$e['created_by_name'], 'cost' => $total];
        }
    }
}

$cmp = static fn(array $a, array $b): int => strcmp((string)$b['date'], (string)$a['date']);
usort($requested, $cmp); usort($issued, $cmp); usort($purchased, $cmp);
$totals = ['fromProcurement' => $tot['procurement'], 'fromStore' => $tot['store'], 'fromPettyCash' => $tot['petty'], 'grandTotal' => $tot['procurement'] + $tot['store'] + $tot['petty'], 'itemsWithoutPrice' => $tot['noPrice'],
    'requested' => count($requested), 'issued' => count($issued), 'purchased' => count($purchased)];
$out = ['requested' => $requested, 'issued' => $issued, 'purchased' => $purchased, 'totals' => $totals];
// V1100: a Technician follows his requests, issues and purchases, but never sees spare prices or costs.
$hidePrices = $role === 'technician';
if ($hidePrices) {
    $strip = static function (array $r): array { unset($r['cost'], $r['costSource']); return $r; };
    $out = ['requested' => $requested, 'issued' => array_map($strip, $issued), 'purchased' => array_map($strip, $purchased),
        'totals' => ['requested' => count($requested), 'issued' => count($issued), 'purchased' => count($purchased)]];
}
$out['pricesVisible'] = !$hidePrices;
$format = strtolower(trim((string)($_GET['format'] ?? 'json')));
if ($format === 'json') json_out($out);

$n = static fn($v): string => $v === null ? 'price not recorded' : number_format((float)$v, 0);
$lines = [['SECTION', 'DATE', 'REF', 'CUSTOMER / MACHINE', 'TECHNICIAN', 'SPARE', 'PART NO.', 'QTY', 'STATUS / SOURCE', 'COST (TZS)']];
foreach ($requested as $r) $lines[] = ['REQUESTED', $r['date'], $r['ref'], $r['customer'] . ' / ' . $r['machine'], $r['technician'], $r['spare'], $r['partNumber'], $r['quantity'], $r['status'], ''];
foreach ($issued as $r) $lines[] = ['ISSUED', $r['date'], $r['ref'], $r['customer'] . ' / ' . $r['machine'], $r['technician'], $r['spare'], $r['partNumber'], $r['quantity'], $r['costSource'], number_format((float)$r['cost'], 0)];
foreach ($purchased as $r) $lines[] = ['BOUGHT', $r['date'], $r['ref'], $r['customer'] . ' / ' . $r['machine'], $r['technician'], $r['spare'], $r['partNumber'], $r['quantity'], $r['source'] . ($r['supplier'] ? ' - ' . $r['supplier'] : ''), $n($r['cost'])];
$lines[] = ['TOTAL', '', '', '', '', 'Spares used: Procurement ' . number_format($tot['procurement'], 0) . ' | Store ' . number_format($tot['store'], 0), '', '', 'Petty cash ' . number_format($tot['petty'], 0), number_format($totals['grandTotal'], 0)];
if ($hidePrices) {
    array_pop($lines); // the TOTAL line is cost only
    foreach ($lines as $k => $l) { array_pop($l); if ($l[0] === 'ISSUED') $l[8] = 'Issued'; $lines[$k] = $l; }
    $lines[0][8] = 'STATUS / SOURCE';
}
if ($format === 'csv') {
    header('Content-Type: text/csv; charset=utf-8'); header('Content-Disposition: attachment; filename="BELM-spare-parts-report.csv"');
    foreach ($lines as $l) echo implode(',', array_map(static function ($v) { $s = (string)$v; if (preg_match('/^[\s]*[=+@-]/', $s)) $s = "'" . $s; return '"' . str_replace('"', '""', $s) . '"'; }, $l)) . "\r\n";
    exit;
}
output_table_pdf('BELM-spare-parts-report.pdf', 'Spare Parts Request Report', array_values(array_filter(['Period: ' . ($from ?: 'Beginning') . ' to ' . ($to ?: 'Today'), 'Requested: ' . count($requested) . '  |  Issued: ' . count($issued) . '  |  Bought: ' . count($purchased), $hidePrices ? null : 'TOTAL COST OF SPARES USED: TZS ' . number_format($totals['grandTotal'], 0), 'Generated: ' . date('d/m/Y H:i')])), $lines);
exit;
