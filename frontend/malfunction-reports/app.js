(()=>{'use strict';
const q=new URLSearchParams(location.search),g=k=>{try{return localStorage.getItem(k)||''}catch(e){return ''}};
const actor=q.get('actor')||'',active=g('belm_active_account_type');
const token=(actor==='customer'||(!actor&&active==='customer'))?g('belm_customer_token'):(actor==='admin'?g('belm_admin_token'):actor==='technician'?g('belm_tech_token'):'')||g('belm_admin_token')||g('belm_tech_token')||g('belm_customer_token');
if(!token){location.replace('/login');return;}
const isCustomer=token===g('belm_customer_token')||actor==='customer';
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=s=>s?new Date(s).toLocaleString():'';
const view=q.get('view')||'dashboard',state=q.get('state')||'',reportId=q.get('report')||'';
const A=isCustomer?'customer':(actor||'technician');
const url=(v,extra={})=>{const u=new URLSearchParams({view:v,actor:A,...extra});return '/malfunction-reports/?'+u};
async function api(path,opt={}){const r=await fetch('/api/malfunction-reports/'+path,{...opt,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,...(opt.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Request failed');return d}
const post=(p,b)=>api(p,{method:'POST',body:JSON.stringify(b)});
const note=m=>{$('notice').textContent=m||''};
const home=isCustomer?(A==='customer'?'/customer-workshop-manager/':'/customer-technician-dashboard/'):(actor==='admin'?'/concept-dashboards/11-workshop-manager/':'/concept-dashboards/02-technician/');
const STATUS={ASSIGNED:['Assigned','info'],RECEIVED:['Assigned','info'],OPEN:['Assigned','info'],CREATED:['Assigned','info'],IN_PROGRESS:['In Progress','info'],WAITING_FOR_PARTS:['Pending',''],COMPLETED:['Completed','ok'],CANCELLED:['Cancelled','bad'],REJECTED:['Rejected','bad'],DIAGNOSIS:['Diagnosis','info'],PROGRESS:['In Progress','info'],REPAIR:['Repair','info'],PARTS_READY:['Parts Ready','info'],TESTING:['Testing','info'],REPORT_REVIEW:['Report Review','info'],WAITING:['Pending',''],WAITING_FOR_SPARE:['Pending',''],WAITING_BOSS_APPROVAL:['Waiting Approval','']};
const pill=s=>{const x=STATUS[String(s).toUpperCase()]||[s,''];return '<span class="mf-pill '+x[1]+'">'+esc(x[0])+'</span>'};
const mpill=s=>'<span class="mf-pill '+(s==='Under Repair'?'bad':s==='In Maintenance'?'info':'ok')+'">'+esc(s)+'</span>';
const STEPS=[['ACTIVE','1. Active Job Card'],['INITIAL_INSPECTION','2. Diagnosis / Inspection'],['FINDINGS_REPORT','3. Diagnosis / Inspection Report'],['SOLUTION','4. Maintenance'],['TEST','5. Test'],['SOLVED','6. Complete Maintenance']];
const STEP_HINT={INITIAL_INSPECTION:'What did you inspect / diagnose? (optional)',FINDINGS_REPORT:'Write the Diagnosis / Inspection Report - what was found?',SOLUTION:'What maintenance / repair was done?',TEST:'Test result - how did the machine perform?',SOLVED:'Completion note - what was done to solve it?',PENDING:'Why is it pending? (parts, approval...)'};
const TRACK=['Assigned','Received','Diagnosis','Repair','Testing','Completed'];
function trackIndex(j){const st=String(j.status||'').toUpperCase(),sg=String(j.stage||'').toUpperCase();
  if(st==='COMPLETED'||sg==='COMPLETED')return 5;
  if(['TESTING','REPORT_REVIEW'].includes(st)||sg==='TESTING')return 4;
  if(['REPAIR','PARTS_READY','WAITING_FOR_PARTS','WAITING_PARTS','WAITING','WAITING_FOR_SPARE','WAITING_BOSS_APPROVAL'].includes(st)||sg==='REPAIR')return 3;
  if(['IN_PROGRESS','PROGRESS','DIAGNOSIS'].includes(st)||sg==='DIAGNOSIS'||j.startedAt)return 2;
  if(st==='RECEIVED'||j.receivedAt)return 1;
  return 0}
function trackHtml(j){const st=String(j.status||'').toUpperCase();if(['CANCELLED','REJECTED'].includes(st))return '';const at=trackIndex(j);
  return '<div class="mf-track" aria-label="Job process">'+TRACK.map((n,i)=>'<span class="mf-step'+(i<at?' done':i===at?' now':'')+'">'+esc(n)+'</span>').join('')+'</div>'}
const jobHref=j=>j.reportId?url('job',{report:j.reportId}):'/breakdown-workflow/?actor='+(isCustomer?'customer':(A==='admin'?'admin':'technician'));
const due=j=>j.dueDate?' · Due '+esc(String(j.dueDate).slice(0,10)):'';
let me={manager:false,tech:false},counts={};

function menu(){
  const m=me.manager,out=[];
  const link=(label,href,key,sub,cnt)=>'<a '+(sub?'class="mf-sub" ':'')+'href="'+esc(href)+'"'+(key&&key===cur()?' aria-current="page"':'')+'>'+esc(label)+(cnt!==undefined?'<span class="mf-count">'+cnt+'</span>':'')+'</a>';
  const ext=(label,href)=>'<a href="'+esc(href)+'">'+esc(label)+'</a>';
  const comm='/role-communications/?actor='+A,rep='/role-reports/?actor='+A,ana='/role-analysis/?actor='+A,prof='/my-profile/?actor='+A;
  const jobCtx=['jobs','job','step'].includes(view)||view==='create';
  out.push('<div class="mf-brand">BELM PORTAL<small>'+(m?'HOD - WORKSHOP':'Technician')+'</small></div>');
  out.push('<a class="mf-backlink" href="'+(view==='dashboard'?home:url('dashboard'))+'">← '+(view==='dashboard'?'Back':'Back to Dashboard')+'</a>');
  // V1042: job process links as a numbered, connected flow + secondary links row.
  const step=(n,label,href,key,cnt)=>'<a class="mf-flow-step'+(key===cur()?' is-on':'')+'" href="'+esc(href)+'"'+(key===cur()?' aria-current="page"':'')+'><i>'+n+'</i><span>'+esc(label)+'</span>'+(cnt!==undefined&&cnt!==null?'<b class="mf-count">'+cnt+'</b>':'')+'</a>';
  const flow=(t,items)=>'<div class="mf-flow-wrap"><div class="mf-flow-title">'+t+'</div><nav class="mf-flow" aria-label="'+t+'">'+items.join('')+'</nav></div>';
  const more=(items)=>'<div class="mf-more">'+items.join('')+'</div>';
  if(view==='create'&&m){
    out.push(flow('Job Card Process',[step(1,'Create Job Card',url('create'),'create'),step(2,'Active',url('jobs',{state:'assigned'}),'jobs-assigned',counts.assigned),step(3,'Pending',url('jobs',{state:'pending'}),'jobs-pending',counts.pending),step(4,'Completed',url('jobs',{state:'completed'}),'jobs-completed',counts.completed),step(5,'History',url('jobs',{state:'history'}),'jobs-history')]),
      more([link('All Job Cards',url('jobs',{state:'all'}),'jobs-all'),link('Machine Reports',url('machine-reports'),'machine-reports'),link('Assignments',url('assignments'),'assignments'),ext('Operational Communication',comm),ext('My Report',rep),ext('My Analysis',ana)]));
  }else if(jobCtx){
    out.push(flow('Job Card Process',[step(1,'Assigned',url('jobs',{state:'assigned'}),'jobs-assigned',counts.assigned),step(2,'In Progress',url('jobs',{state:'in_progress'}),'jobs-in_progress',(counts.inProgress??counts.in_progress)),step(3,'Pending',url('jobs',{state:'pending'}),'jobs-pending',counts.pending),step(4,'Completed',url('jobs',{state:'completed'}),'jobs-completed',counts.completed),step(5,'History',url('jobs',{state:'history'}),'jobs-history')]),
      more([link('All Job Cards',url('jobs',{state:'all'}),'jobs-all')].concat(m?[link('+ Create Job Card',url('create'),'create')]:[])));
  }else{
    const daily=isCustomer?'/customer-workshop-checklists/':'/tech-checked-report/',maint='/completed-maintenance-reports/?actor='+A;
    out.push(link('Dashboard',url('dashboard'),'dashboard'),link(m?'Machines':'My Machines',url('machines'),'machines'),ext('Daily Check List Report',daily),
      link('Machine Malfunctioning Report',url('machine-reports'),'machine-reports'),link('Job Card',url('jobs',{state:'all'}),'jobs-all'),ext('Maintenance Report',maint),
      link('Alerts',url('alerts'),'alerts',false,counts.alerts||undefined),'<hr>');
    if(m)out.push(link('Create Job Card',url('create'),'create'),link('Technicians',url('technicians'),'technicians'),link('Assignments',url('assignments'),'assignments'));
    else out.push(ext('Machine Check-up (Checklist)',isCustomer?'/customer-checkup/':'/malfunction-reports/?view=machines&actor='+A));
    out.push(ext('Operational Communication',comm),ext('My Report',rep),ext('My Analysis',ana),'<hr>');
    out.push(m?ext('Settings','/settings-manager/'):ext('My Profile',prof));
    if(!m)out.push(ext('Logout','/logout.php'));
  }
  $('side').innerHTML=out.join('');
}
function cur(){return view==='jobs'?'jobs-'+(state||'all'):(view==='job'||view==='step')?'jobs-all':view}
function title(t){$('title').textContent=t;document.title=t+' — BELM'}

const V={};
const WORKFLOW=[['Machine Check-up','Oil is low – reported by RS 1. After submitting the check-up report, it is saved to the Daily Check List Report.'],['Technician or Machine Operator clicks Report It','Write the machine problem description.'],['Submit','Saved as Machine Malfunctioning Report for that machine.'],['Send Alert','Sent directly to the Workshop Manager as an alert.'],['Create Job Card','The alert asks the Workshop Manager to create a Job Card.']];
function portalSwitch(){const hasB=!!(g('belm_admin_token')||g('belm_tech_token')),hasC=!!g('belm_customer_token');
  const href=(a,ok)=>ok?'/malfunction-reports/?view=dashboard&actor='+a:'/login';
  return '<div class="mf-portal"><a class="mf-btn '+(isCustomer?'ghost':'')+'" href="'+href(me.manager?'admin':'technician',hasB)+'">BELM Portal</a><a class="mf-btn '+(isCustomer?'':'ghost')+'" href="'+href('customer',hasC)+'">Customer Portal</a><div class="mf-info"><b>BELM Portal:</b> Internal operations (reports, alerts, job card, maintenance).<br><b>Customer Portal:</b> Customer view &amp; submission (check-up, report it, status tracking).</div></div>'}
function alertCard(r){return '<div class="mf-card" style="border-color:var(--bad)"><b style="color:var(--bad)">⚠ Alert to Workshop Manager</b><div>Machine: <b>'+esc(r.fleetNumber||r.machineLabel)+'</b> · '+esc(r.machineLabel)+'</div><div>From: '+esc(r.reporterName)+'</div><div>Issue: '+esc(r.description)+(r.duplicateCount>1?' <span class="mf-pill">Reported '+r.duplicateCount+' times</span>':'')+'</div><div class="mf-mute">Time: '+esc(fmt(r.createdAt))+'</div>'+(me.manager?'<a class="mf-btn" href="'+url('create',{report:r.id})+'">Action Required: Create a Job Card</a>':'')+'</div>'}
function workflowCard(){return '<section class="mf-card"><div class="mf-ph">Workflow – Job Card &amp; Maintenance Process</div><ol class="mf-steps">'+WORKFLOW.map(([a,b],i)=>'<li class="mf-step"><h3>'+(i+1)+'. '+esc(a)+'</h3><div class="mf-mute">'+esc(b)+'</div></li>').join('')+'</ol></section>'}
function machineGrid(list){const f=$('flt')?$('flt').value:'';return list.filter(m=>!f||m.status===f).map(machineCard).join('')||'<p class="mf-mute">No machines for this filter.</p>'}
V.dashboard=async()=>{title(me.manager?'HOD - WORKSHOP Dashboard':'Technician Dashboard');
  const [d,tl]=await Promise.all([api('dashboard'),me.manager?api('technicians'):Promise.resolve({technicians:[]})]);
  const c=d.counts,st=(l,v)=>'<div class="mf-stat"><span>'+l+'</span><b>'+v+'</b></div>';
  const machinesCard='<section class="mf-card"><div class="mf-ph mf-row"><span>Machine Cards ('+d.machines.length+' Machines)</span><select id="flt" aria-label="Status filter" style="width:auto;min-height:36px"><option value="">All Status</option><option>Operational</option><option>Under Repair</option><option>In Maintenance</option></select></div><div class="mf-grid" id="mgrid" style="grid-template-columns:repeat(auto-fill,minmax(300px,1fr))">'+(d.machines.length?machineGrid(d.machines):'<p class="mf-mute">No machine is assigned to you yet. Ask the Workshop Manager.</p>')+'</div></section>';
  const alerts=(d.recentReports||[]).filter(r=>r.status==='OPEN').map(alertCard).join('')||'<p class="mf-mute">No active alerts.</p>';
  const alertsCard='<section class="mf-card"><div class="mf-ph mf-row"><span>Alerts</span><a href="'+url('alerts')+'" style="color:#fff">View All</a></div>'+alerts+'<div class="mf-after">After solved, hide from alert and save in Job Card and Maintenance Report section.</div></section>';
  let h=portalSwitch()+'<div class="mf-stats">'+(me.manager?st('Total Machines',c.machines)+st('Technicians',c.technicians??0):st('My Machines',c.machines))+st('Active Jobs',c.active)+st('Pending',c.pending)+st('Completed',c.completed)+'</div>';
  if(me.manager){
    const summary='<section class="mf-card"><div class="mf-ph">Technician Summary</div><table class="mf-t"><thead><tr><th>RS (Reporting Staff)</th><th>Assigned Technician</th></tr></thead><tbody>'+d.machines.map(m=>'<tr><td><b>'+esc(m.fleetNumber||m.label)+'</b></td><td>= '+esc(m.technicians||'Unassigned')+'</td></tr>').join('')+'</tbody></table></section>';
    const create='<form class="mf-card" id="qf"><div class="mf-ph">Create Job Card</div><label>Machine<select name="m" required>'+d.machines.map(m=>'<option value="'+esc(m.id)+'">'+esc((m.fleetNumber?m.fleetNumber+' – ':'')+m.label)+'</option>').join('')+'</select></label><label>Technician<select name="t" required><option value="">Select technician</option>'+tl.technicians.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+' ('+x.activeJobs+' active)</option>').join('')+'</select></label><label>Job Description to Technician<textarea name="d" rows="3" maxlength="1000" required placeholder="Engine oil is low. Please inspect, identify the cause, and resolve the issue."></textarea></label><b>Job Card Progress Checklist</b><ul class="mf-check"><li>1. Active Job Card</li><li>2. Diagnosis / Inspection</li><li>3. Diagnosis / Inspection Report</li><li>4. Maintenance</li><li>5. Test</li><li>6. Complete Maintenance – saved as Job Card and Maintenance Report.</li><li class="amber">Pending (if applicable) – show why pending.</li></ul><button class="mf-btn" type="submit">Create Job Card</button></form>';
    h+='<div class="mf-dash">'+machinesCard+summary+'</div><div class="mf-dash3">'+workflowCard()+create+alertsCard+'</div>';
  }else{
    h+=machinesCard+'<div class="mf-dash3" style="grid-template-columns:repeat(2,minmax(0,1fr))">'+workflowCard()+alertsTech(d)+'</div>';
  }
  $('view').innerHTML=h;bindMachine();$('flt').onchange=()=>{$('mgrid').innerHTML=machineGrid(d.machines);bindMachine()};
  const f=$('qf');if(f)f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector('[type=submit]');b.disabled=true;try{const r=await post('create-job-card',{machineId:f.m.value,technicianId:f.t.value,instruction:f.d.value.trim()});location.href=url('job',{report:r.id})}catch(err){note(err.message);b.disabled=false}};
};
function alertsTech(d){return '<section class="mf-card"><div class="mf-ph mf-row"><span>Alerts</span><a href="'+url('alerts')+'" style="color:#fff">View All</a></div>'+(d.activeJobs.filter(j=>/ASSIGNED|OPEN|CREATED|RECEIVED/i.test(j.status)).map(j=>'<a class="mf-row" href="'+esc(jobHref(j))+'"><span><b>New Job Card '+esc(j.jobCardNo)+'</b> · '+esc(j.machineLabel)+'</span>'+pill(j.status)+'</a>').join('')||'<p class="mf-mute">No new Job Cards waiting for you.</p>')+'<div class="mf-after">After solved, hide from alert and save in Job Card and Maintenance Report section.</div></section>'}
V.alerts=async()=>{title('Alerts');
  if(me.manager){const d=await api('list?status=OPEN');$('view').innerHTML=(d.reports.map(alertCard).join('')||'<p class="mf-mute">No active alerts. Solved reports are hidden from alerts and saved in Job Card and Maintenance Report.</p>');return}
  const d=await api('jobs?state=assigned');$('view').innerHTML=d.jobs.length?d.jobs.map(j=>'<a class="mf-card" href="'+esc(jobHref(j))+'" style="text-decoration:none;color:inherit;border-color:var(--bad)"><b style="color:var(--bad)">New Job Card '+esc(j.jobCardNo)+'</b><div>'+esc(j.machineLabel)+' – '+esc(j.description)+'</div><div class="mf-mute">'+esc(fmt(j.createdAt))+'</div></a>').join(''):'<p class="mf-mute">No new Job Cards waiting for you.</p>';};
function machineCard(m){const checkup=isCustomer?'/customer-checkup/?machine='+encodeURIComponent(m.id):'/customers-manager/?action=checkup&machine='+encodeURIComponent(m.id);
  const attrs=' data-machine-type="'+esc(m.machineType||'')+'" data-machine-id="'+esc(m.id)+'" data-belm-machine-fleet="'+esc(m.fleetNumber||m.label)+'" data-belm-machine-title="'+esc(m.label)+'" data-belm-machine-meta="'+esc([m.machineType,'Serial: '+(m.serialNumber||'—')].join(' · '))+'" data-belm-machine-customer="'+esc(m.customerName||'')+'" data-machine-condition-level="'+esc(String(m.status||'').toUpperCase())+'"';
  return '<article class="machine-card mf-shared-wrap"'+attrs+'><div class="mf-mcard"><img src="'+(window.BelmMachineTypes?BelmMachineTypes.imageFor(m.machineType):'/malfunction-reports/machine-default.webp')+'" alt="'+esc(m.label)+'" loading="lazy" width="120" height="110"><div class="mf-mbody"><div class="mf-row"><b>'+esc(m.fleetNumber||m.label)+'</b>'+mpill(m.status)+'</div><div>'+esc(m.label)+'</div><div class="mf-mute">Assigned Technician: <b>'+esc(m.technicians||'—')+'</b></div><div class="mf-mute">Customer: '+esc(m.customerName)+' · Serial: '+esc(m.serialNumber||'—')+'</div><button class="mf-btn blue" data-report="'+esc(m.id)+'" data-label="'+esc(m.label)+'">Report It</button><a class="mf-btn ghost" href="'+checkup+'">Machine Check-up (Checklist)</a></div></div></article>'}
function bindMachine(){document.querySelectorAll('[data-report]').forEach(b=>b.onclick=()=>window.BelmReportIt&&window.BelmReportIt(b.dataset.report,b.dataset.label))}

V.machines=async()=>{title(me.manager?'Machines':'My Machines');const d=await api('machines');
  $('view').innerHTML='<div class="mf-grid">'+(d.machines.length?d.machines.map(m=>machineCard(m).replace('</div></div>','</div>'+''+'</div>')).join(''):'<p class="mf-mute">No machines to show. Technicians see only machines assigned to them.</p>')+'</div>';bindMachine();};

V.technicians=async()=>{title('Technicians');const d=await api('technicians');
  $('view').innerHTML='<section class="mf-card"><table class="mf-t"><thead><tr><th>Technician</th><th>Machines</th><th>Active jobs</th></tr></thead><tbody>'+(d.technicians.map(t=>'<tr><td>'+esc(t.name)+'</td><td>'+t.machines+'</td><td>'+t.activeJobs+'</td></tr>').join('')||'<tr><td colspan="3" class="mf-mute">No technicians.</td></tr>')+'</tbody></table></section>';};

V.assignments=async()=>{title('Assignments');const [d,t]=await Promise.all([api('machines'),api('technicians')]);
  const opts=t.technicians.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join('');
  $('view').innerHTML='<section class="mf-card"><table class="mf-t"><thead><tr><th>Machine</th><th>Assigned</th><th>Change</th></tr></thead><tbody>'+d.machines.map(m=>'<tr><td><b>'+esc(m.fleetNumber||m.label)+'</b><div class="mf-mute">'+esc(m.label)+' · '+esc(m.customerName)+'</div></td><td>'+esc(m.technicians||'—')+'</td><td><div class="mf-actions"><select data-sel="'+esc(m.id)+'" aria-label="Technician">'+opts+'</select><button class="mf-btn" data-as="'+esc(m.id)+'">Assign</button><button class="mf-btn ghost" data-un="'+esc(m.id)+'">Remove</button></div></td></tr>').join('')+'</tbody></table></section>';
  const go=(b,act)=>b.onclick=async()=>{const id=b.dataset.as||b.dataset.un,sel=document.querySelector('[data-sel="'+id+'"]');b.disabled=true;try{await post(act,{machineId:id,technicianId:sel.value});V.assignments()}catch(e){note(e.message);b.disabled=false}};
  document.querySelectorAll('[data-as]').forEach(b=>go(b,'assign'));document.querySelectorAll('[data-un]').forEach(b=>go(b,'unassign'));};

V['machine-reports']=async()=>{title('Machine Reports');const tab=q.get('tab')==='RESOLVED'?'RESOLVED':'ALERTS';const d=await api('list?status='+tab);
  let h='<div class="mf-actions"><a class="mf-btn '+(tab==='ALERTS'?'':'ghost')+'" href="'+url('machine-reports')+'">Active</a><a class="mf-btn '+(tab==='RESOLVED'?'':'ghost')+'" href="'+url('machine-reports',{tab:'RESOLVED'})+'">Solved</a></div>';
  h+=d.reports.length?d.reports.map(r=>'<article class="mf-card"><div class="mf-row"><div><b>'+esc(r.machineLabel)+'</b><div class="mf-mute">'+esc(r.customerName)+' · Fleet '+esc(r.fleetNumber||'—')+'</div></div>'+(r.status==='OPEN'?'<span class="mf-pill bad">Action Required</span>':r.status==='RESOLVED'?'<span class="mf-pill ok">Solved</span>':pill(r.jobStatus))+'</div><div>'+esc(r.description)+(r.duplicateCount>1?' <span class="mf-pill">Reported '+r.duplicateCount+' times</span>':'')+'</div><div class="mf-mute">From: '+esc(r.reporterName)+' · '+esc(fmt(r.createdAt))+(r.jobCardNo?' · '+esc(r.jobCardNo):'')+'</div>'+(r.status==='OPEN'&&me.manager?'<a class="mf-btn" href="'+url('create',{report:r.id})+'">Create Job Card</a>':r.jobCardId?'<a class="mf-btn ghost" href="'+url('job',{report:r.id})+'">Open Job Card</a>':'')+'</article>').join(''):'<p class="mf-mute">'+(tab==='ALERTS'?'No active reports.':'No solved reports yet. Solved work is saved in Completed Maintenance Reports.')+'</p>';
  $('view').innerHTML=h;};

V.create=async()=>{if(!me.manager)throw new Error('Only the Workshop Manager can create a Job Card.');title('Create Job Card');
  const [md,t]=await Promise.all([api('machines'),api('technicians')]);let rep=null;
  if(reportId){rep=(await api('job?id='+encodeURIComponent(reportId))).report;if(rep.status!=='OPEN')throw new Error('A Job Card already exists for this report.')}
  const machines=rep?md.machines.filter(m=>m.id===rep.machineId):md.machines;
  $('view').innerHTML='<form class="mf-card" id="f"><h2>Create Job Card</h2><div class="mf-grid"><label>Machine *<select name="m" required>'+machines.map(m=>'<option value="'+esc(m.id)+'"'+(m.id===q.get('machine')?' selected':'')+'>'+esc((m.fleetNumber?m.fleetNumber+' – ':'')+m.label)+'</option>').join('')+'</select></label><label>Assign Technician *<select name="t" required><option value="">Select technician</option>'+t.technicians.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+' ('+x.activeJobs+' active)</option>').join('')+'</select></label><label>Priority<select name="p"><option value="NORMAL">Normal</option><option value="LOW">Low</option><option value="HIGH">High</option><option value="URGENT">Urgent</option></select></label></div>'+(rep?'<div class="mf-mute">Reported problem: '+esc(rep.description)+'</div>':'')+'<label>Job Description / Work Order *<textarea name="d" rows="4" maxlength="1000" required placeholder="What must the Technician check and do?"></textarea></label><div><b>Job Workflow (to be completed by Technician)</b><div class="mf-stepper"><span>Active<br>Job Card</span><span>Diagnosis /<br>Inspection</span><span>Inspection<br>Report</span><span>Maintenance</span><span>Test</span><span>Complete<br>Maintenance</span></div></div><div class="mf-actions"><a class="mf-btn ghost" href="'+url('dashboard')+'">Cancel</a><button class="mf-btn" type="submit">Create Job Card</button></div></form>';
  const f=$('f');if(!rep&&q.get('desc'))f.d.value=q.get('desc').slice(0,1000);f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector('[type=submit]');b.disabled=true;try{const body={technicianId:f.t.value,instruction:f.d.value.trim(),priority:f.p.value};if(rep)body.id=rep.id;else body.machineId=f.m.value;const r=await post('create-job-card',body);location.href=url('job',{report:r.id})}catch(err){note(err.message);b.disabled=false}};};

V.jobs=async()=>{const s=state||'all';title({all:'Job Cards',assigned:'Assigned Jobs',in_progress:'In Progress',pending:'Pending Jobs',completed:'Completed Jobs',history:'Job Card History'}[s]||'Job Cards');
  if(me.manager){try{await fetch('/api/breakdown-workflow/sync',{headers:{Authorization:'Bearer '+token}})}catch(_){}}
  const d=await api('jobs?state='+encodeURIComponent(s));
  $('view').innerHTML=d.jobs.length?d.jobs.map(j=>'<a class="mf-card" href="'+esc(jobHref(j))+'" style="text-decoration:none;color:inherit"><div class="mf-row"><b>'+esc(j.jobCardNo)+' – '+esc(j.fleetNumber||j.machineLabel)+'</b>'+pill(j.status)+'</div><div>'+esc(j.description)+'</div>'+trackHtml(j)+'<div class="mf-mute">'+esc(j.customerName)+' · '+esc(j.machineLabel)+' · '+esc(j.technicianName||'Unassigned')+' · Priority '+esc(j.priority)+due(j)+' · '+esc(fmt(j.completedAt||j.createdAt))+'</div></a>').join(''):'<p class="mf-mute">No Job Cards here.</p>';};

V.job=async()=>{title('Job Card');const d=await api('job?id='+encodeURIComponent(reportId));const r=d.report,S=d.steps||{};const j=d.job?{...d.job,job_card_no:d.job.jobCardNo||d.job.job_card_no,technician_name:d.job.technicianName||d.job.technician_name,created_at:d.job.createdAt||d.job.created_at}:null;
  if(!j){$('view').innerHTML='<p class="mf-mute">No Job Card has been created for this report yet.</p>'+(me.manager?'<a class="mf-btn" href="'+url('create',{report:r.id})+'">Create Job Card</a>':'');return}
  title('Job Card – '+j.job_card_no);const jst=String(j.status||'').toUpperCase();const cancelled=['CANCELLED','REJECTED'].includes(jst);const closed=r.status==='RESOLVED'||cancelled||jst==='COMPLETED';
  const done=k=>S[k]&&!S[k].draft&&!(k==='PENDING'&&S[k].cleared);
  // V1041: professional Job Card layout (header facts grid + numbered timeline).
  const fact=(l,v)=>'<div class="jc-fact"><span>'+l+'</span><b>'+esc(v||'—')+'</b></div>';
  const chip=(t,c)=>'<span class="jc-chip '+c+'">'+t+'</span>';
  let h='<article class="mf-card jc-head"><div class="jc-head-top"><div><div class="jc-no">'+esc(j.job_card_no)+'</div><div class="jc-machine">'+esc(r.machineLabel)+'</div></div>'+pill(j.status)+'</div><div class="jc-facts">'+fact('Customer',r.customerName)+fact('Assigned to',j.technician_name)+fact('Priority',j.priority)+fact('Issued',fmt(j.created_at))+'</div><div class="jc-desc"><span>Job Description / Problem</span><p>'+esc(j.instruction||'—')+'</p>'+(r.description&&r.description!==j.instruction?'<small>Reported: '+esc(r.description)+'</small>':'')+'</div></article>'+(cancelled?'<div class="jc-banner bad">This Job Card was '+esc((STATUS[jst]||[jst])[0]).toLowerCase()+'. Progress is shown read-only.</div>':closed?'<div class="jc-banner ok">This Job Card is closed. Progress is shown read-only.</div>':'')+'<div class="jc-sec">Job Progress</div><ol class="mf-steps jc-steps">';
  const ORDER=['INITIAL_INSPECTION','FINDINGS_REPORT','SOLUTION','TEST','SOLVED'];
  const stepForm=(k,dn)=>'<form data-step="'+k+'" class="jc-form"><textarea name="n" rows="3" maxlength="2000" '+(k==='INITIAL_INSPECTION'?'':'required')+' placeholder="'+esc(STEP_HINT[k]||'Write the note')+'">'+esc(S[k]?.note||'')+'</textarea><div class="jc-actions"><button class="mf-btn ghost" type="button" data-draft="'+k+'">Save Draft</button><button class="mf-btn ok" type="submit">'+(k==='SOLVED'?'Complete Maintenance':dn?'Update':'Mark Done')+'</button></div></form>';
  const stepBody=(k,pend)=>S[k]&&S[k].note?'<div class="jc-note">'+(pend?'<span class="mf-why">Why pending: </span>':'')+'<p>'+esc(S[k].note)+'</p><small>'+esc(S[k].by||'')+' · '+esc(fmt(S[k].at))+'</small></div>':'';
  // V1095: a step with a saved note is a button that opens that step's own report.
  const head=(n,l,c,k)=>{const inner='<span class="jc-num">'+n+'</span><h3>'+esc(l)+'</h3>'+c;return k?'<a class="jc-step-head jc-open" href="'+esc(url('step',{report:r.id,step:k}))+'" aria-label="Open '+esc(l)+' report">'+inner+'<span class="jc-go" aria-hidden="true">›</span></a>':'<div class="jc-step-head">'+inner+'</div>'};
  const hasRep=k=>!!(S[k]&&S[k].note&&!S[k].draft);
  let cur=null;
  ORDER.forEach(k=>{if(cur===null&&!done(k))cur=k;});
  STEPS.forEach(([k,l],idx)=>{
    const label=String(l).replace(/^\d+\.\s*/,'');
    if(k==='ACTIVE'){h+='<li class="mf-step jc-step done">'+head('✓',label,chip('Done','ok'),'ACTIVE')+'<div class="jc-note"><small>Issued '+esc(fmt(j.created_at))+(j.technician_name?' · Assigned to '+esc(j.technician_name):'')+'</small></div></li>';return}
    const dn=done(k),dr=S[k]&&S[k].draft;const i=ORDER.indexOf(k);
    const lock=!closed&&!dn&&i>0&&!done(ORDER[i-1]);
    const isCur=!closed&&k===cur;
    const cls=dn?'done':(isCur?'cur':lock?'lock':closed?'skip':'');
    const c=dn?chip('Done','ok'):dr?chip('Draft','warn'):isCur?chip('In progress','info'):lock?chip('Locked',''):closed?chip('Not done',''):chip('Open','');
    h+='<li class="mf-step jc-step '+cls+(hasRep(k)?' has-rep':'')+'">'+head(dn?'✓':String(idx+1),label,c,hasRep(k)?k:'')+stepBody(k,false)+(!closed&&!lock?stepForm(k,dn):'')+'</li>';});
  {const k='PENDING',dn=done(k),dr=S[k]&&S[k].draft,can=!closed&&(done('FINDINGS_REPORT')||done('SOLUTION'));
   if(dn||dr||can)h+='<li class="mf-step jc-step '+(dn?'pend':'')+'">'+head('⏸','Waiting for spares / Pending (if applicable)',dn?chip('Pending','warn'):dr?chip('Draft','warn'):chip('Optional',''),hasRep('PENDING')?'PENDING':'')+stepBody(k,dn)+(can?stepForm(k,dn).replace('Mark Done','Mark Pending'):'')+'</li>';}
  h+='</ol>'+(r.status==='RESOLVED'?'<div class="jc-banner ok">Maintenance completed. Saved in Job Cards and Completed Maintenance Reports.</div>':'');
  $('view').innerHTML=h;
  const send=async(f,draft)=>{const bs=f.querySelectorAll('button');bs.forEach(b=>b.disabled=true);try{await post('step',{id:r.id,step:f.dataset.step,note:f.n.value.trim(),draft});V.job()}catch(e){note(e.message);bs.forEach(b=>b.disabled=false)}};
  document.querySelectorAll('form[data-step]').forEach(f=>{f.onsubmit=e=>{e.preventDefault();send(f,false)};f.querySelector('[data-draft]').onclick=()=>send(f,true)});};

// V1095: one step's own report (opened from a Job Progress step).
V.step=async()=>{
  const k=q.get('step')||'';title('Job Card Report');
  const d=await api('job?id='+encodeURIComponent(reportId));const r=d.report,S=d.steps||{},J=d.job||null;
  if(!J){$('view').innerHTML='<p class="mf-mute">No Job Card has been created for this report yet.</p>';return}
  const no=J.jobCardNo||J.job_card_no,tech=J.technicianName||J.technician_name,issued=J.createdAt||J.created_at,jst=String(J.status||'').toUpperCase();
  const labels=Object.fromEntries(STEPS.map(([key,l])=>[key,String(l).replace(/^\d+\.\s*/,'')]));labels.PENDING='Waiting for spares / Pending';
  const order=STEPS.map(x=>x[0]).concat(['PENDING']);
  const st=S[k]||{};const label=labels[k]||'Job Card report';
  const note=k==='ACTIVE'?(J.instruction||r.description||''):(st.note||'');
  const by=k==='ACTIVE'?'HOD - WORKSHOP':(st.by||'');const at=k==='ACTIVE'?issued:st.at;
  title(label+' – '+no);
  const fact=(l,v)=>'<div class="jc-fact"><span>'+l+'</span><b>'+esc(v||'—')+'</b></div>';
  const avail=order.filter(x=>x==='ACTIVE'||(S[x]&&S[x].note&&!S[x].draft));const i=avail.indexOf(k);
  const nav=(x,t)=>x?'<a class="mf-btn ghost" href="'+esc(url('step',{report:r.id,step:x}))+'">'+t+'</a>':'<span></span>';
  const full=(jst==='COMPLETED'||r.status==='RESOLVED')&&J.id?'<a class="mf-btn" href="'+esc('/completed-maintenance-reports/?actor='+(A==='customer'?'customer':'belm')+'&id='+encodeURIComponent(J.id)+'&returnTo='+encodeURIComponent(location.pathname+location.search))+'">Full Completed Maintenance Report</a>':'';
  $('view').innerHTML='<div class="jc-rep-bar no-print"><a class="mf-btn ghost" href="'+esc(url('job',{report:r.id}))+'">← Job Card '+esc(no)+'</a><button class="mf-btn" type="button" id="jcPrint">Print / Save PDF</button>'+full+'</div>'
    +'<article class="mf-card jc-head jc-rep"><div class="jc-head-top"><div><div class="jc-no">'+esc(no)+' · Job Card Report</div><div class="jc-machine">'+esc(label)+'</div></div>'+pill(J.status)+'</div>'
    +'<div class="jc-facts">'+fact('Machine',r.machineLabel)+fact('Customer',r.customerName)+fact('Technician',tech)+fact('Issued',fmt(issued))+'</div>'
    +'<div class="jc-desc"><span>'+esc(label)+'</span><p class="jc-rep-text">'+(note?esc(note):'<i class="mf-mute">Nothing written for this step yet.</i>')+'</p><small>'+esc(by)+(at?' · '+esc(fmt(at)):'')+'</small></div>'
    +(k!=='ACTIVE'&&r.description?'<div class="jc-desc"><span>Reported problem</span><p>'+esc(r.description)+'</p></div>':'')
    +'</article><div class="jc-rep-nav no-print">'+nav(avail[i-1],'‹ '+(labels[avail[i-1]]||''))+nav(avail[i+1],(labels[avail[i+1]]||'')+' ›')+'</div>';
  $('jcPrint').onclick=()=>window.print();
};

async function boot(){
  try{
    const jd=await api('dashboard').catch(e=>{throw e});
    me={manager:!!jd.canManage,tech:!!jd.isTechnician};counts={};
    try{const c=await api('jobs?state=all');counts=c.counts||{}}catch(_){}
    counts.alerts=(jd.counts&&jd.counts.alerts)||0;
    $('who').textContent=me.manager?'HOD - WORKSHOP':'Technician';
    menu();
    const fn=V[view]||V.dashboard;
    if(me.tech&&['create','technicians','assignments','machine-reports'].includes(view)){throw new Error('This page is for the Workshop Manager.')}
    await fn();
  }catch(e){menu();note(e.message)}
}
boot();
})();
