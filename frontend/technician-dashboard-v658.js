(()=>{
  if(!location.pathname.startsWith('/tech'))return;
  if(window.__belmTechDashboard658)return;
  window.__belmTechDashboard658=true;

  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
  const token=()=>localStorage.getItem('belm_tech_token')||'';
  const user=()=>{try{return JSON.parse(localStorage.getItem('belm_tech_user')||'{}')}catch(_){return{}}};
  const payload=()=>{try{const t=token().split('.')[1];return t?JSON.parse(atob(t.replace(/-/g,'+').replace(/_/g,'/'))):{}}catch(_){return{}}};
  const customerId=()=>user().assignedCustomerId||user().assigned_customer_id||payload().assignedCustomerId||payload().assigned_customer_id||'';
  const api=async(url,opts={})=>{const r=await fetch(url,{cache:'no-store',...opts,headers:{...(opts.headers||{}),Authorization:`Bearer ${token()}`}});const d=await r.json().catch(()=>null);if(!r.ok)throw new Error(d?.error||d?.message||`Request failed (${r.status})`);return d};

  function condition(machine){
    const raw=String(machine?.status||machine?.machineStatus||machine?.machine_status||'UNKNOWN').toUpperCase();
    if(raw.includes('RED')||raw.includes('CRITICAL'))return{status:'RED',label:'Critical condition',note:'Do not operate until the fault is corrected.'};
    if(raw.includes('YELLOW')||raw.includes('WARNING'))return{status:'YELLOW',label:'Attention required',note:'Inspect and correct the reported condition.'};
    if(raw.includes('GREEN')||raw.includes('NORMAL')||raw.includes('OK'))return{status:'GREEN',label:'Normal condition',note:'Machine condition is within the accepted range.'};
    return{status:'UNKNOWN',label:'Condition not checked',note:'Complete a machine check-up to establish current condition.'};
  }
  function opValue(machine){return String(machine?.operationalStatus||machine?.operational_status||'NORMAL').toUpperCase()}

  // V1098: the old big Technician card is retired. This page shows the one standard machine card
  // (BelmCards.machineArticle + shared-machine-card-v827.js) that Admin, HOD and Customer already see.
  // Check Up, Reports, Service Parts, Job Card and Activity Status open from "View Details".
  function loadOnce(src,ready){
    if(ready())return Promise.resolve();
    const base=src.split('?')[0];
    const existing=[...document.scripts].find(x=>(x.getAttribute('src')||'').split('?')[0]===base);
    return new Promise(done=>{
      const x=existing||document.createElement('script');
      x.addEventListener('load',done,{once:true});x.addEventListener('error',done,{once:true});setTimeout(done,6000);
      if(!existing){x.src=src;document.head.appendChild(x)}
    });
  }
  const loadCards=()=>loadOnce('/belm-unified-cards.js?v=1000-labels',()=>!!window.BelmCards);
  function card(machine,customerName){
    const box=document.createElement('div');
    box.innerHTML=window.BelmCards.machineArticle(machine,{customerName});
    const el=box.firstElementChild;
    el.classList.add('belm-tech658-card');
    el.dataset.belmActivity=opValue(machine);
    // Model and serial number under the machine type, so two machines of one type are never confused.
    const type=machine.machineType||machine.machine_type||'Machine';
    const model=[machine.brand,machine.model||machine.machineModel].filter(Boolean).join(' ');
    const serial=machine.serialNumber||machine.serial_number||machine.regNumber||machine.reg_number||'';
    el.dataset.belmMachineMeta=[type,model,serial].filter(Boolean).join(' · ');
    // Keep the reason of a Yellow / Red machine visible under its condition.
    const reasons=(Array.isArray(machine?.alertReasons)?machine.alertReasons:Array.isArray(machine?.alert_reasons)?machine.alert_reasons:[]).filter(Boolean).join(' · ');
    const level=condition(machine).status;
    if(reasons&&(level==='RED'||level==='YELLOW'))el.style.setProperty('--belm-reason',JSON.stringify(reasons.replace(/\s+/g,' ')));
    return el;
  }

  // V947: machine-report flow (?reportCategory=...) = pick a machine, then open its report. No big machine cards here.
  const REPORT_NAMES={checklists:'Daily Check List Report',operator:'Operator Report',fuel:'Fuel Report','job-cards':'Job Card Reports',maintenance:'Maintenance Work Report'};
  const reportCategory=()=>{const c=new URLSearchParams(location.search).get('reportCategory')||'';return REPORT_NAMES[c]?c:''};
  function reportRow(machine,cat){
    const c=condition(machine),model=machine.model||machine.machineModel||'Machine',type=machine.machineType||machine.machine_type||'Machine',serial=machine.serialNumber||machine.serial_number||machine.regNumber||machine.reg_number||'—',fleet=machine.fleetNumber||machine.fleet_number||'—';
    const a=document.createElement('a');a.className=`belm-tech658-pick status-${c.status.toLowerCase()}`;a.dataset.machineId=machine.id||'';
    a.href=`/tech-report/?category=${encodeURIComponent(cat)}&machineId=${encodeURIComponent(machine.id||'')}&v=666`;
    a.innerHTML=`<span class="pk-main"><b>${esc(model)}</b><small>${esc(type)} · ${esc(serial)}</small></span><span class="pk-fleet"><small>FLEET NO.</small><b>${esc(fleet)}</b></span><span class="pk-status">${esc(c.status)}</span><span class="pk-go" aria-hidden="true">›</span>`;
    return a;
  }
  function rawButtons(){
    const all=[...document.querySelectorAll('button')];
    return all.filter(b=>{if(b.closest('header,nav,dialog,.belm-tech658-card'))return false;const t=(b.textContent||'').trim();return t.length>2&&(/Reach Stacker|Forklift|Crane|Loader|Excavator|Stacker/i.test(t)||/\b\d{6,}\b/.test(t))});
  }
  // V1098: one request at a time; before, every page change asked the server for the customer again.
  let customerData=null,customerWait=null,retryAt=0;
  function loadCustomer(cid){
    if(customerData)return Promise.resolve(customerData);
    if(customerWait)return customerWait;
    if(Date.now()<retryAt)return Promise.resolve(null);
    customerWait=api(`/api/customers/${encodeURIComponent(cid)}`).then(d=>customerData=d,()=>{retryAt=Date.now()+3000;setTimeout(render,3100);return null}).finally(()=>{customerWait=null});
    return customerWait;
  }
  async function render(){
    if(!document.body||document.body.dataset.belmTech658Ready==='1')return;
    const cid=customerId();if(!cid)return;
    const customer=await loadCustomer(cid);if(!customer)return;
    const machines=Array.isArray(customer?.machines)?customer.machines:[];if(!machines.length)return;
    await loadCards();if(!window.BelmCards)return;
    if(document.body.dataset.belmTech658Ready==='1')return;
    const buttons=rawButtons();if(!buttons.length)return;
    const host=buttons[0].parentElement;if(!host)return;
    document.body.dataset.belmTech658Ready='1';document.body.classList.add('belm-tech658-page');
    const heading=[...document.querySelectorAll('h1,h2,h3')].find(x=>(x.textContent||'').trim().toLowerCase()==='your customer');if(heading)heading.textContent='Your Machines';
    host.classList.add('belm-tech658-grid');
    const rc=reportCategory();if(rc){const hd=[...document.querySelectorAll('h1,h2,h3')].find(x=>/your machines|your customer/i.test(x.textContent||''));if(hd)hd.textContent=`${REPORT_NAMES[rc]} — select a machine`;buttons.forEach(b=>{b.hidden=true;b.classList.add('belm-tech658-native')});host.classList.add('belm-tech658-picklist');machines.forEach(m=>host.appendChild(reportRow(m,rc)));return}
    buttons.filter(b=>b.parentElement===host).forEach(b=>{b.hidden=true;b.classList.add('belm-tech658-native')});
    host.classList.add('belm-unified-machine-grid','machine-grid');
    machines.forEach(m=>host.appendChild(card(m,customer?.name)));
  }

  const style=document.createElement('style');style.textContent=`
    body.belm-tech658-page{background:#071426!important;color:#fff!important}.belm-tech658-native{display:none!important}.belm-tech658-page #root header>button{margin-left:16px}
    .belm-tech658-page .belm-tech658-grid{display:grid!important;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),340px))!important;justify-content:center!important;gap:18px!important}
    .belm-tech658-card [data-shared-condition]::after{content:var(--belm-reason,none);display:block;margin-top:3px;color:var(--card-muted,#a9bdd1);font-size:11px;font-weight:600;line-height:1.35}

    .belm-tech658-page .belm-tech658-picklist{display:grid!important;grid-template-columns:minmax(0,690px)!important;justify-content:center!important;gap:12px!important}
    .belm-tech658-pick{display:grid;grid-template-columns:1fr auto auto 20px;align-items:center;gap:16px;padding:16px 18px;border:2px solid #8190a4;border-left-width:8px;border-radius:16px;background:#03162a;color:#fff;text-decoration:none;font-family:Inter,system-ui,Arial,sans-serif}
    .belm-tech658-pick.status-green{border-color:#12c44b}.belm-tech658-pick.status-yellow{border-color:#f6b500}.belm-tech658-pick.status-red{border-color:#ff2638}
    .belm-tech658-pick:hover{background:#06213f}.belm-tech658-pick b{display:block;font-size:17px;font-weight:900}.belm-tech658-pick small{display:block;color:#aebdce;font-size:11px;font-weight:700;text-transform:uppercase;margin-top:3px}
    .belm-tech658-pick .pk-fleet{padding:6px 10px;border:1px solid #0a79bd;border-radius:10px;text-align:center}.belm-tech658-pick .pk-status{font-size:12px;font-weight:900;padding:4px 10px;border-radius:99px;background:#3b5f86}
    .belm-tech658-pick.status-green .pk-status{background:#06b50c}.belm-tech658-pick.status-yellow .pk-status{background:#ffe400;color:#111}.belm-tech658-pick.status-red .pk-status{background:#d23b32}.belm-tech658-pick .pk-go{font-size:26px;color:#ffe400}
    @media(max-width:520px){.belm-tech658-pick{grid-template-columns:1fr auto 16px}.belm-tech658-pick .pk-fleet{display:none}}
  `;document.head.appendChild(style);

  const observer=new MutationObserver(()=>render());observer.observe(document.documentElement,{childList:true,subtree:true});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',render,{once:true});else render();
  setTimeout(render,300);setTimeout(render,1000);setTimeout(render,2500);
})();