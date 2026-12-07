const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
const js=fs.readFileSync('frontend/job-card-detail-v734.js','utf8'),php=fs.readFileSync('backend/api/breakdown_workflow.php','utf8');
test('Job Card steps follow the planned order',()=>{
  assert.match(js,/Write the Diagnosis Report first, then record the repair/);
  assert.match(js,/Record the Diagnosis Report and Repair \/ Action before testing/);
  assert.match(js,/Complete Diagnosis Report, Repair \/ Action and Testing first/);
  assert.match(php,/Testing result is required before completing the Job Card/);
  assert.match(php,/Accept this Job Card first, then submit diagnosis/);
});
