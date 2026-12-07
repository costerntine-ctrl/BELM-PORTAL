<?php
// V934 - Registration & Sales: customers working with BELM (permanent and
// non-permanent) with the services BELM delivered and the spares supplied.
// Staff-only (BELM). Customer tokens are rejected by require_auth().
require_once __DIR__ . '/../config/helpers.php';
$user = require_auth();
require_page_access($user, 'customers');
$method = $_SERVER['REQUEST_METHOD'];
$id = trim((string)($_GET['id'] ?? ''));

const CO_CLASSES = ['PERMANENT', 'NON_PERMANENT'];

// Spares supplied = signed/issued delivery-note lines + sold invoice lines that point at a spare part.
function co_spares_sql(): string {
    return "SELECT customer_id, supplied_at, part_number, description, quantity, source, reference FROM (
        SELECT dn.customer_id, COALESCE(dn.signed_at, dn.delivery_date::timestamptz) AS supplied_at,
               dni.part_number, dni.description, dni.quantity::float AS quantity,
               'Delivery Note' AS source, dn.delivery_note_no AS reference
          FROM delivery_note_items dni
          JOIN delivery_notes dn ON dn.id = dni.delivery_note_id
         WHERE UPPER(COALESCE(dn.status,'')) <> 'DRAFT'
        UNION ALL
        SELECT i.customer_id, i.created_at AS supplied_at,
               ii.part_number, ii.description, ii.quantity::float AS quantity,
               'Invoice' AS source, i.invoice_no AS reference
          FROM invoice_items ii
          JOIN invoices i ON i.id = ii.invoice_id AND i.deleted_at IS NULL
         WHERE ii.spare_part_id IS NOT NULL
    ) sp";
}

if ($method === 'PUT' || $method === 'POST') {
    if ($id === '') json_error('Customer is required.');
    $b = body();
    $class = strtoupper(trim((string)($b['customerClass'] ?? '')));
    if (!in_array($class, CO_CLASSES, true)) json_error('Customer class must be PERMANENT or NON_PERMANENT.');
    $s = db()->prepare('UPDATE customers SET customer_class=?, updated_at=NOW() WHERE id=? AND deleted_at IS NULL');
    $s->execute([$class, $id]);
    if ($s->rowCount() === 0) json_error('Customer not found.', 404);
    log_activity($user, 'customer-class-changed', 'customer', $id, ['customerClass' => $class]);
    json_out(['ok' => true, 'customerClass' => $class]);
}

if ($method !== 'GET') json_error('Unsupported operation.', 405);

