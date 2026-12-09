(()=>{
  if(window.__belmJobCardDetailV734)return;
  window.__belmJobCardDetailV734=true;

  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=v=>{if(!v)return'';const d=new Date(v);return Number.isNaN(d.getTime())?String(v):d.toLocaleString([],{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})};
  const fmtDar=v=>{if(!v)return'';const d=new Date(v);if(Number.isNaN(d.getTime()))return String(v);const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Dar_es_Salaam',day:'2-digit',month:'2-digit',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true}).formatToParts(d).map(x=>[x.type,x.value]));return `${p.day}/${p.month}/${p.year}-${p.hour}:${p.minute}${String(p.dayPeriod||'').toUpperCase()}`};
  const upper=v=>String(v||'').trim().toUpperCase();
  const adminToken=localStorage.getItem('belm_admin_token')||'';
  const techToken=localStorage.getItem('belm_tech_token')||'';
  const customerToken=localStorage.getItem('belm_customer_token')||'';
  const isTechPage=location.pathname.startsWith('/technician-job-cards');
  const isAdminJobCards=location.pathname.startsWith('/breakdown-workflow')&&String(new URLSearchParams(location.search).get('actor')||'').toLowerCase()==='admin';

  function ensureFitStyle(){
    if(document.getElementById('belm-jc-detail-fit-v738'))return;
    const s=document.createElement('style');
    s.id='belm-jc-detail-fit-v738';
    s.textContent=`
      /* V738: widen the existing Job Card detail modal only and remove bottom horizontal scrolling. */
      dialog.belm-jc-detail-dialog{
        width:min(1040px,96vw)!important;
        max-width:1040px!important;
        max-height:92vh!important;
        padding:0!important;
        overflow:hidden!important;
        box-sizing:border-box!important;
      }
      dialog.belm-jc-detail-dialog #belmJcDetailContent{
        width:100%!important;
        max-width:100%!important;
        min-width:0!important;
        overflow:hidden!important;
        box-sizing:border-box!important;
      }
      dialog.belm-jc-detail-dialog .belm-jc-detail-head,
      dialog.belm-jc-detail-dialog .belm-jc-detail-actions{
        width:100%!important;
        max-width:100%!important;
        box-sizing:border-box!important;
      }
      dialog.belm-jc-detail-dialog .belm-jc-detail-scroll{
        width:100%!important;
        max-width:100%!important;
        min-width:0!important;
        max-height:calc(92vh - 150px)!important;
        overflow-y:auto!important;
        overflow-x:hidden!important;
        box-sizing:border-box!important;
      }
      dialog.belm-jc-detail-dialog .belm-jc-detail-grid{
        display:grid!important;
        grid-template-columns:minmax(280px,.82fr) minmax(0,1.18fr)!important;
        gap:24px!important;
        width:100%!important;
        max-width:100%!important;
        min-width:0!important;
        box-sizing:border-box!important;
      }
      dialog.belm-jc-detail-dialog .belm-jc-detail-section,
      dialog.belm-jc-detail-dialog .belm-jc-detail-job,
      dialog.belm-jc-detail-dialog .belm-jc-activity,
      dialog.belm-jc-detail-dialog .belm-jc-timeline{
        min-width:0!important;
        max-width:100%!important;
        box-sizing:border-box!important;
      }
      dialog.belm-jc-detail-dialog .belm-jc-job-facts{
        display:grid!important;
        grid-template-columns:repeat(4,minmax(0,1fr))!important;
        gap:14px 18px!important;
        width:100%!important;
        max-width:100%!important;
        min-width:0!important;
        box-sizing:border-box!important;
      }
      dialog.belm-jc-detail-dialog .belm-jc-job-fact{
        min-width:0!important;
        max-width:100%!important;
        overflow-wrap:anywhere!important;
        word-break:break-word!important;
        box-sizing:border-box!important;
      }
      dialog.belm-jc-detail-dialog .belm-jc-job-fact b,
      dialog.belm-jc-detail-dialog .belm-jc-activity-item,
      dialog.belm-jc-detail-dialog .belm-jc-activity-item p{
        white-space:normal!important;
        overflow-wrap:anywhere!important;
        word-break:break-word!important;
      }
      dialog.belm-jc-detail-dialog .belm-jc-detail-actions{
        display:flex!important;
        flex-wrap:wrap!important;
        gap:10px!important;
      }
      @media(max-width:900px){
        dialog.belm-jc-detail-dialog{width:min(94vw,860px)!important}
        dialog.belm-jc-detail-dialog .belm-jc-detail-grid{grid-template-columns:1fr!important;gap:18px!important}
        dialog.belm-jc-detail-dialog .belm-jc-job-facts{grid-template-columns:repeat(2,minmax(0,1fr))!important}
      }
      @media(max-width:560px){
        dialog.belm-jc-detail-dialog{width:96vw!important;max-height:94vh!important}
        dialog.belm-jc-detail-dialog .belm-jc-detail-scroll{max-height:calc(94vh - 150px)!important}
        dialog.belm-jc-detail-dialog .belm-jc-job-facts{grid-template-columns:1fr!important}
      }
    
      /* V860: readable colours in light and dark; clickable timeline steps. */
      dialog.belm-jc-detail-dialog{--jc-bg:#fff;--jc-ink:#14243a;--jc-mute:#4b5d73;--jc-line:#cfd8e3;--jc-panel:#f1f5f9}
      html[data-theme="dark"] dialog.belm-jc-detail-dialog{--jc-bg:#0f1c2e;--jc-ink:#f1f5f9;--jc-mute:#b6c4d6;--jc-line:#33465e;--jc-panel:#16253a}
      dialog.belm-jc-detail-dialog .belm-jc-detail-scroll{background:var(--jc-bg)!important}
      dialog.belm-jc-detail-dialog .belm-jc-detail-scroll,dialog.belm-jc-detail-dialog .belm-jc-detail-section,dialog.belm-jc-detail-dialog .belm-jc-detail-job{color:var(--jc-ink)!important}
      dialog.belm-jc-detail-dialog .belm-jc-step b,dialog.belm-jc-detail-dialog .belm-jc-activity-item b,dialog.belm-jc-detail-dialog .belm-jc-job-fact b,dialog.belm-jc-detail-dialog .belm-jc-detail-section h3,dialog.belm-jc-detail-dialog .belm-jc-detail-job h3{color:var(--jc-ink)!important;opacity:1!important}
      dialog.belm-jc-detail-dialog .belm-jc-step small,dialog.belm-jc-detail-dialog .belm-jc-activity-item p,dialog.belm-jc-detail-dialog .belm-jc-activity-item small,dialog.belm-jc-detail-dialog .belm-jc-job-fact span{color:var(--jc-mute)!important;opacity:1!important}
      dialog.belm-jc-detail-dialog .belm-jc-step-btn{display:flex;gap:12px;align-items:flex-start;width:100%;text-align:left;background:transparent;border:1px solid transparent;border-radius:10px;padding:6px 8px;font:inherit;cursor:pointer}
      dialog.belm-jc-detail-dialog .belm-jc-step-btn:hover,dialog.belm-jc-detail-dialog .belm-jc-step-btn:focus-visible{background:var(--jc-panel);border-color:var(--jc-line);outline:none}
      dialog.belm-jc-detail-dialog .belm-jc-step-btn.selected{background:var(--jc-panel);border-color:#f2c200}
      dialog.belm-jc-detail-dialog .belm-jc-step-panel{margin-top:12px;padding:12px 14px;border:1px solid var(--jc-line);border-left:4px solid #f2c200;border-radius:10px;background:var(--jc-panel);color:var(--jc-ink)}
      dialog.belm-jc-detail-dialog .belm-jc-step-panel h4{margin:0 0 6px;font-size:15px}
      dialog.belm-jc-detail-dialog .belm-jc-step-text{white-space:pre-wrap;font:inherit;margin:6px 0 0;color:var(--jc-ink)}
      dialog.belm-jc-detail-dialog .belm-jc-step-action{margin-top:10px;background:#f2c200;color:#14243a;border:0;border-radius:10px;padding:9px 16px;font:inherit;font-weight:700;cursor:pointer}
      dialog.belm-jc-detail-dialog .belm-jc-step-empty,dialog.belm-jc-detail-dialog .belm-jc-step-by{color:var(--jc-mute);margin:6px 0 0}
    `;
    document.head.appendChild(s);
  }

  function parseToken(t){if(!t)return null;try{const x=t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');return JSON.parse(decodeURIComponent(Array.from(atob(x)).map(c=>`%${c.charCodeAt(0).toString(16).padStart(2,'0')}`).join('')))}catch{return null}}
  function token(){
    if((isAdminJobCards||(location.pathname.includes('/02-technician/')&&localStorage.getItem('belm_active_account_type')==='admin'))&&adminToken)return adminToken;
    const tp=parseToken(techToken),cp=parseToken(customerToken);
    if(location.pathname.includes('/02-technician/') && !tp && !cp && adminToken)return adminToken;
    if(tp&&String(tp.roleName||'').toLowerCase()==='technician')return techToken;
    if(cp&&String(cp.roleName||cp.customerRole||cp.role||'').toLowerCase()==='technician')return customerToken;
    return adminToken||customerToken||techToken;
  }

  async function request(url,opt={}){
    const r=await fetch(url,{...opt,cache:'no-store',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token()}`,...(opt.headers||{})}});
    const text=await r.text();let data=null;try{data=text?JSON.parse(text):null}catch{}
    if(!r.ok)throw new Error(data?.error||`Request failed (${r.status})`);
    return data;
  }

  function ensureDialog(){
    ensureFitStyle();
    let d=document.getElementById('belmJobCardDetailDialog');
    if(d)return d;
    d=document.createElement('dialog');d.id='belmJobCardDetailDialog';d.className='belm-jc-detail-dialog';
    d.innerHTML='<div id="belmJcDetailContent" class="belm-jc-detail-loading">Loading Job Card...</div>';
    document.body.appendChild(d);
    d.addEventListener('click',e=>{if(e.target===d)d.close()});
    return d;
  }

  function eventMatch(events,terms){
    return events.find(e=>{const s=upper([e.stage,e.department,e.action,e.note].join(' '));return terms.some(t=>s.includes(t))})||null;
  }
  function lastEventMatch(events,terms){
    return [...events].reverse().find(e=>{const s=upper([e.stage,e.department,e.action,e.note].join(' '));return terms.some(t=>s.includes(t))})||null;
  }

  function steps(data){
    const j=data.job||{},events=data.events||[];
    const received=eventMatch(events,['JOB_CARD_RECEIVED','TECHNICIAN RECEIVED']);
    const diagnosisStart=eventMatch(events,['TECHNICIAN OPENED JOB CARD','DIAGNOSIS']);
    const diagnosisReport=lastEventMatch(events,['DIAGNOSIS REPORT SAVED','DIAGNOSIS REPORT']);
    const repair=lastEventMatch(events,['REPAIR','WORK DONE']);
    const testing=lastEventMatch(events,['TESTING','TEST RESULT','TEST PASSED']);
    const completed=lastEventMatch(events,['COMPLETED','APPROVED']);
    const dispatched=eventMatch(events,['ASSIGNED','DISPATCH','JOB CARD'])||{created_at:j.issued_at||j.created_at};
    const stage=upper(j.current_stage),status=upper(j.status),caseStatus=upper(j.case_status);
    const currentIndex=(caseStatus==='COMPLETED'||status==='COMPLETED'||stage==='COMPLETED')?6:
      (stage==='TESTING'||String(j.test_result||'').trim())?5:
      (stage==='REPAIR'||String(j.work_done||'').trim()||status==='PENDING_APPROVAL')?4:
      (String(j.diagnosis||'').trim())?3:
      (stage==='DIAGNOSIS'||j.started_at)?2:
      (j.received_at||received)?1:0;
    return [
      ['Dispatched',dispatched?.created_at||j.issued_at||j.created_at],
      ['Received',j.received_at||received?.created_at||null],
      ['Diagnosis',diagnosisStart?.created_at||j.started_at],
      ['Diagnosis Report',diagnosisReport?.created_at||(j.diagnosis?j.updated_at:null)],
      ['Repair / Action',repair?.created_at||(j.work_done?j.updated_at:null)],
      ['Testing',testing?.created_at||(j.test_result?j.updated_at:null)],
      ['Completed',completed?.created_at||j.completed_at]
    ].map((x,i)=>({label:x[0],time:x[1],state:i<currentIndex?'done':i===currentIndex?'current':'pending'}));
  }

  function activityHtml(events){
    if(!events?.length)return '<div class="belm-jc-activity-item"><b>No activity recorded yet</b><p>The Job Card timeline will update as work progresses.</p></div>';
    return [...events].reverse().map(e=>`<div class="belm-jc-activity-item"><b>${esc(String(e.action||'Activity').replaceAll('_',' '))}</b>${e.note?`<p>${esc(e.note)}</p>`:''}<small>${esc(e.actor_name||e.department||'System')} · ${esc(fmt(e.created_at))}</small></div>`).join('');
  }

  function fact(label,value){return `<div class="belm-jc-job-fact"><span>${esc(label)}</span><b>${esc(value||'—')}</b></div>`}

  function stepHint(label,per){
    if(label==='Received')return per.canReceive?'Click to accept this Job Card':'Show accept details';
    return 'Click to show '+label.toLowerCase();
  }
  function stepDetail(i,data){
    const j=data.job||{},ev=data.events||[],st=steps(data)[i];
    const when=st.time?`<small>${esc(fmt(st.time))}</small>`:'<small>Not done yet</small>';
    const text=v=>String(v||'').trim()?`<pre class="belm-jc-step-text">${esc(String(v).trim())}</pre>`:'<p class="belm-jc-step-empty">Nothing recorded for this step yet.</p>';
    const by=terms=>{const e=lastEventMatch(ev,terms);return e?`<p class="belm-jc-step-by">${esc(e.actor_name||e.department||'System')} · ${esc(fmt(e.created_at))}</p>`:''};
    switch(st.label){
      case 'Dispatched':return {title:'Dispatched',html:`${when}<p>Job Card ${esc(j.jobCardNo||j.job_card_no||'')} assigned to <b>${esc(j.technicianName||'—')}</b>.</p>${text(j.instruction||j.fault_description||j.title)}`};
      case 'Received':return {title:'Received',html:`${when}<p>${st.time?`Accepted by <b>${esc(j.technicianName||'technician')}</b>.`:'Waiting for the assigned Technician to accept this Job Card.'}</p>`};
      case 'Diagnosis':return {title:'Diagnosis',html:`${when}${text(j.diagnosis)}${by(['DIAGNOSIS'])}`};
      case 'Diagnosis Report':return {title:'Diagnosis Report',html:`${when}${text(j.diagnosis)}${by(['DIAGNOSIS REPORT'])}`};
      case 'Repair / Action':return {title:'Repair / Action',html:`${when}${text(j.work_done)}${by(['REPAIR','WORK DONE'])}`};
      case 'Testing':return {title:'Testing',html:`${when}${text(j.test_result)}${by(['TESTING','TEST'])}`};
      default:return {title:'Completed',html:`${when}${text(j.completion_note||j.test_result)}${by(['COMPLETED','APPROVED'])}`};
    }
  }


  const DISPLAY={'Dispatched':'Job Card generated / Assigned','Received':'Receive Job Card','Diagnosis':'Diagnosis / Inspection','Diagnosis Report':'Diagnosis / Inspection Report','Repair / Action':'Maintenance','Testing':'Test','Completed':'Complete Maintenance'};
  const MSTAT={IN_PROGRESS:'Maintenance on progress',GROUNDED:'Grounded',WAITING_SPARE:'Waiting spare'};

  /* ---- Reports: view / print / download (diagnosis report and the final Maintenance Report) ---- */
  const rcss='body{font-family:Segoe UI,Arial,sans-serif;color:#0f1f3a;margin:28px;font-size:13px}h1{color:#184ca7;margin:0 0 2px;font-size:22px}.sub{color:#52627d;margin:0 0 14px}.bar{border-top:4px solid #ffe500;margin:10px 0 16px}table{width:100%;border-collapse:collapse;margin:8px 0 16px}th,td{border:1px solid #cfd9e8;padding:7px 9px;text-align:left;vertical-align:top}th{background:#003577;color:#fff;font-size:11px;text-transform:uppercase}h2{font-size:14px;color:#003577;margin:18px 0 4px;text-transform:uppercase}.box{border:1px solid #cfd9e8;border-radius:8px;padding:10px;white-space:pre-wrap;background:#f6f9fd}.k{width:28%;background:#eef3fa;font-weight:700}.foot{margin-top:22px;color:#52627d;font-size:11px}';
  function reportShell(title,info,body){
    return '<!doctype html><html><head><meta charset="utf-8"><title>'+esc(title)+'</title><style>'+rcss+'</style></head><body><h1>BELM General Tech Service Limited</h1><p class="sub">'+esc(title)+'</p><div class="bar"></div>'+
      '<table>'+info.map(r=>'<tr><td class="k">'+esc(r[0])+'</td><td>'+esc(r[1]||'—')+'</td></tr>').join('')+'</table>'+body+'<p class="foot">Generated '+esc(fmt(new Date().toISOString()))+' · BELM Operations Portal</p></body></html>';
  }
  function sparesTable(rows,title){
    if(!rows||!rows.length)return '<h2>'+esc(title)+'</h2><p>None.</p>';
    return '<h2>'+esc(title)+'</h2><table><tr><th>Spare</th><th>Part No.</th><th>Qty</th><th>Status</th><th>Requested</th></tr>'+rows.map(r=>'<tr><td>'+esc(r.spare_name)+'</td><td>'+esc(r.part_number||'—')+'</td><td>'+esc(r.quantity)+' '+esc(r.unit||'')+'</td><td>'+esc(String(r.status||'').replaceAll('_',' '))+'</td><td>'+esc(fmt(r.requested_at))+'</td></tr>').join('')+'</table>';
  }
  function diagnosisReportHtml(data){
    const j=data.job||{};
    return reportShell('Diagnosis / Inspection Report',[['Job Card',j.jobCardNo],['Customer',j.customerName],['Machine',[j.machineLabel,j.fleetNumber?'('+j.fleetNumber+')':''].join(' ')],['Technician',j.technicianName],['Reported problem',j.fault_description||j.title],['Report saved',fmt(j.diagnosis_at||j.updated_at)]],
      '<h2>Diagnosis / Inspection findings</h2><div class="box">'+esc(j.diagnosis||'—')+'</div>'+sparesTable(data.spares,'Required spare parts'));
  }
  function maintenanceReportHtml(r){
    const rows=(r.procedures||[]).map(p=>'<tr><td>'+esc(p.step)+'</td><td>'+esc(fmt(p.at))+'</td><td style="white-space:pre-wrap">'+esc(p.text||'')+'</td></tr>').join('');
    return reportShell('Maintenance Report',[['Job Card',r.jobCardNo],['Customer',r.customer],['Machine',[r.machine,r.fleetNumber?'('+r.fleetNumber+')':''].join(' ')],['Serial number',r.serialNumber],['Location',r.location],['Technician',r.technician],['Reported problem',r.reportedProblem],['Priority',r.priority],['Repeat / rework',r.repeatIssue?'Yes':'No']],
      '<h2>Job Card procedures</h2><table><tr><th>Procedure</th><th>Date / time</th><th>Details</th></tr>'+rows+'</table>'+sparesTable(r.requestedSpares,'Requested spare parts')+sparesTable(r.installedSpares,'Installed / issued spare parts'));
  }
  function viewReport(d,html,filename){
    d.querySelector('#belmJcReportView')?.remove();
    const o=document.createElement('div');o.id='belmJcReportView';
    o.style.cssText='position:fixed;inset:0;z-index:2147483000;background:rgba(5,12,28,.88);display:flex;flex-direction:column;padding:12px;gap:10px';
    o.innerHTML='<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end"><button type="button" data-p class="belm-jc-btn-main">Print</button><button type="button" data-dl class="belm-jc-btn-dispatch">Download</button><button type="button" data-x class="belm-jc-btn-close">Close</button></div><iframe style="flex:1;border:0;border-radius:10px;background:#fff" title="Report"></iframe>';
    const fr=o.querySelector('iframe');fr.srcdoc=html;
    o.querySelector('[data-p]').onclick=()=>{try{fr.contentWindow.focus();fr.contentWindow.print()}catch(_){}};
    o.querySelector('[data-dl]').onclick=()=>{const b=new Blob(['﻿'+html],{type:'application/msword'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=filename+'.doc';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)};
    o.querySelector('[data-x]').onclick=()=>o.remove();
    d.appendChild(o);
  }
  function reportButtons(d,label,html,filename){
    const w=document.createElement('div');w.className='belm-jc-form';
    w.innerHTML='<p class="warn" style="color:#7ef0a8">'+esc(label)+' saved.</p><div class="row"><button type="button" class="go" data-v>View</button><button type="button" data-p>Print</button><button type="button" data-dl>Download</button></div>';
    const open=(then)=>{viewReport(d,html,filename);if(then)setTimeout(()=>d.querySelector('#belmJcReportView [data-'+then+']')?.click(),600)};
    w.querySelector('[data-v]').onclick=()=>open();
    w.querySelector('[data-p]').onclick=()=>open('p');
    w.querySelector('[data-dl]').onclick=()=>open('dl');
    return w;
  }
  function milestonesHtml(data){
    const m=data.milestones;
    if(!m||!m.length)return activityHtml(data.events||[]);
    return m.map(e=>`<div class="belm-jc-activity-item"><b>${esc(e.title)}</b>${e.note?`<p>${esc(e.note)}</p>`:''}<small>${esc(fmtDar(e.at))}</small></div>`).join('');
  }

  /* Technician inline step forms: write the report / work done / test result and complete the Job Card
     directly from the Process Timeline. Uses the same job-report endpoint as the full Job Report dialog. */
  function ensureFormStyle(){
    if(document.getElementById('belmJcFormStyle'))return;
    const st=document.createElement('style');st.id='belmJcFormStyle';
    st.textContent='.belm-jc-form{display:grid;gap:10px;margin-top:12px}.belm-jc-form label{display:grid;gap:6px;font-size:12px;font-weight:700;color:inherit}.belm-jc-form textarea,.belm-jc-form input,.belm-jc-form select{width:100%;box-sizing:border-box;padding:10px;border-radius:8px;border:1px solid rgba(255,255,255,.35);background:rgba(0,26,61,.55);color:#fff;font:inherit;font-weight:400}.belm-jc-form textarea{min-height:110px;resize:vertical}.belm-jc-form .row{display:flex;gap:8px;flex-wrap:wrap}.belm-jc-form button{padding:10px 16px;border:0;border-radius:8px;font-weight:800;cursor:pointer;background:#ffe500;color:#101010}.belm-jc-form button.go{background:#078a0c;color:#fff}.belm-jc-form button[disabled]{opacity:.6}.belm-jc-form .msg{font-size:13px;min-height:18px}.belm-jc-form .warn{color:#ffe500;font-size:13px}';
    document.head.appendChild(st);
  }
  function jobClosed(j){const s=upper(j.status);return ['PENDING_APPROVAL','COMPLETED','CANCELLED'].includes(s)||upper(j.case_status)==='COMPLETED'}
  function reportBody(j,over){
    return JSON.stringify(Object.assign({
      diagnosis:String(j.diagnosis||'').trim(),workDone:String(j.work_done||'').trim(),
      testResult:String(j.test_result||'').trim(),completionNote:String(j.completion_note||'').trim(),
      repeatIssue:Boolean(Number(j.repeat_issue||0)),requiredSpare:'',requiredSpareQty:1,complete:false,maintenanceStatus:['GROUNDED','WAITING_SPARE','IN_PROGRESS'].includes(String(j.maintenance_status||'').toUpperCase())?String(j.maintenance_status).toUpperCase():''
    },over||{}));
  }
  function stepForm(label,j,panel,per,onSaved){
    ensureFormStyle();
    const f=document.createElement('form');f.className='belm-jc-form';
    const msg='<div class="msg" role="status"></div>';
    if(jobClosed(j)){f.innerHTML='<p class="warn">This Job Card is '+esc(String(j.status||'').replaceAll('_',' ').toLowerCase())+' — it can be changed only if the reviewer returns it.</p>';panel.appendChild(f);return}
    if(!j.received_at){
      f.innerHTML='<p class="warn">'+(per.proxy?'The Technician has not accepted yet. You can accept on the Technician\'s behalf, then record the work.':'Accept this Job Card first, then you can start diagnosis and write reports.')+'</p><div class="row"><button type="button" class="go" data-accept>'+(per.proxy?'Accept for Technician':'Accept Job Card')+'</button></div>'+msg;
      f.querySelector('[data-accept]').onclick=async()=>{const m=f.querySelector('.msg');try{m.textContent='Accepting…';await request('/api/breakdown-workflow/job-receive/'+encodeURIComponent(j.id),{method:'PUT',body:'{}'});onSaved(2)}catch(err){m.style.color='#ff8a80';m.textContent=err.message}};
      panel.appendChild(f);return}
    let build;
    if(label==='Diagnosis'){
      const started=Boolean(j.started_at);
      f.innerHTML=started?'<p class="warn">Diagnosis / Inspection on progress. Write your findings in the Diagnosis / Inspection Report step.</p>':'<button type="submit" class="go">Start Diagnosis / Inspection</button>'+msg;
      if(started){panel.appendChild(f);return}
      build=async()=>{await request('/api/breakdown-workflow/job-open/'+encodeURIComponent(j.id),{method:'PUT',body:'{}'});return 3};
    }else if(label==='Diagnosis Report'){
      f.innerHTML='<label>Diagnosis / Inspection Report — what did you find?<textarea name="t" required placeholder="Write the inspection / diagnosis findings"></textarea></label><div class="row"><label style="flex:1 1 220px">Required spare (only if the job must wait for a part)<input name="sp" placeholder="Spare name"></label><label style="width:90px">Qty<input name="q" type="number" min="0.01" step="0.01" value="1"></label></div><div class="row"><button type="submit">Save as Diagnosis / Inspection Report</button></div>'+msg;
      f.t.value=j.diagnosis||'';
      build=async()=>{const t=f.t.value.trim();if(!t)throw new Error('Write the diagnosis report first.');
        if(!j.started_at)await request('/api/breakdown-workflow/job-open/'+encodeURIComponent(j.id),{method:'PUT',body:'{}'});
        await request('/api/breakdown-workflow/job-report/'+encodeURIComponent(j.id),{method:'PUT',body:reportBody(j,{diagnosis:t,requiredSpare:f.sp.value.trim(),requiredSpareQty:Number(f.q.value||1)})});return 3};
    }else if(label==='Repair / Action'){
      if(!String(j.diagnosis||'').trim()){f.innerHTML='<p class="warn">Save the Diagnosis / Inspection Report first, then start Maintenance.</p>';panel.appendChild(f);return}
      f.innerHTML='<label>Maintenance status<select name="ms"><option value="IN_PROGRESS">Maintenance on progress</option><option value="GROUNDED">Grounded</option><option value="WAITING_SPARE">Waiting spare</option></select></label><label>Maintenance — what was done?<textarea name="t" placeholder="Describe the repair / maintenance performed"></textarea></label><div class="row"><button type="submit">Save Maintenance</button></div>'+msg;
      f.t.value=j.work_done||'';f.ms.value=['GROUNDED','WAITING_SPARE'].includes(String(j.maintenance_status||'').toUpperCase())?String(j.maintenance_status).toUpperCase():'IN_PROGRESS';
      build=async()=>{const t=f.t.value.trim();if(!t&&f.ms.value==='IN_PROGRESS')throw new Error('Write what was done, or choose Grounded / Waiting spare.');
        await request('/api/breakdown-workflow/job-report/'+encodeURIComponent(j.id),{method:'PUT',body:reportBody(j,{workDone:t,maintenanceStatus:f.ms.value})});return t&&f.ms.value==='IN_PROGRESS'?5:4};
    }else if(label==='Testing'){
      if(!String(j.diagnosis||'').trim()||!String(j.work_done||'').trim()){f.innerHTML='<p class="warn">Save the Diagnosis / Inspection Report and Maintenance before the Test.</p>';panel.appendChild(f);return}
      f.innerHTML='<label>Test on progress — result after the maintenance<textarea name="t" required placeholder="e.g. Machine tested under load, no leak, pressure normal. Final result: OK"></textarea></label><div class="row"><button type="submit">Save Test Result</button></div>'+msg;
      f.t.value=j.test_result||'';
      build=async()=>{const t=f.t.value.trim();if(!t)throw new Error('Write the test result first.');
        await request('/api/breakdown-workflow/job-report/'+encodeURIComponent(j.id),{method:'PUT',body:reportBody(j,{testResult:t})});return 6};
    }else{
      if(!String(j.diagnosis||'').trim()||!String(j.work_done||'').trim()||!String(j.test_result||'').trim()){f.innerHTML='<p class="warn">Finish Diagnosis / Inspection Report, Maintenance and Test first. Then you can complete the maintenance.</p>';panel.appendChild(f);return}
      f.innerHTML='<label>Completion note<textarea name="t" placeholder="Final note for the Workshop Manager / customer (optional)"></textarea></label><label>Repeated issue?<select name="r"><option value="0">No - new issue</option><option value="1">Yes - repeated issue / rework</option></select></label><div class="row"><button type="submit" class="go">Complete Job Card</button></div>'+msg;
      f.t.value=j.completion_note||'';f.r.value=Number(j.repeat_issue||0)?'1':'0';
      build=async()=>{if(!confirm('Complete maintenance? The Maintenance Report (all procedures, requested and installed spares) will be saved.'))return null;
        await request('/api/breakdown-workflow/job-report/'+encodeURIComponent(j.id),{method:'PUT',body:reportBody(j,{completionNote:f.t.value.trim(),repeatIssue:f.r.value==='1',complete:true,testResult:String(j.test_result||'').trim()})});return 6};
    }
    f.addEventListener('submit',async e=>{
      e.preventDefault();const btn=f.querySelector('button[type=submit]'),m=f.querySelector('.msg');btn.disabled=true;m.style.color='#9fd0ff';m.textContent='Saving…';
      try{const next=await build();if(next===null){btn.disabled=false;m.textContent='';return}m.style.color='#4be08a';m.textContent='Saved.';onSaved(next)}
      catch(err){m.style.color='#ff8a80';m.textContent=err.message;btn.disabled=false}
    });
    panel.appendChild(f);
  }

  function render(data){
    const d=ensureDialog(),box=d.querySelector('#belmJcDetailContent'),j=data.job||{},per=data.permissions||{};
    const st=steps(data);
    const timeline=st.map((s,i)=>`<button type="button" class="belm-jc-step belm-jc-step-btn ${s.state}" data-jc-step="${i}" title="${esc(stepHint(s.label,per))}"><span class="belm-jc-dot"></span><div><b>${esc(DISPLAY[s.label]||s.label)}</b>${s.time?`<small>${esc(fmt(s.time))}</small>`:''}</div></button>`).join('');
    const modelSerial=[j.brand,j.model].filter(Boolean).join(' ')+(j.serialNumber?` · ${j.serialNumber}`:'');
    const machineLine=[j.customerName,j.machineLabel,j.fleetNumber?`(${j.fleetNumber})`:null].filter(Boolean).join(' · ');
    if(!document.getElementById('belmJcStatusStyle')){const ss=document.createElement('style');ss.id='belmJcStatusStyle';ss.textContent='.belm-jc-status-now{margin:0 0 10px;padding:9px 12px;border-radius:10px;background:rgba(255,229,0,.16);border:1px solid rgba(255,229,0,.55);font-size:13px;color:inherit}.belm-jc-status-now b{color:#ffe500}';document.head.appendChild(ss)}
    box.className='';
    box.innerHTML=`<div class="belm-jc-detail-head"><div><h2>${esc(j.jobCardNo||j.job_card_no||'Job Card')}</h2><p class="belm-jc-display-id">${esc(j.displayId||'')}</p><p>${esc(machineLine)}</p></div><button type="button" class="belm-jc-detail-close" data-jc-close>×</button></div>
      <div class="belm-jc-detail-scroll">
        <div class="belm-jc-detail-grid">
          <section class="belm-jc-detail-section"><h3>PROCESS TIMELINE</h3>${j.processStatus?`<div class="belm-jc-status-now">Status: <b>${esc(j.processStatus)}</b></div>`:''}<div class="belm-jc-timeline">${timeline}</div><div class="belm-jc-step-panel" id="belmJcStepPanel" hidden></div></section>
          <section class="belm-jc-detail-section"><h3>PROCESS HISTORY</h3><div class="belm-jc-activity">${milestonesHtml(data)}</div></section>
        </div>
        <section class="belm-jc-detail-job"><h3>JOB DETAILS</h3><div class="belm-jc-job-facts">
          ${fact('Model / Serial',modelSerial||j.machine_type)}${fact('Location',j.jobLocation)}${fact('Reported Problem',j.fault_description||j.title)}${fact('Requested By',j.requestedBy)}
          ${fact('Technician',j.technicianName)}${fact('Priority',j.priority||'NORMAL')}${fact('Due Date',j.due_date||'No due date')}${fact('Current Status',String(j.status||j.current_stage||'OPEN').replace(/^WORKSHOP_REVIEW$/i,'HOWD Reviewing (Head of Workshop Department)').replaceAll('_',' '))}
        </div></section>
      </div>
      <div class="belm-jc-detail-actions">
        <button type="button" class="belm-jc-btn-close" data-jc-close>Close</button>
        ${per.canDispatch?'<button type="button" class="belm-jc-btn-dispatch" data-jc-dispatch>Technician Dispatch</button>':''}
        ${per.canReceive?'<button type="button" class="belm-jc-btn-main" data-jc-receive>'+(per.proxy?'Accept for Technician':'Accept Job Card')+'</button>':''}
        ${per.canWork&&!per.proxy?'<button type="button" class="belm-jc-btn-main" data-jc-work>Open Job Report</button>':''}
        ${per.canCancel?'<button type="button" class="belm-jc-btn-cancel" data-jc-cancel>Cancel Job Card</button>':''}
      </div>`;
    box.querySelectorAll('[data-jc-close]').forEach(b=>b.onclick=()=>d.close());
    box.querySelectorAll('[data-jc-step]').forEach(b=>b.addEventListener('click',async()=>{
      const i=Number(b.dataset.jcStep),label=st[i].label;
      if(label==='Dispatched'&&per.canDispatch){box.querySelector('[data-jc-dispatch]')?.click();return}
      box.querySelectorAll('[data-jc-step]').forEach(x=>x.classList.toggle('selected',x===b));
      const panel=box.querySelector('#belmJcStepPanel'),det=stepDetail(i,data);
      panel.hidden=false;panel.innerHTML=`<h4>${esc(DISPLAY[label]||det.title)}</h4>${det.html}`;
      /* Workflow action for the step (same actions the footer buttons perform). */
      const workSteps=['Diagnosis','Diagnosis Report','Repair / Action','Testing'];
      let act=null;
      const hasTech=!!String(j.technician_id||j.technicianId||'').trim();
      const needTech=label!=='Dispatched'&&!hasTech&&!jobClosed(j);
      const goNext=async(n)=>{refreshParent();await open({id:j.id});document.querySelector(`#belmJobCardDetailDialog [data-jc-step="${n}"]`)?.click()};
      if(needTech){
        const w=document.createElement('div');w.className='belm-jc-form';
        w.innerHTML='<p class="warn">No Technician is assigned to this Job Card, so this step cannot be recorded yet.</p>'+(per.canDispatch?'<div class="row"><button type="button" class="go" data-assign-now>Assign Technician</button></div>':'<p class="warn">Ask the Workshop Manager to assign a Technician.</p>');
        ensureFormStyle();panel.appendChild(w);
        w.querySelector('[data-assign-now]')?.addEventListener('click',()=>box.querySelector('[data-jc-dispatch]')?.click());
      }
      else if(label==='Received'&&per.canReceive&&!j.received_at){
        ensureFormStyle();
        const w=document.createElement('div');w.className='belm-jc-form';
        w.innerHTML='<p class="warn">'+(per.proxy?'The Technician has not accepted yet. Accept on the Technician\'s behalf to continue.':'Accept this Job Card to start the work.')+'</p><div class="row"><button type="button" class="go" data-accept-now>'+(per.proxy?'Accept for Technician':'Accept Job Card')+'</button></div><div class="msg" role="status"></div>';
        panel.appendChild(w);
        w.querySelector('[data-accept-now]').onclick=async()=>{const m=w.querySelector('.msg');try{m.textContent='Accepting…';await request('/api/breakdown-workflow/job-receive/'+encodeURIComponent(j.id),{method:'PUT',body:'{}'});await goNext(2)}catch(err){m.style.color='#ff8a80';m.textContent=err.message}};
      }
      else if((workSteps.includes(label)||label==='Completed')&&per.canWork){
        stepForm(label,j,panel,per,async(next)=>{refreshParent();await open({id:j.id});const idx=Math.min(Number(next),st.length-1);document.querySelector(`#belmJobCardDetailDialog [data-jc-step="${idx}"]`)?.click()});
      }
      else if(label==='Dispatched'&&per.canDispatch)act={text:'Technician Dispatch',run:()=>box.querySelector('[data-jc-dispatch]')?.click()};
      if(label==='Diagnosis Report'&&String(j.diagnosis||'').trim())panel.appendChild(reportButtons(d,'Diagnosis / Inspection Report',diagnosisReportHtml(data),(j.jobCardNo||'job-card')+'-diagnosis-report'));
      if(label==='Completed'&&data.maintenanceReport)panel.appendChild(reportButtons(d,'Maintenance Report',maintenanceReportHtml(data.maintenanceReport),(j.jobCardNo||'job-card')+'-maintenance-report'));
      if(act){const a=document.createElement('button');a.type='button';a.className='belm-jc-step-action';a.textContent=act.text;a.onclick=act.run;panel.appendChild(a)}
    }));
    box.querySelector('[data-jc-receive]')?.addEventListener('click',async()=>{
      try{await request(`/api/breakdown-workflow/job-receive/${encodeURIComponent(j.id)}`,{method:'PUT',body:'{}'});refreshParent();await open({id:j.id});document.querySelector('#belmJobCardDetailDialog [data-jc-step="2"]')?.click()}catch(e){alert(e.message)}
    });
    box.querySelector('[data-jc-cancel]')?.addEventListener('click',async()=>{
      const reason=prompt('Reason for cancelling this Job Card:');if(!reason?.trim())return;
      if(!confirm(`Cancel ${j.jobCardNo||j.job_card_no}? The record will remain in Audit/Activity History.`))return;
      try{await request(`/api/job-card-detail?id=${encodeURIComponent(j.id)}`,{method:'PUT',body:JSON.stringify({action:'cancel',reason:reason.trim()})});d.close();refreshParent()}catch(e){alert(e.message)}
    });
    box.querySelector('[data-jc-work]')?.addEventListener('click',()=>{
      d.close();
      const existing=document.querySelector(`[data-report="${CSS.escape(String(j.id))}"]`);if(existing){existing.click();return}
      if(!isTechPage&&location.pathname.includes('/02-technician/')){location.href='/technician-job-cards/?jobId='+encodeURIComponent(j.id);return;}
      if(isTechPage)document.querySelector(`[data-receive="${CSS.escape(String(j.id))}"]`)?.scrollIntoView({behavior:'smooth',block:'center'});
    });
    box.querySelector('[data-jc-dispatch]')?.addEventListener('click',()=>openDispatch(j));
  }

  function openDispatch(j){
    const d=ensureDialog();d.close();
    const panel=document.getElementById('dispatchPanel');if(!panel)return;
    panel.classList.remove('hidden');panel.classList.add('jc-open');
    const mode=document.querySelector('input[name="jobCardMode"][value="existing"]');if(mode){mode.checked=true;mode.dispatchEvent(new Event('change',{bubbles:true}))}
    const select=document.getElementById('dispatchJobCard');
    if(select){const match=[...select.options].find(o=>String(o.value)===String(j.id)||String(o.textContent||'').includes(j.jobCardNo||j.job_card_no));if(match){select.value=match.value;select.dispatchEvent(new Event('change',{bubbles:true}))}}
    const no=document.getElementById('dispatchJobCardNo');if(no&&!no.value){no.value=j.jobCardNo||j.job_card_no||'';no.dispatchEvent(new Event('change',{bubbles:true}))}
    panel.scrollIntoView({behavior:'smooth',block:'start'});
  }

  function refreshParent(){
    document.getElementById('refreshButton')?.click();
    document.getElementById('refreshJobProcess')?.click();
    window.dispatchEvent(new CustomEvent('belm-job-card-changed'));
  }

  async function open(ref){
    const d=ensureDialog();
    d.querySelector('#belmJcDetailContent').className='belm-jc-detail-loading';
    d.querySelector('#belmJcDetailContent').textContent='Loading Job Card...';
    if(!d.open)d.showModal();
    const q=ref?.id?`id=${encodeURIComponent(ref.id)}`:`jobCardNo=${encodeURIComponent(ref?.jobCardNo||'')}`;
    try{const data=await request(`/api/job-card-detail?${q}`);render(data)}catch(e){const box=d.querySelector('#belmJcDetailContent');box.className='belm-jc-detail-error';box.innerHTML=`<p>${esc(e.message)}</p><button class="belm-jc-btn-close" type="button">Close</button>`;box.querySelector('button').onclick=()=>d.close()}
  }

  window.BELMJobCardDetail={open};

  function enhanceTechnicianCards(root=document){
    root.querySelectorAll?.('.job-card').forEach(card=>{
      if(card.dataset.jcDetailReady==='1')return;
      const id=card.querySelector('[data-receive],[data-report],[data-pdf]')?.dataset.receive||card.querySelector('[data-report]')?.dataset.report||card.querySelector('[data-pdf]')?.dataset.pdf;
      if(!id)return;
      const actions=card.querySelector('.actions');if(!actions)return;
      const b=document.createElement('button');b.type='button';b.className='belm-jc-view-button';b.textContent='View Job Card';b.dataset.jcDetail=id;
      actions.prepend(b);card.dataset.jcDetailReady='1';
    });
  }

  document.addEventListener('click',e=>{
    const own=e.target.closest?.('[data-jc-detail]');if(own){e.preventDefault();open({id:own.dataset.jcDetail});return}
    if(isAdminJobCards){
      const menu=e.target.closest?.('.jc-ref-menu');
      if(menu){const row=menu.closest('tr');const no=row?.querySelector('.jc-ref-no')?.textContent?.trim()||row?.cells?.[0]?.textContent?.trim();if(no){e.preventDefault();e.stopImmediatePropagation();open({jobCardNo:no})}}
    }
  },true);

  if(isTechPage){enhanceTechnicianCards();new MutationObserver(ms=>ms.forEach(m=>m.addedNodes.forEach(n=>{if(n.nodeType===1)enhanceTechnicianCards(n)}))).observe(document.body,{childList:true,subtree:true})}
})();