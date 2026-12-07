(()=>{
  const token=localStorage.getItem('belm_admin_token');
  const H={'Content-Type':'application/json',Authorization:`Bearer ${token||''}`};
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const $=s=>document.querySelector(s);
  async function api(p,o={}){const r=await fetch('/api'+p,{...o,headers:{...H,...(o.headers||{})}});const d=await r.json().catch(()=>null);if(!r.ok)throw Error(d?.error||'Request failed');return d}
  const fmt=v=>{if(!v)return '—';const d=new Date(v);return isNaN(d)?'—':d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'Africa/Dar_es_Salaam'})};
  const num=n=>Number(n||0).toLocaleString('en-US',{maximumFractionDigits:2});
  const stat=(n,l,c)=>`<div class="stat ${c||''}"><strong>${esc(num(n))}</strong><span>${esc(l)}</span></div>`;
  let all=[],filter='ALL',detail=null,tab='services';

  function renderStats(s){
    $('#stats').innerHTML=stat(s.customers,'CUSTOMERS WITH BELM')+stat(s.permanent,'PERMANENT','perm')+stat(s.nonPermanent,'NON-PERMANENT','temp')+stat(s.services,'SERVICES DELIVERED')+stat(s.spareLines,'SPARES SUPPLIED (LINES)');
  }
  function renderList(){
    const q=($('#q').value||'').trim().toLowerCase();
    const rows=all.filter(c=>(filter==='ALL'||c.customerClass===filter)&&(!q||[c.name,c.phone,c.email].some(v=>String(v||'').toLowerCase().includes(q))));
    $('#customers').innerHTML=rows.length?rows.map(c=>`<article class="co-row" data-id="${esc(c.id)}">
      <div class="co-main"><b>${esc(c.name)}</b><small>${esc(c.phone||'')}${c.email?' · '+esc(c.email):''}</small></div>
      <label class="co-class ${c.customerClass==='PERMANENT'?'perm':'temp'}"><span>Type</span><select data-class="${esc(c.id)}"><option value="PERMANENT"${c.customerClass==='PERMANENT'?' selected':''}>Permanent</option><option value="NON_PERMANENT"${c.customerClass!=='PERMANENT'?' selected':''}>Non-permanent</option></select></label>
      <div class="co-kpi"><strong>${c.machines}</strong><span>Machines</span></div>
      <div class="co-kpi"><strong>${c.services}</strong><span>Services${c.lastService?' · last '+esc(fmt(c.lastService)):''}</span></div>
      <div class="co-kpi"><strong>${esc(num(c.spareQty))}</strong><span>Spares${c.lastSupply?' · last '+esc(fmt(c.lastSupply)):''}</span></div>
      <button type="button" class="co-view" data-view="${esc(c.id)}">View</button></article>`).join(''):'<div class="empty">No customers match.</div>';
  }
  function renderDetail(){
    if(!detail)return;
    document.querySelectorAll('#detailDialog .tab').forEach(b=>b.classList.toggle('on',b.dataset.t===tab));
    let h='';
    if(tab==='services')h=detail.services.length?detail.services.map(x=>`<article class="co-item"><div><b>${esc(x.service)}</b><small>${esc(x.machine||'')}${x.technician?' · '+esc(x.technician):''}</small>${x.workDone?`<p>${esc(String(x.workDone).slice(0,240))}</p>`:''}</div><time>${esc(fmt(x.date))}</time></article>`).join(''):'<div class="empty">No completed services yet.</div>';
    if(tab==='spares')h=detail.spares.length?`<div class="co-table"><div class="th"><span>Part</span><span>Qty</span><span>Source</span><span>Date</span></div>${detail.spares.map(x=>`<div class="tr"><span><b>${esc(x.description)}</b><small>${esc(x.partNumber||'')}</small></span><span>${esc(num(x.quantity))}</span><span>${esc(x.source)}<small>${esc(x.reference||'')}</small></span><span>${esc(fmt(x.date))}</span></div>`).join('')}</div>`:'<div class="empty">No spares supplied yet.</div>';
    if(tab==='machines')h=detail.machines.length?detail.machines.map(m=>`<article class="co-item"><div><b>${esc(m.name||'Machine')}</b><small>${esc(m.type||'')}</small></div><time>${esc(m.fleet||'')}</time></article>`).join(''):'<div class="empty">No machines registered.</div>';
    $('#dBody').innerHTML=h;
  }
  async function openDetail(id){
    try{detail=await api('/customer-overview/'+encodeURIComponent(id));tab='services';
      $('#dName').textContent=detail.customer.name;
      $('#dSub').textContent=[detail.customer.customerClass==='PERMANENT'?'Permanent customer':'Non-permanent customer',detail.customer.phone,detail.customer.address].filter(Boolean).join(' · ');
      renderDetail();$('#detailDialog').showModal();
    }catch(e){alert(e.message)}
  }
  async function loadContracts(){
    try{const c=await api('/contracts');
      $('#contracts').innerHTML=c.length?c.map(x=>`<article class="card"><div class="cardTop"><div><b>${esc(x.customer?.name)}</b><div>${esc(x.contractNumber)}</div></div><span class="badge">${esc(x.status)}</span></div><div class="meta"><span>${esc(x.title)}</span><span>${esc(x.startDate)} → ${esc(x.endDate)}</span><span>SLA: ${esc(x.slaResponseHours)}h · ${esc(x.daysRemaining)} days remaining</span></div></article>`).join(''):'<div class="empty">No contracts yet.</div>';
    }catch(_){}
  }
  async function load(){
    try{
      const d=await api('/customer-overview');all=d.customers;renderStats(d.summary);renderList();
      $('#customerId').innerHTML='<option value="">Select customer</option>'+all.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('');
      loadContracts();
    }catch(e){$('#customers').innerHTML=`<div class="empty">${esc(e.message)}</div>`}
  }
  $('#q').oninput=renderList;
  document.querySelectorAll('.chip').forEach(b=>b.onclick=()=>{filter=b.dataset.f;document.querySelectorAll('.chip').forEach(x=>x.classList.toggle('on',x===b));renderList()});
  $('#customers').addEventListener('click',e=>{const v=e.target.closest('[data-view]');if(v)openDetail(v.dataset.view)});
  $('#customers').addEventListener('change',async e=>{const s=e.target.closest('[data-class]');if(!s)return;
    try{await api('/customer-overview/'+encodeURIComponent(s.dataset.class),{method:'PUT',body:JSON.stringify({customerClass:s.value})});await load()}catch(err){alert(err.message);load()}});
  document.querySelectorAll('#detailDialog .tab').forEach(b=>b.onclick=()=>{tab=b.dataset.t;renderDetail()});
  $('#dClose').onclick=()=>$('#detailDialog').close();
  $('#detailDialog').addEventListener('click',e=>{if(e.target===e.currentTarget)e.currentTarget.close()});
  $('#newContract').onclick=()=>$('#contractDialog').showModal();
  $('#cancel').onclick=()=>$('#contractDialog').close();
  $('#refresh').onclick=load;
  $('#contractForm').onsubmit=async e=>{e.preventDefault();try{await api('/contracts',{method:'POST',body:JSON.stringify({customerId:$('#customerId').value,contractNumber:$('#contractNumber').value,title:$('#title').value,startDate:$('#startDate').value,endDate:$('#endDate').value,slaResponseHours:+$('#sla').value,preventiveMaintenanceIncluded:true,labourIncluded:true,partsIncluded:false,notes:$('#notes').value})});$('#contractDialog').close();e.target.reset();loadContracts()}catch(err){alert(err.message)}};
  load();
})();
