const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
const js=fs.readFileSync('frontend/malfunction-reports/app.js','utf8'),php=fs.readFileSync('backend/api/malfunction_reports.php','utf8'),sql=fs.readFileSync('backend/schema.sql','utf8');
test('Job Progress shows the 6-step workshop process',()=>{
  for(const l of ['1. Active Job Card','2. Diagnosis / Inspection','3. Diagnosis / Inspection Report','4. Maintenance','5. Test','6. Complete Maintenance'])assert.ok(js.includes(l),l);
  assert.doesNotMatch(js,/Initial Inspection|Findings Report|Solved \(Job Completion\)/);
});
test('Test step exists in API and database and is required before completion',()=>{
  assert.match(php,/MF_STEPS = \[[^\]]*'TEST'/);
  assert.match(php,/Record the Test result before Complete Maintenance/);
  assert.match(sql,/step_key_check CHECK \(step_key IN \([^)]*'TEST'/);
});
