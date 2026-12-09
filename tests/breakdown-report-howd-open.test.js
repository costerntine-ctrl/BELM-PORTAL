const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
const php=fs.readFileSync('backend/workshop-service-maintenance-v746.php','utf8'),js=fs.readFileSync('frontend/workshop-breakdown-report-v746.js','utf8'),sch=fs.readFileSync('frontend/workshop-schedule/index.html','utf8');
test('Breakdown report shows HOWD REVIEWING instead of WORKSHOP_REVIEW',()=>{
  assert.match(php,/'WORKSHOP_REVIEW'=>'HOWD REVIEWING'/);assert.match(js,/HOWD REVIEWING/);
});
test('Open button leads to instruction + technician assignment page',()=>{
  assert.match(php,/needsTechnician/);assert.match(js,/bdr-open/);assert.match(js,/\/workshop-schedule\/\?/);
  assert.match(sch,/breakdown-workflow\/job-card/);assert.match(sch,/workshopInstruction/);assert.match(sch,/deepLink/);
});
