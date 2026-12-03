const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
const r=p=>fs.readFileSync(p,'utf8');
test('operator can switch between machines of the same customer',()=>{
  const php=r('backend/api/operator.php');
  assert.match(php,/HTTP_X_OPERATOR_MACHINE/);
  assert.match(php,/customer_id = \? AND deleted_at IS NULL/);
  assert.match(php,/\$action === 'machines'/);
  assert.match(r('backend/api/machine_live_status.php'),/m\.customer_id=\?\)/);
  assert.match(r('backend/api/machine_profile.php'),/m\.customer_id=\?\)/);
  const js=r('frontend/operator-machine-select.js');
  assert.match(js,/X-Operator-Machine/);assert.match(js,/opMachineSel/);
  assert.match(r('frontend/customer-operator-dashboard/index.html'),/operator-machine-select\.js/);
});
