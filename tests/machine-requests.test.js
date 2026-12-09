const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
const php=fs.readFileSync('backend/api/machine_requisitions.php','utf8'),ui=fs.readFileSync('frontend/machine-requests/index.html','utf8'),idx=fs.readFileSync('backend/index.php','utf8'),mp=fs.readFileSync('frontend/machine-profile/index.html','utf8');
test('Machine Requests flow: technician -> store keeper -> HOD -> procurement -> issue',()=>{
  assert.match(idx,/case 'machine-requisitions'/);
  for(const a of ['create','store-check','request-approval','decide','purchase','issue','report'])assert.ok(php.includes("'"+a+"'"),a);
  assert.match(php,/Store Keeper only/);assert.match(php,/Only the HOD/);assert.match(php,/Procurement only/);
  assert.match(php,/Send it to Procurement/);assert.match(php,/INSERT INTO usage_logs/);
  assert.match(php,/purchase_total\s*\/|\$total \/ \$qty/);
});
test('Machine card has the request button and page has all role tabs',()=>{
  assert.match(mp,/Request Spare \/ Oil \/ Fuel/);assert.match(mp,/machine-requests/);
  for(const t of ['Store Keeper','HOD approval','Procurement','Report'])assert.ok(ui.includes(t),t);
  assert.match(ui,/Download PDF/);assert.match(ui,/Download CSV/);assert.match(ui,/Print/);
});
