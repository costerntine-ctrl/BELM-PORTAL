const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
const php=fs.readFileSync('backend/api/machine_requisitions.php','utf8'),ui=fs.readFileSync('frontend/machine-requests/index.html','utf8'),sb=fs.readFileSync('frontend/persistent-role-sidebar.js','utf8'),cm=fs.readFileSync('backend/api/customer_mode.php','utf8');
test('V977: customer side uses its own store, own purchases and is isolated from BELM',()=>{
  assert.match(php,/customer_store_items/);assert.match(php,/customer_store_movements/);
  assert.match(php,/scope VARCHAR\(10\)/);assert.match(php,/r\.scope='CUSTOMER'/);assert.match(php,/r\.scope='BELM'/);
  assert.match(php,/require_customer_auth\(\)/);assert.match(php,/does not belong to your company/);
  assert.match(php,/r\.scope=\? AND/);                       // price history never crosses sides
  assert.match(php,/\$GLOBALS\['mr_ctx'\]/);                 // router includes the file inside a function
});
test('V977: BELM can switch customer roles off - the step is bypassed by HOD / Admin',()=>{
  assert.match(php,/belm_customer_department_enabled\(\$cid, 'store'\)/);assert.match(php,/belm_customer_department_enabled\(\$cid, 'procurement'\)/);
  assert.match(php,/bypassStore/);assert.match(php,/bypassProcurement/);assert.match(php,/Store role is off/);
  assert.match(php,/\$ctx\['admin'\]/);
});
test('V977: bought goods go straight to the machine, only approved stock leaves the store',()=>{
  assert.match(php,/hod_decision'\] === 'APPROVE'/);
});
test('V977: customer pages, sidebar entries and HOD - WORKSHOP name on both sides',()=>{
  assert.match(ui,/belm_customer_token/);assert.match(ui,/action=machines/);
  for(const l of ['Machine Requests (HOD)','Request Spare / Oil / Fuel','Machine Requests (Purchase)','Machine Requests (Store)'])assert.ok(sb.includes(l),l);
  assert.match(sb,/actor=customer/);
  assert.doesNotMatch(sb,/customer\?'Workshop Manager'/);assert.match(cm,/'label' => 'HOD - WORKSHOP'/);
  assert.match(cm,/'sparePartSelling' => false/);assert.match(cm,/'bankController' => false/);
});

test('V981: the HOD approves, he never requests - only Technician (and Admin) start a request',()=>{
  const mp=fs.readFileSync('frontend/machine-profile/index.html','utf8');
  assert.match(php,/\$canRequest = \$isTech \|\| \$isAdminBypass/);
  assert.match(php,/if \(!\$canRequest\) json_error\('Only the Technician requests/);
  assert.match(php,/if \(!\$isAdminBypass && !\(\$isTech/);                 // asking for approval: requesting Technician or Admin only
  assert.match(php,/'canRequest' => \$canRequest/);
  assert.match(ui,/if\(roles\.canRequest\)t\.unshift\(\['new'/);assert.match(ui,/tab=roles\.hod\?'hod':'mine'/);
  assert.doesNotMatch(mp,/Machine Requests \(approve\)/);assert.match(mp,/workshop manager\|engineer/);
});
