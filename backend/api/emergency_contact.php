<?php
// V957: Emergency Contact.
//   GET  /api/emergency-contact[?customerId=]  -> effective contact for the caller (+ editing info for admins)
//   PUT  /api/emergency-contact                -> {scope:'default'|'customer', customerId?, name, phone, title?, note?}
// Stored in system_settings: emergencyContact:default (BELM) and emergencyContact:<customerId> (customer).
// BELM Super Admin / Admin set the BELM default and any customer's contact; a customer's own admin account
// (or customer-managed Admin) sets that customer's contact. Operators and staff only read the effective contact.
require_once __DIR__.'/../config/helpers.php';
$method = $_SERVER['REQUEST_METHOD'];
if (!in_array($method, ['GET', 'PUT', 'POST'], true)) json_error('Method not allowed', 405);
$p = current_token_payload(); if (!$p) json_error('Not authenticated', 401);

function ec_read(string $key): ?array {
    $s = db()->prepare('SELECT "value" FROM system_settings WHERE "key"=?'); $s->execute([$key]);
    $v = $s->fetchColumn(); if ($v === false) return null;
    $d = json_decode((string)$v, true);
    return (is_array($d) && trim((string)($d['phone'] ?? '')) !== '') ? [
        'name' => (string)($d['name'] ?? ''), 'phone' => (string)$d['phone'],
        'title' => (string)($d['title'] ?? ''), 'note' => (string)($d['note'] ?? ''),
    ] : null;
}

$type = (string)($p['type'] ?? '');
$isBelmAdmin = false; $ownCustomer = ''; $canEditOwn = false;
if ($type === 'staff') {
    $u = require_auth(); $role = (string)$u['roleName'];
    if (!empty($u['isCustomerManaged'])) { $ownCustomer = (string)($u['assignedCustomerId'] ?? ''); $canEditOwn = in_array($role, ['Admin', 'Customer Admin'], true); }
    else { $isBelmAdmin = in_array($role, ['Super Admin', 'Admin'], true); $ownCustomer = (string)($u['assignedCustomerId'] ?? ''); }
} elseif ($type === 'customer') {
    $u = require_customer_auth(); $ownCustomer = (string)$u['id']; $canEditOwn = true;
} elseif ($type === 'operator') {
    $s = db()->prepare('SELECT customer_id FROM machine_operators WHERE id=?'); $s->execute([$p['id'] ?? '']);
    $ownCustomer = (string)($s->fetchColumn() ?: '');
} else json_error('Not allowed', 403);

if ($method === 'GET') {
    $cid = $isBelmAdmin ? trim((string)($_GET['customerId'] ?? '')) : $ownCustomer;
    if ($cid === '' && $isBelmAdmin) $cid = '';
    $default = ec_read('emergencyContact:default');
    $customer = $cid !== '' ? ec_read('emergencyContact:' . $cid) : null;
    $out = ['effective' => $customer ?: $default, 'source' => $customer ? 'customer' : ($default ? 'belm' : 'none'),
            'belmDefault' => $default, 'customerContact' => $customer, 'customerId' => $cid,
            'canEditDefault' => $isBelmAdmin, 'canEditCustomer' => $isBelmAdmin ? ($cid !== '') : $canEditOwn];
    if ($isBelmAdmin) {
        $out['customers'] = db()->query("SELECT id, name FROM customers WHERE deleted_at IS NULL ORDER BY name")->fetchAll();
    }
    json_out($out);
}

// PUT / POST
$b = body();
$scope = (string)($b['scope'] ?? 'customer');
$name = trim((string)($b['name'] ?? '')); $phone = trim((string)($b['phone'] ?? ''));
$title = trim((string)($b['title'] ?? '')); $note = trim((string)($b['note'] ?? ''));
if ($scope === 'default') {
    if (!$isBelmAdmin) json_error('Only BELM Admin can set the BELM default emergency contact.', 403);
    $key = 'emergencyContact:default'; $cid = '';
} else {
    $cid = $isBelmAdmin ? trim((string)($b['customerId'] ?? '')) : $ownCustomer;
    if ($cid === '') json_error('Select a customer.', 422);
    if (!$isBelmAdmin && !$canEditOwn) json_error('Only the customer Admin can set the emergency contact.', 403);
    $chk = db()->prepare('SELECT 1 FROM customers WHERE id=? AND deleted_at IS NULL'); $chk->execute([$cid]);
    if (!$chk->fetchColumn()) json_error('Customer not found.', 404);
    $key = 'emergencyContact:' . $cid;
}
if ($phone === '') {
    // Empty phone clears the contact (customer falls back to the BELM default).
    db()->prepare('DELETE FROM system_settings WHERE "key"=?')->execute([$key]);
    json_out(['ok' => true, 'cleared' => true]);
}
if (!preg_match('/^\+?[0-9][0-9 \-()]{4,19}$/', $phone)) json_error('Enter a valid phone number, e.g. +255 700 000 000.', 422);
if (mb_strlen($name) > 80 || mb_strlen($title) > 80 || mb_strlen($note) > 300) json_error('Name, title or note is too long.', 422);
db()->prepare('INSERT INTO system_settings (id,"key","value",updated_at) VALUES (?,?,?,NOW())
               ON CONFLICT ("key") DO UPDATE SET "value"=EXCLUDED."value", updated_at=NOW()')
    ->execute([uuid(), $key, json_encode(['name' => $name, 'phone' => $phone, 'title' => $title, 'note' => $note])]);
json_out(['ok' => true, 'contact' => ['name' => $name, 'phone' => $phone, 'title' => $title, 'note' => $note]]);
