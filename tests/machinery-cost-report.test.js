const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
const php=fs.readFileSync('backend/api/workshop_service_maintenance.php','utf8'),js=fs.readFileSync('frontend/concept-dashboards/11-workshop-manager/assets/js/service-maintenance.js','utf8'),html=fs.readFileSync('frontend/concept-dashboards/11-workshop-manager/service-maintenance.html','utf8');
test('Lube Use Report became Machinery Cost Report per machine',()=>{
  assert.match(php,/Machinery Cost Report/);assert.doesNotMatch(php,/Lube Use Report/);assert.doesNotMatch(js,/Lube Use Report/);assert.doesNotMatch(html,/Lube Use Report/);
  for(const k of ['spares','filters','fuel','engineOil','hydraulicOil','coolant'])assert.ok(php.includes("'"+k+"'"),k);
  assert.match(js,/Hydraulic oil/);assert.match(js,/Engine oil/);assert.match(js,/Coolant/);assert.match(js,/data-mc=/);
});

test('V975: machine detail has totals by usage/date and PDF/CSV download', () => {
  const js = require('fs').readFileSync('frontend/concept-dashboards/11-workshop-manager/assets/js/service-maintenance.js', 'utf8');
  const php = require('fs').readFileSync('backend/api/workshop_service_maintenance.php', 'utf8');
  require('node:assert').match(js, /Total by usage/); require('node:assert').match(js, /Total by date/);
  require('node:assert').match(js, /data-a="pdf">Download PDF/); require('node:assert').match(js, /data-a="csv">Download CSV/);
  require('node:assert').match(php, /TOTAL BY USAGE/); require('node:assert').match(php, /TOTAL BY DATE/);
});

test('V976: part number shown in machine detail and exports', () => {
  const fs = require('fs'), a = require('node:assert');
  a.match(fs.readFileSync('frontend/concept-dashboards/11-workshop-manager/assets/js/service-maintenance.js', 'utf8'), /Part No\./);
  const php = fs.readFileSync('backend/api/workshop_service_maintenance.php', 'utf8');
  a.match(php, /u\.part_number/); a.match(php, /'Part No\.'/); a.match(php, /'PART NO\.'/);
});
