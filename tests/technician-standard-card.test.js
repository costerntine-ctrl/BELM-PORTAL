const assert=require('node:assert/strict');const fs=require('node:fs');
const card=fs.readFileSync('frontend/technician-dashboard-v658.js','utf8');
const profile=fs.readFileSync('frontend/machine-profile/index.html','utf8');
assert.match(card,/BelmCards\.machineArticle\(/,'Technician page must use the standard machine card');
for(const old of ['class="health"','class="stripe"','Machine Job Cards','Synced live to Customer'])assert(!card.includes(old),`old Technician card must stay removed: ${old}`);
assert.match(profile,/id="actSel"/,'Technician must still be able to set Activity Status');
assert.match(profile,/\/status',\{method:'PUT'/);
console.log('PASS: Technician uses the standard machine card');
