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
test('V996 buttons in one top bar; V995 machine Check Up tab: no master checklist table, Check-up Report button reveals history',()=>{
 const mp=fs.readFileSync('frontend/machine-profile/index.html','utf8');
 assert.doesNotMatch(mp,/id="tplRows"/);assert.match(mp,/id="tabCheck"/);
 assert.match(mp,/id="chkHist"/);
 assert.match(mp,/machine-report-history\/\?machineId=/);
});
test('V996 action buttons sit in one top bar visible on every tab',()=>{
 const mp=fs.readFileSync('frontend/machine-profile/index.html','utf8');
 const bar=mp.indexOf('class="actbar"');assert.ok(bar>0&&bar<mp.indexOf('id="p-details"'));
 assert.match(mp,/\.actbar\{display:flex;flex-wrap:nowrap/);
});
test('V997 Check-up Report opens full history directly for staff',()=>{
 const mp=fs.readFileSync('frontend/machine-profile/index.html','utf8');
 assert.match(mp,/staffK\?'\/machine-report-history\/\?machineId='/);
});
test('V998 customer HOD / customer-managed users have no Delivery Notes (menu hidden, page redirects, API 403)',()=>{
 const sb=fs.readFileSync('frontend/persistent-role-sidebar.js','utf8');
 assert.match(sb,/a\[href\*="\/delivery-notes"\]/);
 const php=fs.readFileSync('backend/api/delivery_notes.php','utf8');
 assert.match(php,/Delivery Notes are issued by BELM staff only\. The customer workshop/);
});
test('V999 NEED ATTENTION pill is yellow (INACTIVE stays red)',()=>{
 const js=fs.readFileSync('frontend/belm-unified-cards.js','utf8'),css=fs.readFileSync('frontend/belm-unified-cards.css','utf8');
 assert.match(js,/!active \? 'op-GROUNDED' : attention \? 'op-ATTENTION'/);
 assert.match(css,/op-ATTENTION[^}]*#ffd400/);
 assert.match(fs.readFileSync('frontend/customers-manager/manager.js','utf8'),/attention \? "op-ATTENTION"/);
});
test('V1000 customer cards show Company: / Location: labels',()=>{
 for(const f of ['frontend/belm-unified-cards.js','frontend/customers-manager/manager.js']){const s=fs.readFileSync(f,'utf8');assert.match(s,/Company:<\/span>/);assert.match(s,/Location:<\/span>/);}
});
test('V1001 HOD has no Machine Requests (approve) button on machine details',()=>{
 const mp=fs.readFileSync('frontend/machine-profile/index.html','utf8');
 assert.doesNotMatch(mp,/Machine Requests \(approve\)/);assert.match(mp,/rq\.style\.display='none'/);
});
test('V1002 extract report is readable and uses Normal / Attention / Don\'t operate',()=>{
 const s=fs.readFileSync('frontend/machine-report-history/index.html','utf8');
 assert.match(s,/\.xr-doc,\.xr-doc \*\{color:#111!important/);
 assert.match(s,/RED:"Don't operate"/);assert.match(s,/YELLOW:'Attention'/);assert.match(s,/GREEN:'Normal'/);
});
test('V1003 table PDFs use readable 10.5pt text',()=>{
 const php=fs.readFileSync('backend/api/table_pdf_helper.php','utf8');
 assert.match(php,/\/F1 10\.5 Tf/);assert.doesNotMatch(php,/\/F1 8 Tf/);
});
test('V1004 Job Card Process page keeps the role sidebar (loads theme-manager)',()=>{
 const s=fs.readFileSync('frontend/concept-dashboards/11-workshop-manager/job-card-process.html','utf8');
 assert.match(s,/\/theme-manager\.js/);
});
test('V1005 active sidebar item is yellow and Job Card Process highlights Job Cards',()=>{
 const css=fs.readFileSync('frontend/persistent-role-sidebar.css','utf8'),js=fs.readFileSync('frontend/persistent-role-sidebar.js','utf8');
 assert.match(css,/a\[aria-current=page\][^}]*#ffe400/);
 assert.match(js,/job-card-process\\\.html\$\/,'\/11-workshop-manager\/job-cards\.html'/);
});
test('V1006 overdue Job Cards: Remind / Why stopped / Re-assign buttons and API',()=>{
 const html=fs.readFileSync('frontend/belm-workshop/job-card-status/index.html','utf8'),php=fs.readFileSync('backend/api/breakdown_workflow.php','utf8');
 for(const k of ['REMIND','ASK_REASON','REASSIGN'])assert.ok(html.includes('data-fu="'+k+'"'),k);
 assert.match(html,/job-follow-up\//);
 assert.match(php,/\$action === 'job-follow-up'/);assert.match(php,/\$action === 'follow-up-technicians'/);
 assert.match(php,/Enter the reason for re-assigning/);assert.match(php,/is FULL with/);
 assert.match(fs.readFileSync('backend/api/workshop_dashboard_metrics.php','utf8'),/'technicianId'=>/);
});

test('V1007 overdue after 24h, grounded after 30 days with why dialog', () => {
  const fs = require('fs'), assert = require('assert');
  const h = fs.readFileSync('frontend/concept-dashboards/11-workshop-manager/job-card-process.html', 'utf8');
  assert.match(h, /h>=720/); assert.match(h, /h>=24/);
  assert.match(h, /View why grounded/); assert.match(h, /First reported issue/);
  assert.match(h, /Maintenance report \(saved after inspection\)/);
  const m = fs.readFileSync('backend/api/workshop_dashboard_metrics.php', 'utf8');
  assert.match(m, /INTERVAL '24 hours'/); assert.match(m, /INTERVAL '30 days'/);
});

test('V1007 machine card: Technician and Operator can request, HOD cannot', () => {
  const fs = require('fs'), assert = require('assert');
  const h = fs.readFileSync('frontend/machine-profile/index.html', 'utf8');
  assert.match(h, /kind==='admin'\|\|kind==='tech'\|\|kind==='operator'/);
  assert.match(h, /workshop manager\|engineer/);
  const b = fs.readFileSync('backend/api/machine_requisitions.php', 'utf8');
  assert.match(b, /\['technician', 'operator'\]/);
  assert.match(fs.readFileSync('frontend/machine-requests/index.html', 'utf8'), /belm_operator_token/);
});

test('V1009 spare requests: View with Approved/Denied for HOD, alerts to technician and Store Keeper', () => {
  const fs = require('fs'), assert = require('assert');
  const js = fs.readFileSync('frontend/workshop-requests/app.js', 'utf8');
  assert.match(js, /data-view/); assert.match(js, /wvApprove/); assert.match(js, /wvDeny/); assert.match(js, /action=decision/);
  const php = fs.readFileSync('backend/api/workshop_material_requests.php', 'utf8');
  assert.match(php, /action==='decision'/); assert.match(php, /wmr_notify/); assert.match(php, /'store_keeper'/);
  assert.match(php, /Waiting for HOD approval/);
});

test('V1010 My Profile registration page redesigned', () => {
  const h = require('fs').readFileSync('frontend/my-profile/index.html', 'utf8');
  require('assert').match(h, /class="av"/); require('assert').match(h, /class="gt">Contact/);
});

test('V1011 spare request view is a summary with progress steps', () => {
  const js = require('fs').readFileSync('frontend/workshop-requests/app.js', 'utf8');
  require('assert').match(js, /SPARE REQUEST SUMMARY/); require('assert').match(js, /wv-steps/); require('assert').match(js, /wvPrint/);
});

test('V1012 machine card Report tab is labelled Report It', () => {
  require('assert').match(require('fs').readFileSync('frontend/machine-profile/index.html', 'utf8'), /data-t="report" type="button">Report It</);
});

test('V1013 daily checklist has a Back button in the top bar', () => {
  const h = require('fs').readFileSync('frontend/concept-dashboards/08-daily-checklist/index.html', 'utf8');
  require('assert').match(h, /id="belmBackBtn"/); require('assert').match(h, /returnTo/);
});

test('V1014 blue Download Report = machine condition summary with message; green stays full report', () => {
  const fs = require('fs'), assert = require('assert');
  const php = fs.readFileSync('backend/api/checklist_reports.php', 'utf8');
  assert.match(php, /MACHINE CONDITION REPORT/); assert.match(php, /MESSAGE: Machine is in good condition/);
  assert.match(php, /CHECK-UPS IN THIS PERIOD/);
  const m = fs.readFileSync('frontend/customers-manager/manager.js', 'utf8');
  assert.match(m, /\/api\/checklist-reports\/\$\{escapeHtml\(report\.id\)\}\/pdf/);
});

test('V1015 report rows show why Attention / Don\'t operate; downloads use fetch with visible errors', () => {
  const fs = require('fs'), assert = require('assert');
  const m = fs.readFileSync('frontend/customers-manager/manager.js', 'utf8');
  assert.match(m, /function reportReasonsHtml/); assert.match(m, /report-why/); assert.match(m, /async function downloadReportFile/);
  assert.match(m, /a\.report-download-link/);
  assert.match(fs.readFileSync('backend/api/checklist_reports.php', 'utf8'), /ca\.photo_url, ca\.note,/);
});

test('V1016 reason is one line inside the row; PDF lists every check-up with spacing', () => {
  const fs = require('fs'), assert = require('assert');
  assert.match(fs.readFileSync('frontend/customers-manager/manager.js', 'utf8'), /class="report-why /);
  assert.match(fs.readFileSync('backend/api/checklist_reports.php', 'utf8'), /EVERY check-up in the period/);
});

test('V1017 report list uses comfortable font sizes', () => {
  require('assert').match(require('fs').readFileSync('frontend/customers-manager/fleet-maintenance.css', 'utf8'), /V1017: comfortable reading sizes/);
});

test('V1018 full checklist PDF shows Result and Status in words with the technician note', () => {
  const php = require('fs').readFileSync('backend/api/checklist_reports.php', 'utf8');
  require('assert').match(php, /'Result: ' \. \$resultText/); require('assert').match(php, /Status: /);
  require('assert').match(php, /ca\.photo_url, ca\.note,/);
});

test('V1019 checklist PDF keeps the display photo as a small thumbnail on page 1', () => {
  const h = require('fs').readFileSync('backend/api/checklist_reports_helpers.php', 'utf8');
  require('assert').match(h, /small readable thumbnail/); require('assert').match(h, /\/Th Do/); require('assert').match(h, /array_chunk\(\$lines, \$perPage\)/);
});

test('V1020 View Report dialog is readable and card-based on phones', () => {
  const fs = require('fs'), a = require('assert');
  const js = fs.readFileSync('frontend/customers-manager/manager.js', 'utf8');
  const css = fs.readFileSync('frontend/customers-manager/fleet-maintenance.css', 'utf8');
  a.match(js, /rv-none/); a.match(js, /data-label="Result"/); a.match(css, /V1020 - View Report dialog/); a.match(css, /attr\(data-label\)/);
});

test('V1020b checklist PDF picks the biggest font that keeps one page', () => {
  const h = require('fs').readFileSync('backend/api/checklist_reports_helpers.php', 'utf8');
  require('assert').match(h, /\[13, 19\]/); require('assert').match(h, /\{\$fontSize\} Tf/);
});

test('V1021 machine-report-history (technician/HOD/admin) uses the Report Center format', () => {
  const h = require('fs').readFileSync('frontend/machine-report-history/index.html', 'utf8'), a = require('assert');
  a.match(h, /V1021/); a.match(h, /id="mhDl"/); a.match(h, /history-pdf/); a.match(h, /whyHtml/); a.match(h, /data-d=/); a.match(h, /\/pdf'/);
});

test('V1022 machine maintenance page: compact card + View Details actions panel', () => {
  const fs = require('fs'), a = require('assert');
  const js = fs.readFileSync('frontend/customers-manager/manager.js', 'utf8');
  a.match(js, /data-mm-open/); a.match(js, /id="mmPanel"/); a.doesNotMatch(js, /<section class="machine-report-hub"/);
  a.match(fs.readFileSync('frontend/customers-manager/maintenance-pro.css', 'utf8'), /mm-panel-open/);
});

test('V1023 machine profile: Check Up opens checklist directly, Reports tab lists this machine reports', () => {
  const h = require('fs').readFileSync('frontend/machine-profile/index.html', 'utf8'), a = require('assert');
  a.match(h, /id="tabCheck"/); a.match(h, /data-t="reports"/); a.match(h, /Maintenance Report/); a.doesNotMatch(h, /id="doCheck"/);
});

test('V1024 landing machine status shows machine photo left, text right, slides', () => {
  const fs = require('fs'), a = require('assert');
  a.match(fs.readFileSync('frontend/portal-v2/index.html', 'utf8'), /id="machinePhoto"/);
  a.match(fs.readFileSync('frontend/portal-v2/landing.js', 'utf8'), /machine-card-photo/);
  a.match(fs.readFileSync('frontend/portal-v2/landing.css', 'utf8'), /@keyframes alertSlide/);
});

test('V1025 technician registers service spares and recommends spares to the store keeper', () => {
  const fs = require('fs'), a = require('assert');
  const h = fs.readFileSync('frontend/machine-profile/index.html', 'utf8');
  a.match(h, /id="spSave"/); a.match(h, /id="spPick"/); a.match(h, /recommend-spare/);
  a.match(fs.readFileSync('backend/api/machine_profile.php', 'utf8'), /store_keeper/);
  a.match(fs.readFileSync('backend/api/customers.php', 'utf8'), /\$techScoped/);
});

test('V1026 workshop schedule cards are taller with larger text', () => {
  const h = require('fs').readFileSync('frontend/workshop-schedule/index.html', 'utf8');
  require('assert').match(h, /V1026 - taller cards/); require('assert').match(h, /min-height:380px/);
});

test('V1027 workshop schedule hides machines with no problem', () => {
  const p = require('fs').readFileSync('backend/api/workshop_schedule.php', 'utf8');
  require('assert').match(p, /V1027/); require('assert').match(p, /\$hasProblem/);
});

test('V1028 HOD sidebar groups Machine Requests, Spare Requests and Petty Cash', () => {
  const fs = require('fs'), a = require('assert');
  const s = fs.readFileSync('frontend/persistent-role-sidebar.js', 'utf8');
  a.match(s, /Requests & Funds/); a.match(s, /\['Petty Cash','\/concept-dashboards\/11-workshop-manager\/service-maintenance\.html\?view=petty'/);
  a.match(fs.readFileSync('frontend/concept-dashboards/11-workshop-manager/service-maintenance.html', 'utf8'), /sm-petty/);
});

test('V1029 petty cash notifies admin/procurement, voucher + purchase report, machine requests merged into Spare Requests', () => {
  const fs = require('fs');
  const be = fs.readFileSync('backend/api/workshop_service_maintenance.php', 'utf8');
  assert.match(be, /function wsm_petty_notify/);
  assert.match(be, /\['super_admin', 'procurement'\]/);
  assert.match(be, /action === 'voucher'/);
  assert.match(be, /action === 'purchase-report'/);
  assert.match(be, /\$_GET\['download'\]/);
  const wr = fs.readFileSync('frontend/workshop-requests/index.html', 'utf8');
  assert.match(wr, /data-wrp="machine"/);
  assert.match(wr, /machine-requests\/\?tab=hod&embed=1/);
  const sb = fs.readFileSync('frontend/persistent-role-sidebar.js', 'utf8');
  assert.doesNotMatch(sb, /\['Machine Requests','\/machine-requests\/\?tab=hod'\]/);
});

test('V1029b machine requests hand off to the next role and show who has it now', () => {
  const be = fs.readFileSync('backend/api/machine_requisitions.php', 'utf8');
  assert.match(be, /function mr_handoff/);
  for (const k of ['NEW MACHINE REQUEST', 'STOCK CHECKED', 'APPROVAL NEEDED', 'PLEASE PURCHASE', 'PURCHASED - READY TO ISSUE', 'ITEMS ISSUED']) assert.ok(be.includes(k), k);
  const fe = fs.readFileSync('frontend/machine-requests/index.html', 'utf8');
  assert.match(fe, /Now with: /);
  assert.match(fe, /function viewAll/);
});

test('V1029d Operator palette is the portal-wide dark theme and default', () => {
  const css = fs.readFileSync('frontend/belm-operator-palette.css', 'utf8');
  assert.match(css, /--op-bg:#070c16/);
  assert.match(css, /var\(--op-yellow\)/);
  const tm = fs.readFileSync('frontend/theme-manager.js', 'utf8');
  assert.match(tm, /belm-operator-palette\.css/);
  assert.match(tm, /belm_palette_v1029d/);
  assert.match(tm, /legacyTheme\(identity, session\.payload\) \|\| "dark"/);
});

test('V1030 service parts: litres for oil, password to remove, store status, select + submit request to HOD', () => {
  const fe = fs.readFileSync('frontend/machine-profile/index.html', 'utf8');
  assert.match(fe, /id="spSubmit"/);
  assert.match(fe, /!=='1234'/);
  assert.match(fe, /class="spsel"/);
  assert.match(fe, /action=stock-lookup/);
  assert.match(fe, /submitToHod:true/);
  const be = fs.readFileSync('backend/api/machine_requisitions.php', 'utf8');
  assert.match(be, /action === 'stock-lookup'/);
  assert.match(be, /submitToHod/);
  assert.match(be, /NEW SERVICE PARTS REQUEST/);
});

test('V1031 machine report cards: blue, black, green, yellow with white text', () => {
  const fe = fs.readFileSync('frontend/machine-profile/index.html', 'utf8');
  assert.match(fe, /repcard:nth-child\(4n\+2\)\{background:linear-gradient\(135deg,#050505/);
  assert.match(fe, /repcard:nth-child\(4n\+4\)/);
});

test('V1036 customer logo is protected by the Edit PIN and becomes the PDF watermark', () => {
  const fs2 = require('fs'), a = require('assert');
  const js = fs2.readFileSync('frontend/customers-manager/manager.js', 'utf8');
  const php = fs2.readFileSync('backend/api/customers.php', 'utf8');
  const pdf = fs2.readFileSync('backend/api/table_pdf_helper.php', 'utf8');
  const rep = fs2.readFileSync('backend/api/checklist_reports.php', 'utf8');
  a.match(js, /askLogoPin\("remove"\)/); a.match(js, /askLogoPin\("change"\)/); a.match(js, /logoToJpeg/); a.match(js, /backfillLogoWatermarks/);
  a.match(php, /Enter the Edit PIN to remove or change the logo/); a.match(php, /logo_watermark/);
  a.match(pdf, /SELECT logo_watermark FROM customers/);
  a.ok((rep.match(/pdf_customer_watermark\(\(string\)\(\$machine\['customer_id'\]/g) || []).length >= 3);
  a.match(fs2.readFileSync('backend/schema.sql', 'utf8'), /logo_watermark TEXT/);
});

test('V1037 logo and machine photo are set at registration; no Change/Remove buttons on cards', () => {
  const fs2 = require('fs'), a = require('assert');
  const reg = fs2.readFileSync('frontend/concept-dashboards/04-customer-registration/index.html', 'utf8');
  const regJs = fs2.readFileSync('frontend/concept-dashboards/04-customer-registration/assets/js/belm-customer-registration.js', 'utf8');
  const mgr = fs2.readFileSync('frontend/customers-manager/manager.js', 'utf8');
  const idx = fs2.readFileSync('frontend/customers-manager/index.html', 'utf8');
  const ph = fs2.readFileSync('frontend/machine-card-photo-v760.js', 'utf8');
  a.match(reg, /id="companyLogo"/); a.match(regJs, /saveLogo\(result\.id/);
  a.match(idx, /id="customerLogoFile"/); a.match(idx, /id="machinePhotoFile"/);
  a.match(mgr, /canEditLogo && !customer\.logoData/); a.doesNotMatch(mgr, /Change Photo/);
  a.match(ph, /data\.canUpload&&!data\.photoData/); a.match(ph, /save:async\(id,file\)/);
});

test('V1038 Spare Parts Request Report: requested / issued / bought with automatic cost', () => {
  const fs2 = require('fs'), a = require('assert');
  const api = fs2.readFileSync('backend/api/spare_usage_report.php', 'utf8');
  const app = fs2.readFileSync('frontend/technical-report-centre/app.js', 'utf8');
  const idx = fs2.readFileSync('backend/index.php', 'utf8');
  a.match(idx, /case 'spare-usage-report'/);
  a.match(api, /machine_requisition_items/); a.match(api, /belm_workshop_petty_cash_entries/); a.match(api, /breakdown_spare_requests/);
  a.match(api, /fromProcurement/); a.match(api, /fromPettyCash/); a.match(api, /grandTotal/);
  a.match(api, /\$role === 'technician'/);
  a.match(app, /Requested by technician/); a.match(app, /Issued for job \/ service/); a.match(app, /Total cost of spares used/);
  a.match(app, /actor\.type!=='customer'/);
});

test('V1039 job card report: Diagnosis / Findings / Solution / Testing use the four branding colours', () => {
  const app = require('fs').readFileSync('frontend/technical-report-centre/app.js', 'utf8'), a = require('assert');
  ['jc-n1', 'jc-n2', 'jc-n3', 'jc-n4'].forEach(c => a.match(app, new RegExp(c))); a.match(app, /<b class="jc-h jc-n2">Findings:/);
  a.match(app, /\.jc-n1\{background:linear-gradient\(135deg,#050505/); a.match(app, /\.jc-n2\{background:linear-gradient\(135deg,#b07d00/); a.match(app, /\.jc-n3\{background:linear-gradient\(135deg,#0b7a35/); a.match(app, /\.jc-n4\{background:linear-gradient\(135deg,#123f93/);
});

test('V1043 job card report shows the Spares step (requested / fitted on the machine)', () => {
  const app = require('fs').readFileSync('frontend/technical-report-centre/app.js', 'utf8'), a = require('assert');
  a.match(app, /function jobSpares/); a.match(app, /fitted on the machine/); a.match(app, /jc-h jc-n5">Spares:/);
  a.match(app, /all\('all',true,true\)/);
});

test('V1044 job card report shows the text next to each heading, or Not recorded yet', () => {
  const app = require('fs').readFileSync('frontend/technical-report-centre/app.js', 'utf8'), a = require('assert');
  a.match(app, /function jv\(/); a.match(app, /Not recorded yet/); a.match(app, /jv\(j\.diagnosis\)/); a.match(app, /jv\(j\.testNotes\)/);
});

test('V1045 report print layout: white page, black text, solid heading colours', () => {
  const app = require('fs').readFileSync('frontend/technical-report-centre/app.js', 'utf8'), a = require('assert');
  a.match(app, /@media print\{@page/); a.match(app, /print-color-adjust:exact/); a.match(app, /beforeprint/); a.match(app, /\.jc-n2\{background:#c98f00!important/);
});

test('V1046 each job card row has a Download PDF button (single report)', () => {
  const app = require('fs').readFileSync('frontend/technical-report-centre/app.js', 'utf8'), a = require('assert');
  a.match(app, /data-jcpdf/); a.match(app, /action=report&id=/); a.match(app, /\.jc-pdf\{display:none!important\}/);
});

test('V1047 HOD review uses a comment box (optional on approve)', () => {
  const s = require('fs').readFileSync('frontend/job-card-manager-v814.js', 'utf8'), a = require('assert');
  a.match(s, /function reviewDialog/); a.match(s, /comment \(optional\)/i); a.doesNotMatch(s, /prompt\(`Review note for/);
});

test('V1048 workshop schedule cards: 3 per row, location shown', () => {
  const f = require('fs'), a = require('assert');
  const h = f.readFileSync('frontend/workshop-schedule/index.html', 'utf8'), b = f.readFileSync('backend/api/workshop_schedule.php', 'utf8');
  a.match(h, /repeat\(3,minmax\(0,1fr\)\)/); a.match(h, /c\.location/); a.match(b, /'location' =>/);
});

test('V1051 Job Card Process has count-only Assigned Job Card step after Active', () => {
  const h = require('fs').readFileSync('frontend/concept-dashboards/11-workshop-manager/job-card-process.html', 'utf8'), a = require('assert');
  a.match(h, /Assigned Job Card<\/b>/); a.match(h, /assignedN=jobs\.filter/); a.match(h, /repeat\(9,minmax/);
});

test('V1052 Data Clean-up: Super Admin only, PIN + FUTA, keeps ECL ICD / METL CFS', () => {
  const f = require('fs'), a = require('assert');
  const b = f.readFileSync('backend/api/data_cleanup.php', 'utf8'), h = f.readFileSync('frontend/data-cleanup/index.html', 'utf8'), r = f.readFileSync('backend/index.php', 'utf8');
  a.match(b, /!== 'super admin'/); a.match(b, /confirm'\] \?\? ''\)\) !== 'FUTA'/); a.match(b, /ECL%ICD/); a.match(b, /expectedDelete/); a.match(r, /'data-cleanup'/); a.match(h, /Type FUTA|FUTA/);
});

test('V1053 Pending Applications live inside Customer Registration & Management', () => {
  const f = require('fs'), a = require('assert');
  const reg = f.readFileSync('frontend/concept-dashboards/04-customer-registration/index.html', 'utf8');
  const apps = f.readFileSync('frontend/admin-applications/index.html', 'utf8');
  const side = f.readFileSync('frontend/persistent-role-sidebar.js', 'utf8'), adm = f.readFileSync('frontend/admin-sidebar.js', 'utf8');
  a.match(reg, /id="pendingFrame"/); a.match(reg, /data-tab="pending"/); a.match(apps, /location\.replace\('\/concept-dashboards\/04-customer-registration\/\?tab=pending/);
  a.doesNotMatch(side, /Pending Applications/); a.doesNotMatch(adm, /label:"Pending Approvals"/); a.match(side, /Customer Registration & Management/);
});

test('V1054 Customer Registration & Management keeps the Admin menu (no role rail)', () => {
  const f = require('fs'), a = require('assert');
  const side = f.readFileSync('frontend/persistent-role-sidebar.js', 'utf8'), reg = f.readFileSync('frontend/concept-dashboards/04-customer-registration/index.html', 'utf8');
  a.match(side, /04-customer-registration[^\n]*\?'admin':rolePaths/); a.match(reg, /\.belm-sidebar,#sidebarToggle/);
});

test('V1056 BELM admin sidebar: own work first, then Interact Roles', () => {
  const s = require('fs').readFileSync('frontend/persistent-role-sidebar.js', 'utf8'), a = require('assert');
  const i = s.indexOf("const own=[entry('Dashboard'"), seg = s.slice(i, i + 1600);
  const order = ['Dashboard', 'Customer Registration & Management', 'Customers & Machines', 'Roles & Users', 'Bank Account Management', 'General Report', 'Operational Communication', "'Interact Roles'"];
  let at = -1; for (const o of order) { const n = seg.indexOf(o, at + 1); a.ok(n > at, o); at = n; }
});

test('V1057 customer request form uploads the logo; approval copies it to the customer (card + PDF watermark)', () => {
  const f = require('fs'), a = require('assert');
  const form = f.readFileSync('frontend/apply/index.html', 'utf8'), js = f.readFileSync('frontend/apply/app.js', 'utf8'), api = f.readFileSync('backend/api/applications.php', 'utf8'), sql = f.readFileSync('backend/schema.sql', 'utf8');
  a.match(form, /id="companyLogo"/); a.match(js, /watermarkData/); a.match(api, /Upload your company logo/);
  a.match(api, /logo_data, logo_watermark, created_at/); a.match(sql, /customer_applications ADD COLUMN IF NOT EXISTS logo_watermark/);
  a.doesNotMatch(form, /choose company|Select company/i);
});

test('V1058 customer admin Add/Edit Machine form has Machine Photo (add + change)', () => {
  const f = require('fs'), a = require('assert');
  const s = f.readFileSync('frontend/portal-tools.js', 'utf8');
  a.match(s, /name="machinePhotoFile"/); a.match(s, /api\/machine-card-photo\/\$\{encodeURIComponent\(machineId\)\}/); a.match(s, /function customerMachinePhotoJpeg/);
  a.match(f.readFileSync('frontend/runtime-loader-v647.js', 'utf8'), /portal-tools\.js\?v=(?:1058-machine-photo|1088-photo|1092-photo-fit)/);
});

test('V1060 requests separated: /apply is companies only, staff use the company invite link', () => {
  const f = require('fs'), a = require('assert');
  const api = f.readFileSync('backend/api/applications.php', 'utf8'), html = f.readFileSync('frontend/apply/index.html', 'utf8');
  a.match(api, /Staff requests are sent through your company invite link/); a.doesNotMatch(html, /id="requestedRole"|id="userFields"/);
  const inv = f.readFileSync('backend/api/staff_invite.php', 'utf8'), cp = f.readFileSync('backend/api/customer_portal.php', 'utf8');
  a.match(inv, /customer_staff_requests/); a.match(inv, /honeypot/); a.match(cp, /sub === 'staff-requests'/); a.match(cp, /require_customer_owner_or_admin\(\$customer\);\n    \$status/);
  a.match(f.readFileSync('backend/index.php', 'utf8'), /case 'staff-invite'/);
  a.match(f.readFileSync('frontend/customer-users/users.js', 'utf8'), /loadStaffInvite/); a.match(f.readFileSync('frontend/apply/staff/staff.js', 'utf8'), /api\/staff-invite/);
});

test('V1061 one company link: /app/<company> branded, installable, auto-sent on approval', () => {
  const f = require('fs'), a = require('assert');
  a.match(f.readFileSync('docker/belm-apache.conf', 'utf8'), /\^app\/\[a-zA-Z0-9@-\]\+\/\?\$ \/customer-app\.html \[END\]/);
  const h = f.readFileSync('backend/config/helpers.php', 'utf8');
  a.match(h, /portal_base_url\(\) \. '\/app\/' \. \$slug/); a.match(h, /function belm_send_customer_link/);
  a.match(f.readFileSync('backend/api/applications.php', 'utf8'), /belm_send_customer_link\(/);
  a.match(f.readFileSync('backend/api/app_manifest.php', 'utf8'), /'start_url' => '\/app\/'/);
  a.match(f.readFileSync('frontend/customer-app.js', 'utf8'), /api\/app-manifest\?slug=/);
});

test('V1063 Roles & Users: Technician (also with other roles) only for customers where BELM is provider', () => {
  const f = require('fs'), a = require('assert');
  const api = f.readFileSync('backend/api/users.php', 'utf8'), js = f.readFileSync('frontend/roles-manager/manager.js', 'utf8');
  a.match(api, /assigned_customer_for_role\(array \$roleIds/); a.match(api, /assigned_customer_for_role\(\s*\$roleIds,/); a.match(api, /A BELM Technician can only be assigned to customers where BELM is the Service Provider/);
  a.match(js, /!customer\.isMachineryAdmin/); a.match(js, /"BELM staff"/);
});

test('V1064 role editor: grouped/explained pages, presets, operator warning, job-cards alias, bank-manager grantable', () => {
  const f = require('fs'), a = require('assert');
  const js = f.readFileSync('frontend/roles-manager/manager.js', 'utf8'), sb = f.readFileSync('frontend/persistent-role-sidebar.js', 'utf8');
  a.match(js, /const pageGroups = \[/); a.match(js, /data-role-preset/); a.match(js, /A Machine Operator normally needs no admin pages/); a.match(js, /"bank-manager"/);
  a.match(sb, /'job-cards','service-requests'/); a.match(f.readFileSync('backend/api/users.php', 'utf8'), /'bank-manager',\n    \];/);
});

test('V1065 Delete PIN defaults to 0000 until Super Admin sets one', () => {
  const f = require('fs'), a = require('assert');
  a.match(f.readFileSync('backend/config/helpers.php', 'utf8'), /\$currentPin = '0000'/);
  a.match(f.readFileSync('backend/api/settings.php', 'utf8'), /\$currentPin = '0000'/);
});

test('V1066 customer actions open over Customer Registration (stay there after delete); Delete PIN 0000 applied once', () => {
  const f = require('fs'), a = require('assert');
  const js = f.readFileSync('frontend/concept-dashboards/04-customer-registration/assets/js/belm-customer-registration.js', 'utf8');
  a.match(js, /belmCustomerOverlay/); a.match(js, /embed=1/); a.match(js, /closeCustomerOverlay[\s\S]*loadDashboard\(\)/);
  const m = f.readFileSync('backend/scripts/migrate.php', 'utf8');
  a.match(m, /deletePin0000Applied/); a.match(m, /json_encode\('0000'\)/);
});

test('V1067 System Settings: fits beside persistent sidebar, live status/alerts, re-reads after save and when idle', () => {
  const f = require('fs'), a = require('assert');
  const css = f.readFileSync('frontend/settings-manager/system-settings-dashboard.css', 'utf8'), js = f.readFileSync('frontend/settings-manager/app.js', 'utf8'), html = f.readFileSync('frontend/settings-manager/index.html', 'utf8');
  a.match(css, /body\.management-page\.belm-persistent-ready\.belm-sidebar-ready \{\s*padding-left: var\(--belm-rail-width, 248px\) !important/);
  a.match(js, /\/api\/readiness/); a.match(js, /maintenance-alerts/); a.match(js, /belm_settings_updated/); a.match(js, /await load\(\);/);
  a.doesNotMatch(html, /settings-notification-badge">5</); a.doesNotMatch(html, /All services running/);
});

test('V1068 customer window opens to the right of the persistent sidebar', () => {
  const js = require('fs').readFileSync('frontend/concept-dashboards/04-customer-registration/assets/js/belm-customer-registration.js', 'utf8');
  require('assert').match(js, /left:' \+ rail \+ 'px/); require('assert').match(js, /--belm-rail-width/);
});

test('V1069 customer and machine cards keep a standard size (auto-fill + fixed max track)', () => {
  const f = require('fs'), a = require('assert');
  a.match(f.readFileSync('frontend/belm-unified-cards.css', 'utf8'), /auto-fill,minmax\(min\(100%,320px\),360px\)/);
  a.match(f.readFileSync('frontend/customers-manager/fleet-maintenance.css', 'utf8'), /auto-fill, minmax\(min\(100%, 290px\), 340px\)/);
  a.match(f.readFileSync('frontend/customers-manager/manager.css', 'utf8'), /#customerGrid\.customer-grid\.fleet-machine-grid/);
});

test('V1070 login page has Portal Service Request button to /apply (generic login only)', () => {
  const f = require('fs'), a = require('assert');
  a.match(f.readFileSync('frontend/customer-app.html', 'utf8'), /id="serviceRequestButton"[^>]*href="\/apply\/"[^>]*>Portal Service Request</);
  a.match(f.readFileSync('frontend/customer-app.js', 'utf8'), /if\(!slug\)\{const b=document\.getElementById\('serviceRequestButton'\)/);
});

test('V1071 Bank Controller Financial Snapshot cards are buttons with targets and an even 3-column layout', () => {
  const f = require('fs'), a = require('assert');
  const js = f.readFileSync('frontend/bank-controller/metric-buttons.js', 'utf8'), css = f.readFileSync('frontend/bank-controller/metric-buttons.css', 'utf8'), html = f.readFileSync('frontend/bank-controller/index.html', 'utf8');
  a.match(js, /setAttribute\('role', 'button'\)/); a.match(js, /MutationObserver/); a.match(js, /06-storekeeper/);
  a.match(css, /repeat\(3, minmax\(0, 1fr\)\) !important/); a.match(html, /metric-buttons\.js/); a.match(html, /metric-buttons\.css/);
});

test('V1072 purchase price is visible only to Admin, Store Keeper, Procurement and Finance', () => {
  const fs = require('fs');
  const api = fs.readFileSync('backend/api/spare_parts.php', 'utf8');
  assert.match(api, /function belm_can_see_purchase_price/);
  for (const role of ['Super Admin', 'Store Keeper', 'Procurement', 'Finance']) assert.ok(api.includes("'" + role + "'"), role);
  assert.match(api, /if \(!\$pricesVisible\) \$part\['purchase_price'\] = null/);
  const js = fs.readFileSync('frontend/concept-dashboards/06-storekeeper/assets/js/belm-storekeeper-dashboard.js', 'utf8');
  assert.match(js, /Purchase Price/); assert.match(js, /Selling Price/); assert.match(js, /pricesVisible/);
  const mgr = fs.readFileSync('frontend/spare-parts-manager/manager.js', 'utf8');
  assert.match(mgr, /pricesVisible === false/);
});

test('V1073 machine profile Edit/Delete/Forget work in place', () => {
  const fs = require('fs');
  const html = fs.readFileSync('frontend/machine-profile/index.html', 'utf8');
  assert.doesNotMatch(html, /id="manageLink"/);
  for (const id of ['mEdit', 'mDelete', 'mForget']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.match(html, /\/delete-confirm\.js/); assert.match(html, /\/edit-confirm\.js/);
  assert.match(html, /\?permanent=1/);
  assert.match(fs.readFileSync('backend/api/machine_profile.php', 'utf8'), /'serviceKit'/);
});

test('V1074 Bank Controller sidebar keeps Dashboard only (no duplicate Withdrawals / Bank Audit links)', () => {
  const js = require('fs').readFileSync('frontend/persistent-role-sidebar.js', 'utf8');
  assert.match(js, /^\s*bank:\[\],/m);
  assert.doesNotMatch(js, /#withdrawalRows|#bankEditAuditPanel/);
});

test('V1075 Bank Controller dashboard has a jump bar and polished tables', () => {
  const fs = require('fs');
  const html = fs.readFileSync('frontend/bank-controller/index.html', 'utf8');
  assert.match(html, /id="bankJumpbar"/); assert.match(html, /dashboard-polish\.css/); assert.match(html, /dashboard-nav\.js/);
  for (const id of ['secSnapshot', 'secAccounts', 'secVat', 'secWithdrawals', 'secAudit']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.match(fs.readFileSync('frontend/bank-controller/dashboard-polish.css', 'utf8'), /position:sticky/);
});

test('V1076 withdrawal asks only cheque number, amount and purpose; finance data is automatic', () => {
  const fs = require('fs');
  const html = fs.readFileSync('frontend/bank-controller/index.html', 'utf8');
  assert.match(html, /id="withdrawalDate" type="hidden"/); assert.match(html, /id="withdrawnBy" type="hidden"/);
  assert.match(html, /what is this withdrawal for/); assert.match(html, /vat-manual-details/);
  assert.match(fs.readFileSync('backend/api/bank_manager.php', 'utf8'), /if \(\$withdrawnBy === ''\) \$withdrawnBy = trim/);
});

test('V1077 Bank report history uses the report-history design with PDF and CSV', () => {
  const fs = require('fs');
  const html = fs.readFileSync('frontend/bank-report-history/index.html', 'utf8');
  for (const s of ['Extract Report', 'Print / Save as PDF', 'Download CSV', 'withdrawals-history', 'edit-audit&all=1', '@page{size:A4 landscape', 'Prepared by']) assert.ok(html.includes(s), s);
  const rr = fs.readFileSync('frontend/role-reports/app.js', 'utf8');
  assert.match(rr, /bank-report-history\/\?type=withdrawals/); assert.doesNotMatch(rr, /bank-controller\/\?module=bank#withdrawalRows/);
  assert.match(fs.readFileSync('backend/api/bank_manager.php', 'utf8'), /action === 'withdrawals-history'/);
});

test('V1078 router has no dispatch to a missing API file', () => {
  const fs = require('fs');
  const idx = fs.readFileSync('backend/index.php', 'utf8');
  for (const m of idx.matchAll(/dispatch\('([a-z0-9_\-]+\.php)'/g)) assert.ok(fs.existsSync('backend/api/' + m[1]), m[1]);
});

test('V1079 HOD (Workshop Manager) can see the purchase price', () => {
  const api = require('fs').readFileSync('backend/api/spare_parts.php', 'utf8');
  assert.match(api, /'Workshop Manager'/);
});

test('V1080 Admin is read-only (read + download, no edit) inside Interact Roles', () => {
  const fs = require('fs');
  const js = fs.readFileSync('frontend/admin-readonly.js', 'utf8');
  for (const s of ['roleContext', 'window.fetch', 'XMLHttpRequest', 'Read-only view', 'pdf|csv|export|download|print', "'workshop', 'technician', 'operator', 'procurement', 'store', 'finance'"]) assert.ok(js.includes(s), s);
  assert.match(js, /concept-dashboards\\\/01-admin-home/);
  assert.match(fs.readFileSync('frontend/theme-manager.js', 'utf8'), /admin-readonly\.js/);
  assert.match(fs.readFileSync('frontend/emergency-contact/index.html', 'utf8'), /admin-readonly\.js/);
});

test('V1081 Service Provider choice sets is_machinery_admin (Independent = 1, BELM = 0)', () => {
  const h = require('fs').readFileSync('backend/config/helpers.php', 'utf8');
  assert.match(h, /'isMachineryAdmin' => \$isPortalCwm \? 1 : 0/);
  assert.match(h, /'belmServiceProviderActive' => !\$isPortalCwm/);
});

test('V1082 customer display name "Company - WM" and company logo behind every customer PDF', () => {
  const fs = require('fs');
  const js = fs.readFileSync('frontend/customer-company-role-brand-v810.js', 'utf8');
  assert.match(js, /'WORKSHOP MANAGER':'WM'/); assert.match(js, /\$\{company\} - \$\{codes\[role\]\|\|role\}/);
  const h = fs.readFileSync('backend/api/table_pdf_helper.php', 'utf8');
  assert.match(h, /function pdf_session_customer_watermark/);
  assert.match(h, /if \(!\$watermarkOverride\) \$watermarkOverride = pdf_session_customer_watermark\(\)/);
  assert.match(fs.readFileSync('backend/api/checklist_reports_helpers.php', 'utf8'), /pdf_session_customer_watermark/);
  assert.match(fs.readFileSync('backend/api/customer_portal.php', 'utf8'), /pdf_session_customer_watermark/);
});

test('V1083 Admin read-only guard is switched off (Admin can edit in Interact Roles)', () => {
  const js = require('fs').readFileSync('frontend/admin-readonly.js', 'utf8');
  assert.match(js, /var ENABLED = false;\s*\n\s*if \(!ENABLED\) return;/);
});
