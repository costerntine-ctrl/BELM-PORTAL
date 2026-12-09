const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
test('V990 My Store overview',()=>{
  assert.match(fs.readFileSync('backend/index.php','utf8'),/store-overview/);
  const php=fs.readFileSync('backend/api/store_overview.php','utf8');
  assert.match(php,/'received'/);assert.match(php,/'used'/);assert.match(php,/'balance'/);assert.match(php,/LOW/);
  const h=fs.readFileSync('frontend/my-store/index.html','utf8');
  assert.match(h,/Low stock/);assert.match(h,/Lubes/);assert.match(h,/Open Store Keeper/);
  const w=fs.readFileSync('frontend/workshop-requests/index.html','utf8');
  assert.match(w,/VIEW MY STORE/);assert.match(w,/target="_blank"/);
});
