const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('frontend/customer-app.js','utf8');
const fn=source.slice(source.indexOf('  function resumeExistingSession()'),source.indexOf('  if(resumeExistingSession())return;'));
function run(type,expiry,alive){const map={belm_active_account_type:type,belm_admin_token:expiry==null?'':`x.${Buffer.from(JSON.stringify({exp:expiry})).toString('base64url')}.x`};let target='';const result=vm.runInNewContext(fn+'\nresumeExistingSession()', {localStorage:{getItem:k=>map[k],removeItem:k=>delete map[k]},sessionStorage:{getItem:k=>alive===false?null:'1'},location:{replace:x=>target=x},atob,Date,Number});return {result,target};}
test('Back resumes an existing unexpired admin session',()=>assert.deepEqual(run('admin',Date.now()/1000+60),{result:true,target:'/portal-v2/'}));
test('Expired or signed-out sessions do not resume',()=>{assert.equal(run('admin',Date.now()/1000-60).result,false);assert.equal(run('admin',null).result,false);assert.equal(run(null,Date.now()/1000+60).result,false);});

test('Fresh launch (no live tab, no recent activity) does not auto-login and clears the saved session',()=>{
  const map={belm_active_account_type:'admin',belm_admin_token:`x.${Buffer.from(JSON.stringify({exp:Date.now()/1000+600})).toString('base64url')}.x`};
  const result=vm.runInNewContext(fn+'\nresumeExistingSession()',{localStorage:{getItem:k=>map[k],removeItem:k=>delete map[k]},sessionStorage:{getItem:()=>null},location:{replace(){throw new Error('must not redirect')}},atob,Date,Number,Object});
  assert.equal(result,false);assert.equal(map.belm_admin_token,undefined);
});
