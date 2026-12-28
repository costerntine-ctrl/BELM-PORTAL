<?php
require_once __DIR__ . '/../config/helpers.php';
require_once __DIR__ . '/table_pdf_helper.php';

$user = require_auth();
// V1029: Procurement may read Petty Cash purchases (list, receipt, voucher, purchase report); only HOD/Admin/Engineer write.
$wsmPettyRead = strtolower(trim((string)($_GET['section'] ?? ''))) === 'petty-cash' && $_SERVER['REQUEST_METHOD'] === 'GET'
    && belm_user_has_named_role($user, ['Procurement']);
if (!$wsmPettyRead && !belm_user_has_named_role($user, ['Super Admin', 'Engineer', 'Workshop Manager'])) {
    require_any_page_access($user, ['customers', 'reports', 'service-requests']);
}

$pdo = db();
$section = strtolower(trim((string)($_GET['section'] ?? 'reports')));
$action = strtolower(trim((string)($_GET['action'] ?? '')));
$method = $_SERVER['REQUEST_METHOD'];

function wsm_table_exists(PDO $pdo, string $table): bool {
    $stmt = $pdo->prepare("SELECT to_regclass(?) IS NOT NULL");
    $stmt->execute(['public.' . $table]);
    return (bool)$stmt->fetchColumn();
}

function wsm_valid_date(string $value, string $label): ?string {
    $value = trim($value);
    if ($value === '') return null;
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) json_error($label . ' must use YYYY-MM-DD.', 422);
    $dt = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
    if (!$dt || $dt->format('Y-m-d') !== $value) json_error($label . ' is invalid.', 422);
    return $value;
}

