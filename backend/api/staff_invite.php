<?php
// V1060 - public staff request through a company's private invite link.
//   GET  ?token=...                -> {company}
//   POST {token, fullName, email, phone, requestedRole}  -> request waits for that company's Admin
require_once __DIR__ . '/../config/helpers.php';

const STAFF_INVITE_ROLES = ['workshop_manager', 'store_keeper', 'accounts', 'procurement', 'operator', 'technician'];

function staff_invite_customer(string $token): array {
    $token = trim($token);
    // V1061: the company's single link /app/<company> is the invite; the old random token still works.
    $isSlug = (bool)preg_match('/^[a-z0-9][a-z0-9-]{0,35}$/', strtolower($token));
    if (!$isSlug && !preg_match('/^[a-f0-9]{32}$/', $token)) json_error('This invite link is not valid.', 404);
    $stmt = db()->prepare('SELECT id, name FROM customers WHERE (portal_link = ? OR staff_invite_token = ?) AND deleted_at IS NULL AND is_active = 1');
    $stmt->execute([strtolower($token), $token]);
    $c = $stmt->fetch();
    if (!$c) json_error('This invite link is not valid or was replaced. Ask your company Admin for the new link.', 404);
    return $c;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'GET') {
    $c = staff_invite_customer((string)($_GET['token'] ?? ''));
    json_out(['company' => $c['name'], 'roles' => STAFF_INVITE_ROLES]);
}
if ($method !== 'POST') json_error('Method not allowed.', 405);

$b = body();
if (trim((string)($b['website'] ?? '')) !== '') json_out(['ok' => true], 202); // honeypot
$c = staff_invite_customer((string)($b['token'] ?? ''));
$ip = (string)($_SERVER['REMOTE_ADDR'] ?? '');
assert_not_rate_limited('staff-invite', $ip, 12, 30);
record_failed_attempt('staff-invite', $ip);

$name = trim((string)($b['fullName'] ?? ''));
$email = strtolower(trim((string)($b['email'] ?? '')));
$phone = trim((string)($b['phone'] ?? ''));
$role = strtolower(trim((string)($b['requestedRole'] ?? '')));
if ($name === '' || mb_strlen($name) > 255) json_error('Enter your full name.', 422);
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) json_error('Enter a valid email address.', 422);
if ($phone === '' || mb_strlen($phone) > 50) json_error('Enter your phone number.', 422);
if (!in_array($role, STAFF_INVITE_ROLES, true)) json_error('Choose your role from the list.', 422);

$used = db()->prepare(
    'SELECT 1 FROM customers WHERE LOWER(email) = ? AND deleted_at IS NULL
     UNION ALL SELECT 1 FROM users WHERE LOWER(email) = ? AND deleted_at IS NULL
     UNION ALL SELECT 1 FROM customer_users WHERE LOWER(email) = ?
     UNION ALL SELECT 1 FROM customer_staff_requests WHERE LOWER(email) = ? AND status = \'PENDING\'
     LIMIT 1'
);
$used->execute([$email, $email, $email, $email]);
if ($used->fetch()) json_error('This email is already registered or waiting for approval.', 409);

db()->prepare('INSERT INTO customer_staff_requests (id, customer_id, full_name, email, phone, requested_role, status, submitted_at) VALUES (?,?,?,?,?,?,\'PENDING\',NOW())')
    ->execute([uuid(), $c['id'], $name, $email, $phone, $role]);
json_out(['ok' => true, 'company' => $c['name'], 'message' => 'Request sent. Your company Admin will review it and give you your login details.'], 201);
