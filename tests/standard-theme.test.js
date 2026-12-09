const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
test('V987 workshop pages share the standard theme',()=>{
  const css=fs.readFileSync('frontend/belm-standard-theme.css','utf8');
  assert.match(css,/--bs-bg/);assert.match(css,/data-theme="dark"/);
  for(const p of ['machine-requests','workshop-schedule','delivery-notes']){
    const h=fs.readFileSync(`frontend/${p}/index.html`,'utf8');
    assert.match(h,/belm-standard-theme\.css/,p);
  }
  for(const p of ['machine-requests','workshop-schedule']){
    const h=fs.readFileSync(`frontend/${p}/index.html`,'utf8');
    assert.doesNotMatch(h,/color-scheme:dark/,p);assert.match(h,/var\(--bs-card\)/,p);
  }
});
test('V991 same header name on workshop pages',()=>{
  for(const p of ['my-store','machine-requests','workshop-schedule','workshop-requests','delivery-notes']){
    assert.match(fs.readFileSync(`frontend/${p}/index.html`,'utf8'),/BELM OPERATIONS PORTAL/,p);
  }
});
