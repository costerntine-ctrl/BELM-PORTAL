const assert=require('node:assert/strict');const read=f=>require('node:fs').readFileSync('frontend/bank-controller/'+f,'utf8');
const nav=read('dashboard-nav.js'),cards=read('metric-buttons.js'),html=read('index.html');
const targets=[...cards.matchAll(/\['[A-Z ]+', \d+, '(sec\w+|financeReviewPanel)'/g)].map(m=>m[1]);assert.equal(targets.length,9);
for(const id of targets){assert(nav.includes("['"+id+"'"),id+' must have a page');assert(id==='secDebt'||html.includes('id="'+id+'"'),id)}
assert(!/showModal|createElement\('dialog'\)|scrollIntoView/.test(nav+cards),'cards open full pages, never an overlay');
assert.match(nav,/popstate/);
console.log('PASS: Bank Controller cards open their own full page');
