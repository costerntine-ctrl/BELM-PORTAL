const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
const php=fs.readFileSync('backend/api/operator_basic_check.php','utf8');
const html=fs.readFileSync('frontend/operator-check/index.html','utf8');
test('V982 operator check is short and separate from technician template',()=>{
  assert.equal((php.match(/'key' =>/g)||[]).length,10);
  assert.match(php,/customerRole.*operator/);
  assert.match(php,/DO NOT OPERATE/);
  assert.match(fs.readFileSync('backend/index.php','utf8'),/operator-basic-check/);
  assert.match(html,/OK.*Attention.*Stop/s);
  assert.match(fs.readFileSync('frontend/concept-dashboards/07-operator/daily-checklist.php','utf8'),/operator-check/);
  assert.match(fs.readFileSync('frontend/persistent-role-sidebar.js','utf8'),/\['Daily Checklist','\/operator-check\/'/);
});
