const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
test('V988 delivery note signature block',()=>{
  const js=fs.readFileSync('frontend/delivery-notes/app.js','utf8');
  assert.match(js,/DELIVERED BY \(BELM\)/);assert.match(js,/RECEIVED BY \(CUSTOMER\)/);assert.match(js,/COMPANY STAMP/);assert.match(js,/sign the hard copy/);
  const css=fs.readFileSync('frontend/delivery-notes/app.css','utf8');
  assert.match(css,/touch-action:none/);assert.match(css,/margin-top:auto/);
  assert.match(fs.readFileSync('frontend/delivery-notes/index.html','utf8'),/signHint/);
});
