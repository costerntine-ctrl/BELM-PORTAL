const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
test('V984 job card notices open the job card',()=>{
  assert.match(fs.readFileSync('backend/api/role_communications.php','utf8'),/rc_job_card_link/);
  assert.match(fs.readFileSync('backend/api/breakdown_workflow.php','utf8'),/job-card-process\.html\?job=/);
  assert.match(fs.readFileSync('frontend/concept-dashboards/11-workshop-manager/job-card-process.html','utf8'),/get\('job'\)/);
  assert.match(fs.readFileSync('frontend/breakdown-workflow/workflow.js','utf8'),/openLinkedCase/);
});
