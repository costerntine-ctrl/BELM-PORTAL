(()=>{
 const token=localStorage.getItem('belm_admin_token')||'';
 if(!token){location.replace('/login');return;}
 const $=id=>document.getElementById(id);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let rows=[];
 async function api(path){const r=await fetch('/api'+path,{cache:'no-store',headers:{Authorization:`Bearer ${token}`}});const t=await r.text();let d=null;try{d=t?JSON.parse(t):null}catch(_){}if(!r.ok)throw Error(d?.error||`Request failed (${r.status}).`);return d;}
 function machineLabel(m){return [m.brand,m.model].filter(Boolean).join(' ')||m.machineType||m.machine_type||'Machine';}
 function dateOnly(v){if(!v)return'';const d=new Date(v);if(Number.isNaN(d.getTime()))return String(v).slice(0,10);const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Dar_es_Salaam',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d),get=t=>parts.find(p=>p.type===t)?.value||'';return `${get('year')}-${get('month')}-${get('day')}`;}
 function dateTime(v){if(!v)return'-';const d=new Date(v);if(Number.isNaN(d.getTime()))return String(v);return d.toLocaleString('en-GB',{timeZone:'Africa/Dar_es_Salaam',hour12:false});}
 function render(){
   const from=$('from').value,to=$('to').value,machine=$('machine').value,status=$('status').value;
   const filtered=rows.filter(r=>{
     const day=dateOnly(r.createdAt||r.created_at);
     if(from&&day<from)return false;if(to&&day>to)return false;if(machine&&r.machineId!==machine)return false;if(status&&String(r.overallStatus||'').toUpperCase()!==status)return false;return true;
   });
   $('summary').textContent=`${filtered.length} checked report${filtered.length===1?'':'s'} found.`;
   $('list').innerHTML=filtered.length?filtered.map(r=>`<article class="report"><div><h3>${esc(r.checklistNo||r.templateName||'Checked Report')}</h3><small>${esc(r.customerName||'Customer')} · ${esc(r.machineName||'Machine')}</small></div><div class="meta"><b>Filled By</b><span>${esc(r.filledBy||'Not recorded')}</span></div><div class="meta"><b>Hour Meter</b><span>${esc(r.hourMeterReading??'-')}</span></div><div><span class="status ${esc(String(r.overallStatus||'GREEN').toUpperCase())}">${esc(String(r.overallStatus||'GREEN').toUpperCase())}</span><div class="meta" style="margin-top:7px"><span>${esc(dateTime(r.createdAt))}</span></div></div><div class="row-actions"><button class="view-report" type="button" data-view-report="${esc(r.id)}" data-machine-id="${esc(r.machineId)}">View Report</button><button type="button" data-record-print="${esc(r.id)}">Print</button><button type="button" data-record-pdf="${esc(r.id)}">Download PDF</button><button type="button" data-record-csv="${esc(r.id)}">Download CSV</button></div></article>`).join(''):'<div class="empty">No checked reports match the selected filters.</div>';
   ['print','pdf','csv'].forEach(action=>$('list').querySelectorAll('[data-record-'+action+']').forEach(button=>button.addEventListener('click',async()=>{
     const id=button.dataset['record'+action[0].toUpperCase()+action.slice(1)];
     try{
       if(action==='csv'){const data=rows.find(row=>String(row.id)===String(id));if(!data)throw Error('Report not found.');const full=await api('/checklist-reports/machine/'+encodeURIComponent(data.machineId));const one=(Array.isArray(full)?full:[]).find(x=>String(x.id)===String(id))||data;window.BelmRecordFiles.csv({...one,customerName:data.customerName,machineName:data.machineName},'Checklist-Report-'+id+'.csv');}
       else await window.BelmRecordFiles.download('/api/checklist-reports/'+encodeURIComponent(id)+'/pdf',token,'Checklist-Report-'+id+'.pdf',action==='print');
     }catch(error){alert(error.message);}
   })));
   $('list').querySelectorAll('[data-view-report]').forEach(button=>button.addEventListener('click',()=>{
     const url=`/machine-report-history/?machineId=${encodeURIComponent(button.dataset.machineId)}&reportId=${encodeURIComponent(button.dataset.viewReport)}`;
     window.open(url,'_blank','noopener');
   }));
 }
 async function load(){
   $('summary').textContent='Loading checked reports…';$('list').innerHTML='';rows=[];
   try{
     const customers=await api('/customers');
     const machines=[];const jobs=[];
     const cl=Array.isArray(customers)?customers:[];
     // customers' machines in parallel (6 at a time), then reports in parallel; list fills as data arrives
     async function pool(items,n,fn){let i=0;await Promise.all(Array.from({length:Math.min(n,items.length)},async()=>{while(i<items.length){const it=items[i++];try{await fn(it)}catch(_){}}}))}
     let done=0,total=0,tick=0;
     const refresh=()=>{rows.sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));render();$('summary').textContent=$('summary').textContent+(done<total?` — loading ${done}/${total} machines…`:'')};
     await pool(cl,6,async c=>{
       const detail=await api(`/customers/${encodeURIComponent(c.id)}`);
       (Array.isArray(detail?.machines)?detail.machines:[]).forEach(m=>{machines.push({id:m.id,label:`${c.name||'Customer'} — ${machineLabel(m)}`});jobs.push({c,m})});
     });
     total=jobs.length;
     $('machine').innerHTML='<option value="">All machines</option>'+machines.map(m=>`<option value="${esc(m.id)}">${esc(m.label)}</option>`).join('');
     await pool(jobs,8,async({c,m})=>{
       try{
         const reports=await api(`/checklist-reports/machine/${encodeURIComponent(m.id)}?summary=1`);
         for(const r of (Array.isArray(reports)?reports:[])) rows.push({...r,customerName:r.customerName||c.name||'Customer',machineName:machineLabel(m),machineId:m.id});
       }catch(_){/* privacy/no-access records stay hidden */}
       done++;if(++tick%4===0||done===total)refresh();
     });
     done=total;refresh();
   }catch(e){$('summary').textContent='Could not load checked reports.';$('list').innerHTML=`<div class="empty">${esc(e.message)}</div>`;}
 }
 ['from','to','machine','status'].forEach(id=>$(id).addEventListener('change',render));
 $('refresh').addEventListener('click',load);
 load();
})();
