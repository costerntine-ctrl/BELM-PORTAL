const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
const js=fs.readFileSync('frontend/job-card-detail-v734.js','utf8'),php=fs.readFileSync('backend/api/breakdown_workflow.php','utf8');
test('Job Card steps follow the planned order',()=>{
  assert.match(js,/Save the Diagnosis \/ Inspection Report first, then start Maintenance/);
  assert.match(js,/Save the Diagnosis \/ Inspection Report and Maintenance before the Test/);
  assert.match(js,/Finish Diagnosis \/ Inspection Report, Maintenance and Test first/);
  assert.match(php,/Testing result is required before completing the Job Card/);
  assert.match(php,/Accept this Job Card first, then submit diagnosis/);
});

test('Process history is built from unique milestones and the Maintenance Report is saved on completion',()=>{
  const d=fs.readFileSync('backend/job-card-detail.php','utf8');
  assert.match(d,/function jc_milestones/);assert.match(d,/Assigned to/);assert.match(d,/Maintenance on process/);
  assert.match(php,/function bw_save_maintenance_report/);assert.match(php,/if\(\$complete\) bw_save_maintenance_report/);
  assert.match(js,/GROUNDED/);assert.match(js,/WAITING_SPARE/);assert.match(js,/Diagnosis \/ Inspection on progress/);
  assert.match(js,/maintenanceReportHtml/);assert.match(js,/PROCESS HISTORY/);
});

test('V925: milestones are date-ordered, display id and WM page share the new steps', () => {
  const fs = require('node:fs');
  const php = fs.readFileSync('backend/job-card-detail.php', 'utf8');
  assert.match(php, /function jc_display_id/);
  assert.match(php, /usort\(\$m,/);
  assert.match(php, /'JOB_CARD_RECEIVED'/);
  const wm = fs.readFileSync('frontend/concept-dashboards/11-workshop-manager/job-card-process.html', 'utf8');
  assert.match(wm, /Diagnosis \/ Inspection Report/);
  assert.match(wm, /Complete Maintenance/);
  assert.doesNotMatch(wm, /Completion Report'/);
});
