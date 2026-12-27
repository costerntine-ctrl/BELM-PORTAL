(function(){
  'use strict';
  const params=new URLSearchParams(location.search);
  const actor=String(params.get('actor')||'').toLowerCase(),admin=actor==='admin';
  if(actor!=='technician'&&!admin)return;

  const assist=params.get('assist')||'';
  const token=admin?(localStorage.getItem('belm_admin_token')||''):assist?(localStorage.getItem('belm_active_account_type')==='admin'?localStorage.getItem('belm_admin_token')||'':''):(localStorage.getItem('belm_tech_token')||'');
  const machineId=String(params.get('machine')||params.get('machineId')||'').trim();
  if(!token){location.replace('/login');return}
  if(!machineId&&!admin){location.replace('/concept-dashboards/02-technician/daily-checklists.php');return}

  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm=v=>String(v??'').trim();
  const byLabel=label=>Array.from(document.querySelectorAll('.belm-meta-row')).find(r=>norm(r.querySelector('.belm-meta-row__label')?.textContent).toLowerCase()===label.toLowerCase());
  const setMeta=(label,value,newLabel)=>{const row=byLabel(label);if(!row)return;if(newLabel){const l=row.querySelector('.belm-meta-row__label');if(l)l.textContent=newLabel}const el=row.querySelector('.belm-meta-row__value');if(el)el.textContent=value||'—'};
  const authFetch=async(url,opt={})=>{const headers={Authorization:'Bearer '+token,...(assist?{'X-BELM-Assist-Technician':assist}:{}),...(opt.headers||{})};const init={cache:'no-store',...opt,headers};if(init.body&&typeof init.body!=='string'){init.headers={'Content-Type':'application/json',...headers};init.body=JSON.stringify(init.body)}const r=await fetch(url,init);const ct=String(r.headers.get('content-type')||'');const data=ct.includes('application/json')?await r.json().catch(()=>({})):await r.blob();if(!r.ok)throw new Error((data&&data.error)||('Request failed ('+r.status+').'));return data};
  const fmtNow=()=>{const d=new Date();return d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'})+' • '+d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})};
  const value=(o,...keys)=>{for(const k of keys)if(o&&o[k]!=null&&o[k]!=='')return o[k];return''};

  // V1086: Admin opened Daily Checklist from the menu - choose a real machine first.
  async function pickMachine(){
    updateClock();setInterval(updateClock,30000);
    const main=document.querySelector('.belm-content');
    main.innerHTML='<section class="belm-meta-card" style="max-width:560px;margin:24px auto"><h2>Daily Machine Checklist</h2><label class="tech-pick">Select machine<select id="pickMachine"><option value="">Loading machines…</option></select></label></section>';
    const select=document.getElementById('pickMachine');
    try{
      const customers=await authFetch('/api/customers');
      select.innerHTML='<option value="">Select machine</option>'+(Array.isArray(customers)?customers:[]).filter(c=>(c.machines||[]).length).map(c=>`<optgroup label="${esc(c.name)}">${c.machines.map(m=>`<option value="${esc(m.id)}">${esc([value(m,'fleetNumber','fleet_number'),m.brand,m.model].filter(Boolean).join(' · '))}</option>`).join('')}</optgroup>`).join('');
      select.addEventListener('change',()=>{if(select.value){const q=new URLSearchParams(location.search);q.set('actor','admin');q.set('machine',select.value);location.href=location.pathname+'?'+q}});
    }catch(e){select.innerHTML='<option value="">'+esc(e.message)+'</option>'}
  }
  let template=null,machine=null,reportContext=null,latestReport=null,displayPhotoData='',savedReport=null;
  const itemMap=new Map();
  // V1087: ?report=<id> opens a saved checklist with its answers for Re-edit.
  const editId=String(params.get('report')||'').trim();
  let editReport=null;
  const oldAnswer=id=>(editReport?.answers||[]).find(a=>String(a.templateItemId)===String(id))||null;
  function fillSavedAnswers(){
    controls().forEach(control=>{
      const old=oldAnswer(control.dataset.itemId);if(!old)return;
      const text=norm(old.value);
      if(control.tagName==='SELECT'){const option=Array.from(control.options).find(o=>o.value.toLowerCase()===text.toLowerCase());if(option)control.value=option.value}else control.value=text;
      control.dataset.note=norm(old.note);
      const btn=control.parentElement.querySelector('.tech-comment-btn');if(btn&&control.dataset.note){btn.style.color='#f5c518';btn.title=control.dataset.note}
      control.dispatchEvent(new Event('change'));
    });
    if(editReport.displayPhotoUrl){document.getElementById('displayPhotoPreview').innerHTML='<img src="'+esc(editReport.displayPhotoUrl)+'" alt="Saved machine display photo">';document.getElementById('displayPhotoName').textContent='Saved photo · tap only to replace it'}
  }
  let serviceStatus={};

  // V1086: next service (hrs) + type are written once; the portal then counts down
  // from the engine hours and rolls to the following service when one is done.
  const fmtHours=n=>Number(n||0).toLocaleString('en-US',{maximumFractionDigits:2});
  const todayIso=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Dar_es_Salaam'});
  const savedPlan=()=>serviceStatus.planned?{due:Number(serviceStatus.dueHour),type:Number(serviceStatus.intervalHours)}:{due:0,type:0};
  function servicePanel(){
    const plan=savedPlan();
    return `<div class="tech-service"><div class="tech-service__fields"><label>Next service (Hrs)<input id="nextServiceHours" class="tech-check-input" type="number" inputmode="numeric" min="1" step="1" placeholder="e.g. 5500" value="${plan.due||''}"></label><label>Service type<select id="nextServiceType"><option value="">Select type</option>${[250,500,1000,2000].map(n=>`<option value="${n}"${plan.type===n?' selected':''}>${n} Hours</option>`).join('')}</select></label></div><label class="tech-service__done" id="serviceDoneWrap" hidden><input type="checkbox" id="serviceDone"><span></span></label><div class="tech-service__result" id="serviceResult" aria-live="polite"></div></div>`;
  }
  // Same rule as belm_next_service_type_after() / belm_advance_planned_service() on the server.
  const typeAfter=(due,previous)=>due%250!==0?(previous===250?500:250):due%2000===0?2000:due%1000===0?1000:due%500===0?500:250;
  function serviceEntry(){
    const plan=savedPlan(),due=Math.round(Number(document.getElementById('nextServiceHours')?.value)||0),type=Number(document.getElementById('nextServiceType')?.value)||0,current=engineHours();
    const changed=due!==plan.due||type!==plan.type;
    let error='';
    if(changed){
      if(due<1)error='Write the next service hours.';
      else if(!type)error='Select the service type.';
      else if(due>current+2000)error='Next service cannot be more than 2,000 hours above the current engine hours.';
    }
    const canFinish=!editReport&&!changed&&plan.due>0&&current>=plan.due-60;
    return{due,type,changed,error,canFinish,done:canFinish&&Boolean(document.getElementById('serviceDone')?.checked)};
  }
  function setTracking(left){
    const item=Array.from(itemMap.values()).find(i=>/service tracking status/i.test(i.label||''));if(!item)return;
    const control=controls().find(c=>c.dataset.itemId===String(item.id));if(!control||control.tagName!=='SELECT')return;
    const want=left<0?/overdue/i:left<=60?/soon/i:/within/i,option=Array.from(control.options).find(o=>want.test(o.value));
    if(option&&control.value!==option.value){control.value=option.value;control.dispatchEvent(new Event('change'))}
  }
  function updateService(){
    const box=document.getElementById('serviceResult');if(!box)return;
    const entry=serviceEntry(),wrap=document.getElementById('serviceDoneWrap'),current=engineHours();
    wrap.hidden=!entry.canFinish;
    if(entry.canFinish)wrap.querySelector('span').textContent=entry.type+'-Hour service has been done now ('+fmtHours(current)+' h)';
    box.className='tech-service__result';
    if(entry.error||!entry.due){box.textContent=entry.changed&&entry.error?entry.error:'Write the next service hours and type once. The portal will count the remaining hours by itself.';box.classList.add('is-note');return}
    let due=entry.due,type=entry.type;
    if(entry.done)do{due+=250;type=typeAfter(due,type)}while(due<=current);
    const left=due-current;
    box.classList.add(left<=0?'is-red':left<=60?'is-yellow':'is-green');
    box.innerHTML=`<span>Remaining to next service</span><b>${left<0?'OVERDUE BY '+fmtHours(-left)+' h':left===0?'DUE NOW':fmtHours(left)+' h'}</b><small>Next: ${type}-Hour Service at ${fmtHours(due)} h</small>`;
    setTracking(left);
  }
  async function loadService(){serviceStatus=await authFetch('/api/checklist-reports?action=service-status&machineId='+encodeURIComponent(machineId))}
  function bindService(){
    ['nextServiceHours','nextServiceType','serviceDone','engineHours'].forEach(id=>{const el=document.getElementById(id);if(el){el.addEventListener('input',updateService);el.addEventListener('change',updateService)}});
    updateService();
  }

  function updateClock(){
    const d=new Date();
    const dateEl=document.getElementById('liveDate'),timeEl=document.getElementById('liveTime'),metaEl=document.getElementById('metaDateTime');
    if(dateEl)dateEl.textContent=d.toLocaleDateString('en-GB',{weekday:'short',day:'2-digit',month:'short',year:'numeric'});
    if(timeEl)timeEl.textContent=d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
    if(metaEl)metaEl.textContent=fmtNow();
  }

  function categoryFor(label){
    const s=norm(label).toLowerCase();
    if(/engine|coolant|fuel|air filter/.test(s))return'Engine System';
    if(/transmission|gearbox|forward|reverse|gear/.test(s))return'Transmission';
    if(/brake|steer/.test(s))return'Brakes & Steering';
    if(/hydraulic|hose|pipe|cylinder|pump/.test(s))return'Hydraulic System';
    if(/electric|battery|light|horn|alarm|beacon|indicator/.test(s))return'Electrical & Lights';
    if(/tyre|tire|wheel|seat belt|mirror|camera|fire extinguisher|safety/.test(s))return'Tyres & Safety';
    if(/boom|spreader|dashboard|fault|service hour|operation|working|parameter/.test(s))return'Working Parameters';
    return'General Check';
  }

  function statusClass(item,val){
    const safety=String(item.optionSafety?.[val]||item.safetyLevel||'NONE').toUpperCase();
    if(safety==='GREEN')return'status-normal';
    if(safety==='YELLOW')return'status-attention';
    if(safety==='RED')return'status-unsafe';
    return'status-na';
  }

  function controlFor(item){
    const id='techCheck_'+String(item.id).replace(/[^A-Za-z0-9_-]/g,'');
    itemMap.set(String(item.id),item);
    const type=String(item.inputType||'TEXT').toUpperCase();
    if(type==='DROPDOWN'||type==='YES_NO'){
      let options=Array.isArray(item.options)?item.options:[];
      if(type==='YES_NO'&&!options.length)options=['Yes','No'];
      return `<select id="${esc(id)}" class="check-status tech-template-control" data-item-id="${esc(item.id)}" ${item.isRequired?'required':''}><option value="">Select status</option>${options.map(o=>`<option value="${esc(o)}">${esc(o)}</option>`).join('')}</select>`;
    }
    if(type==='NUMBER')return `<input id="${esc(id)}" class="tech-template-control tech-check-input" data-item-id="${esc(item.id)}" type="number" ${item.isRequired?'required':''}>`;
    if(type==='DATE')return `<input id="${esc(id)}" class="tech-template-control tech-check-input" data-item-id="${esc(item.id)}" type="date" ${item.isRequired?'required':''}>`;
    if(type==='PHOTO')return `<input id="${esc(id)}" class="tech-template-control tech-check-input" data-item-id="${esc(item.id)}" type="text" placeholder="Photo reference / note" ${item.isRequired?'required':''}>`;
    return `<input id="${esc(id)}" class="tech-template-control tech-check-input" data-item-id="${esc(item.id)}" type="text" placeholder="Enter result" ${item.isRequired?'required':''}>`;
  }

  function iconFor(title){
    const icons={
      'Engine System':'<rect x="3" y="9" width="12" height="8" rx="1"/><path d="M15 12h4l2 3v2h-6"/><circle cx="7.5" cy="19" r="1.4"/><circle cx="17.5" cy="19" r="1.4"/>',
      'Transmission':'<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
      'Brakes & Steering':'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/>',
      'Hydraulic System':'<path d="M12 3c3 4 6 7.5 6 11a6 6 0 11-12 0c0-3.5 3-7 6-11z"/>',
      'Electrical & Lights':'<path d="M13 2L3 14h7l-1 8 11-14h-8l1-6z"/>',
      'Tyres & Safety':'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/>',
      'Working Parameters':'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
      'General Check':'<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M9 8h6M9 12h6M9 16h4"/>'
    };
    return icons[title]||icons['General Check'];
  }

  function renderTemplate(){
    const grid=document.querySelector('.belm-check-grid');
    if(!grid||!template)return;
    const groups=new Map();
    (template.items||[]).forEach(item=>{const cat=categoryFor(item.label);if(!groups.has(cat))groups.set(cat,[]);groups.get(cat).push(item)});
    const order=['Engine System','Transmission','Brakes & Steering','Hydraulic System','Electrical & Lights','Tyres & Safety','Working Parameters','General Check'];
    if(!groups.has('General Check'))groups.set('General Check',[]);
    const cards=order.filter(k=>groups.has(k)).map(cat=>`<div class="belm-check-card"><div class="belm-check-card__title"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${iconFor(cat)}</svg>${esc(cat)}</div>${cat==='General Check'?servicePanel():''}${groups.get(cat).map(item=>`<div class="belm-check-item"><span class="belm-check-item__label">${esc(item.label)}</span>${controlFor(item)}<button type="button" class="belm-comment-btn tech-comment-btn" data-note-for="${esc(item.id)}" title="Add issue/comment"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16v12H8l-4 4V4z"/></svg></button></div>`).join('')}</div>`).join('');
    grid.innerHTML=cards+`<div class="belm-important"><div class="belm-important__title"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 3L2 20h20L12 3z"/><path d="M12 10v4M12 17h.01"/></svg>Important</div><div class="belm-important__lead">A RED / unsafe selection will:</div><div class="belm-important__list"><div class="belm-important__item">Create a machine alert immediately</div><div class="belm-important__item">Generate / synchronize the Breakdown Case and Job Card workflow</div><div class="belm-important__item">Notify the relevant BELM / Customer team according to portal rules</div></div></div>`;
    grid.querySelectorAll('.check-status').forEach(select=>select.addEventListener('change',()=>{const item=itemMap.get(select.dataset.itemId);select.classList.remove('status-normal','status-attention','status-unsafe','status-na');const cls=statusClass(item,select.value);if(select.value)select.classList.add(cls)}));
    grid.querySelectorAll('.tech-comment-btn').forEach(btn=>btn.addEventListener('click',()=>{const control=grid.querySelector('[data-item-id="'+CSS.escape(btn.dataset.noteFor)+'"]');if(!control)return;const current=control.dataset.note||'';const next=prompt('Issue / comment for this checklist item:',current);if(next===null)return;control.dataset.note=next.trim();btn.style.color=next.trim()?'#f5c518':'';btn.title=next.trim()?next.trim():'Add issue/comment'}));
  }

  function controls(){
    return Array.from(document.querySelectorAll('.tech-template-control'));
  }
  function answers(){
    return controls().map(control=>({templateItemId:control.dataset.itemId,value:norm(control.value),note:norm(control.dataset.note||''),photoUrl:oldAnswer(control.dataset.itemId)?.photoUrl||null})).filter(a=>a.value||a.note||a.photoUrl);
  }
  function redItems(){
    const out=[];
    controls().forEach(control=>{const item=itemMap.get(control.dataset.itemId);if(!item||!control.value)return;const safety=String(item.optionSafety?.[control.value]||item.safetyLevel||'NONE').toUpperCase();if(safety==='RED')out.push(item.label)});
    return out;
  }

  // V1088: big phone photos (12–30 MB) were read whole into a data URL and
  // the phone ran out of memory, so the display photo never loaded.
  function openPhoto(file){
    const heic=/hei[cf]/i.test(file.type||'')||/\.hei[cf]$/i.test(file.name||'');
    const fail=()=>new Error(heic?'This photo is HEIC and cannot be opened here. Set the camera to JPG, or take a screenshot of the photo and upload that.':'Could not open this photo. Take the photo again or choose another one from the gallery.');
    const viaImage=()=>new Promise((resolve,reject)=>{const url=URL.createObjectURL(file),i=new Image();i.onload=()=>{setTimeout(()=>URL.revokeObjectURL(url),2000);resolve(i)};i.onerror=()=>{URL.revokeObjectURL(url);reject(fail())};i.src=url});
    return window.createImageBitmap?createImageBitmap(file,{imageOrientation:'from-image'}).catch(viaImage):viaImage();
  }
  async function compressImage(file){
    if(!file)return'';
    if(file.type&&!/^image\//.test(file.type))throw new Error('Use a JPG, PNG or WEBP photo for the display photo.');
    const img=await openPhoto(file);
    const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    let scale=Math.min(1,1280/Math.max(1,w,h)),quality=.82,out='';
    for(let n=0;n<10;n++){
      canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
      out=canvas.toDataURL('image/jpeg',quality);
      if(out.length<=600000)break;
      if(quality>.5)quality-=.1;else{scale*=.75;quality=.7}
    }
    if(img.close)img.close();
    if(!out||out.length<200||out.length>690000)throw new Error('Display photo could not be made small enough. Take the photo again closer to the display.');
    return out;
  }


  function engineHours(){
    const el=document.getElementById('engineHours');return Number(String(el?.value||'0').replace(/[^0-9.]/g,''))||0;
  }
  function setHours(v){const el=document.getElementById('engineHours');if(el)el.value=Number(v||0).toLocaleString('en-US')+' h';updateService()}

  function fillMachinePhoto(){
    authFetch('/api/machine-card-photo/'+encodeURIComponent(machineId)).then(d=>{
      if(!d?.photoData)return;
      const box=document.querySelector('.belm-machine-photo');if(!box)return;
      box.innerHTML='<img src="'+d.photoData+'" alt="Machine photo" style="width:100%;height:100%;object-fit:cover;object-position:center;display:block;background:#0b2138"><div class="belm-machine-photo__label">MACHINE PHOTO</div>';
    }).catch(()=>{});
  }

  function setupEvidence(){
    const input=document.getElementById('displayPhotoInput'),preview=document.getElementById('displayPhotoPreview'),name=document.getElementById('displayPhotoName');
    if(!input)return;
    input.addEventListener('change',async()=>{const file=input.files?.[0];if(!file)return;name.textContent='Compressing display photo...';try{displayPhotoData=await compressImage(file);preview.innerHTML='<img src="'+displayPhotoData+'" alt="Machine display evidence preview">';name.textContent=file.name+' · Ready for BELM and Customer';name.classList.add('is-selected')}catch(e){displayPhotoData='';input.value='';name.textContent=e.message;name.classList.remove('is-selected');alert(e.message)}});
  }

  async function download(url,filename,button){
    const old=button.textContent;button.disabled=true;button.textContent='PREPARING...';
    try{const blob=await authFetch(url);const href=URL.createObjectURL(blob),a=document.createElement('a');a.href=href;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),30000)}
    finally{button.disabled=false;button.textContent=old}
  }

  async function saveChecklist(forceUnsafe=false){
    const confirmBox=document.getElementById('confirmAccurate');
    if(!confirmBox?.checked)throw new Error('Confirm that the checklist is accurate before saving.');
    if(!displayPhotoData&&!editReport?.displayPhotoUrl)throw new Error('Upload the display photo showing running hours, fuel level and any fault code.');
    const missing=controls().filter(c=>c.required&&!norm(c.value));
    if(missing.length)throw new Error('Complete all required checklist fields before saving.');
    const service=serviceEntry();
    if(service.error)throw new Error(service.error);
    const reds=redItems();
    if(forceUnsafe&&!reds.length)throw new Error('No RED / unsafe checklist item is selected.');
    const payload={machineId,templateId:template.id,hourMeterReading:engineHours(),displayPhotoUrl:displayPhotoData,answers:answers()};
    if(service.changed)Object.assign(payload,{nextServiceDueHours:service.due,nextServiceTypeHours:service.type});
    if(service.done)Object.assign(payload,{isServiceDay:true,serviceType:service.type+'_HOUR',serviceDate:todayIso()});
    const result=editReport?await authFetch('/api/checklist-reports/'+encodeURIComponent(editReport.id),{method:'PUT',body:payload}):await authFetch('/api/checklist-reports',{method:'POST',body:payload});
    savedReport=result;
    await loadService().catch(()=>{});
    const plan=savedPlan(),doneBox=document.getElementById('serviceDone');
    if(doneBox)doneBox.checked=false;
    if(plan.due){document.getElementById('nextServiceHours').value=plan.due;document.getElementById('nextServiceType').value=String(plan.type)}
    updateService();
    const no=document.getElementById('checklistNoValue');if(no)no.textContent=result.checklistNo||'Saved';
    const red=String(result.overallStatus||result.overall_status||'').toUpperCase()==='RED',jobText=red?' RED condition detected'+(result.jobCardNo?' · Job Card '+result.jobCardNo:'')+'.':'';
    alert((editReport?'Checklist updated successfully.':'Checklist saved successfully.')+jobText);
    const returnTo=params.get('returnTo')||'';
    if(editReport&&/^\/(?!\/)/.test(returnTo)){location.href=returnTo;return result}
    return result;
  }

  function bindActions(){
    const save=document.getElementById('saveChecklistBtn'),unsafe=document.getElementById('reportUnsafeBtn'),pdf=document.getElementById('checklistPdfBtn'),csv=document.getElementById('checklistCsvBtn');
    if(save)save.addEventListener('click',async()=>{save.disabled=true;try{await saveChecklist(false)}catch(e){alert(e.message)}finally{save.disabled=false}});
    // V1091: REPORT UNSAFE CONDITION opens "Report It" (Machine Malfunctioning Report → Workshop Manager alert),
    // pre-filled with the RED items and the comment; the technician can edit before sending.
    if(unsafe)unsafe.addEventListener('click',async()=>{
      unsafe.disabled=true;
      try{
        if(typeof window.BelmReportIt!=='function')await new Promise((res,rej)=>{const s=document.createElement('script');s.src='/malfunction-report-button.js?v=1091-unsafe';s.onload=res;s.onerror=()=>rej(new Error('Report It could not open. Check the connection and try again.'));document.head.appendChild(s)});
        const reds=controls().filter(c=>{const it=itemMap.get(c.dataset.itemId);return it&&c.value&&String(it.optionSafety?.[c.value]||it.safetyLevel||'NONE').toUpperCase()==='RED'}).map(c=>'- '+itemMap.get(c.dataset.itemId).label+': '+norm(c.value)+(c.dataset.note?' ('+norm(c.dataset.note)+')':''));
        const comment=norm(document.getElementById('operatorComment')?.value);
        const text=(reds.length?'Unsafe condition found at daily check-up:\n'+reds.join('\n'):'Unsafe condition found at daily check-up: ')+(comment?'\n'+comment:'');
        const label=[value(machine,'fleetNumber','fleet_number'),value(machine,'label')||[value(machine,'brand'),value(machine,'model')].filter(Boolean).join(' ')].filter(Boolean).join(' – ');
        window.BelmReportIt(machineId,label||'This machine',text);
      }catch(e){alert(e.message)}finally{unsafe.disabled=false}
    });
    if(pdf)pdf.addEventListener('click',async e=>{e.preventDefault();try{if(!savedReport?.id)throw new Error('Save the checklist first, then download the final PDF.');await download('/api/checklist-reports/'+encodeURIComponent(savedReport.id)+'/pdf','BELM-'+(savedReport.checklistNo||'Checklist')+'.pdf',pdf)}catch(err){alert(err.message)}});
    if(csv&&(assist||admin)){csv.disabled=true;csv.title='Use PDF export for this checklist.';}
    if(csv&&!assist&&!admin)csv.addEventListener('click',async e=>{e.preventDefault();try{if(!savedReport?.id)throw new Error('Save the checklist first, then export the report CSV.');const q=new URLSearchParams({category:'checklists',machineId,reportId:savedReport.id});await download('/api/checklist-reports/technician-general/csv?'+q.toString(),'BELM-'+(savedReport.checklistNo||'Checklist')+'.csv',csv)}catch(err){alert(err.message)}});
  }

  async function boot(){
    updateClock();setInterval(updateClock,30000);
    document.querySelector('.belm-hero__subtitle').textContent='Technician pre-operation safety and condition inspection';
    const commentTitle=document.querySelector('.belm-bottom-grid .belm-form-panel__title');if(commentTitle)commentTitle.lastChild.textContent=admin?' Comment':' Technician Comment';
    const comment=document.getElementById('operatorComment');if(comment)comment.placeholder='Technician overall comment / abnormal condition...';

    try{
      if(admin){
        const profile=await authFetch('/api/machine-profile?id='+encodeURIComponent(machineId)),m=profile.machine||{};
        const me=JSON.parse(localStorage.getItem('belm_admin_user')||'null')||{};
        reportContext={customer:{name:m.customer},technician:{name:me.name||'BELM Admin'},machines:[{id:machineId,brand:m.brand,model:m.model,machineType:m.type,fleetNumber:m.fleet}]};
      }else reportContext=await authFetch(assist?'/api/checklist-reports?action=assistance-machines':'/api/checklist-reports/technician-general?machineId='+encodeURIComponent(machineId));
      const customer=reportContext.customer||{};
      let richer=assist||admin?null:await authFetch('/api/customers/'+encodeURIComponent(customer.id)).catch(()=>null);
      const rows=Array.isArray(richer?.machines)?richer.machines:[];
      machine=rows.find(m=>String(m.id)===machineId)||null;
      if(!machine){
        const basic=(reportContext.machines||[]).find(m=>String(m.id)===machineId);
        if(basic)machine={...basic,machineType:basic.machineType||basic.machine_type||''};
      }
      if(!machine)throw new Error('This machine is not available in your assigned Technician scope.');
      const machineType=value(machine,'machineType','machine_type');
      if(!machineType)throw new Error('Machine Type is missing. Ask Admin to update this machine registration.');
      const templates=await authFetch('/api/checklist-templates?machineType='+encodeURIComponent(machineType));
      template=(Array.isArray(templates)?templates:[]).find(t=>t.isActive!==false)||null;
      if(!template)throw new Error('No active Daily Checklist template is available for '+machineType+'.');

      const history=await authFetch('/api/checklist-reports/machine/'+encodeURIComponent(machineId)).catch(()=>[]);
      latestReport=Array.isArray(history)&&history.length?history[0]:null;
      if(editId){
        editReport=(Array.isArray(history)?history:[]).find(r=>String(r.id)===editId)||null;
        if(!editReport)throw new Error('This checklist report was not found for this machine.');
        if(!editReport.canEdit)throw new Error('Only '+(editReport.filledBy||'the Technician who saved it')+' can edit this checklist, on the same day before 00:00.');
        template=(Array.isArray(templates)?templates:[]).find(t=>String(t.id)===String(editReport.templateId))||null;
        if(!template)throw new Error('The template used for this checklist is no longer active, so it cannot be edited.');
      }
      const service=(reportContext.maintenanceSummary||[]).find(x=>String(x.machineId)===machineId)||{};

      const label=value(machine,'label')||[value(machine,'brand'),value(machine,'model')].filter(Boolean).join(' ')||machineType;
      setMeta('Checklist No.',editReport?(editReport.checklistNo||'')+' · EDIT':'NEW · AUTO ON SAVE');
      setMeta('Machine',label);
      setMeta('Fleet No.',value(machine,'fleetNumber','fleet_number')||'—');
      setMeta('Customer',customer.name||'Assigned Customer');
      setMeta('Operator',assist?reportContext.actor.name+' (assisting '+reportContext.technician.name+')':reportContext.technician?.name||'Technician','Inspector');
      const hours=value(editReport,'hourMeterReading')||value(latestReport,'hourMeterReading','hour_meter_reading')||value(service,'totalHours')||0;
      setHours(hours);
      const up=document.getElementById('hoursUp'),down=document.getElementById('hoursDown');
      if(up)up.onclick=()=>setHours(engineHours()+1);
      if(down)down.onclick=()=>setHours(Math.max(0,engineHours()-1));
      await loadService();
      renderTemplate();if(editReport)fillSavedAnswers();bindService();setupEvidence();fillMachinePhoto();bindActions();

      const title=document.querySelector('.belm-hero__title');if(title)title.textContent=editReport?'Re-edit Checklist':'Daily Machine Checklist';
      document.title='Daily Checklist — '+label+(admin?' — BELM':' — BELM Technician');
      const back=document.querySelector('[data-nav="home"]');if(back&&!admin)back.href='/concept-dashboards/02-technician/';
    }catch(e){
      const main=document.querySelector('.belm-content');
      if(main)main.innerHTML='<section class="belm-meta-card" style="max-width:760px;margin:40px auto"><h2>Daily Checklist could not open</h2><p style="color:#a9b7c6">'+esc(e.message)+'</p><a href="'+(admin?'?actor=admin':'/concept-dashboards/02-technician/daily-checklists.php')+'" class="belm-btn-lg belm-btn-lg--blue">'+(admin?'SELECT ANOTHER MACHINE':'BACK TO ASSIGNED MACHINES')+'</a></section>';
    }
  }

  const start=()=>machineId?boot():pickMachine();
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();