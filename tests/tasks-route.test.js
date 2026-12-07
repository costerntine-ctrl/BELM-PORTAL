const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const router=fs.readFileSync('backend/index.php','utf8');
test("router maps /tasks/user/{id} to userId and /tasks/{id}/done to id",()=>{
  assert.match(router,/case 'tasks':/);
  const compact=router.replace(/\s+/g,'');
  assert.ok(compact.includes("if(($segments[1]??'')==='user')dispatch('tasks.php',['userId'=>$segments[2]??'']);"));
  assert.ok(compact.includes("dispatch('tasks.php',['id'=>$segments[1]??null,'action'=>$segments[2]??'']);"));
});
test("technician My Tasks page calls the routed endpoints",()=>{
  const js=fs.readFileSync('frontend/technician-tasks/tasks.js','utf8');
  assert.match(js,/\/tasks\/user\/\$\{payload\.id\}/);
  assert.match(js,/\/tasks\/\$\{button\.dataset\.done\}\/done/);
});
