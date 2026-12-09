const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
const php=fs.readFileSync('backend/api/maintenance_alerts.php','utf8'),js=fs.readFileSync('frontend/maintenance-alerts.js','utf8'),dp=fs.readFileSync('frontend/dashboard-preferences.js','utf8');
test('V978: every alert carries work stage, age, overdue flag and action links',()=>{
  for(const k of ['stage','stageText','assignee','jobCardNo','ageMinutes','unassigned','overdue','actions','machineId'])assert.ok(php.includes("'"+k+"'"),k);
  assert.match(php,/Plan in schedule/);assert.match(php,/Open machine/);assert.match(php,/workshop-schedule\/\?/);
  assert.match(php,/\$priority==='critical'\?120/);assert.match(php,/1440/);      // critical 2 h, warning 24 h
  assert.match(php,/'summary'=>\['unassigned'/);
});
test('V978: assign button only for people who may assign (HOD/admin), never for technicians',()=>{
  assert.match(php,/\$canAssign=in_array\(\$role,\['super admin','general manager','workshop manager','engineer'\],true\)&&\$belm/);
  assert.match(php,/\$canAssign=in_array\(\$role,\['owner','admin','customer_admin','general_manager','workshop_manager'\],true\)/);
});
test('V978: panel shows Unassigned/Overdue filters, age, work status, action buttons',()=>{
  for(const t of ["'unassigned','Unassigned'","'overdue','Overdue'","Work status: ","OVERDUE","r.actions"])assert.ok(js.includes(t),t);
  assert.match(js,/u\.origin!==location\.origin/);assert.match(dp,/maintenance-alerts\.js\?v=980-alert-readonly/);
});

test('V979: alert opens Create Job Card (machine + fault prefilled) for HOD / Admin on both sides',()=>{
  const mf=fs.readFileSync('frontend/malfunction-reports/app.js','utf8');
  assert.match(php,/'Create Job Card'/);assert.match(php,/'Open Job Card'/);assert.match(php,/'view'=>'create'/);
  assert.match(php,/\$canJob=in_array\(\$role,\['super admin','workshop manager','engineer'\],true\)&&\$belm/);   // BELM
  assert.match(php,/\$canJob=in_array\(\$role,\['owner','admin','workshop_manager'\],true\)/);                  // customer
  assert.match(php,/\$mf=\$belm\?'admin':'customer'/);
  assert.match(mf,/q\.get\('machine'\)/);assert.match(mf,/q\.get\('desc'\)/);
  assert.match(js,/x\.kind==='job'\?'primary'/);
});

test('V980: Technician and Machine Operator see alerts (information only) and can never assign / create Job Cards from them',()=>{
  assert.match(php,/\$p\['type'\]==='operator'/);assert.match(php,/machine_operators o JOIN machines m/);          // own machine, validated like login
  assert.match(php,/'machine operator','operator'\]/);assert.match(php,/'workshop_manager','technician','operator'\]/);
  assert.match(php,/if\(\$operator\)\{\$act=\[\];\$url=null;\}/);                                                    // no buttons, no workspace link
  assert.match(php,/'readOnly'=>!\$canAssign&&!\$canJob/);
  assert.doesNotMatch(php,/\$canJob=in_array\(\$role,\[[^\]]*'technician'/);assert.doesNotMatch(php,/\$canAssign=in_array\(\$role,\[[^\]]*'(technician|operator)'/);
  assert.match(js,/viewer\.readOnly/);assert.match(js,/Information only/);
});
