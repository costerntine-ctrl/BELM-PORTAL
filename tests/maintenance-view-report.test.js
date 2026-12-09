const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
const js=fs.readFileSync('frontend/concept-dashboards/11-workshop-manager/assets/js/service-maintenance.js','utf8'),php=fs.readFileSync('backend/api/workshop_service_maintenance.php','utf8');
test('Maintenance Report rows have a View Report button with PDF, CSV and Print',()=>{
  assert.match(js,/View Report/);assert.match(js,/data-vr=/);
  assert.match(js,/Download PDF/);assert.match(js,/Download CSV/);assert.match(js,/data-a="print"/);
  assert.match(js,/query\('report-detail'/);
});
test('report-detail API returns checklist, job card process and exports',()=>{
  assert.match(php,/section === 'report-detail'/);
  assert.match(php,/JC-MNT-/);assert.match(php,/checklist_answers/);
  assert.match(php,/6\. Complete Maintenance/);assert.match(php,/format, \['pdf','csv'\]|\['pdf','csv'\]/);
});
