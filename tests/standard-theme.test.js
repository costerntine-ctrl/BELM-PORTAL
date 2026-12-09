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
test('V992 Back button has one fixed place (bottom-left)',()=>{
  const js=fs.readFileSync('frontend/navigation-context-v763.js','utf8');
  assert.match(js,/\.belm-context-back-v763\{position:fixed;left:16px;bottom:16px/);
  assert.match(fs.readFileSync('frontend/persistent-role-sidebar.css','utf8'),/#belmContextBackV763\{left:calc\(var\(--belm-rail-width\) \+ 16px\);top:auto;bottom:16px/);
});
