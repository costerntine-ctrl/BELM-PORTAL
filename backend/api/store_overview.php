<?php
// V990 - "My Store" read-only overview for the HOD / Admin / Store Keeper / Procurement.
// BELM side  : BELM spare_parts (spares + lubricants) with total received, used and balance.
// Customer   : the customer's own Store ledger (customer_store_items / customer_store_movements).
// GET ?              -> { side, items:[{id,partNumber,name,category,group,size,unit,received,used,balance,reorder,status}], summary }
require_once __DIR__ . '/../config/helpers.php';
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') json_error('Method not allowed', 405);

function so_status(float $bal, float $reorder): string { return $bal <= 0 ? 'OUT' : ($bal <= $reorder ? 'LOW' : 'OK'); }
function so_group(string $category, string $name = ''): string {
    $re = '/\b(oil|oils|lub|lube|lubes|lubricant|lubricants|grease|coolant|fuel|diesel|antifreeze|fluid|fluids|atf)\b|lubric/i';
    $cat = trim($category);
    if ($cat !== '') return preg_match($re, $cat) ? 'LUBES' : 'SPARES';
    return preg_match($re, $name) ? 'LUBES' : 'SPARES';
}
function so_n(float $v): string { return rtrim(rtrim(number_format($v, 2, '.', ''), '0'), '.'); }

$p = current_token_payload();
if (!$p) json_error('Not authenticated', 401);
$items = [];

if (($p['type'] ?? '') === 'customer') {
    $u = require_customer_auth();
    $role = strtolower((string)($u['customerRole'] ?? ''));
    if (!in_array($role, ['admin','workshop_manager','store_keeper','procurement'], true) && ($u['actorType'] ?? '') !== 'owner') json_error('Your role cannot open the Store.', 403);
    $cid = (string)$u['id'];
    $st = db()->prepare("SELECT i.id,i.part_number,i.description,i.unit,i.qty_on_hand,
            COALESCE((SELECT SUM(m.quantity) FROM customer_store_movements m WHERE m.store_item_id=i.id AND m.movement_type='RECEIVE'),0) received,
            COALESCE((SELECT SUM(m.quantity) FROM customer_store_movements m WHERE m.store_item_id=i.id AND m.movement_type='ISSUE'),0) used
          FROM customer_store_items i WHERE i.customer_id=? ORDER BY i.description");
    $st->execute([$cid]);
    foreach ($st->fetchAll() as $r) {
        $bal = (float)$r['qty_on_hand'];
        $items[] = ['id'=>(string)$r['id'],'partNumber'=>(string)$r['part_number'],'name'=>(string)$r['description'],'category'=>'','group'=>so_group('',(string)$r['description']),
            'size'=>'','unit'=>(string)$r['unit'],'received'=>(float)$r['received'],'used'=>abs((float)$r['used']),'balance'=>$bal,'reorder'=>5.0,'status'=>so_status($bal,5.0)];
    }
    $side = 'CUSTOMER';
} else {
    $user = require_auth();
    $role = (string)($user['roleName'] ?? '');
    if (!in_array($role, ['Super Admin','Workshop Manager','Engineer','Store Keeper','Procurement'], true)) require_page_access($user, 'spare-parts');
    $parts = db()->query('SELECT * FROM spare_parts WHERE deleted_at IS NULL ORDER BY name ASC')->fetchAll();
    // received / used from the Store audit trail (stock deltas recorded each time stock changes)
    $in = []; $out = [];
    $lg = db()->query("SELECT entity_id, metadata FROM activity_logs WHERE entity='sparePart' AND action IN ('spare-part-created','spare-part-edited')");
    foreach ($lg->fetchAll() as $r) {
        $m = $r['metadata'] ?? []; if (is_string($m)) { $d = json_decode($m, true); $m = is_array($d) ? $d : []; }
        $b = array_key_exists('stockBefore',$m) ? (float)$m['stockBefore'] : null; $a = array_key_exists('stockAfter',$m) ? (float)$m['stockAfter'] : null;
        $delta = array_key_exists('stockDelta',$m) ? (float)$m['stockDelta'] : (($b!==null && $a!==null) ? $a-$b : null);
        if ($delta === null && $b === null && $a !== null) $delta = $a;
        if ($delta === null) continue;
        $id = (string)$r['entity_id'];
        if ($delta > 0) $in[$id] = ($in[$id] ?? 0) + $delta; else $out[$id] = ($out[$id] ?? 0) + abs($delta);
    }
    foreach ($parts as $r) {
        $bits = [];
        if ($r['length_mm'] !== null) $bits[] = 'L ' . so_n((float)$r['length_mm']);
        if ($r['height_mm'] !== null) $bits[] = 'H ' . so_n((float)$r['height_mm']);
        if ($r['outer_diameter_mm'] !== null) $bits[] = 'OD ' . so_n((float)$r['outer_diameter_mm']);
        if ($r['inner_diameter_mm'] !== null) $bits[] = 'ID ' . so_n((float)$r['inner_diameter_mm']);
        $size = $bits ? implode(' × ', $bits) . ' mm' : '';
        if (!empty($r['thread_size'])) $size = trim($size . ' ' . $r['thread_size']);
        $bal = (float)$r['stock_qty']; $re = (float)($r['reorder_threshold'] ?? 5); $id = (string)$r['id'];
        $items[] = ['id'=>$id,'partNumber'=>(string)$r['part_number'],'name'=>(string)$r['name'],'category'=>(string)($r['category'] ?? ''),'group'=>so_group((string)($r['category'] ?? ''),(string)$r['name']),
            'size'=>$size,'unit'=>'pcs','received'=>(float)($in[$id] ?? $bal + ($out[$id] ?? 0)),'used'=>(float)($out[$id] ?? 0),'balance'=>$bal,'reorder'=>$re,'status'=>so_status($bal,$re)];
    }
    $side = 'BELM';
}
$sum = ['items'=>count($items),'low'=>0,'out'=>0,'spares'=>0,'lubes'=>0];
foreach ($items as $it) { if ($it['status']==='LOW') $sum['low']++; if ($it['status']==='OUT') $sum['out']++; if ($it['group']==='LUBES') $sum['lubes']++; else $sum['spares']++; }
json_out(['side'=>$side,'items'=>$items,'summary'=>$sum]);
