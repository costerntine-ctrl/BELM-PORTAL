<?php
// V1061 - per-company installable app manifest: GET ?slug=<company>
require_once __DIR__ . '/../config/helpers.php';
$slug = strtolower(trim((string)($_GET['slug'] ?? '')));
if (!preg_match('/^[a-z0-9@-]{1,40}$/', $slug)) json_error('Invalid link.', 404);
$name = 'BELM Portal';
if ($slug === 'belm') $name = 'BELM General Tech';
elseif (preg_match('/^[a-z0-9][a-z0-9-]{0,35}$/', $slug)) {
    $st = db()->prepare('SELECT name FROM customers WHERE portal_link = ? AND deleted_at IS NULL AND is_active = 1');
    $st->execute([$slug]);
    $n = $st->fetchColumn();
    if (!$n) json_error('Link not found.', 404);
    $name = (string)$n;
}
header('Content-Type: application/manifest+json; charset=utf-8');
header('Cache-Control: no-cache');
echo json_encode([
    'id' => '/app/' . $slug,
    'name' => $name,
    'short_name' => mb_substr($name, 0, 12),
    'description' => 'Machine operations, maintenance and service workflow',
    'start_url' => '/app/' . $slug,
    'scope' => '/',
    'display' => 'standalone',
    'background_color' => '#184ca7',
    'theme_color' => '#184ca7',
    'icons' => [
        ['src' => '/app-icon-192.png', 'sizes' => '192x192', 'type' => 'image/png', 'purpose' => 'any maskable'],
        ['src' => '/app-icon-512.png', 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'any maskable'],
    ],
], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
