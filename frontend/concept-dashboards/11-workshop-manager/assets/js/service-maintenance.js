
(function(){
  'use strict';
  const token=localStorage.getItem('belm_admin_token')||'';
  if(!token){location.href='/login';return;}

  const $=id=>document.getElementById(id);
  const customerFilter=$('customerFilter'), customerType=$('customerType'), fromDate=$('fromDate'), toDate=$('toDate');
  const reportTitle=$('reportTitle'), reportStatus=$('reportStatus'), reportTable=$('reportTable');
  const pettyBalance=$('pettyBalance'), pettySummary=$('pettySummary'), pettyTable=$('pettyTable');
  const entryDialog=$('entryDialog'), entryForm=$('entryForm'), entryId=$('entryId'), entryType=$('entryType'), entryDate=$('entryDate'), entryAmount=$('entryAmount'), entryCustomer=$('entryCustomer'), entryMachine=$('entryMachine'), entryCategory=$('entryCategory'), entryDescription=$('entryDescription'), entryReference=$('entryReference'), entryReceipt=$('entryReceipt'), entryTitle=$('entryTitle');
  const reportPage=location.pathname.endsWith('/service-maintenance-report.html');
  const routeParams=new URLSearchParams(location.search);
  let reportType=['maintenance','breakdown','lube'].includes(routeParams.get('report'))?routeParams.get('report'):'maintenance', customers=[], machines=[], pettyEntries=[], selectedPettyId='';

  const money=v=>'TZS '+Number(v||0).toLocaleString('en-TZ',{maximumFractionDigits:0});
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function request(path,opt={}){
    const response=await fetch('/api/workshop-service-maintenance'+path,{...opt,cache:'no-store',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,...(opt.headers||{})}});
    const text=await response.text(); let data={}; try{data=text?JSON.parse(text):{}}catch(_){data={};}
    if(!response.ok) throw new Error(data.error||'Request failed ('+response.status+').');
    return data;
  }
  function query(section,extra={}){const q=new URLSearchParams({section,...extra});return '?'+q.toString();}
  function reportQuery(format=''){
    const payload={reportType,customerId:customerFilter.value,customerType:customerType.value,from:fromDate.value,to:toDate.value};
    if(format){payload.action='export';payload.format=format;}
    return query('reports',payload);
  }
  function fillCustomers(){
    const selectedFilter=customerFilter?.value||customerFilter?.dataset.initial||'', selectedEntry=entryCustomer?.value||'';
    if(customerFilter) customerFilter.innerHTML='<option value="">All customers</option>'+customers.map(c=>`<option value="${esc(c.id)}">${esc(c.name)} · ${c.customerType==='PERMANENT'?'Permanent':'Non-Permanent'}</option>`).join('');
    if(entryCustomer) entryCustomer.innerHTML='<option value="">BELM / General</option>'+customers.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
    if(customerFilter&&[...customerFilter.options].some(o=>o.value===selectedFilter)) customerFilter.value=selectedFilter;
    if(entryCustomer&&[...entryCustomer.options].some(o=>o.value===selectedEntry)) entryCustomer.value=selectedEntry;
    if(customerFilter)delete customerFilter.dataset.initial;
  }
  function fillMachines(){
    const customerId=entryCustomer.value, selected=entryMachine.value;
    entryMachine.innerHTML='<option value="">General / no machine</option>'+machines.filter(m=>!customerId||m.customerId===customerId).map(m=>`<option value="${esc(m.id)}">${esc(m.label)}${m.fleetNumber?' · '+esc(m.fleetNumber):''}</option>`).join('');
    if([...entryMachine.options].some(o=>o.value===selected)) entryMachine.value=selected;
  }
  function renderReport(data){
    customers=data.customers||customers; fillCustomers();
    const labels={maintenance:'Maintenance Report',breakdown:'Breakdown Case Report',lube:'Machinery Cost Report'};
    reportTitle.textContent=labels[reportType]||'Service & Maintenance Report';
    reportStatus.textContent=`${data.total||0} record(s) · ${data.customerType==='ALL'?'All customer types':String(data.customerType||'').replaceAll('_',' ')} · ${data.generatedAt?new Date(data.generatedAt).toLocaleString():''}`;
    const rows=data.rows||[];
    if(reportType==='lube'){
      window.__mcRows=rows;
      const K=[['spares','Spares'],['filters','Filters'],['fuel','Fuel'],['engineOil','Engine oil'],['hydraulicOil','Hydraulic oil'],['coolant','Coolant'],['other','Other']];
      const num=v=>Number(v||0).toLocaleString('en-TZ',{maximumFractionDigits:0});
      const tot={};K.forEach(k=>tot[k[0]]=0);let grand=0;
      const cell=(b)=>b&&b.cost?`<strong>${num(b.cost)}</strong>${b.qty?`<div class="vr-sub">${num(b.qty)}${b.unit?' '+esc(b.unit):''}</div>`:''}`:'—';
      reportTable.innerHTML=rows.length?`<table class="sm-table"><thead><tr><th>Customer</th><th>Machine</th><th>Fleet</th>${K.map(k=>`<th>${k[1]}</th>`).join('')}<th>Total (TZS)</th><th>Details</th></tr></thead><tbody>${rows.map((r,i)=>{K.forEach(k=>tot[k[0]]+=Number((r.buckets[k[0]]||{}).cost||0));grand+=Number(r.totalCost||0);return `<tr><td><strong>${esc(r.customer||'—')}</strong><br><span class="pill ${r.customerType==='PERMANENT'?'permanent':'non'}">${r.customerType==='PERMANENT'?'Permanent':'Non-Permanent'}</span></td><td>${esc(r.machine||'—')}</td><td>${esc(r.fleetNumber||'—')}</td>${K.map(k=>`<td>${cell(r.buckets[k[0]])}</td>`).join('')}<td><strong>${num(r.totalCost)}</strong></td><td><button type="button" class="vr-btn" data-mc="${i}">View</button></td></tr>`}).join('')}<tr><td colspan="3"><strong>TOTAL</strong></td>${K.map(k=>`<td><strong>${num(tot[k[0]])}</strong></td>`).join('')}<td><strong>${num(grand)}</strong></td><td></td></tr></tbody></table>`:'<div style="padding:18px">No machinery cost records found for this filter.</div>';
      return;
    }
    reportTable.innerHTML=rows.length?`<table class="sm-table"><thead><tr><th>Date</th><th>Customer</th><th>Type</th><th>Machine</th><th>Fleet</th><th>Details</th><th>Status</th><th>Recorded By</th><th>Cost</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.date||'—')}</td><td><strong>${esc(r.customer||'—')}</strong><br><span class="pill ${r.customerType==='PERMANENT'?'permanent':'non'}">${r.customerType==='PERMANENT'?'Permanent':'Non-Permanent'}</span></td><td>${esc(r.serviceType||'—')}</td><td>${esc(r.machine||'—')}</td><td>${esc(r.fleetNumber||'—')}</td><td>${reportType==='maintenance'?`<button type="button" class="vr-btn" data-vr="${esc(r.id||'')}" data-vr-machine="${esc(r.machineId||'')}" data-vr-date="${esc(r.date||'')}">View Report</button>${r.details?`<div class="vr-sub">${esc(r.details)}</div>`:''}`:esc(r.details||'—')}</td><td><span class="pill ${String(r.status||'').toUpperCase()==='COMPLETED'?'done':'open'}">${esc(r.status||'—')}</span></td><td>${esc(r.recordedBy||'—')}</td><td>${r.cost!=null?money(r.cost):'—'}</td></tr>`).join('')}</tbody></table>`:'<div style="padding:18px">No records found for this filter.</div>';
  }
  async function loadReport(){
    reportStatus.textContent='Loading…';
    try{renderReport(await request(reportQuery()));}
    catch(error){reportStatus.textContent=error.message;reportTable.innerHTML='<div style="padding:18px">'+esc(error.message)+'</div>';}
  }
  function renderPetty(data){
    customers=data.customers||customers; machines=data.machines||[]; pettyEntries=data.entries||[]; fillCustomers(); fillMachines();
    pettyBalance.textContent=money(data.balance);window.dispatchEvent(new CustomEvent('belm-petty-data',{detail:data})); pettySummary.textContent=`Funded ${money(data.totalFunded)} · Used ${money(data.totalUsed)}`;
    pettyTable.innerHTML=pettyEntries.length?`<table class="sm-table"><thead><tr><th>Date</th><th>Type</th><th>Reference</th><th>Customer / Machine</th><th>Category</th><th>Description</th><th>Amount</th><th>Receipt</th><th>Handled By</th></tr></thead><tbody>${pettyEntries.map(e=>`<tr data-entry="${esc(e.id)}"><td>${esc(e.transactionDate||String(e.createdAt||'').slice(0,10))}</td><td>${esc(e.type)}</td><td>${esc(e.reference||'—')}</td><td>${esc(e.customer||'BELM / General')}<br>${esc(e.machine||'')}</td><td>${esc(e.category||'—')}</td><td>${esc(e.description||'—')}</td><td>${money(e.amount)}</td><td>${e.hasReceipt?`<button type="button" data-receipt="${esc(e.id)}" data-receipt-name="${esc(e.receiptName||'receipt')}">View Receipt</button> <button type="button" data-receipt-dl="${esc(e.id)}" data-receipt-name="${esc(e.receiptName||'receipt')}">Download Receipt</button>`:'—'}${e.type==='EXPENSE'?` <button type="button" data-voucher="${esc(e.id)}" data-vr="${esc(e.reference||'voucher')}">Voucher PDF</button>`:''}</td><td>${esc(e.createdBy||'—')}</td></tr>`).join('')}</tbody></table>`:'<div style="padding:18px">No Petty Cash transactions yet.</div>';
  }
  async function loadPetty(){
    try{renderPetty(await request(query('petty-cash')));}
    catch(error){pettyTable.innerHTML='<div style="padding:18px">'+esc(error.message)+'</div>';}
  }
  async function fileData(file){
    if(!file) return '';
    if(file.size>8*1024*1024) throw new Error('Receipt must be 8 MB or smaller.');
    return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||''));reader.onerror=()=>reject(new Error('Could not read receipt file.'));reader.readAsDataURL(file);});
  }
  async function downloadAuthenticated(path,filename,openInstead=false){
    const response=await fetch('/api/workshop-service-maintenance'+path,{cache:'no-store',headers:{Authorization:'Bearer '+token}});
    if(!response.ok){let message='Download failed.';try{const data=await response.json();message=data.error||message;}catch(_){}throw new Error(message);}
    const blob=await response.blob();const url=URL.createObjectURL(blob);
    if(openInstead){window.open(url,'_blank','noopener');setTimeout(()=>URL.revokeObjectURL(url),60000);return;}
    const link=document.createElement('a');link.href=url;link.download=filename;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  function openEntry(type,entry=null){
    entryForm.reset();entryId.value=entry?.id||'';entryType.value=type;entryDate.value=entry?.transactionDate||new Date().toISOString().slice(0,10);entryAmount.value=entry?.amount||'';entryCategory.value=entry?.category||'';entryDescription.value=entry?.description||'';entryReference.value=entry?.reference||'';entryCustomer.value=entry?.customerId||'';fillMachines();entryMachine.value=entry?.machineId||'';entryTitle.textContent=entry?'Edit Petty Cash Entry':(type==='FUND'?'Deposit Petty Cash':'Save Workshop Expense');entryDialog.showModal();
  }

  // ---- V969: View Report (full maintenance process + PDF / CSV / Print) ----
  (function(){
    if(!reportPage)return;
    const st=document.createElement('style');
    st.textContent='.vr-btn{background:#2f6fd6;color:#fff;border:0;border-radius:8px;padding:7px 12px;font-weight:700;cursor:pointer;white-space:nowrap}.vr-sub{font-size:12px;opacity:.8;margin-top:4px}'+
    '#vrOverlay{position:fixed;inset:0;background:rgba(3,10,30,.72);z-index:9999;display:none;align-items:flex-start;justify-content:center;overflow:auto;padding:24px 12px}#vrOverlay.on{display:flex}'+
    '.vr-box{background:#0f2350;color:#fff;border:1px solid #2f6fd6;border-radius:14px;max-width:900px;width:100%;padding:18px 20px}.vr-top{display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between}.vr-top h3{margin:0;font-size:20px}'+
    '.vr-act button{background:transparent;color:#fff;border:1px solid #5d8ee8;border-radius:8px;padding:7px 12px;font-weight:700;cursor:pointer;margin-left:6px}.vr-act button.x{background:#c0392b;border-color:#c0392b}'+
    '.vr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;margin:14px 0}.vr-grid div{background:rgba(255,255,255,.07);border-radius:8px;padding:8px 10px}.vr-grid small{display:block;opacity:.7;font-size:11px;text-transform:uppercase}'+
    '.vr-h{margin:16px 0 6px;font-size:15px;color:#ffc933}.vr-tbl{width:100%;border-collapse:collapse;font-size:13px}.vr-tbl td,.vr-tbl th{border-bottom:1px solid rgba(255,255,255,.14);padding:6px 8px;text-align:left;vertical-align:top}'+
    '.vr-step{border-left:3px solid #2ecc71;padding:4px 10px;margin:6px 0;background:rgba(255,255,255,.05)}.vr-step.e{border-color:#566}.vr-step b{display:block}.vr-step small{opacity:.7}.vr-lv-RED{color:#ff6b6b}.vr-lv-YELLOW{color:#ffd166}';
    document.head.appendChild(st);
    const ov=document.createElement('div');ov.id='vrOverlay';document.body.appendChild(ov);
    let cur=null;
    const qs=()=>query('report-detail',{id:cur.id,machineId:cur.machineId,date:cur.date});
    const close=()=>{ov.classList.remove('on');ov.innerHTML=''};
    ov.addEventListener('click',e=>{if(e.target===ov)close()});
    function render(d){
      const g=[['Date',String(d.date||'').slice(0,10)],['Customer',d.customer],['Machine',(d.machine||'')+(d.fleetNumber?' · '+d.fleetNumber:'')],['Service type',d.serviceType],['Hour meter',d.hourMeter!=null?d.hourMeter+' h':''],['Technician / recorded by',d.recordedBy],['Status',d.overallStatus]].filter(x=>x[1]);
      let h='<div class="vr-box"><div class="vr-top"><h3>Maintenance Report</h3><div class="vr-act"><button data-a="pdf">Download PDF</button><button data-a="csv">Download CSV</button><button data-a="print">Print</button><button class="x" data-a="close">Close</button></div></div>';
      h+='<div class="vr-grid">'+g.map(x=>`<div><small>${esc(x[0])}</small>${esc(x[1])}</div>`).join('')+'</div>';
      if(d.requirementsDone)h+=`<div class="vr-h">Requirements done</div><div>${esc(d.requirementsDone)}</div>`;
      const cl=d.checklist||[];
      h+='<div class="vr-h">Checklist done by the technician</div>'+(cl.length?'<table class="vr-tbl"><thead><tr><th>Item</th><th>Result</th><th>Note</th></tr></thead><tbody>'+cl.map(a=>`<tr><td>${esc(a.item)}</td><td class="vr-lv-${esc(a.level)}">${esc(a.result)}${a.level?' ['+esc(a.level)+']':''}</td><td>${esc(a.note||'')}</td></tr>`).join('')+'</tbody></table>':'<div class="vr-sub">No checklist answers are saved for this record.</div>');
      const jc=d.jobCards||[];
      h+='<div class="vr-h">Job Card process (same machine, same day)</div>'+(jc.length?jc.map(j=>`<div style="margin-bottom:10px"><b>${esc(j.jobCardNo)}</b> · ${esc(j.status)} · Technician: ${esc(j.technician||'—')}<div class="vr-sub">${esc(j.title||'')}</div>${(j.spares||[]).length?`<div class="vr-sub">Spares used: ${esc(j.spares.join('; '))}</div>`:''}`+(j.process||[]).map(p=>`<div class="vr-step ${p.text||p.at?'':'e'}"><b>${esc(p.step)}</b>${p.text?esc(p.text):'<span class="vr-sub">Not recorded</span>'}<br><small>${esc([p.by,p.at].filter(Boolean).join(' · '))}</small></div>`).join('')+'</div>').join(''):'<div class="vr-sub">No Job Card was opened for this machine on this day.</div>');
      ov.innerHTML=h+'</div>';ov.classList.add('on');
      ov.querySelector('[data-a=close]').onclick=close;
      ov.querySelector('[data-a=pdf]').onclick=()=>downloadAuthenticated(qs()+'&action=export&format=pdf',`BELM-maintenance-report-${String(d.date||'').slice(0,10)}.pdf`).catch(e=>alert(e.message));
      ov.querySelector('[data-a=csv]').onclick=()=>downloadAuthenticated(qs()+'&action=export&format=csv',`BELM-maintenance-report-${String(d.date||'').slice(0,10)}.csv`).catch(e=>alert(e.message));
      ov.querySelector('[data-a=print]').onclick=()=>window.BelmRecordFiles.download('/api/workshop-service-maintenance'+qs()+'&action=export&format=pdf',token,'BELM-maintenance-report.pdf',true).catch(e=>alert(e.message));
    }
    reportTable.addEventListener('click',e=>{
      const b=e.target.closest('[data-mc]');if(!b)return;
      const r=(window.__mcRows||[])[Number(b.dataset.mc)];if(!r)return;
      const G={spares:'Spares',filters:'Filters',fuel:'Fuel',engineOil:'Engine oil',hydraulicOil:'Hydraulic oil',coolant:'Coolant',other:'Other'};
      const num=v=>Number(v||0).toLocaleString('en-TZ',{maximumFractionDigits:0});
      const ent=(r.entries||[]).slice().sort((a,b)=>String(a.date).localeCompare(String(b.date)));
      const sumBy=f=>{const m={};ent.forEach(x=>{const k=f(x);m[k]=(m[k]||0)+Number(x.cost||0)});return Object.entries(m)};
      const byG=sumBy(x=>G[x.group]||x.group),byD=sumBy(x=>String(x.date||'').slice(0,10));
      const sumTbl=(t,a)=>'<div><div class="vr-h">'+t+'</div><table class="vr-tbl"><tbody>'+a.map(k=>`<tr><td>${esc(k[0])}</td><td style="text-align:right">${num(k[1])}</td></tr>`).join('')+`<tr><td><b>TOTAL</b></td><td style="text-align:right"><b>${num(r.totalCost)}</b></td></tr></tbody></table></div>`;
      ov.innerHTML='<div class="vr-box"><div class="vr-top"><h3>Machinery Cost - '+esc(r.machine)+(r.fleetNumber?' · '+esc(r.fleetNumber):'')+'</h3><div class="vr-act"><button data-a="pdf">Download PDF</button><button data-a="csv">Download CSV</button><button class="x" data-a="close">Close</button></div></div><div class="vr-sub">'+esc(r.customer)+' · Total TZS '+num(r.totalCost)+'</div>'+
        '<table class="vr-tbl" style="margin-top:10px"><thead><tr><th>Date</th><th>Group</th><th>Part No.</th><th>Description</th><th>Qty</th><th>Cost (TZS)</th><th>By</th></tr></thead><tbody>'+ent.map(x=>`<tr><td>${esc(String(x.date||'').slice(0,10))}</td><td>${esc(G[x.group]||x.group)}</td><td>${esc(x.partNumber||'—')}</td><td>${esc(x.description)}</td><td>${x.quantity!=null?num(x.quantity)+(x.unit?' '+esc(x.unit):''):''}</td><td style="text-align:right">${num(x.cost)}</td><td>${esc(x.recordedBy||'')}</td></tr>`).join('')+`<tr><td colspan="5"><b>TOTAL</b></td><td style="text-align:right"><b>${num(r.totalCost)}</b></td><td></td></tr></tbody></table>`+
        '<div class="vr-grid" style="grid-template-columns:repeat(auto-fit,minmax(260px,1fr));align-items:start">'+sumTbl('Total by usage',byG)+sumTbl('Total by date',byD)+'</div></div>';
      const dl=f=>downloadAuthenticated(reportQuery(f)+'&machineId='+encodeURIComponent(r.machineId||r.id),`BELM-machinery-cost-${r.fleetNumber||'machine'}.${f}`).catch(e=>alert(e.message));
      ov.querySelector('[data-a=pdf]').onclick=()=>dl('pdf');ov.querySelector('[data-a=csv]').onclick=()=>dl('csv');
      ov.classList.add('on');ov.querySelector('[data-a=close]').onclick=close;
    });
    reportTable.addEventListener('click',async e=>{
      const b=e.target.closest('[data-vr]');if(!b)return;
      cur={id:b.dataset.vr,machineId:b.dataset.vrMachine,date:b.dataset.vrDate};
      b.disabled=true;
      try{const d=await request(qs());render(d.report||d)}catch(err){alert(err.message)}finally{b.disabled=false}
    });
  })();

  if(reportPage){
    const labels={maintenance:'Maintenance Report',breakdown:'Breakdown Case Report',lube:'Machinery Cost Report'};
    $('pageReportTitle').textContent=labels[reportType];
    document.title=labels[reportType]+' — BELM Workshop Manager';
    customerFilter.dataset.initial=routeParams.get('customerId')||'';
    customerType.value=['ALL','PERMANENT','NON_PERMANENT'].includes(routeParams.get('customerType'))?routeParams.get('customerType'):'ALL';
    fromDate.value=routeParams.get('from')||'';toDate.value=routeParams.get('to')||'';
    function applyReportFilters(){
      const url=new URL(location.href);
      for(const [key,value] of Object.entries({customerId:customerFilter.value,customerType:customerType.value,from:fromDate.value,to:toDate.value})){if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);}
      history.replaceState(null,'',url);loadReport();
    }
    $('applyFilter').addEventListener('click',applyReportFilters);
    $('refreshReport').addEventListener('click',loadReport);
    $('reportPdf').addEventListener('click',()=>downloadAuthenticated(reportQuery('pdf'),`BELM-${reportType}-report.pdf`).catch(e=>alert(e.message)));
    $('reportCsv').addEventListener('click',()=>downloadAuthenticated(reportQuery('csv'),`BELM-${reportType}-report.csv`).catch(e=>alert(e.message)));
    $('reportPrint').addEventListener('click',()=>window.BelmRecordFiles.download('/api/workshop-service-maintenance'+reportQuery('pdf'),token,`BELM-${reportType}-report.pdf`,true).catch(e=>alert(e.message)));
    loadReport();
    return;
  }

  entryForm.addEventListener('submit',async function(event){
    event.preventDefault();
    const confirmation=window.belmConfirmEdit?await window.belmConfirmEdit({title:entryId.value?'Edit Petty Cash entry?':'Save Petty Cash entry?',message:'Enter Edit PIN to confirm this transaction.'}):null;
    if(!confirmation) return;
    try{
      const file=entryReceipt.files?.[0];
      const payload={id:entryId.value,type:entryType.value,amount:Number(entryAmount.value),transactionDate:entryDate.value,customerId:entryCustomer.value,machineId:entryMachine.value,category:entryCategory.value.trim(),description:entryDescription.value.trim(),reference:entryReference.value.trim(),editPin:confirmation.editPin,receiptPhoto:file?await fileData(file):'',receiptName:file?.name||''};
      await request(query('petty-cash',entryId.value?{id:entryId.value}:{}),{method:entryId.value?'PUT':'POST',body:JSON.stringify(payload)});
      entryDialog.close();selectedPettyId='';await loadPetty();
    }catch(error){alert(error.message);}
  });

  $('pcPdf').addEventListener('click',()=>downloadAuthenticated('?section=petty-cash&action=export&format=pdf','BELM-Workshop-Petty-Cash.pdf').catch(e=>alert(e.message)));
  function prRange(){const f=($('prFrom')||{}).value||'',t=($('prTo')||{}).value||'';return (f?'&from='+encodeURIComponent(f):'')+(t?'&to='+encodeURIComponent(t):'');}
  if($('prPdf'))$('prPdf').addEventListener('click',()=>downloadAuthenticated('?section=petty-cash&action=purchase-report&format=pdf'+prRange(),'BELM-Petty-Cash-Purchase-Report.pdf').catch(e=>alert(e.message)));
  if($('prCsv'))$('prCsv').addEventListener('click',()=>downloadAuthenticated('?section=petty-cash&action=purchase-report&format=csv'+prRange(),'BELM-Petty-Cash-Purchase-Report.csv').catch(e=>alert(e.message)));
  $('pcCsv').addEventListener('click',()=>downloadAuthenticated('?section=petty-cash&action=export&format=csv','BELM-Workshop-Petty-Cash.csv').catch(e=>alert(e.message)));
  $('depositButton').addEventListener('click',()=>openEntry('FUND'));
  $('expenseButton').addEventListener('click',()=>openEntry('EXPENSE'));
  $('editButton').addEventListener('click',()=>{const entry=pettyEntries.find(e=>e.id===selectedPettyId)||pettyEntries[0];if(!entry){alert('No Petty Cash entry is available to edit.');return;}openEntry(entry.type,entry);});
  pettyTable.addEventListener('click',event=>{
    const dl=event.target.closest('[data-receipt-dl]');
    if(dl){event.stopPropagation();downloadAuthenticated('?section=petty-cash&action=receipt&download=1&id='+encodeURIComponent(dl.dataset.receiptDl),dl.dataset.receiptName||'receipt').catch(e=>alert(e.message));return;}
    const vo=event.target.closest('[data-voucher]');
    if(vo){event.stopPropagation();downloadAuthenticated('?section=petty-cash&action=voucher&id='+encodeURIComponent(vo.dataset.voucher),'BELM-Petty-Cash-Voucher-'+(vo.dataset.vr||'entry')+'.pdf').catch(e=>alert(e.message));return;}
    const receipt=event.target.closest('[data-receipt]');
    if(receipt){event.stopPropagation();downloadAuthenticated('?section=petty-cash&action=receipt&id='+encodeURIComponent(receipt.dataset.receipt),'',true).catch(e=>alert(e.message));return;}
    const row=event.target.closest('[data-entry]');if(!row)return;selectedPettyId=row.dataset.entry;pettyTable.querySelectorAll('tr[data-entry]').forEach(r=>r.style.outline=r===row?'2px solid #2f6fd6':'');
  });
  entryCustomer.addEventListener('change',fillMachines);$('closeEntry').addEventListener('click',()=>entryDialog.close());$('cancelEntry').addEventListener('click',()=>entryDialog.close());

  window.belmPettyReload=loadPetty;
  loadPetty();
})();
