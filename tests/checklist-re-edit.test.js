const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('V1087 saved checklist can be re-edited from Machine Report History',()=>{
  const h=fs.readFileSync('frontend/machine-report-history/index.html','utf8'),ui=fs.readFileSync('frontend/concept-dashboards/08-daily-checklist/assets/js/belm-daily-checklist-technician-v821.js','utf8'),api=fs.readFileSync('backend/api/checklist_reports.php','utf8');
  assert.match(h,/data-e=/);assert.match(h,/&report='\+encodeURIComponent\(r\.id\)/);
  assert.match(h,/<select id="mhOrder"><option value="desc">/);
  assert.match(ui,/method:'PUT',body:payload/);assert.match(ui,/fillSavedAnswers\(\)/);
  assert.match(api,/Only the Technician who saved this checklist can edit it/);assert.match(api,/display_photo_url = COALESCE\(\?, display_photo_url\)/);
});
