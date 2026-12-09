const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
const php=fs.readFileSync('backend/api/workshop_service_maintenance.php','utf8'),js=fs.readFileSync('frontend/concept-dashboards/11-workshop-manager/assets/js/service-maintenance.js','utf8'),html=fs.readFileSync('frontend/concept-dashboards/11-workshop-manager/service-maintenance.html','utf8');
test('Lube Use Report became Machinery Cost Report per machine',()=>{
  assert.match(php,/Machinery Cost Report/);assert.doesNotMatch(php,/Lube Use Report/);assert.doesNotMatch(js,/Lube Use Report/);assert.doesNotMatch(html,/Lube Use Report/);
  for(const k of ['spares','filters','fuel','engineOil','hydraulicOil','coolant'])assert.ok(php.includes("'"+k+"'"),k);
  assert.match(js,/Hydraulic oil/);assert.match(js,/Engine oil/);assert.match(js,/Coolant/);assert.match(js,/data-mc=/);
});
