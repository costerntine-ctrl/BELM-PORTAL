const fs=require('fs'),assert=require('assert');
assert(/handled by the Store Keeper only/.test(fs.readFileSync('backend/api/engineering.php','utf8')),'backend gate');
assert(/Store Keeper only/.test(fs.readFileSync('frontend/belm-workshop/tool-issues/tool-issues.js','utf8')),'page guard');
for(const f of fs.readdirSync('frontend/concept-dashboards/11-workshop-manager').filter(x=>x.endsWith('.html')&&x!=='tools-equipment.html'))
  assert(!/href="tools-equipment\.html"/.test(fs.readFileSync('frontend/concept-dashboards/11-workshop-manager/'+f,'utf8')),'no Tools nav in '+f);
console.log('tool issues store keeper only tests passed');
