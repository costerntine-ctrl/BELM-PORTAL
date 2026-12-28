const assert=require('node:assert/strict');const read=f=>require('node:fs').readFileSync(f,'utf8');
const js=read('frontend/back-button.js');
for(const x of ['#c62828','position:fixed;top:10px','belm-back-away','belmPersistentMenu'])assert(js.includes(x),x);
for(const f of ['frontend/theme-manager.js','frontend/navigation-context-v763.js','frontend/machine-profile/index.html','frontend/emergency-contact/index.html'])assert(read(f).includes('/back-button.js?v='),f);
// Machines of a deleted customer must never be counted again.
for(const f of ['reports','customers','machine_requisitions','workshop_material_requests','admin_dashboard_alerts','engineering']){
  const bare=read('backend/api/'+f+'.php').match(/FROM machines\s+WHERE deleted_at IS NULL(?! AND customer_id IN)/g);
  assert(!bare,f+' counts machines of deleted customers');
}
assert(!/stat-delta--/.test(read('frontend/concept-dashboards/09-finance-accounts/index.html')),'sample percentages must stay removed');
assert.match(read('frontend/billing-manager/manager.css'),/\.badge \{[^}]*color: #123a80 !important/);
console.log('PASS: one red Back button; deleted customers have no counted machines');
