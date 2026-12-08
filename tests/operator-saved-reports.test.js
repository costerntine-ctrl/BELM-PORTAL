const fs=require('fs'),assert=require('assert');
const api=fs.readFileSync('backend/api/saved-reports.php','utf8');
assert(/\$ptype === 'operator'/.test(api)&&/machine_operators/.test(api),'operator token accepted by saved reports');
assert(/in_array\(\(\$user\['type'\] \?\? ''\), \['customer', 'operator'\]/.test(api),'operator scoped to own customer');
assert(/type'\] \?\? ''\) === 'operator'\) return 'operator'/.test(fs.readFileSync('backend/config/helpers.php','utf8')),'operator role key');
assert(/operator:'Machine Operator'/.test(fs.readFileSync('frontend/role-reports/app.js','utf8')),'role label');
assert(/operator:'Machine Operator'/.test(fs.readFileSync('frontend/persistent-role-sidebar.js','utf8')),'sidebar label');
console.log('operator saved reports tests passed');
