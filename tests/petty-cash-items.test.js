const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
test('V985 petty cash itemised expense',()=>{
  const php=fs.readFileSync('backend/api/workshop_service_maintenance.php','utf8');
  assert.match(php,/wsm_petty_items/);assert.match(php,/items_json/);assert.match(php,/Insufficient BELM Workshop Petty Cash/);
  const html=fs.readFileSync('frontend/concept-dashboards/11-workshop-manager/service-maintenance.html','utf8');
  assert.match(html,/pcxForm/);assert.match(html,/petty-expense-form\.js/);
  const js=fs.readFileSync('frontend/concept-dashboards/11-workshop-manager/assets/js/petty-expense-form.js','utf8');
  assert.match(js,/Spares.*Oil.*Fuel.*Grease/s);assert.match(js,/i-purpose/);assert.match(js,/i-kg/);assert.match(js,/i-size/);assert.match(js,/partNumber/);
});
