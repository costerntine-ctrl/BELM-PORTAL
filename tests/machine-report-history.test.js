const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
const page=fs.readFileSync('frontend/machine-report-history/index.html','utf8');
const list=fs.readFileSync('frontend/coordinator/general-report/checklist-report/app.js','utf8');
test('V993 View Report opens the machine report history page',()=>{
 assert.match(list,/\/machine-report-history\/\?machineId=/);
 assert.doesNotMatch(list,/window\.open\(url[^)]*\)[\s\S]{0,0}tech-checked-report/);
});
test('V993 history page lists all reports oldest-first with Extract Report, print and CSV',()=>{
 assert.match(page,/\/api\/?'\+p|api\('\/checklist-reports\/machine\//);
 assert.match(page,/Extract Report/);assert.match(page,/value="asc"/);
 assert.match(page,/window\.print\(\)/);assert.match(page,/Download CSV/);
 assert.match(page,/@media print/);
});
test('V994 Checked Reports loads fast: parallel + summary-only list',()=>{
 assert.match(list,/pool\(jobs,8/);assert.match(list,/\?summary=1/);
 const php=fs.readFileSync('backend/api/checklist_reports.php','utf8');
 assert.match(php,/\$summaryOnly = \(string\)\(\$_GET\['summary'\]/);
});
