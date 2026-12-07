const fs=require('fs');const assert=require('assert');
const dashboard=fs.readFileSync('frontend/concept-dashboards/02-technician/assets/js/belm-technician-dashboard.js','utf8');
const machines=fs.readFileSync('frontend/concept-dashboards/02-technician/customer-machines.php','utf8');
// V948: the workflow banner button is now "Open Job Cards" (technician side is Job Card first).
assert(dashboard.includes('href="/concept-dashboards/02-technician/my-job-cards.php" class="belm-tech-workflow__checklist">Open Job Cards'));
assert(!dashboard.includes('Open Daily Checklist</a>'));
assert(machines.includes("if(checklistView)document.getElementById('viewCustomerMachines')?.click()"));
assert(machines.includes('actor=technician&machine=${encodeURIComponent(id)}'));
assert(machines.includes("action=assistance-technicians"));
console.log('PASS: checklist route, machine selection and admin identity guard');