function wsm_customer_directory(PDO $pdo): array {
    $contractCustomers = [];
    if (wsm_table_exists($pdo, 'customer_contracts')) {
        $rows = $pdo->query("SELECT DISTINCT customer_id FROM customer_contracts
                             WHERE status='ACTIVE'
                               AND start_date <= CURRENT_DATE
                               AND end_date >= CURRENT_DATE")->fetchAll(PDO::FETCH_COLUMN);
        foreach ($rows as $id) $contractCustomers[(string)$id] = true;
    }
    $rows = $pdo->query("SELECT id,name,is_active FROM customers WHERE deleted_at IS NULL ORDER BY name ASC")->fetchAll();
    return array_map(static function(array $row) use ($contractCustomers): array {
        $id = (string)$row['id'];
        return [
            'id' => $id,
            'name' => (string)$row['name'],
            'isActive' => !empty($row['is_active']),
            'customerType' => isset($contractCustomers[$id]) ? 'PERMANENT' : 'NON_PERMANENT',
        ];
    }, $rows);
}

function wsm_customer_map(array $customers): array {
    $out = [];
    foreach ($customers as $customer) $out[(string)$customer['id']] = $customer;
    return $out;
}

function wsm_selected_customer_ids(array $customers): array {
    $customerId = trim((string)($_GET['customerId'] ?? ''));
    $customerType = strtoupper(trim((string)($_GET['customerType'] ?? 'ALL')));
    if (!in_array($customerType, ['ALL','PERMANENT','NON_PERMANENT'], true)) $customerType = 'ALL';
    $ids = [];
    foreach ($customers as $customer) {
        if ($customerId !== '' && (string)$customer['id'] !== $customerId) continue;
        if ($customerType !== 'ALL' && (string)$customer['customerType'] !== $customerType) continue;
        $ids[] = (string)$customer['id'];
    }
    return $ids;
}

function wsm_in_clause(array $ids, array &$params, string $column): string {
    if (!$ids) return ' AND 1=0';
    $marks = implode(',', array_fill(0, count($ids), '?'));
    foreach ($ids as $id) $params[] = $id;
    return " AND {$column} IN ({$marks})";
}

function wsm_machine_label(array $row): string {
    $label = trim((string)($row['brand'] ?? '') . ' ' . (string)($row['model'] ?? ''));
    return $label !== '' ? $label : (string)($row['machine_type'] ?? 'Machine');
}

function wsm_date_in_range(?string $value, ?string $from, ?string $to): bool {
    if (!$value) return $from === null && $to === null;
    $date = substr((string)$value, 0, 10);
    if ($from !== null && $date < $from) return false;
    if ($to !== null && $date > $to) return false;
    return true;
}

const WSM_COST_BUCKETS = ['spares','filters','fuel','engineOil','hydraulicOil','coolant','other'];
function wsm_cost_bucket(string $category, string $description): string {
    $c = strtoupper(trim($category)); $d = strtolower($description);
    if (preg_match('/filter/', $d)) return 'filters';
    if ($c === 'SPARE_PART' || $c === 'SPARE' || $c === 'SPARES') return 'spares';
    if (preg_match('/coolant|antifreeze|anti-freeze|radiator/', $d)) return 'coolant';
    if (preg_match('/hydraulic|hyd\.? ?oil/', $d)) return 'hydraulicOil';
    if ($c === 'FUEL' || preg_match('/\bdiesel\b|\bfuel\b/', $d)) return 'fuel';
    if (preg_match('/grease|gear oil|transmission/', $d) || $c === 'GREASE') return 'other';
    if (in_array($c, ['OIL','OIL_LUBS','LUBE','LUBRICANT','LUBRICANTS'], true) || preg_match('/engine oil|motor oil|\b\d{1,2}w-?\d{2}\b/', $d)) return 'engineOil';
    return 'other';
}
function wsm_report_payload(PDO $pdo): array {
    $reportType = strtolower(trim((string)($_GET['reportType'] ?? 'maintenance')));
    if (!in_array($reportType, ['maintenance','breakdown','lube'], true)) $reportType = 'maintenance';
    $from = wsm_valid_date((string)($_GET['from'] ?? ''), 'From date');
    $to = wsm_valid_date((string)($_GET['to'] ?? ''), 'To date');
    if ($from !== null && $to !== null && $from > $to) json_error('From date cannot be after To date.', 422);

    $customers = wsm_customer_directory($pdo);
    $customerMap = wsm_customer_map($customers);
    $customerIds = wsm_selected_customer_ids($customers);
    $rows = [];

    if ($reportType === 'maintenance') {
        $params = [];
        $sql = "SELECT m.id,m.customer_id,m.brand,m.model,m.machine_type,m.fleet_number,m.serial_number,m.reg_number,m.service_history
                FROM machines m JOIN customers c ON c.id=m.customer_id
                WHERE m.deleted_at IS NULL AND c.deleted_at IS NULL";
        $sql .= wsm_in_clause($customerIds, $params, 'm.customer_id');
        $sql .= ' ORDER BY c.name,m.model,m.fleet_number';
        $stmt = $pdo->prepare($sql); $stmt->execute($params);
        foreach ($stmt->fetchAll() as $machine) {
            $history = !empty($machine['service_history']) ? json_decode((string)$machine['service_history'], true) : [];
            if (!is_array($history)) $history = [];
            foreach ($history as $entry) {
                if (!is_array($entry)) continue;
                $date = trim((string)($entry['date'] ?? ''));
                if (!wsm_date_in_range($date, $from, $to)) continue;
                $requirements = $entry['requirementsDone'] ?? [];
                if (is_array($requirements)) $requirements = implode(', ', array_map('strval', $requirements));
                $customer = $customerMap[(string)$machine['customer_id']] ?? ['name'=>'Unknown','customerType'=>'NON_PERMANENT'];
                $rows[] = [
                    'id' => trim((string)($entry['reportId'] ?? '')) ?: 'MNT-' . substr(sha1((string)$machine['id'].'|'.$date.'|'.(string)($entry['serviceType'] ?? '')),0,14),
                    'date' => $date,
                    'customerId' => (string)$machine['customer_id'],
                    'customer' => (string)$customer['name'],
                    'customerType' => (string)$customer['customerType'],
                    'machineId' => (string)$machine['id'],
                    'machine' => wsm_machine_label($machine),
                    'fleetNumber' => (string)($machine['fleet_number'] ?? ''),
                    'serialNumber' => (string)($machine['serial_number'] ?? ''),
                    'serviceType' => (string)($entry['serviceType'] ?? 'Service / Maintenance'),
                    'hourMeter' => isset($entry['hourMeterReading']) ? (float)$entry['hourMeterReading'] : (isset($entry['hoursAtService']) ? (float)$entry['hoursAtService'] : null),
                    'recordedBy' => (string)($entry['recordedBy'] ?? 'Not recorded'),
                    'details' => trim((string)$requirements),
                    'status' => 'COMPLETED',
                ];
            }
        }
        usort($rows, static fn(array $a,array $b): int => strcmp((string)$b['date'], (string)$a['date']));
    }

    if ($reportType === 'breakdown') {
        if (wsm_table_exists($pdo, 'breakdown_cases')) {
            $params = [];
            $sql = "SELECT bc.id,bc.customer_id,bc.machine_id,bc.status,bc.current_stage,bc.current_department,bc.blocker_reason,
                           bc.source_type,bc.opened_at,bc.closed_at,bc.updated_at,
                           c.name AS customer_name,m.brand,m.model,m.machine_type,m.fleet_number,m.serial_number,m.reg_number
                    FROM breakdown_cases bc
                    JOIN customers c ON c.id=bc.customer_id
                    JOIN machines m ON m.id=bc.machine_id
                    WHERE c.deleted_at IS NULL AND m.deleted_at IS NULL";
            $sql .= wsm_in_clause($customerIds, $params, 'bc.customer_id');
            if ($from !== null) { $sql .= ' AND bc.opened_at::date >= ?'; $params[] = $from; }
            if ($to !== null) { $sql .= ' AND bc.opened_at::date <= ?'; $params[] = $to; }
            $sql .= ' ORDER BY bc.opened_at DESC';
            $stmt = $pdo->prepare($sql); $stmt->execute($params);
            foreach ($stmt->fetchAll() as $row) {
                $customer = $customerMap[(string)$row['customer_id']] ?? ['name'=>$row['customer_name'],'customerType'=>'NON_PERMANENT'];
                $rows[] = [
                    'id'=>(string)$row['id'], 'date'=>substr((string)($row['opened_at'] ?? ''),0,10),
                    'customerId'=>(string)$row['customer_id'],'customer'=>(string)$customer['name'],'customerType'=>(string)$customer['customerType'],
                    'machineId'=>(string)$row['machine_id'],'machine'=>wsm_machine_label($row),'fleetNumber'=>(string)($row['fleet_number'] ?? ''),'serialNumber'=>(string)($row['serial_number'] ?? ''),
                    'serviceType'=>(string)($row['source_type'] ?? 'Breakdown Case'),'hourMeter'=>null,
                    'recordedBy'=>(string)($row['current_department'] ?? 'Workshop'),
                    'details'=>trim((string)($row['current_stage'] ?? '') . (($row['blocker_reason'] ?? '') !== '' ? ' · ' . (string)$row['blocker_reason'] : '')),
                    'status'=>(string)($row['status'] ?? 'OPEN'),'closedAt'=>$row['closed_at'] ?? null,
                ];
            }
        }
    }

    if ($reportType === 'lube') {
        if (belm_user_has_named_role($user, ['Technician']) && !belm_user_has_named_role($user, ['Super Admin', 'Engineer', 'Workshop Manager'])) json_error('Machinery costs are not shown to Technicians.', 403); // V1100
        // V973: Machinery Cost Report - every cost a machine consumed, grouped per machine
        // into Spares / Filters / Fuel / Engine oil / Hydraulic oil / Coolant (+ Other).
        if (wsm_table_exists($pdo, 'usage_logs')) {
            $params = [];
            $sql = "SELECT u.id,u.customer_id,u.machine_id,u.date,u.category,u.description,u.part_number,u.quantity,u.unit,u.unit_price,u.cost,u.logged_by,
                           c.name AS customer_name,m.brand,m.model,m.machine_type,m.fleet_number,m.serial_number,m.reg_number
                    FROM usage_logs u
                    JOIN customers c ON c.id=u.customer_id
                    JOIN machines m ON m.id=u.machine_id
                    WHERE c.deleted_at IS NULL AND m.deleted_at IS NULL";
            $sql .= wsm_in_clause($customerIds, $params, 'u.customer_id');
            if ($from !== null) { $sql .= ' AND u.date >= ?'; $params[] = $from; }
            if ($to !== null) { $sql .= ' AND u.date <= ?'; $params[] = $to; }
            $sql .= ' ORDER BY u.date DESC,u.created_at DESC';
            $stmt = $pdo->prepare($sql); $stmt->execute($params);
            $byMachine = [];
            foreach ($stmt->fetchAll() as $row) {
                $mid = (string)$row['machine_id'];
                $customer = $customerMap[(string)$row['customer_id']] ?? ['name'=>$row['customer_name'],'customerType'=>'NON_PERMANENT'];
                if (!isset($byMachine[$mid])) {
                    $byMachine[$mid] = [
                        'id'=>$mid,'machineId'=>$mid,'customerId'=>(string)$row['customer_id'],'customer'=>(string)$customer['name'],'customerType'=>(string)$customer['customerType'],
                        'machine'=>wsm_machine_label($row),'fleetNumber'=>(string)($row['fleet_number'] ?? ''),'serialNumber'=>(string)($row['serial_number'] ?? ''),
                        'buckets'=>array_fill_keys(WSM_COST_BUCKETS, ['cost'=>0.0,'qty'=>0.0,'unit'=>'']),'totalCost'=>0.0,'entries'=>[],
                        'date'=>(string)$row['date'],'serviceType'=>'Machinery Cost','recordedBy'=>'','status'=>'RECORDED',
                    ];
                }
                $bk = wsm_cost_bucket((string)($row['category'] ?? ''), (string)($row['description'] ?? ''));
                $cost = (float)($row['cost'] ?? 0); $qty = $row['quantity'] !== null ? (float)$row['quantity'] : 0.0; $unit = trim((string)($row['unit'] ?? ''));
                $byMachine[$mid]['buckets'][$bk]['cost'] += $cost;
                $byMachine[$mid]['buckets'][$bk]['qty'] += $qty;
                if ($unit !== '' && $byMachine[$mid]['buckets'][$bk]['unit'] === '') $byMachine[$mid]['buckets'][$bk]['unit'] = $unit;
                $byMachine[$mid]['totalCost'] += $cost;
                $byMachine[$mid]['entries'][] = ['date'=>(string)$row['date'],'group'=>$bk,'category'=>(string)($row['category'] ?? ''),'description'=>(string)($row['description'] ?? ''),'partNumber'=>(string)($row['part_number'] ?? ''),'quantity'=>$row['quantity'] !== null ? (float)$row['quantity'] : null,'unit'=>$unit,'cost'=>$cost,'recordedBy'=>(string)($row['logged_by'] ?? '')];
            }
            foreach ($byMachine as $m) { $m['cost'] = $m['totalCost']; $m['details'] = 'Total cost ' . number_format($m['totalCost'], 0); $rows[] = $m; }
            usort($rows, static fn(array $a, array $b): int => $b['totalCost'] <=> $a['totalCost']);
        }
    }

    $customerId = trim((string)($_GET['customerId'] ?? ''));
    $customerType = strtoupper(trim((string)($_GET['customerType'] ?? 'ALL')));
    if (!in_array($customerType,['ALL','PERMANENT','NON_PERMANENT'],true)) $customerType='ALL';
    return [
        'ok'=>true,'reportType'=>$reportType,'from'=>$from,'to'=>$to,
        'customerId'=>$customerId,'customerType'=>$customerType,
        'customers'=>$customers,'rows'=>$rows,'total'=>count($rows),'generatedAt'=>gmdate('c'),
    ];
}

function wsm_csv_cell($value): string {
    $text = (string)($value ?? '');
    return '"' . str_replace('"','""',$text) . '"';
}

function wsm_output_report_export(array $data, string $format): void {
    $typeLabels = ['maintenance'=>'Maintenance Report','breakdown'=>'Breakdown Case Report','lube'=>'Machinery Cost Report'];
    $title = $typeLabels[$data['reportType']] ?? 'Service & Maintenance Report';
    $customerLabel = 'All customers';
    if ($data['customerId'] !== '') {
        foreach ($data['customers'] as $c) if ((string)$c['id'] === $data['customerId']) { $customerLabel = (string)$c['name']; break; }
    }
    if ($data['customerType'] !== 'ALL') $customerLabel .= ' · ' . str_replace('_',' ', $data['customerType']);
    $period = ($data['from'] ?: 'Beginning') . ' to ' . ($data['to'] ?: 'Today');
    if (($data['reportType'] ?? '') === 'lube' && trim((string)($_GET['machineId'] ?? '')) !== '') {
        // V975: one machine - every entry plus totals by usage group and by date.
        $mid = trim((string)$_GET['machineId']); $m = null;
        foreach ($data['rows'] as $r) if ((string)$r['machineId'] === $mid) { $m = $r; break; }
        if ($m === null) json_error('No machinery cost records for this machine in the selected period.', 404);
        $gl = ['spares'=>'Spares','filters'=>'Filters','fuel'=>'Fuel','engineOil'=>'Engine oil','hydraulicOil'=>'Hydraulic oil','coolant'=>'Coolant','other'=>'Other'];
        $byG = []; $byD = []; $ent = $m['entries']; usort($ent, static fn($a,$b) => strcmp((string)$a['date'], (string)$b['date']));
        foreach ($ent as $x) { $g = $gl[$x['group']] ?? $x['group']; $d = substr((string)$x['date'],0,10); $byG[$g] = ($byG[$g] ?? 0) + (float)$x['cost']; $byD[$d] = ($byD[$d] ?? 0) + (float)$x['cost']; }
        $qtyTxt = static fn($x) => $x['quantity'] !== null ? rtrim(rtrim(number_format((float)$x['quantity'], 2, '.', ''), '0'), '.') . ($x['unit'] ? ' ' . $x['unit'] : '') : '';
        $label = trim($m['machine'] . ($m['fleetNumber'] !== '' ? ' #' . $m['fleetNumber'] : ''));
        if ($format === 'csv') {
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="BELM-machinery-cost-' . preg_replace('/[^A-Za-z0-9._-]+/', '-', $m['fleetNumber'] ?: $mid) . '.csv"');
            $out = static function(array $r) { echo implode(',', array_map('wsm_csv_cell', $r)) . "\r\n"; };
            $out(['Machine',$label,'Customer',$m['customer'],'Period',$period]);
            $out(['Date','Group','Part No.','Description','Quantity','Cost (TZS)','Recorded by']);
            foreach ($ent as $x) $out([substr((string)$x['date'],0,10), $gl[$x['group']] ?? $x['group'], $x['partNumber'] ?? '', $x['description'], $qtyTxt($x), round((float)$x['cost']), $x['recordedBy'] ?? '']);
            $out(['TOTAL','','','','',round((float)$m['totalCost']),'']);
            $out([]); $out(['TOTAL BY USAGE','Cost (TZS)']);
            foreach ($byG as $k => $v) $out([$k, round($v)]);
            $out([]); $out(['TOTAL BY DATE','Cost (TZS)']);
            foreach ($byD as $k => $v) $out([$k, round($v)]);
            exit;
        }
        $n = static fn($v) => number_format((float)$v, 0);
        $pdf = [['DATE','GROUP','PART NO.','DESCRIPTION','QTY','COST (TZS)']];
        foreach ($ent as $x) $pdf[] = [substr((string)$x['date'],0,10), $gl[$x['group']] ?? $x['group'], (string)($x['partNumber'] ?? ''), (string)$x['description'], $qtyTxt($x), $n($x['cost'])];
        $pdf[] = ['TOTAL','','','','',$n($m['totalCost'])];
        $pdf[] = ['TOTAL BY USAGE','','','','',''];
        foreach ($byG as $k => $v) $pdf[] = ['',$k,'','','',$n($v)];
        $pdf[] = ['TOTAL BY DATE','','','','',''];
        foreach ($byD as $k => $v) $pdf[] = [$k,'','','','',$n($v)];
        output_table_pdf('BELM-machinery-cost-' . preg_replace('/[^A-Za-z0-9._-]+/', '-', $m['fleetNumber'] ?: $mid) . '.pdf', 'Machinery Cost - ' . $label, ['Customer: '.$m['customer'],'Period: '.$period,'Amounts in TZS','Generated: '.date('d/m/Y H:i')], $pdf);
        exit;
    }
    if (($data['reportType'] ?? '') === 'lube') {
        $heads = ['Customer','Machine','Fleet No.','Spares','Filters','Fuel','Engine oil','Hydraulic oil','Coolant','Other','Total cost (TZS)'];
        $line = static function(array $r): array { $o = [(string)$r['customer'],(string)$r['machine'],(string)$r['fleetNumber']]; foreach (WSM_COST_BUCKETS as $k) $o[] = round((float)$r['buckets'][$k]['cost']); $o[] = round((float)$r['totalCost']); return $o; };
        $tot = array_fill_keys(WSM_COST_BUCKETS, 0.0); $grand = 0.0;
        foreach ($data['rows'] as $r) { foreach (WSM_COST_BUCKETS as $k) $tot[$k] += (float)$r['buckets'][$k]['cost']; $grand += (float)$r['totalCost']; }
        $totLine = ['TOTAL','',''];
        foreach (WSM_COST_BUCKETS as $k) $totLine[] = round($tot[$k]); $totLine[] = round($grand);
        if ($format === 'csv') {
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="BELM-machinery-cost-report.csv"');
            echo implode(',', array_map('wsm_csv_cell', $heads)) . "\r\n";
            foreach ($data['rows'] as $r) echo implode(',', array_map('wsm_csv_cell', $line($r))) . "\r\n";
            echo implode(',', array_map('wsm_csv_cell', $totLine)) . "\r\n";
            exit;
        }
        $pdfRows = [['MACHINE','SPARES','FILTERS','FUEL','ENG OIL','HYD OIL','COOLANT','OTHER','TOTAL']];
        $n = static fn($v) => number_format((float)$v, 0);
        foreach ($data['rows'] as $r) { $x = [trim($r['machine'].' '.($r['fleetNumber'] !== '' ? '#'.$r['fleetNumber'] : '').' ('.$r['customer'].')')]; foreach (WSM_COST_BUCKETS as $k) $x[] = $n($r['buckets'][$k]['cost']); $x[] = $n($r['totalCost']); $pdfRows[] = $x; }
        $x = ['TOTAL']; foreach (WSM_COST_BUCKETS as $k) $x[] = $n($tot[$k]); $x[] = $n($grand); $pdfRows[] = $x;
        output_table_pdf('BELM-machinery-cost-report.pdf', $title, ['Customer: '.$customerLabel,'Period: '.$period,'Machines: '.count($data['rows']),'Amounts in TZS','Generated: '.date('d/m/Y H:i')], $pdfRows);
        exit;
    }
    if ($format === 'csv') {
        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="BELM-' . $data['reportType'] . '-report.csv"');
        echo implode(',', array_map('wsm_csv_cell',['Date','Customer','Customer Type','Machine','Fleet No.','Type','Details','Status','Recorded By','Amount/Cost'])) . "\r\n";
        foreach ($data['rows'] as $row) {
            echo implode(',', array_map('wsm_csv_cell',[
                $row['date'] ?? '',$row['customer'] ?? '',$row['customerType'] ?? '',$row['machine'] ?? '',$row['fleetNumber'] ?? '',$row['serviceType'] ?? '',$row['details'] ?? '',$row['status'] ?? '',$row['recordedBy'] ?? '',$row['cost'] ?? ''
            ])) . "\r\n";
        }
        exit;
    }
    $pdfRows = [];
    $pdfRows[] = ['DATE','CUSTOMER','MACHINE','TYPE / DETAILS','STATUS'];
    foreach ($data['rows'] as $row) {
        $pdfRows[] = [
            (string)($row['date'] ?? '—'),
            (string)($row['customer'] ?? '—') . ' [' . (string)($row['customerType'] ?? '') . ']',
            trim((string)($row['machine'] ?? '—') . ' ' . ((string)($row['fleetNumber'] ?? '') !== '' ? '#'.(string)$row['fleetNumber'] : '')),
            trim((string)($row['serviceType'] ?? '') . ' · ' . (string)($row['details'] ?? '')),
            (string)($row['status'] ?? '—'),
        ];
    }
    output_table_pdf('BELM-' . $data['reportType'] . '-report.pdf', $title, ['Customer: '.$customerLabel,'Period: '.$period,'Records: '.count($data['rows']),'Generated: '.date('d/m/Y H:i')], $pdfRows);
}

function wsm_ensure_petty_cash(PDO $pdo): void {
    $pdo->exec("CREATE TABLE IF NOT EXISTS belm_workshop_petty_cash_entries (
        id VARCHAR(64) PRIMARY KEY,entry_type VARCHAR(16) NOT NULL,amount NUMERIC(14,2) NOT NULL,
        category VARCHAR(80) NULL,description VARCHAR(255) NULL,reference VARCHAR(120) NULL,
        transaction_date DATE NULL,created_by VARCHAR(64) NULL,created_by_name VARCHAR(160) NULL,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
    )");
    $pdo->exec("ALTER TABLE belm_workshop_petty_cash_entries ADD COLUMN IF NOT EXISTS transaction_date DATE NULL");
    $pdo->exec("ALTER TABLE belm_workshop_petty_cash_entries ADD COLUMN IF NOT EXISTS customer_id VARCHAR(36) NULL");
    $pdo->exec("ALTER TABLE belm_workshop_petty_cash_entries ADD COLUMN IF NOT EXISTS machine_id VARCHAR(36) NULL");
    $pdo->exec("ALTER TABLE belm_workshop_petty_cash_entries ADD COLUMN IF NOT EXISTS receipt_photo_data TEXT NULL");
    $pdo->exec("ALTER TABLE belm_workshop_petty_cash_entries ADD COLUMN IF NOT EXISTS receipt_photo_mime VARCHAR(60) NULL");
    $pdo->exec("ALTER TABLE belm_workshop_petty_cash_entries ADD COLUMN IF NOT EXISTS receipt_photo_name VARCHAR(255) NULL");
    $pdo->exec("ALTER TABLE belm_workshop_petty_cash_entries ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NULL");
    $pdo->exec("ALTER TABLE belm_workshop_petty_cash_entries ADD COLUMN IF NOT EXISTS items_json TEXT NULL");
    $pdo->exec("CREATE INDEX IF NOT EXISTS idx_belm_workshop_petty_cash_transaction_date ON belm_workshop_petty_cash_entries(transaction_date DESC)");
}

function wsm_petty_totals(PDO $pdo): array {
    $funded = (float)$pdo->query("SELECT COALESCE(SUM(amount),0) FROM belm_workshop_petty_cash_entries WHERE entry_type='FUND'")->fetchColumn();
    $used = (float)$pdo->query("SELECT COALESCE(SUM(amount),0) FROM belm_workshop_petty_cash_entries WHERE entry_type='EXPENSE'")->fetchColumn();
    return ['totalFunded'=>$funded,'totalUsed'=>$used,'balance'=>$funded-$used];
}

function wsm_receipt_payload(array $body): array {
    $dataUrl = trim((string)($body['receiptPhoto'] ?? ''));
    if ($dataUrl === '') return [null,null,null];
    if (!preg_match('#^data:(application/pdf|image/jpeg|image/png|image/webp);base64,(.+)$#s', $dataUrl, $m)) json_error('Receipt must be PDF, JPG, PNG or WebP.', 422);
    $binary = base64_decode($m[2], true);
    if ($binary === false) json_error('Receipt file is damaged.', 422);
    if (strlen($binary) > 8 * 1024 * 1024) json_error('Receipt must be 8 MB or smaller.', 422);
    $name = preg_replace('/[^A-Za-z0-9._-]+/','-',trim((string)($body['receiptName'] ?? 'receipt'))) ?: 'receipt';
    return [base64_encode($binary),(string)$m[1],substr($name,0,255)];
}

function wsm_validate_customer_machine(PDO $pdo, string $customerId, string $machineId): void {
    if ($machineId === '') return;
    $stmt = $pdo->prepare('SELECT customer_id FROM machines WHERE id=? AND deleted_at IS NULL LIMIT 1');
    $stmt->execute([$machineId]);
    $owner = $stmt->fetchColumn();
    if (!$owner) json_error('Selected machine was not found.', 422);
    if ($customerId !== '' && (string)$owner !== $customerId) json_error('Selected machine does not belong to the selected customer.', 422);
}


// V985: itemised workshop expense (Spares / Oil / Fuel / Grease ... with description, part number, qty, unit price).
function wsm_petty_items(array $raw): array {
    $allowed=['Spares','Oil','Fuel','Grease','Coolant','Filters','Tools','Transport','Other'];
    $items=[];
    foreach ($raw as $i=>$it) {
        if (!is_array($it)) continue;
        $cat=trim((string)($it['category'] ?? '')); $desc=trim((string)($it['description'] ?? '')); $pn=trim((string)($it['partNumber'] ?? ''));
        $qty=(float)($it['qty'] ?? 0); $price=(float)($it['unitPrice'] ?? 0);
        if ($cat==='' && $desc==='' && $qty==0 && $price==0) continue;
        $n=count($items)+1;
        if (!in_array($cat,$allowed,true)) json_error("Item $n: choose a category.",422);
        if ($desc==='') json_error("Item $n: description is required.",422);
        if (!($qty>0) || $qty>1000000) json_error("Item $n: quantity must be greater than zero.",422);
        if ($price<0 || $price>1000000000) json_error("Item $n: price is not valid.",422);
        if (mb_strlen($desc)>150 || mb_strlen($pn)>60) json_error("Item $n is too long.",422);
        $size=trim((string)($it['size'] ?? '')); $kg=trim((string)($it['kg'] ?? '')); $purpose=trim((string)($it['purpose'] ?? '')); $mid=trim((string)($it['machineId'] ?? ''));
        if ($purpose==='') json_error("Item $n: write which machine it is for or which problem it solves.",422);
        if (mb_strlen($size)>60 || mb_strlen($purpose)>200) json_error("Item $n is too long.",422);
        if ($kg!=='' && (!is_numeric($kg) || (float)$kg<0 || (float)$kg>1000000)) json_error("Item $n: Kg is not valid.",422);
        $mlabel='';
        if ($mid!=='') {
            $ms=db()->prepare('SELECT brand,model,machine_type,fleet_number FROM machines WHERE id=? AND deleted_at IS NULL'); $ms->execute([$mid]); $mr=$ms->fetch();
            if (!$mr) json_error("Item $n: machine not found.",422);
            $mlabel=trim(trim((string)$mr['brand']).' '.trim((string)$mr['model'])) ?: (string)$mr['machine_type']; if (!empty($mr['fleet_number'])) $mlabel.=' · '.$mr['fleet_number'];
        }
        $items[]=['category'=>$cat,'description'=>$desc,'partNumber'=>$pn,'size'=>$size,'kg'=>$kg===''?null:(float)$kg,'qty'=>$qty,'unitPrice'=>round($price,2),'total'=>round($qty*$price,2),'machineId'=>$mid,'machine'=>$mlabel,'purpose'=>$purpose];
    }
    return $items;
}

// V1029: tell Admin and Procurement about every Petty Cash deposit / purchase.
function wsm_petty_notify(array $user, string $id, string $type, string $reference, float $amount, string $description, array $items, bool $edited, float $balance): void {
    $who = (string)($user['name'] ?? 'BELM Workshop');
    $fmt = static fn(float $n): string => 'TZS ' . number_format($n, 2);
    if ($type === 'FUND') {
        $subject = 'PETTY CASH DEPOSIT - ' . $fmt($amount) . ($reference !== '' ? ' - ' . $reference : '');
        $msg = ($edited ? 'Deposit updated' : 'Deposit recorded') . ' by ' . $who . ".\nAmount: " . $fmt($amount) . "\nReference: " . $reference . "\nNote: " . $description . "\nPetty Cash balance: " . $fmt($balance);
    } else {
        $subject = 'PETTY CASH PURCHASE - ' . $fmt($amount) . ($reference !== '' ? ' - ' . $reference : '');
        $lines = [];
        foreach ($items as $it) {
            $lines[] = '- ' . $it['category'] . ': ' . $it['description'] . ($it['partNumber'] !== '' ? ' (P/N ' . $it['partNumber'] . ')' : '') . ' x' . rtrim(rtrim(number_format((float)$it['qty'], 2, '.', ''), '0'), '.') . ' = ' . $fmt((float)$it['total']) . ($it['purpose'] !== '' ? ' [' . $it['purpose'] . ']' : '');
        }
        $msg = ($edited ? 'Purchase updated' : 'Purchase recorded') . ' by ' . $who . ".\nVoucher: " . $reference . "\nTotal: " . $fmt($amount) . "\n" . ($lines ? implode("\n", $lines) : $description) . "\nPetty Cash balance: " . $fmt($balance) . "\nOpen the Petty Cash page to download the receipt / voucher.";
    }
    $url = '/concept-dashboards/11-workshop-manager/service-maintenance.html?view=petty';
    foreach (['super_admin', 'procurement'] as $role) {
        belm_role_communication_insert(null, 'BELM', 'staff:' . (string)($user['id'] ?? ''), $who, 'workshop_manager', 'BELM', $role, $subject, $msg, 'ATTENTION', 'petty_cash', $id, null, $url);
    }
}

function wsm_petty_one(PDO $pdo, string $id): ?array {
    foreach (wsm_petty_entries($pdo) as $e) if ($e['id'] === $id) return $e;
    return null;
}

function wsm_petty_entries(PDO $pdo): array {
    $rows = $pdo->query("SELECT p.id,p.entry_type,p.amount,p.category,p.description,p.reference,p.transaction_date,p.customer_id,p.machine_id,
                                p.receipt_photo_mime,p.receipt_photo_name,p.created_by_name,p.created_at,p.updated_at,p.items_json,
                                c.name AS customer_name,m.brand,m.model,m.machine_type,m.fleet_number
                         FROM belm_workshop_petty_cash_entries p
                         LEFT JOIN customers c ON c.id=p.customer_id
                         LEFT JOIN machines m ON m.id=p.machine_id
                         ORDER BY COALESCE(p.transaction_date,p.created_at::date) DESC,p.created_at DESC LIMIT 500")->fetchAll();
    return array_map(static function(array $r): array {
        return [
            'id'=>(string)$r['id'],'type'=>(string)$r['entry_type'],'amount'=>(float)$r['amount'],'category'=>(string)($r['category'] ?? ''),'description'=>(string)($r['description'] ?? ''),'reference'=>(string)($r['reference'] ?? ''),
            'transactionDate'=>$r['transaction_date'] ?? null,'customerId'=>(string)($r['customer_id'] ?? ''),'customer'=>(string)($r['customer_name'] ?? ''),'machineId'=>(string)($r['machine_id'] ?? ''),
            'machine'=>isset($r['model']) ? wsm_machine_label($r) : '','fleetNumber'=>(string)($r['fleet_number'] ?? ''),'hasReceipt'=>!empty($r['receipt_photo_mime']),'receiptName'=>(string)($r['receipt_photo_name'] ?? ''),
            'createdBy'=>(string)($r['created_by_name'] ?? ''),'createdAt'=>$r['created_at'] ?? null,'updatedAt'=>$r['updated_at'] ?? null,
            'items'=>(json_decode((string)($r['items_json'] ?? ''),true) ?: []),
        ];
    }, $rows);
}


// ---- V969: full Maintenance Report (checklist done by the technician + job card process) ----
function wsm_fmt_dt($v): string { if (!$v) return ''; $t = strtotime((string)$v); return $t ? date('Y-m-d H:i', $t) : (string)$v; }
function wsm_job_bundle(PDO $pdo, array $j): array {
            $sq = $pdo->prepare("SELECT step_key,note,actor_name,updated_at FROM job_card_progress_steps WHERE job_card_id=? AND is_draft=0");
            $sq->execute([$j['id']]); $st = [];
            foreach ($sq->fetchAll() as $x) $st[$x['step_key']] = $x;
            $note = static fn(string $k, $fallback = '') => trim((string)($st[$k]['note'] ?? '')) ?: trim((string)$fallback);
            $at = static fn(string $k, $fallback = null) => wsm_fmt_dt($st[$k]['updated_at'] ?? $fallback);
            $out = [
                'jobCardNo'=>(string)$j['job_card_no'],'title'=>(string)($j['title'] ?? ''),'status'=>(string)$j['status'],'priority'=>(string)($j['priority'] ?? ''),
                'technician'=>(string)($j['technician_name'] ?? ''),
                'process'=>[
                    ['step'=>'1. Active Job Card','at'=>wsm_fmt_dt($j['issued_at'] ?? $j['created_at']),'by'=>(string)($j['issued_by_name'] ?? ''),'text'=>(string)($j['title'] ?? '')],
                    ['step'=>'2. Diagnosis / Inspection','at'=>$at('INITIAL_INSPECTION', $j['started_at'] ?? null),'by'=>(string)($st['INITIAL_INSPECTION']['actor_name'] ?? $j['technician_name'] ?? ''),'text'=>$note('INITIAL_INSPECTION')],
                    ['step'=>'3. Diagnosis / Inspection Report','at'=>$at('FINDINGS_REPORT', $j['diagnosis_at'] ?? null),'by'=>(string)($st['FINDINGS_REPORT']['actor_name'] ?? $j['technician_name'] ?? ''),'text'=>$note('FINDINGS_REPORT', $j['diagnosis'] ?? '')],
                    ['step'=>'4. Maintenance','at'=>$at('SOLUTION', $j['maintenance_at'] ?? null),'by'=>(string)($st['SOLUTION']['actor_name'] ?? $j['technician_name'] ?? ''),'text'=>$note('SOLUTION', $j['work_done'] ?? '')],
                    ['step'=>'5. Test','at'=>$at('TEST', $j['testing_at'] ?? null),'by'=>(string)($st['TEST']['actor_name'] ?? $j['technician_name'] ?? ''),'text'=>$note('TEST', $j['test_result'] ?? '')],
                    ['step'=>'6. Complete Maintenance','at'=>$at('SOLVED', $j['completed_at'] ?? null),'by'=>(string)($st['SOLVED']['actor_name'] ?? $j['technician_name'] ?? ''),'text'=>$note('SOLVED', $j['completion_note'] ?? '')],
                ],
            ];
    $spq = $pdo->prepare("SELECT spare_name,part_number,quantity,unit,status FROM breakdown_spare_requests WHERE job_card_id=? ORDER BY requested_at");
    try { $spq->execute([$j['id']]); $out['spares'] = array_map(static fn($x)=>trim($x['spare_name'].($x['part_number']?' ['.$x['part_number'].']':'').' x'.rtrim(rtrim((string)$x['quantity'],'0'),'.').($x['unit']?' '.$x['unit']:'').' ('.$x['status'].')'), $spq->fetchAll()); } catch (Throwable $e) { $out['spares'] = []; }
    return $out;
}
function wsm_report_detail(PDO $pdo, string $id, string $machineId, string $date): array {
    $cr = null;
    if (strpos($id, 'JC-MNT-') === 0) {
        $jq = $pdo->prepare('SELECT j.*, m.brand, m.model, m.machine_type, m.fleet_number, m.serial_number, c.name AS customer_name FROM digital_job_cards j JOIN machines m ON m.id=j.machine_id JOIN customers c ON c.id=j.customer_id WHERE j.id=?');
        $jq->execute([substr($id, 7)]); $j = $jq->fetch();
        if (!$j) json_error('Report not found.', 404);
        return ['id'=>$id,'date'=>substr((string)($j['completed_at'] ?: $j['updated_at']), 0, 10),'customer'=>(string)$j['customer_name'],'machine'=>wsm_machine_label($j),'fleetNumber'=>(string)($j['fleet_number'] ?? ''),'serialNumber'=>(string)($j['serial_number'] ?? ''),'serviceType'=>'Job Card Maintenance','hourMeter'=>null,'recordedBy'=>trim((string)($j['technician_name'] ?? '')) ?: 'Technician','overallStatus'=>'COMPLETED','requirementsDone'=>'','checklist'=>[],'jobCards'=>[wsm_job_bundle($pdo, $j)]];
    }
    if ($id !== '') {
        $q = $pdo->prepare('SELECT * FROM checklist_reports WHERE id=?'); $q->execute([$id]); $cr = $q->fetch() ?: null;
        if ($cr) $machineId = (string)$cr['machine_id'];
    }
    if ($machineId === '') json_error('Report not found.', 404);
    $mq = $pdo->prepare('SELECT m.*, c.name AS customer_name FROM machines m JOIN customers c ON c.id=m.customer_id WHERE m.id=?');
    $mq->execute([$machineId]); $m = $mq->fetch();
    if (!$m) json_error('Machine not found.', 404);
    $entry = [];
    $hist = !empty($m['service_history']) ? json_decode((string)$m['service_history'], true) : [];
    foreach (is_array($hist) ? $hist : [] as $e) {
        if (!is_array($e)) continue;
        $eid = trim((string)($e['reportId'] ?? '')) ?: 'MNT-' . substr(sha1($machineId.'|'.trim((string)($e['date'] ?? '')).'|'.(string)($e['serviceType'] ?? '')), 0, 14);
        if ($eid === $id || ($id === '' && trim((string)($e['date'] ?? '')) === $date)) { $entry = $e; break; }
    }
    if (!$cr && !$entry) json_error('Report not found.', 404);
    $reqs = $entry['requirementsDone'] ?? [];
    if (is_array($reqs)) $reqs = implode(', ', array_map('strval', $reqs));
    $reportDate = $date !== '' ? $date : trim((string)($entry['date'] ?? ($cr['created_at'] ?? '')));
    $answers = [];
    if ($cr) {
        $aq = $pdo->prepare('SELECT label,value,note,safety_level FROM checklist_answers WHERE report_id=?'); $aq->execute([$cr['id']]);
        foreach ($aq->fetchAll() as $a) $answers[] = ['item'=>(string)$a['label'],'result'=>(string)$a['value'],'level'=>(string)($a['safety_level'] ?? ''),'note'=>(string)($a['note'] ?? '')];
    }
    $jobs = [];
    $day = substr((string)$reportDate, 0, 10);
    if ($day !== '' && wsm_table_exists($pdo, 'digital_job_cards')) {
        $jq = $pdo->prepare("SELECT * FROM digital_job_cards WHERE machine_id=? AND (created_at::date=?::date OR completed_at::date=?::date) ORDER BY created_at");
        try { $jq->execute([$machineId, $day, $day]); $jrows = $jq->fetchAll(); } catch (Throwable $e) { $jrows = []; }
        foreach ($jrows as $j) {
            $jobs[] = wsm_job_bundle($pdo, $j);
        }
    }
    return [
        'id'=>$id,'date'=>$reportDate,'customer'=>(string)$m['customer_name'],'machine'=>wsm_machine_label($m),'fleetNumber'=>(string)($m['fleet_number'] ?? ''),
        'serialNumber'=>(string)($m['serial_number'] ?? ''),
        'serviceType'=>(string)($entry['serviceType'] ?? 'Service / Maintenance'),
        'hourMeter'=>isset($entry['hourMeterReading']) ? (float)$entry['hourMeterReading'] : ($cr ? (float)$cr['hour_meter_reading'] : null),
        'recordedBy'=>(string)($entry['recordedBy'] ?? ($cr['filled_by'] ?? 'Not recorded')),
        'overallStatus'=>$cr ? (string)$cr['overall_status'] : 'COMPLETED','requirementsDone'=>trim((string)$reqs),
        'checklist'=>$answers,'jobCards'=>$jobs,
    ];
}
function wsm_report_detail_rows(array $d): array {
    $r = [['SECTION','ITEM','RESULT / WORK DONE','BY / DATE']];
    foreach ([['Date',$d['date']],['Customer',$d['customer']],['Machine',trim($d['machine'].' '.$d['fleetNumber'])],['Service type',$d['serviceType']],['Hour meter',$d['hourMeter']!==null?(string)$d['hourMeter']:''],['Technician / recorded by',$d['recordedBy']],['Status',$d['overallStatus']],['Requirements done',$d['requirementsDone']]] as $x) if ((string)$x[1] !== '') $r[] = ['REPORT',$x[0],(string)$x[1],''];
    foreach ($d['checklist'] as $a) $r[] = ['CHECKLIST',$a['item'],trim($a['result'].($a['level']!==''?' ['.$a['level'].']':'').($a['note']!==''?' - '.$a['note']:'')),$d['recordedBy']];
    foreach ($d['jobCards'] as $j) {
        $r[] = ['JOB CARD',$j['jobCardNo'],trim($j['title'].' ('.$j['status'].')'),$j['technician']];
        if (!empty($j['spares'])) $r[] = ['  SPARES','Spares used',implode('; ', $j['spares']),''];
        foreach ($j['process'] as $p) if ($p['text'] !== '' || $p['at'] !== '') $r[] = ['  PROCESS',$p['step'],$p['text'],trim($p['by'].' '.$p['at'])];
    }
    return $r;
}
if ($section === 'report-detail') {
    $d = wsm_report_detail($pdo, trim((string)($_GET['id'] ?? '')), trim((string)($_GET['machineId'] ?? '')), trim((string)($_GET['date'] ?? '')));
    $format = strtolower(trim((string)($_GET['format'] ?? '')));
    if ($action === 'export' && in_array($format, ['pdf','csv'], true)) {
        $rows = wsm_report_detail_rows($d);
        $base = 'BELM-Maintenance-Report-' . preg_replace('/[^A-Za-z0-9._-]+/', '-', trim($d['fleetNumber'] . '-' . substr((string)$d['date'], 0, 10), '-'));
        if ($format === 'csv') {
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="' . $base . '.csv"');
            foreach ($rows as $row) echo implode(',', array_map('wsm_csv_cell', $row)) . "\r\n";
            exit;
        }
        output_table_pdf($base . '.pdf', 'Maintenance Report', ['Generated: ' . date('Y-m-d H:i')], $rows);
    }
    json_out(['report'=>$d]);
}

if ($section === 'reports') {
    $data = wsm_report_payload($pdo);
    if ($action === 'export') {
        $format = strtolower(trim((string)($_GET['format'] ?? 'pdf')));
        wsm_output_report_export($data, $format === 'csv' ? 'csv' : 'pdf');
    }
    json_out($data);
}

if ($section === 'petty-cash') {
    wsm_ensure_petty_cash($pdo);

    if ($method === 'GET' && $action === 'receipt') {
        $id = trim((string)($_GET['id'] ?? ''));
        $stmt = $pdo->prepare('SELECT receipt_photo_data,receipt_photo_mime,receipt_photo_name FROM belm_workshop_petty_cash_entries WHERE id=? LIMIT 1');
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        if (!$row || empty($row['receipt_photo_data']) || empty($row['receipt_photo_mime'])) json_error('Receipt not found.',404);
        $binary = base64_decode((string)$row['receipt_photo_data'], true);
        if ($binary === false) json_error('Receipt file is damaged.',500);
        header('Content-Type: '.(string)$row['receipt_photo_mime']);
        header('Content-Disposition: '.(!empty($_GET['download']) ? 'attachment' : 'inline').'; filename="'.preg_replace('/[^A-Za-z0-9._-]+/','-',(string)($row['receipt_photo_name'] ?: 'receipt')).'"');
        header('Content-Length: '.strlen($binary));
        echo $binary; exit;
    }

    if ($method === 'GET' && $action === 'voucher') {
        $e = wsm_petty_one($pdo, trim((string)($_GET['id'] ?? '')));
        if (!$e) json_error('Petty Cash entry not found.',404);
        $money = static fn($n): string => 'TZS ' . number_format((float)$n, 2);
        $sum = ['Voucher: ' . ($e['reference'] ?: '-'), 'Type: ' . ($e['type'] === 'FUND' ? 'DEPOSIT FROM BELM' : 'WORKSHOP PURCHASE'), 'Date: ' . ($e['transactionDate'] ?: substr((string)$e['createdAt'],0,10)),
                'Customer / Machine: ' . trim(($e['customer'] ?: 'BELM / General') . ' ' . $e['machine']), 'Handled by: ' . ($e['createdBy'] ?: '-'),
                'Receipt attached: ' . ($e['hasReceipt'] ? 'Yes (' . $e['receiptName'] . ')' : 'No'), 'Total: ' . $money($e['amount']), 'Generated: ' . date('d/m/Y H:i')];
        $rows = [['#','CATEGORY','DESCRIPTION','P/N','QTY','UNIT PRICE','TOTAL','FOR']];
        if ($e['items']) { $n = 0; foreach ($e['items'] as $it) $rows[] = [(string)++$n,(string)$it['category'],(string)$it['description'],(string)($it['partNumber'] ?? ''),(string)$it['qty'],number_format((float)$it['unitPrice'],2),number_format((float)$it['total'],2),trim((string)($it['machine'] ?? '') . ' ' . (string)($it['purpose'] ?? ''))]; }
        else $rows[] = ['1',(string)$e['category'],(string)$e['description'],'','1',number_format((float)$e['amount'],2),number_format((float)$e['amount'],2),''];
        $rows[] = ['TOTAL ' . $money($e['amount'])];
        output_table_pdf('BELM-Petty-Cash-Voucher-' . preg_replace('/[^A-Za-z0-9-]+/','-',(string)($e['reference'] ?: 'entry')) . '.pdf', 'BELM Petty Cash Voucher', $sum, $rows);
    }

    if ($method === 'GET' && $action === 'purchase-report') {
        $from = wsm_valid_date((string)($_GET['from'] ?? ''), 'From date'); $to = wsm_valid_date((string)($_GET['to'] ?? ''), 'To date');
        $format = strtolower(trim((string)($_GET['format'] ?? 'pdf')));
        $lines = []; $byCat = []; $grand = 0.0; $count = 0;
        $all = array_reverse(wsm_petty_entries($pdo));
        foreach ($all as $e) {
            if ($e['type'] !== 'EXPENSE') continue;
            $d = (string)($e['transactionDate'] ?: substr((string)$e['createdAt'],0,10));
            if (($from && $d < $from) || ($to && $d > $to)) continue;
            $count++;
            $src = $e['items'] ?: [['category'=>(string)($e['category'] ?: 'Other'),'description'=>(string)$e['description'],'partNumber'=>'','qty'=>1,'unitPrice'=>(float)$e['amount'],'total'=>(float)$e['amount'],'machine'=>'','purpose'=>'']];
            foreach ($src as $it) {
                $cat = (string)($it['category'] ?: 'Other'); $t = (float)$it['total'];
                $byCat[$cat] = ($byCat[$cat] ?? 0) + $t; $grand += $t;
                $lines[] = [$d,(string)$e['reference'],$cat,(string)$it['description'],(string)($it['partNumber'] ?? ''),(string)$it['qty'],(float)$it['unitPrice'],$t,trim(((string)($it['machine'] ?? '') ?: (string)$e['machine']) . ' ' . (string)($it['purpose'] ?? '')),$e['hasReceipt'] ? 'Yes' : 'No',(string)$e['createdBy']];
            }
        }
        $period = ($from ?: 'start') . ' to ' . ($to ?: date('Y-m-d'));
        if ($format === 'csv') {
            header('Content-Type: text/csv; charset=utf-8'); header('Content-Disposition: attachment; filename="BELM-Petty-Cash-Purchase-Report.csv"');
            echo implode(',',array_map('wsm_csv_cell',['Date','Voucher','Category','Item','Part Number','Qty','Unit Price','Total','Machine / Purpose','Receipt','Handled By'])) . "\r\n";
            foreach ($lines as $l) echo implode(',',array_map('wsm_csv_cell',$l)) . "\r\n";
            echo implode(',',array_map('wsm_csv_cell',['TOTAL','','','','','','',$grand,'','',''])) . "\r\n"; exit;
        }
        $rows = [['DATE','VOUCHER','CATEGORY','ITEM','QTY','TOTAL','FOR / RECEIPT']];
        foreach ($lines as $l) $rows[] = [$l[0],$l[1],$l[2],$l[3] . ($l[4] !== '' ? ' (P/N ' . $l[4] . ')' : ''),$l[5],number_format($l[7],2),trim($l[8]) . ' / receipt ' . $l[9]];
        foreach ($byCat as $c => $t) $rows[] = ['SUBTOTAL ' . $c . ': TZS ' . number_format($t,2)];
        $rows[] = ['GRAND TOTAL: TZS ' . number_format($grand,2)];
        output_table_pdf('BELM-Petty-Cash-Purchase-Report.pdf','BELM Petty Cash Purchase Report',['Period: ' . $period,'Vouchers: ' . $count,'Total purchases: TZS ' . number_format($grand,2),'Generated: ' . date('d/m/Y H:i')],$rows);
    }

    if ($method === 'GET' && $action === 'export') {
        $format = strtolower(trim((string)($_GET['format'] ?? 'pdf')));
        $entries = wsm_petty_entries($pdo); $totals = wsm_petty_totals($pdo);
        if ($format === 'csv') {
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="BELM-Workshop-Petty-Cash.csv"');
            echo implode(',',array_map('wsm_csv_cell',['Date','Type','Reference','Customer','Machine','Category','Description','Amount','Handled By','Receipt'])) . "\r\n";
            foreach ($entries as $e) echo implode(',',array_map('wsm_csv_cell',[$e['transactionDate'] ?: substr((string)$e['createdAt'],0,10),$e['type'],$e['reference'],$e['customer'],$e['machine'],$e['category'],$e['description'],$e['amount'],$e['createdBy'],$e['hasReceipt'] ? $e['receiptName'] : ''])) . "\r\n";
            exit;
        }
        $rows = [['DATE','TYPE / REF','CUSTOMER / MACHINE','DESCRIPTION','AMOUNT']];
        foreach ($entries as $e) $rows[]=[(string)($e['transactionDate'] ?: substr((string)$e['createdAt'],0,10)),(string)$e['type'].' '.(string)$e['reference'],trim((string)$e['customer'].' '.(string)$e['machine']),trim((string)$e['category'].' · '.(string)$e['description']),number_format((float)$e['amount'],2)];
        output_table_pdf('BELM-Workshop-Petty-Cash.pdf','BELM Workshop Petty Cash',['Balance: TZS '.number_format($totals['balance'],2),'Funded: TZS '.number_format($totals['totalFunded'],2),'Used: TZS '.number_format($totals['totalUsed'],2),'Generated: '.date('d/m/Y H:i')],$rows);
    }

    if ($method === 'POST' || $method === 'PUT') {
        $b = body();
        require_edit_confirmation($user, $b);
        $id = trim((string)($b['id'] ?? $_GET['id'] ?? ''));
        $editing = $method === 'PUT';
        if ($editing && $id === '') json_error('Entry id is required.',422);
        $type = strtoupper(trim((string)($b['type'] ?? 'EXPENSE')));
        if (!in_array($type,['FUND','EXPENSE'],true)) json_error('Entry type must be FUND or EXPENSE.',422);
        $items = [];
        if ($type==='EXPENSE' && is_array($b['items'] ?? null) && $b['items']) {
            $items = wsm_petty_items($b['items']);
            if ($items) {
                $b['amount'] = round(array_sum(array_column($items,'total')),2);
                $cats = array_values(array_unique(array_column($items,'category')));
                $b['category'] = count($cats)===1 ? $cats[0] : 'Mixed';
                if (trim((string)($b['description'] ?? ''))==='') {
                    $b['description'] = mb_substr(implode('; ', array_map(static fn($x)=>$x['category'].': '.$x['description'].($x['partNumber']!==''?' (P/N '.$x['partNumber'].')':'').($x['size']!==''?' '.$x['size']:'').($x['kg']!==null?' '.rtrim(rtrim(number_format($x['kg'],2,'.',''),'0'),'.').'kg':'').' x'.rtrim(rtrim(number_format($x['qty'],2,'.',''),'0'),'.').' - '.($x['machine']!==''?$x['machine'].': ':'').$x['purpose'],$items)),0,255);
                }
            }
        }
        $amount = round((float)($b['amount'] ?? 0),2);
        if ($amount <= 0) json_error('Amount must be greater than zero.',422);
        $description = trim((string)($b['description'] ?? ''));
        $category = trim((string)($b['category'] ?? ''));
        $customerId = trim((string)($b['customerId'] ?? ''));
        $machineId = trim((string)($b['machineId'] ?? ''));
        $transactionDate = wsm_valid_date((string)($b['transactionDate'] ?? date('Y-m-d')), 'Transaction date') ?: date('Y-m-d');
        if ($description === '') json_error('Description is required.',422);
        if (mb_strlen($description)>255 || mb_strlen($category)>80) json_error('Petty Cash entry is too long.',422);
        wsm_validate_customer_machine($pdo,$customerId,$machineId);
        [$receiptData,$receiptMime,$receiptName] = wsm_receipt_payload($b);

        $old = null;
        if ($editing) {
            $stmt=$pdo->prepare('SELECT * FROM belm_workshop_petty_cash_entries WHERE id=? LIMIT 1');$stmt->execute([$id]);$old=$stmt->fetch();
            if (!$old) json_error('Petty Cash entry not found.',404);
            if ($receiptData === null && !empty($old['receipt_photo_data'])) { $receiptData=$old['receipt_photo_data'];$receiptMime=$old['receipt_photo_mime'];$receiptName=$old['receipt_photo_name']; }
        }

        $totals=wsm_petty_totals($pdo);
        $available=$totals['balance'];
        if ($editing && $old) {
            if ((string)$old['entry_type']==='EXPENSE') $available += (float)$old['amount'];
            if ((string)$old['entry_type']==='FUND') $available -= (float)$old['amount'];
        }
        if ($type==='EXPENSE' && $amount > $available + 0.005) json_error('Insufficient BELM Workshop Petty Cash balance.',422);

        $reference = trim((string)($b['reference'] ?? ''));
        if ($type==='EXPENSE' && (!$editing || $reference==='')) {
            $dt=new DateTimeImmutable($transactionDate);$prefix=$dt->format('d-m-y');
            $stmt=$pdo->prepare("SELECT reference FROM belm_workshop_petty_cash_entries WHERE entry_type='EXPENSE' AND transaction_date=? AND reference LIKE ?");
            $stmt->execute([$transactionDate,$prefix.'-%-VR']);$max=0;
            foreach($stmt->fetchAll(PDO::FETCH_COLUMN) as $ref) if(preg_match('/^'.preg_quote($prefix,'/').'-(\d+)-VR$/',(string)$ref,$m)) $max=max($max,(int)$m[1]);
            $reference=sprintf('%s-%02d-VR',$prefix,$max+1);
        }
        if ($type==='FUND' && $reference==='') $reference='PCF-'.date('Ymd-His');

        if ($editing) {
            $stmt=$pdo->prepare('UPDATE belm_workshop_petty_cash_entries SET entry_type=?,amount=?,category=?,description=?,reference=?,transaction_date=?,customer_id=?,machine_id=?,receipt_photo_data=?,receipt_photo_mime=?,receipt_photo_name=?,items_json=?,updated_at=NOW() WHERE id=?');
            $stmt->execute([$type,$amount,$category?:null,$description,$reference?:null,$transactionDate,$customerId?:null,$machineId?:null,$receiptData,$receiptMime,$receiptName,$items?json_encode($items):null,$id]);
            log_activity($user,'belm-workshop-petty-cash-edit','belmWorkshopPettyCash',$id,['amount'=>$amount,'type'=>$type,'customerId'=>$customerId,'machineId'=>$machineId]);
        } else {
            $id=uuid();
            $stmt=$pdo->prepare('INSERT INTO belm_workshop_petty_cash_entries(id,entry_type,amount,category,description,reference,transaction_date,customer_id,machine_id,receipt_photo_data,receipt_photo_mime,receipt_photo_name,created_by,created_by_name,items_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NOW())');
            $stmt->execute([$id,$type,$amount,$category?:null,$description,$reference?:null,$transactionDate,$customerId?:null,$machineId?:null,$receiptData,$receiptMime,$receiptName,$user['id']??null,$user['name']??'BELM Workshop',$items?json_encode($items):null]);
            log_activity($user,'belm-workshop-petty-cash-'.strtolower($type),'belmWorkshopPettyCash',$id,['amount'=>$amount,'type'=>$type,'customerId'=>$customerId,'machineId'=>$machineId]);
        }
        $afterTotals = wsm_petty_totals($pdo);
        wsm_petty_notify($user,$id,$type,(string)$reference,$amount,$description,$items,$editing,(float)$afterTotals['balance']);
        json_out(['ok'=>true,'id'=>$id,'reference'=>$reference,'message'=>$editing?'Petty Cash entry updated.':($type==='FUND'?'Petty Cash deposit saved.':'Workshop expense saved.'),'totals'=>wsm_petty_totals($pdo)],$editing?200:201);
    }

    $customers=wsm_customer_directory($pdo);
    $machines=$pdo->query("SELECT m.id,m.customer_id,m.brand,m.model,m.machine_type,m.fleet_number,m.serial_number FROM machines m JOIN customers c ON c.id=m.customer_id WHERE m.deleted_at IS NULL AND c.deleted_at IS NULL ORDER BY c.name,m.model")->fetchAll();
    $machineRows=array_map(static fn(array $m):array=>['id'=>(string)$m['id'],'customerId'=>(string)$m['customer_id'],'label'=>wsm_machine_label($m),'fleetNumber'=>(string)($m['fleet_number']??''),'serialNumber'=>(string)($m['serial_number']??'')],$machines);
    json_out(['ok'=>true,'scope'=>'BELM_INTERNAL_WORKSHOP','owner'=>'BELM GENERAL TECH LTD',...wsm_petty_totals($pdo),'customers'=>$customers,'machines'=>$machineRows,'entries'=>wsm_petty_entries($pdo)]);
}

json_error('Unknown Service & Maintenance section.',404);
