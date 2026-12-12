<?php
// V1052 - "New start" customer clean-up (Super Admin only, Edit PIN + typed confirmation).
// Keeps: ECL(S) ICD, METL CFS, the BELM internal account. Deletes every other customer with its machines and data.
//   GET                       -> preview (who stays, who is deleted, machine counts)
//   POST {editPin, confirm:"FUTA", expectedDelete:<n>} -> delete (one database transaction)
require_once __DIR__ . '/../config/helpers.php';

$user = require_auth();
if (!empty($user['isCustomerManaged']) || strtolower(trim((string)($user['roleName'] ?? ''))) !== 'super admin') json_error('Only the Super Admin can use Data Clean-up.', 403);
$pdo = db();

$keepWhere = "deleted_at IS NULL AND (name ILIKE '%ECL%ICD%' OR name ILIKE '%METL%' OR name ILIKE '%CFS%' OR name ILIKE '%BELM%' OR COALESCE(is_machinery_admin,0) = 1)";

function dc_preview(PDO $pdo, string $keepWhere): array {
    $keep = $pdo->query("SELECT c.id, c.name, (SELECT count(*) FROM machines m WHERE m.customer_id=c.id) AS machines FROM customers c WHERE $keepWhere ORDER BY c.name")->fetchAll();
    $del = $pdo->query("SELECT c.id, c.name, (SELECT count(*) FROM machines m WHERE m.customer_id=c.id) AS machines FROM customers c WHERE c.id NOT IN (SELECT id FROM customers WHERE $keepWhere) ORDER BY c.name")->fetchAll();
    $ecl = 0; $metl = 0;
    foreach ($keep as $k) {
        if (preg_match('/ecl.*icd/i', $k['name'])) $ecl++;
        if (stripos($k['name'], 'metl') !== false || stripos($k['name'], 'cfs') !== false) $metl++;
    }
    return ['keep' => $keep, 'delete' => $del, 'ok' => ($ecl === 1 && $metl === 1), 'eclCount' => $ecl, 'metlCount' => $metl];
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $p = dc_preview($pdo, $keepWhere);
    json_out(['success' => true] + $p);
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') json_error('Method not allowed.', 405);

$b = body();
$pin = trim((string)($b['editPin'] ?? ''));
if ($pin === '') json_error('Enter the Edit PIN.', 403);
assert_not_rate_limited('edit-pin', $user['id'], 8, 15);
$stored = belm_read_stored_pin('adminEditPin', '');
if ($stored === '') $stored = '1234';
if (!hash_equals($stored, $pin)) { record_failed_attempt('edit-pin', $user['id']); json_error('Incorrect PIN. Nothing was deleted.', 403); }
clear_rate_limit('edit-pin', $user['id']);
if (trim((string)($b['confirm'] ?? '')) !== 'FUTA') json_error('Type FUTA to confirm. Nothing was deleted.', 400);

$p = dc_preview($pdo, $keepWhere);
if (!$p['ok']) json_error('Stopped: ECL ICD or METL CFS was not found exactly once (found ' . $p['eclCount'] . ' / ' . $p['metlCount'] . '). Nothing was deleted.', 409);
if ((int)($b['expectedDelete'] ?? -1) !== count($p['delete'])) json_error('The list changed since you reviewed it. Refresh and review again. Nothing was deleted.', 409);
if (!count($p['delete'])) json_out(['success' => true, 'deleted' => 0, 'message' => 'Nothing to delete. Only the customers to keep exist.', 'removed' => []]);

try {
    $pdo->beginTransaction();
    $pdo->exec("CREATE TEMP TABLE keep_customers ON COMMIT DROP AS SELECT id, name FROM customers WHERE $keepWhere");
    $pdo->exec("CREATE TEMP TABLE doomed_customers ON COMMIT DROP AS SELECT id, name FROM customers WHERE id NOT IN (SELECT id FROM keep_customers)");
    $pdo->exec("CREATE TEMP TABLE doomed_machines ON COMMIT DROP AS SELECT id FROM machines WHERE customer_id IN (SELECT id FROM doomed_customers)");
    $pdo->exec("CREATE TEMP TABLE removed_log (tbl text, rows_removed bigint) ON COMMIT DROP");
    $pdo->exec(<<<'SQL'
CREATE FUNCTION pg_temp.del_rows(tbl regclass, cond text, depth int DEFAULT 0) RETURNS void AS $f$
DECLARE fk record; cnt bigint;
BEGIN
  IF depth > 12 THEN RAISE EXCEPTION 'Foreign-key chain too deep at %', tbl; END IF;
  FOR fk IN
    SELECT c.conrelid::regclass AS child, a.attname AS child_col, pa.attname AS parent_col
    FROM pg_constraint c
    JOIN pg_attribute a  ON a.attrelid = c.conrelid  AND a.attnum = c.conkey[1]
    JOIN pg_attribute pa ON pa.attrelid = c.confrelid AND pa.attnum = c.confkey[1]
    WHERE c.contype = 'f' AND c.confrelid = tbl AND c.confdeltype IN ('a','r')
      AND array_length(c.conkey,1) = 1 AND c.conrelid <> tbl
  LOOP
    PERFORM pg_temp.del_rows(fk.child,
      format('%I IN (SELECT %I FROM %s WHERE %s)', fk.child_col, fk.parent_col, tbl, cond), depth+1);
  END LOOP;
  EXECUTE format('DELETE FROM %s WHERE %s', tbl, cond);
  GET DIAGNOSTICS cnt = ROW_COUNT;
  IF cnt > 0 THEN INSERT INTO removed_log VALUES (tbl::text, cnt); END IF;
END $f$ LANGUAGE plpgsql
SQL);
    $pdo->exec(<<<'SQL'
DO $do$
DECLARE t text; conds text;
BEGIN
  FOR t IN SELECT DISTINCT table_name::text FROM information_schema.columns
           WHERE table_schema='public' AND column_name IN ('customer_id','machine_id')
             AND table_name NOT IN ('customers','machines') ORDER BY 1 LOOP
    conds := concat_ws(' OR ',
      CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=t AND column_name='customer_id')
           THEN 'customer_id::text IN (SELECT id::text FROM doomed_customers)' END,
      CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=t AND column_name='machine_id')
           THEN 'machine_id::text IN (SELECT id::text FROM doomed_machines)' END);
    PERFORM pg_temp.del_rows(format('public.%I', t)::regclass, conds);
  END LOOP;
  PERFORM pg_temp.del_rows('public.machines'::regclass, 'id::text IN (SELECT id::text FROM doomed_machines)');
  PERFORM pg_temp.del_rows('public.customers'::regclass, 'id::text IN (SELECT id::text FROM doomed_customers)');
END $do$
SQL);
    $removed = $pdo->query("SELECT tbl, rows_removed FROM removed_log ORDER BY rows_removed DESC")->fetchAll();
    $pdo->commit();
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    error_log('data_cleanup failed: ' . $e->getMessage());
    json_error('Clean-up failed and was rolled back. Nothing was deleted.', 500);
}
if (function_exists('log_activity')) { try { log_activity($user, 'DATA_CLEANUP', 'customers', null, ['deleted' => count($p['delete']), 'kept' => array_column($p['keep'], 'name')]); } catch (Throwable $e) {} }
json_out(['success' => true, 'deleted' => count($p['delete']), 'removed' => $removed, 'message' => 'Deleted ' . count($p['delete']) . ' customers and their machines and data.']);
