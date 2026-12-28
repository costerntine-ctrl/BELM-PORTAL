const assert=require('node:assert/strict');const fs=require('node:fs');
const app=fs.readFileSync('frontend/role-reports/app.js','utf8');
const gate=app.match(/if\(!analysisCentre&&\[([^\]]*)\]\.includes\(role\)\)\{\s*const opCards/)[1];
assert(gate.includes("'operator'")&&gate.includes("'workshop_manager'"));assert(!gate.includes('technician'),'Technician must not get Operator Reports');
assert(!/reportCategory=(operator|fuel)'/.test(app.match(/ technician:\[section\('My Reports'[\s\S]*?\n  \]\)\]/)[0]));
assert.match(fs.readFileSync('backend/api/operator_report_centre.php','utf8'),/if\(\$tech\)json_error\([^;]*403\)/);
assert.match(fs.readFileSync('frontend/persistent-role-sidebar.js','utf8'),/user\.type==='operator'\)return \[.*'My Reports','\/role-reports\/'/);
console.log('PASS: Operator Reports belong to the Operator');