if ($id !== '') {
    $c = db()->prepare('SELECT id,name,email,phone,address,customer_class,created_at FROM customers WHERE id=? AND deleted_at IS NULL');
    $c->execute([$id]);
    $customer = $c->fetch();
    if (!$customer) json_error('Customer not found.', 404);

    $m = db()->prepare("SELECT id,brand,model,machine_type,fleet_number FROM machines WHERE customer_id=? AND deleted_at IS NULL ORDER BY brand,model");
    $m->execute([$id]);

    $sv = db()->prepare(
        "SELECT dj.id, dj.title, dj.work_done, dj.fault_description, dj.status, dj.technician_name,
                COALESCE(dj.completed_at, dj.updated_at) AS done_at,
                m.brand, m.model, m.fleet_number
           FROM digital_job_cards dj
           LEFT JOIN machines m ON m.id = dj.machine_id
          WHERE dj.customer_id=? AND UPPER(COALESCE(dj.status,'')) = 'COMPLETED'
          ORDER BY COALESCE(dj.completed_at, dj.updated_at) DESC
          LIMIT 100"
    );
    $sv->execute([$id]);
    $services = array_map(static function ($r) {
        return [
            'id' => $r['id'],
            'service' => $r['title'],
            'workDone' => $r['work_done'] ?: $r['fault_description'],
            'machine' => trim(($r['brand'] ?? '') . ' ' . ($r['model'] ?? '') . (!empty($r['fleet_number']) ? ' (' . $r['fleet_number'] . ')' : '')),
            'technician' => $r['technician_name'],
            'date' => $r['done_at'],
        ];
    }, $sv->fetchAll());

    $sp = db()->prepare(co_spares_sql() . ' WHERE sp.customer_id=? ORDER BY sp.supplied_at DESC NULLS LAST LIMIT 200');
    $sp->execute([$id]);
    $spares = array_map(static function ($r) {
        return [
            'partNumber' => $r['part_number'], 'description' => $r['description'], 'quantity' => (float)$r['quantity'],
            'source' => $r['source'], 'reference' => $r['reference'], 'date' => $r['supplied_at'],
        ];
    }, $sp->fetchAll());

    json_out([
        'customer' => [
            'id' => $customer['id'], 'name' => $customer['name'], 'email' => $customer['email'], 'phone' => $customer['phone'],
            'address' => $customer['address'], 'customerClass' => $customer['customer_class'], 'registeredAt' => $customer['created_at'],
        ],
        'machines' => array_map(static fn($x) => [
            'id' => $x['id'], 'name' => trim(($x['brand'] ?? '') . ' ' . ($x['model'] ?? '')), 'type' => $x['machine_type'], 'fleet' => $x['fleet_number'],
        ], $m->fetchAll()),
        'services' => $services,
        'spares' => $spares,
    ]);
}

$rows = db()->query(
    "SELECT c.id, c.name, c.phone, c.email, c.customer_class, c.created_at,
            (SELECT COUNT(*) FROM machines m WHERE m.customer_id=c.id AND m.deleted_at IS NULL) AS machines,
            (SELECT COUNT(*) FROM digital_job_cards dj WHERE dj.customer_id=c.id AND UPPER(COALESCE(dj.status,''))='COMPLETED') AS services,
            (SELECT MAX(COALESCE(dj.completed_at, dj.updated_at)) FROM digital_job_cards dj WHERE dj.customer_id=c.id AND UPPER(COALESCE(dj.status,''))='COMPLETED') AS last_service,
            COALESCE(sp.lines,0) AS spare_lines, COALESCE(sp.qty,0) AS spare_qty, sp.last_supply
       FROM customers c
       LEFT JOIN (
            SELECT customer_id, COUNT(*) AS lines, SUM(quantity) AS qty, MAX(supplied_at) AS last_supply
              FROM (" . co_spares_sql() . ") x GROUP BY customer_id
       ) sp ON sp.customer_id = c.id
      WHERE c.deleted_at IS NULL
      ORDER BY c.name"
)->fetchAll();

$list = [];
$sum = ['customers' => 0, 'permanent' => 0, 'nonPermanent' => 0, 'services' => 0, 'spareLines' => 0, 'machines' => 0];
foreach ($rows as $r) {
    $class = in_array($r['customer_class'], CO_CLASSES, true) ? $r['customer_class'] : 'PERMANENT';
    $list[] = [
        'id' => $r['id'], 'name' => $r['name'], 'phone' => $r['phone'], 'email' => $r['email'], 'customerClass' => $class,
        'machines' => (int)$r['machines'], 'services' => (int)$r['services'], 'lastService' => $r['last_service'],
        'spareLines' => (int)$r['spare_lines'], 'spareQty' => (float)$r['spare_qty'], 'lastSupply' => $r['last_supply'],
        'registeredAt' => $r['created_at'],
    ];
    $sum['customers']++;
    $sum[$class === 'PERMANENT' ? 'permanent' : 'nonPermanent']++;
    $sum['services'] += (int)$r['services'];
    $sum['spareLines'] += (int)$r['spare_lines'];
    $sum['machines'] += (int)$r['machines'];
}
json_out(['summary' => $sum, 'customers' => $list]);
