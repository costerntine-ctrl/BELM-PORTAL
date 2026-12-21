const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('V1085 machine cards are live for every machine of the technician assigned customer',()=>{
  const api=fs.readFileSync('backend/api/machine_live_status.php','utf8'),card=fs.readFileSync('frontend/shared-machine-card-v827.js','utf8');
  assert.match(api,/m\.customer_id::text=\?::text/);assert.match(api,/'machineType' =>/);
  assert.match(card,/liveOf\(card\)\?\.machineType/);assert.match(card,/setInterval\(refreshLive, 60000\)/);
});
