(function(){
  if(!location.pathname.startsWith('/customers-manager/'))return;
  if(window.__belmMachineDisplayV641Booted)return;
  window.__belmMachineDisplayV641Booted=true;
  const states=new WeakMap();
  const params=new URLSearchParams(location.search);
  const workshopSummary=params.get('view')==='all-machines'&&params.get('embed')==='1';
  const adminToken=localStorage.getItem('belm_admin_token')||'';
  const text=(el)=>String(el?.textContent||'').replace(/\s+/g,' ').trim();
  const setText=(el,value)=>{if(el&&el.textContent!==value)el.textContent=value};
  let directJobContext=null;
  let directJobOptions=null;
  let directJobLoadSeq=0;
  const directJobCache=new Map();
  const directJobPending=new Map();
  const DIRECT_JOB_CACHE_TTL=60000;

  function levelFor(card,message){
    const v=String(card.dataset.machineEffectiveRange||card.dataset.machineConditionLevel||'').toUpperCase();
    const m=String(message||'').toLowerCase();
    if(v==='RED'||v==='CRITICAL'||/don't operate|critical|grounded/.test(m))return'red';
    if(v==='YELLOW'||v==='ATTENTION'||/attention|due|overdue|required/.test(m))return'yellow';
    if(v==='GREEN'||v==='OK'||/normal/.test(m))return'green';
    return'unknown';
  }

  function collect(card){
    const operator=card.querySelector('.machine-operator-message');
    const condition=card.querySelector('.machine-alert-reason');
    const serviceRange=card.querySelector('[data-machine-service-alert-copy]');
    const serviceDue=card.querySelector('.service-due-badge');
    const list=[];
    if(operator){
      const strong=text(operator.querySelector('strong'));
      if(strong&&!/^no operator message reported yet\.?$/i.test(strong))list.push({label:'Operator',message:strong,meta:text(operator.querySelector('small'))});
    }
    if(condition&&text(condition))list.push({label:'Condition',message:text(condition),meta:'Machine condition'});
    if(serviceRange&&text(serviceRange)&&!/checking/i.test(text(serviceRange)))list.push({label:'Service',message:text(serviceRange),meta:'Service range'});
    if(serviceDue&&text(serviceDue)&&!/checking/i.test(text(serviceDue)))list.push({label:'Service due',message:text(serviceDue),meta:'Maintenance'});
    if(!list.length)list.push({label:'Machine',message:'No new machine messages.',meta:'Status display'});
    return list;
  }

  function render(card){
    const host=card.querySelector('.machine-alert-copy');if(!host)return;
    let display=host.querySelector('.belm-machine-display');
    if(!display){display=document.createElement('div');display.className='belm-machine-display';display.setAttribute('aria-live','polite');host.appendChild(display);}
    const messages=collect(card);let state=states.get(card)||{index:Math.floor(Math.random()*messages.length),nextRotateAt:Date.now()+4200+Math.floor(Math.random()*1800)};state.messages=messages;state.index%=messages.length;states.set(card,state);
    const item=messages[state.index];const level=levelFor(card,item.message);
    const displayClass=`belm-machine-display display-${level}`;
    const displayKey=[level,item.label,item.message,item.meta||''].join('\u001f');
    if(display.className!==displayClass)display.className=displayClass;
    if(display.dataset.belmDisplayKey!==displayKey){
      display.dataset.belmDisplayKey=displayKey;
      display.innerHTML=`<span class="belm-machine-display-kicker">${item.label}</span><span class="belm-machine-display-message">${item.message}<small class="belm-machine-display-meta">${item.meta||''}</small></span>`;
    }
  }

  function rotate(card){const state=states.get(card);if(!state||state.messages.length<2)return;state.index=(state.index+1+Math.floor(Math.random()*(state.messages.length-1)))%state.messages.length;state.nextRotateAt=Date.now()+4200+Math.floor(Math.random()*1800);render(card);}

  function activity(card){
    const sel=card.querySelector('[data-operational-status]');
    const value=String(sel?.value||'NORMAL').toUpperCase();
    const label={NORMAL:'Working',SERVICE_IN_PROGRESS:'Service',CHECKUP_IN_PROGRESS:'Check-up',MAINTENANCE_IN_PROGRESS:'Maintenance',GROUNDED:'Grounded'}[value]||text(sel?.selectedOptions?.[0])||'Working';
    return {value,label};
  }

  function summaryData(card){
    const title=text(card.querySelector('.machine-title-row h4'))||'Machine';
    const fleet=text(card.querySelector('.machine-fleet-number b'))||'—';
    const meta=text(card.querySelector('.machine-title-row')?.nextElementSibling?.tagName==='P'?card.querySelector('.machine-title-row').nextElementSibling:card.querySelector('p'))||'Machine details';
    const customer=text(card.querySelector('.machine-customer-tag'))||'BELM Customer';
    const condition=text(card.querySelector('.machine-status'))||'Not checked';
    const service=text(card.querySelector('.service-due-badge'))||'Service due: not available';
    const reason=text(card.querySelector('.machine-alert-reason'))||'No active condition message.';
    const operator=text(card.querySelector('.machine-operator-message strong'))||'No operator message';
    return {title,fleet,meta,customer,condition,service,reason,operator,activity:activity(card)};
  }

  function machineIdFromCard(card){
    const op=card.querySelector('[data-operational-status]')?.getAttribute('data-operational-status');
    if(op)return String(op);
    const service=card.querySelector('[data-service-due-badge]')?.getAttribute('data-service-due-badge');
    if(service)return String(service);
    const link=card.querySelector('.belm-maintenance-process-link');
    try{return new URL(link?.href||'',location.origin).searchParams.get('machine')||''}catch{return''}
  }


  /* V953 Emergency Task: when the server says the Technician belongs to another customer, offer an explicit Emergency Task button that retries with a Temporary Override. */
  function emergencyPost(send,payload,doc){
    return Promise.resolve().then(()=>send(payload)).catch(err=>{
      const msg=String(err&&err.message||'');
      if(payload.temporaryOverride||!/Temporary Override|belongs to another customer/i.test(msg))throw err;
      const d=doc||document;
      return new Promise((resolve,reject)=>{
        const o=d.createElement('div');
        o.style.cssText='position:fixed;inset:0;z-index:2147483647;background:rgba(3,9,18,.78);display:grid;place-items:center;padding:16px';
        o.innerHTML='<div style="max-width:460px;width:100%;background:#0e1c30;color:#fff;border:2px solid #ffe400;border-radius:16px;padding:20px;font:14px/1.5 Inter,Arial,sans-serif"><div style="color:#ffe400;font-weight:900;letter-spacing:.06em;font-size:12px">EMERGENCY TASK</div><h3 style="margin:6px 0 10px;font-size:18px">Technician belongs to another customer</h3><p style="margin:0 0 14px;color:#cfe0f3">This assignment needs a Temporary Override. It applies to this Job Card only; the Technician stays attached to the home customer. Use only for an urgent task.</p><div style="display:flex;gap:10px;flex-wrap:wrap"><button type="button" data-e="go" style="flex:1;border:0;border-radius:10px;padding:12px;background:#ffe400;color:#111;font-weight:900;cursor:pointer">Emergency Task - Allow Assignment</button><button type="button" data-e="no" style="border:1px solid #29415f;border-radius:10px;padding:12px;background:transparent;color:#fff;font-weight:800;cursor:pointer">Cancel</button></div></div>';
        o.addEventListener('click',ev=>{const b=ev.target.closest('[data-e]');if(!b)return;o.remove();if(b.dataset.e==='go')resolve(send({...payload,temporaryOverride:true,emergency:true}));else reject(err)});
        d.body.appendChild(o);
      });
    });
  }
  async function engineeringApi(path,opt={}){
    const timeoutMs=Math.max(1500,Number(opt.timeoutMs||8000));
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),timeoutMs);
    const fetchOpt={...opt};delete fetchOpt.timeoutMs;
    if(fetchOpt.signal){
      if(fetchOpt.signal.aborted)controller.abort();
      else fetchOpt.signal.addEventListener('abort',()=>controller.abort(),{once:true});
    }
    try{
      const r=await fetch(`/api${path}`,{...fetchOpt,signal:controller.signal,cache:'no-store',headers:{...(fetchOpt.body?{'Content-Type':'application/json'}:{}),Authorization:`Bearer ${adminToken}`,...(fetchOpt.headers||{})}});
      const raw=await r.text();let data=null;try{data=raw?JSON.parse(raw):null}catch{}
      if(!r.ok)throw new Error(data?.error||`Request failed (${r.status}).`);
      return data;
    }catch(error){
      if(error?.name==='AbortError')throw new Error('Technician list took too long to load. Please retry.');
      throw error;
    }finally{clearTimeout(timer)}
  }

  async function loadDirectJobOptions(machineId,force=false){
    const key=String(machineId||'');
    const cached=directJobCache.get(key);
    if(!force&&cached&&(Date.now()-cached.at)<DIRECT_JOB_CACHE_TTL)return cached.data;
    if(!force&&directJobPending.has(key))return directJobPending.get(key);
    const request=engineeringApi(`/engineering?action=dispatch-options&skipSync=1&compact=1&machineId=${encodeURIComponent(key)}`,{timeoutMs:8000})
      .then(data=>{directJobCache.set(key,{at:Date.now(),data});return data})
      .finally(()=>directJobPending.delete(key));
    directJobPending.set(key,request);
    return request;
  }

  function renderTechnicianOptions(select,options){
    const techs=Array.isArray(options?.technicians)?options.technicians:[];
    select.innerHTML='<option value="">Select Technician...</option>'+techs.map(tech=>`<option value="${String(tech.id).replace(/["&<>]/g,'')}">${String(tech.name||'Technician').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}${tech.assignedCustomerName?` · Home: ${String(tech.assignedCustomerName).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}`:''}</option>`).join('');
    select.disabled=techs.length===0;
    return techs.length;
  }

  function ensureDirectJobDialog(){
    let dialog=document.getElementById('belmDirectJobCardDialog');
    if(dialog)return dialog;
    dialog=document.createElement('dialog');
    dialog.id='belmDirectJobCardDialog';
    dialog.innerHTML=`<form id="belmDirectJobCardForm" class="belm-direct-job-card" method="dialog">
      <div class="belm-direct-job-head"><div><small>DIRECT JOB CARD</small><h2>Create Job Card</h2><p id="belmDirectJobMachine">Machine</p></div><button type="button" id="belmDirectJobClose" aria-label="Close">×</button></div>
      <div id="belmDirectJobAlert" class="belm-direct-job-alert" hidden></div>
      <label>Technician<select id="belmDirectJobTechnician" required><option value="">Loading technicians...</option></select></label>
      <label>Job description<textarea id="belmDirectJobDescription" rows="5" maxlength="1500" placeholder="Describe the work to be done..." required></textarea></label>
      <div class="belm-direct-job-actions"><button type="button" id="belmDirectJobCancel">Cancel</button><button type="submit" id="belmDirectJobSubmit">Create & Assign Job Card</button></div>
    </form>`;
    document.body.appendChild(dialog);
    const close=()=>dialog.open&&dialog.close();
    dialog.querySelector('#belmDirectJobClose').addEventListener('click',close);
    dialog.querySelector('#belmDirectJobCancel').addEventListener('click',close);
    dialog.querySelector('#belmDirectJobCardForm').addEventListener('submit',submitDirectJobCard);
    dialog.addEventListener('close',()=>{
      dialog.querySelector('#belmDirectJobDescription').value='';
      const alert=dialog.querySelector('#belmDirectJobAlert');alert.hidden=true;alert.textContent='';alert.className='belm-direct-job-alert';
      directJobContext=null;
    });
    return dialog;
  }

  function directJobAlert(message,error=false){
    const box=document.getElementById('belmDirectJobAlert');if(!box)return;
    box.hidden=false;box.textContent=message;box.className=`belm-direct-job-alert${error?' is-error':' is-success'}`;
  }

  async function openDirectJobCard(card){
    const machineId=machineIdFromCard(card);
    if(!machineId){alert('Machine reference not found. Refresh the Machines page and try again.');return}
    if(!adminToken){window.top.location.replace('/login');return}
    const d=summaryData(card);
    const dialog=ensureDirectJobDialog();
    const loadSeq=++directJobLoadSeq;
    directJobContext={card,machineId,data:d};
    dialog.querySelector('#belmDirectJobMachine').textContent=`${d.fleet} · ${d.title} · ${d.customer}`;
    const select=dialog.querySelector('#belmDirectJobTechnician');
    const cached=directJobCache.get(String(machineId));
    if(cached&&(Date.now()-cached.at)<DIRECT_JOB_CACHE_TTL){
      directJobOptions=cached.data;
      renderTechnicianOptions(select,directJobOptions);
      const box=dialog.querySelector('#belmDirectJobAlert');box.hidden=true;box.textContent='';
    }else{
      select.disabled=true;select.innerHTML='<option value="">Loading technicians...</option>';
      directJobAlert('Loading available technicians...');
    }
    if(!dialog.open)dialog.showModal();
    if(cached&&(Date.now()-cached.at)<DIRECT_JOB_CACHE_TTL){
      dialog.querySelector('#belmDirectJobDescription').focus({preventScroll:true});
      return;
    }
    try{
      const options=await loadDirectJobOptions(machineId);
      if(loadSeq!==directJobLoadSeq||!dialog.open||String(directJobContext?.machineId||'')!==String(machineId))return;
      directJobOptions=options;
      const count=renderTechnicianOptions(select,directJobOptions);
      const box=dialog.querySelector('#belmDirectJobAlert');
      if(count){box.hidden=true;box.textContent='';}
      else directJobAlert('No active BELM Technicians are available.',true);
      dialog.querySelector('#belmDirectJobDescription').focus({preventScroll:true});
    }catch(error){
      if(loadSeq!==directJobLoadSeq||!dialog.open)return;
      select.disabled=true;select.innerHTML='<option value="">Could not load technicians</option>';
      directJobAlert(error.message||'Could not load technicians.',true);
    }
  }

  async function submitDirectJobCard(event){
    event.preventDefault();
    const dialog=document.getElementById('belmDirectJobCardDialog');
    if(!dialog||!directJobContext)return;
    const select=dialog.querySelector('#belmDirectJobTechnician');
    const description=dialog.querySelector('#belmDirectJobDescription').value.trim();
    const technicianId=select.value;
    if(!technicianId){directJobAlert('Select Technician.',true);return}
    if(!description){directJobAlert('Enter Job description.',true);return}
    const machines=Array.isArray(directJobOptions?.machines)?directJobOptions.machines:[];
    const customers=Array.isArray(directJobOptions?.customers)?directJobOptions.customers:[];
    const techs=Array.isArray(directJobOptions?.technicians)?directJobOptions.technicians:[];
    const machine=machines.find(row=>String(row.id)===String(directJobContext.machineId));
    const customerId=String(machine?.customerId??machine?.customer_id??'');
    if(!customerId){directJobAlert('Registered customer for this machine was not found. Refresh Machines and try again.',true);return}
    const customer=customers.find(row=>String(row.id)===customerId);
    const tech=techs.find(row=>String(row.id)===String(technicianId));
    const temporary=Boolean(tech?.assignedCustomerId&&String(tech.assignedCustomerId)!==customerId);
    if(temporary&&!confirm(`${tech?.name||'This Technician'} is attached to ${tech?.assignedCustomerName||'another customer'}. Assign this Job Card to ${customer?.name||directJobContext.data.customer} as a Temporary Override?`))return;
    const submit=dialog.querySelector('#belmDirectJobSubmit');
    submit.disabled=true;submit.textContent='Creating Job Card...';
    directJobAlert('Creating and assigning Job Card...');
    try{
      const title=description.split(/\n|\.|;/)[0].trim().slice(0,120)||`Job for ${directJobContext.data.fleet}`;
      const result=await emergencyPost(p=>engineeringApi('/engineering?action=dispatch',{method:'POST',body:JSON.stringify(p)}),{
        jobCardMode:'create',jobCardId:'',jobCardNo:'',technicianId,customerId,machineId:directJobContext.machineId,
        title,description,priority:'NORMAL',dueDate:null,jobLocation:String(customer?.address||customer?.customerAddress||'').trim(),temporaryOverride:temporary
      });
      directJobAlert(`✓ ${result?.jobCardNo||'Job Card'} created and assigned to ${tech?.name||'Technician'}.`);
      const cardButton=directJobContext.card.querySelector('.belm-machine-summary-report');
      if(cardButton){cardButton.textContent=`✓ ${result?.jobCardNo||'Created'}`;setTimeout(()=>{cardButton.textContent='Create Job Card'},2200)}
      dialog.querySelector('#belmDirectJobDescription').value='';
      setTimeout(()=>{if(dialog.open)dialog.close()},1100);
    }catch(error){
      directJobAlert(error.message||'Could not create Job Card.',true);
    }finally{
      submit.disabled=false;submit.textContent='Create & Assign Job Card';
    }
  }

  function injectWorkshopStyle(){
    if(!workshopSummary||document.getElementById('belm-wm-machine-summary-style'))return;
    document.documentElement.classList.add('belm-wm-machine-summary');
    const style=document.createElement('style');
    style.id='belm-wm-machine-summary-style';
    style.textContent=`
      html.belm-wm-machine-summary #machineListBody .machine-list{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(330px,1fr))!important;grid-auto-rows:1fr!important;gap:16px!important;align-items:stretch!important}
      html.belm-wm-machine-summary #machineListDialog .machine-card.belm-summary-mode{padding:0!important;height:100%!important;min-height:690px!important;border:1px solid #1c3959!important;border-radius:18px!important;background:#071526!important;box-shadow:0 12px 28px rgba(1,12,27,.22)!important;overflow:hidden!important;min-width:0!important}
      html.belm-wm-machine-summary #machineListDialog .machine-card.belm-summary-mode.machine-range-red,
      html.belm-wm-machine-summary #machineListDialog .machine-card.belm-summary-mode.machine-range-yellow,
      html.belm-wm-machine-summary #machineListDialog .machine-card.belm-summary-mode.machine-range-green,
      html.belm-wm-machine-summary #machineListDialog .machine-card.belm-summary-mode.machine-range-unknown{border-color:#1c3959!important;background:#071526!important;box-shadow:0 12px 28px rgba(1,12,27,.22)!important}
      html.belm-wm-machine-summary #machineListDialog .machine-card.belm-summary-mode.machine-range-red::after,
      html.belm-wm-machine-summary #machineListDialog .machine-card.belm-summary-mode.machine-range-yellow::after,
      html.belm-wm-machine-summary #machineListDialog .machine-card.belm-summary-mode.machine-range-green::after,
      html.belm-wm-machine-summary #machineListDialog .machine-card.belm-summary-mode.machine-range-unknown::after{content:none!important;display:none!important;animation:none!important;box-shadow:none!important;border:0!important}
      html.belm-wm-machine-summary .machine-card.belm-summary-mode>*:not(.belm-machine-summary){display:none!important}
      html.belm-wm-machine-summary .machine-card.belm-detail-open{grid-column:1/-1!important}
      html.belm-wm-machine-summary #machineListBody .machine-list.belm-single-detail-open>.machine-card:not(.belm-detail-open){display:none!important}
      html.belm-wm-machine-summary #machineListBody .machine-list.belm-single-detail-open>.machine-card.belm-detail-open{display:block!important;width:100%!important;max-width:none!important}
      html.belm-wm-machine-summary .machine-card.belm-detail-open>.belm-machine-summary{display:none!important}
      html.belm-wm-machine-summary .machine-card.belm-detail-open>.belm-machine-back{display:inline-flex!important}
      html.belm-wm-machine-summary .machine-card.belm-summary-mode>.belm-machine-back{display:none!important}
      .belm-machine-summary{position:relative;display:flex;flex-direction:column;width:100%;height:100%;min-height:690px;box-sizing:border-box;padding:18px;color:#eef5ff;background:linear-gradient(180deg,#0b213a 0%,#071526 54%,#050d16 100%)}
      .belm-machine-summary-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px}
      .belm-machine-summary-fleet{display:inline-flex;padding:7px 10px;border-radius:9px;background:#061324;border:1px solid #1a3857;color:#e5f01a;font:900 14px/1.1 Inter,Arial,sans-serif;letter-spacing:.02em}
      .belm-machine-summary-activity{display:inline-flex;align-items:center;gap:7px;padding:7px 10px;border-radius:999px;background:#182536;border:1px solid #36485e;color:#f4f7fb;font:800 12px/1 Inter,Arial,sans-serif}
      .belm-machine-summary-activity:before{content:'';width:8px;height:8px;border-radius:50%;background:#16c45b;box-shadow:0 0 10px rgba(22,196,91,.65)}
      .belm-machine-summary-activity.is-grounded:before{background:#ef4343;box-shadow:0 0 10px rgba(239,67,67,.65)}
      .belm-machine-summary-activity.is-progress:before{background:#f2c400;box-shadow:0 0 10px rgba(242,196,0,.55)}
      .belm-machine-summary-visual{display:flex;align-items:center;justify-content:center;width:100%;aspect-ratio:16/10!important;height:auto!important;min-height:0!important;max-height:240px!important;margin:0 0 16px;border:1px solid #1a334e;border-radius:14px;background:radial-gradient(circle at 50% 38%,#173a5f 0,#0c223b 48%,#071526 100%);text-align:center;padding:22px;overflow:hidden!important}
      .belm-machine-summary-visual.belm-has-machine-photo{aspect-ratio:16/10!important;height:auto!important;min-height:0!important;max-height:240px!important;padding:0!important;background:#eef2f6!important}
      .belm-machine-summary-visual .belm-machine-summary-photo{width:100%!important;height:100%!important;min-height:0!important;max-height:240px!important;object-fit:contain!important;object-position:center center!important;background:#eef2f6!important}
      .belm-machine-summary-visual span{font:900 22px/1.15 Inter,Arial,sans-serif;color:#fff;max-width:90%}
      .belm-machine-summary h3{margin:0 0 5px;font-size:22px;line-height:1.15;color:#fff}
      .belm-machine-summary-meta{margin:0;color:#a9bfd8;font-size:13px;line-height:1.45;min-height:38px}
      .belm-machine-summary-facts{display:grid;grid-template-columns:1fr 1fr;gap:0;margin-top:15px;border-top:1px dashed rgba(164,188,215,.2);border-bottom:1px dashed rgba(164,188,215,.2)}
      .belm-machine-summary-fact{padding:13px 4px;min-width:0}
      .belm-machine-summary-fact:nth-child(odd){padding-right:10px}.belm-machine-summary-fact:nth-child(even){padding-left:10px}
      .belm-machine-summary-fact span{display:block;margin-bottom:5px;color:#88a5c5;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.05em}
      .belm-machine-summary-fact b{display:block;color:#f5f7fa;font-size:13px;line-height:1.35;overflow-wrap:anywhere}
      .belm-machine-summary-fact:nth-child(4){margin:6px 4px 6px 6px;padding:10px!important;border:1px solid #29425c;border-radius:10px;background:rgba(8,25,42,.72)}
      .belm-machine-summary.level-red .belm-machine-summary-fact:nth-child(4){border-color:#ef4d43;background:rgba(115,23,27,.24);animation:belmSummaryAlertRed 1.05s ease-in-out infinite}
      .belm-machine-summary.level-yellow .belm-machine-summary-fact:nth-child(4){border-color:#f0c300;background:rgba(111,87,5,.22);animation:belmSummaryAlertYellow 1.45s ease-in-out infinite}
      .belm-machine-summary.level-green .belm-machine-summary-fact:nth-child(4){border-color:#20b85d;background:rgba(14,87,48,.18)}
      @keyframes belmSummaryAlertRed{0%,100%{box-shadow:0 0 0 0 rgba(239,77,67,.12)}50%{box-shadow:0 0 0 3px rgba(239,77,67,.24),0 0 18px rgba(239,77,67,.34)}}
      @keyframes belmSummaryAlertYellow{0%,100%{box-shadow:0 0 0 0 rgba(240,195,0,.10)}50%{box-shadow:0 0 0 3px rgba(240,195,0,.20),0 0 16px rgba(240,195,0,.28)}}
      .belm-machine-summary-service{margin:14px 0 8px;color:#b6c8dc;font-size:12px;line-height:1.4}
      .belm-machine-summary-bar{height:5px;border-radius:99px;background:#111b28;overflow:hidden;margin-bottom:15px}
      .belm-machine-summary-bar>i{display:block;width:72%;height:100%;background:#24ba64;border-radius:99px}
      .belm-machine-summary.level-yellow .belm-machine-summary-bar>i{background:#f0c300}.belm-machine-summary.level-red .belm-machine-summary-bar>i{background:#ef4d43}.belm-machine-summary.level-unknown .belm-machine-summary-bar>i{background:#60758d}
      .belm-machine-summary-actions{display:grid;grid-template-columns:1fr 1.25fr;gap:10px;margin-top:auto}
      .belm-machine-summary-actions button{min-height:44px;border-radius:11px;font-weight:900;font-size:13px;cursor:pointer}
      .belm-machine-summary-report{border:1px solid #30445c;background:#07111d;color:#f2f5f8}.belm-machine-summary-report:disabled{opacity:.45;cursor:not-allowed}
      .belm-machine-summary-view{border:1px solid #ffda00;background:#ffdf00;color:#07111d}.belm-machine-summary-view:hover{filter:brightness(1.04)}
      .belm-machine-back{display:none;align-items:center;justify-content:center;margin:0 0 12px;padding:8px 12px;border:1px solid #2d7bc2;border-radius:9px;background:#0b3358;color:#fff;font-weight:900;cursor:pointer}
      #belmDirectJobCardDialog{width:min(560px,calc(100vw - 28px));padding:0;border:1px solid #2e5279;border-radius:18px;background:#0a1728;color:#eef5ff;box-shadow:0 24px 80px rgba(0,0,0,.55)}
      #belmDirectJobCardDialog::backdrop{background:rgba(1,8,18,.75);backdrop-filter:blur(4px)}
      .belm-direct-job-card{padding:0;margin:0}.belm-direct-job-head{display:flex;justify-content:space-between;gap:16px;padding:20px 22px;border-bottom:1px solid #213b5a;background:linear-gradient(135deg,#123965,#0a2039)}
      .belm-direct-job-head small{color:#58e38e;font-weight:900;letter-spacing:.08em}.belm-direct-job-head h2{margin:5px 0 4px;font-size:24px}.belm-direct-job-head p{margin:0;color:#a9bfd8;font-size:13px}.belm-direct-job-head button{border:0;background:transparent;color:#fff;font-size:28px;cursor:pointer}
      .belm-direct-job-card>label{display:block;margin:18px 22px 0;color:#c6d5e7;font-weight:800;font-size:13px}.belm-direct-job-card select,.belm-direct-job-card textarea{display:block;width:100%;box-sizing:border-box;margin-top:7px;padding:12px;border:1px solid #355575;border-radius:10px;background:#071221;color:#fff;font:600 14px Inter,Arial,sans-serif}.belm-direct-job-card textarea{resize:vertical;min-height:120px}
      .belm-direct-job-alert{margin:16px 22px 0;padding:11px 12px;border-radius:10px;background:#12314e;color:#d7eaff;font-weight:700;font-size:13px}.belm-direct-job-alert.is-error{background:#481b25;color:#ffc5ce;border:1px solid #8c3447}.belm-direct-job-alert.is-success{background:#123b29;color:#baf3d0;border:1px solid #27754c}
      .belm-direct-job-actions{display:flex;justify-content:flex-end;gap:10px;padding:20px 22px}.belm-direct-job-actions button{min-height:42px;padding:0 16px;border-radius:10px;border:1px solid #3a5672;background:#13253a;color:#fff;font-weight:900;cursor:pointer}.belm-direct-job-actions #belmDirectJobSubmit{background:#20b85d;border-color:#20b85d;color:#04160b}.belm-direct-job-actions button:disabled{opacity:.55;cursor:wait}
      @media(prefers-reduced-motion:reduce){.belm-machine-summary.level-red .belm-machine-summary-fact:nth-child(4),.belm-machine-summary.level-yellow .belm-machine-summary-fact:nth-child(4){animation:none!important}}
      @media(max-width:720px){html.belm-wm-machine-summary #machineListBody .machine-list{grid-template-columns:1fr!important;grid-auto-rows:auto!important}html.belm-wm-machine-summary #machineListDialog .machine-card.belm-summary-mode{min-height:0!important}.belm-machine-summary{min-height:0!important}.belm-machine-summary-visual,.belm-machine-summary-visual.belm-has-machine-photo{max-height:210px!important}.belm-machine-summary h3{font-size:20px}}
    `;
    document.head.appendChild(style);
  }

  function enhanceWorkshopCard(card){
    if(!workshopSummary)return;
    injectWorkshopStyle();
    let summary=card.querySelector(':scope>.belm-machine-summary');
    if(!summary){
      summary=document.createElement('section');
      summary.className='belm-machine-summary';
      summary.innerHTML=`
        <div class="belm-machine-summary-head"><span class="belm-machine-summary-fleet" data-summary-fleet>—</span><span class="belm-machine-summary-activity" data-summary-activity>Working</span></div>
        <div class="belm-machine-summary-visual"><span data-summary-visual>Machine</span></div>
        <h3 data-summary-title>Machine</h3>
        <p class="belm-machine-summary-meta" data-summary-meta></p>
        <div class="belm-machine-summary-facts">
          <div class="belm-machine-summary-fact"><span>Customer</span><b data-summary-customer>—</b></div>
          <div class="belm-machine-summary-fact"><span>Condition</span><b data-summary-condition>—</b></div>
          <div class="belm-machine-summary-fact"><span>Operator / Message</span><b data-summary-operator>—</b></div>
          <div class="belm-machine-summary-fact"><span>Alert</span><b data-summary-reason>—</b></div>
        </div>
        <div class="belm-machine-summary-service" data-summary-service>Service due: not available</div>
        <div class="belm-machine-summary-bar"><i></i></div>
        <div class="belm-machine-summary-actions"><button type="button" class="belm-machine-summary-report">Create Job Card</button><button type="button" class="belm-machine-summary-view">View Details</button></div>`;
      const back=document.createElement('button');
      back.type='button';back.className='belm-machine-back';back.textContent='← Back to Machine Card';
      card.prepend(back);card.prepend(summary);card.classList.add('belm-summary-mode');
      summary.querySelector('.belm-machine-summary-view').addEventListener('click',()=>{
        const list=card.closest('.machine-list');
        if(list){
          list.querySelectorAll('.machine-card.belm-detail-open').forEach(other=>{
            if(other!==card){other.classList.remove('belm-detail-open');other.classList.add('belm-summary-mode');}
          });
          list.classList.add('belm-single-detail-open');
        }
        card.classList.remove('belm-summary-mode');card.classList.add('belm-detail-open');card.scrollIntoView({behavior:'smooth',block:'start'});
      });
      back.addEventListener('click',()=>{
        const list=card.closest('.machine-list');
        card.classList.remove('belm-detail-open');card.classList.add('belm-summary-mode');
        if(list)list.classList.remove('belm-single-detail-open');
        card.scrollIntoView({behavior:'smooth',block:'nearest'});
      });
      const jobButton=summary.querySelector('.belm-machine-summary-report');
      jobButton.addEventListener('click',()=>openDirectJobCard(card));
      jobButton.addEventListener('pointerenter',()=>{
        const machineId=machineIdFromCard(card);
        if(adminToken&&machineId)loadDirectJobOptions(machineId).catch(()=>{});
      },{passive:true});
    }
    const d=summaryData(card);const level=levelFor(card,d.condition+' '+d.reason);
    summary.classList.remove('level-green','level-yellow','level-red','level-unknown');summary.classList.add('level-'+level);
    setText(summary.querySelector('[data-summary-fleet]'),d.fleet);
    setText(summary.querySelector('[data-summary-title]'),d.title);
    setText(summary.querySelector('[data-summary-visual]'),d.title);
    setText(summary.querySelector('[data-summary-meta]'),d.meta);
    setText(summary.querySelector('[data-summary-customer]'),d.customer);
    setText(summary.querySelector('[data-summary-condition]'),d.condition);
    setText(summary.querySelector('[data-summary-operator]'),d.operator);
    setText(summary.querySelector('[data-summary-reason]'),d.reason);
    setText(summary.querySelector('[data-summary-service]'),d.service);
    const activityEl=summary.querySelector('[data-summary-activity]');
    setText(activityEl,d.activity.label);activityEl.classList.toggle('is-grounded',d.activity.value==='GROUNDED');activityEl.classList.toggle('is-progress',d.activity.value!=='NORMAL'&&d.activity.value!=='GROUNDED');
    const report=summary.querySelector('.belm-machine-summary-report');report.disabled=!adminToken||!machineIdFromCard(card);
  }

  function scan(){
    document.querySelectorAll('.machine-card').forEach(card=>{
      render(card);enhanceWorkshopCard(card);
    });
  }
  function rotateDueCards(){
    const now=Date.now();
    document.querySelectorAll('.machine-card').forEach(card=>{
      const state=states.get(card);
      if(state&&state.messages?.length>1&&now>=Number(state.nextRotateAt||0))rotate(card);
    });
  }
  let scanQueued=false;
  let rotationTimer=null;
  function queueScan(){
    if(scanQueued)return;
    scanQueued=true;
    requestAnimationFrame(()=>{scanQueued=false;scan()});
  }
  const observer=new MutationObserver(mutations=>{
    const external=mutations.some(m=>{
      const node=m.target?.nodeType===1?m.target:m.target?.parentElement;
      return !node?.closest?.('.belm-machine-display');
    });
    if(external)queueScan();
  });
  function boot(){injectWorkshopStyle();scan();observer.observe(document.body,{childList:true,subtree:true,characterData:true});if(!rotationTimer)rotationTimer=setInterval(rotateDueCards,1000);}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();