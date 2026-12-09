const fs=require('fs'),assert=require('assert');
for(const f of ['frontend/belm-workshop/job-card-status/index.html','frontend/technician-job-cards/job-cards.js','frontend/customer-technician-dashboard/technician-belm-v790.js','backend/inspection-repair-dashboard.php','frontend/job-card-detail-v734.js','frontend/breakdown-workflow/inline-reported-detail-v619.js'])
  assert(/HOWD Reviewing \(Head of Workshop Department\)/.test(fs.readFileSync(f,'utf8')),f);
console.log('HOWD label tests passed');
