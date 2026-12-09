const fs=require('fs'),assert=require('assert');
const api=fs.readFileSync('backend/api/workshop_schedule.php','utf8');
for(const k of ["operator_reports","machine_malfunction_reports","checklist_reports","compute_service_status_helper","needsTechnician"])assert(api.includes(k),k);
assert(/case 'workshop-schedule': dispatch\('workshop_schedule.php'\)/.test(fs.readFileSync('backend/index.php','utf8')),'route');
assert(/\['Workshop Schedule','\/workshop-schedule\/'/.test(fs.readFileSync('frontend/persistent-role-sidebar.js','utf8')),'sidebar');
const page=fs.readFileSync('frontend/workshop-schedule/index.html','utf8');
assert(/Plan & Assign/.test(page)&&/action=dispatch/.test(page),'plan and assign');
console.log('workshop schedule tests passed');
