const fs=require('fs');const assert=require('assert');
const dashboard=fs.readFileSync('frontend/concept-dashboards/02-technician/assets/js/belm-technician-dashboard.js','utf8');
const machines=fs.readFileSync('frontend/concept-dashboards/02-technician/customer-machines.php','utf8');
assert(dashboard.includes('href="/concept-dashboards/02-technician/customer-machines.php?view=checklist"'));
assert(machines.includes("if(checklistView)document.getElementById('viewCustomerMachines')?.click()"));
assert(machines.includes('actor=technician&machine=${encodeURIComponent(id)}'));
assert(machines.includes("action=assistance-technicians"));
console.log('PASS: checklist route, machine selection and admin identity guard');
