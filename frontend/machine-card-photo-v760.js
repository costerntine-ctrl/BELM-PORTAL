(function(){
  'use strict';
  if(window.__belmMachineCardPhoto760)return;
  window.__belmMachineCardPhoto760=true;

  const path=location.pathname;
  const tokenKeys=path.startsWith('/customers-manager/')
    ? ['belm_admin_token','belm_tech_token','belm_customer_token']
    : path.startsWith('/concept-dashboards/02-technician')||path.startsWith('/tech')
      ? ['belm_tech_token','belm_customer_token','belm_admin_token']
      : ['belm_customer_token','belm_tech_token','belm_admin_token'];
  const active=localStorage.getItem('belm_active_account_type')||'';
  const preferred={admin:'belm_admin_token',technician:'belm_tech_token',customer:'belm_customer_token',operator:'belm_operator_token'}[active];
  if(preferred)tokenKeys.unshift(preferred);
  const token=tokenKeys.map(k=>localStorage.getItem(k)||'').find(Boolean)||'';
  if(!token)return;

  const css=`
    .belm-machine-photo-box{position:relative;width:100%;height:118px;margin:10px 0 12px;border:1px solid rgba(72,126,178,.38);border-radius:12px;overflow:hidden;background:linear-gradient(145deg,#0b2138,#102f4d);display:grid;place-items:center}
    .belm-machine-photo-box img{width:100%;height:100%;object-fit:contain;display:block;background:#edf2f7}
    .belm-machine-photo-placeholder{padding:12px;text-align:center;color:#9fb7ce;font:800 11px/1.3 Inter,Arial,sans-serif;letter-spacing:.03em}
    .belm-shared-visual-v827{position:relative}.belm-machine-photo-actions{position:absolute;right:7px;bottom:7px;display:flex;gap:6px;z-index:2}
    .belm-machine-photo-actions button{border:1px solid rgba(255,255,255,.36);border-radius:8px;background:rgba(3,18,33,.88);color:#fff;padding:6px 9px;font:800 12px Inter,Arial,sans-serif;min-height:38px;cursor:pointer;backdrop-filter:blur(5px)}
    .belm-machine-photo-actions button{display:inline-flex;align-items:center;gap:6px}.belm-machine-photo-actions button:hover{background:#0c67a3}.belm-machine-photo-actions button:disabled{opacity:.55;cursor:wait}
    .belm-machine-photo-box.is-loading:after{content:'Loading photo…';position:absolute;inset:0;display:grid;place-items:center;background:rgba(5,20,35,.72);color:#fff;font:800 10px Inter,Arial,sans-serif}
    .belm-machine-photo-box.is-saving:after{content:'Saving photo…';position:absolute;inset:0;display:grid;place-items:center;background:rgba(5,20,35,.78);color:#fff;font:800 10px Inter,Arial,sans-serif}
    .belm-machine-summary-visual.belm-has-machine-photo{padding:0!important;overflow:hidden!important;min-height:160px!important}.belm-machine-summary-visual.belm-has-machine-photo>span{display:none!important}.belm-machine-summary-visual .belm-machine-summary-photo{width:100%;height:100%;min-height:160px;object-fit:contain;display:block;background:#edf2f7}
    @media(max-width:600px){.belm-machine-photo-box{height:104px}.belm-machine-photo-actions button{min-height:34px;padding:6px 8px}.belm-machine-summary-visual .belm-machine-summary-photo{min-height:125px}}

    /* V1092: machine photos fill their frame */
    .belm-machine-photo-box{height:auto!important;aspect-ratio:16/10;max-height:260px}
    html body .belm-machine-photo-box img,html body .belm-machine-summary-visual img.belm-machine-summary-photo,html body .belm-machine-photo img{object-fit:cover!important;object-position:center!important;background:#0b2138!important}
    .belm-pos-wrap{position:fixed;inset:0;z-index:100000;width:100%;height:100%;max-width:none;max-height:none;margin:0;border:0;background:rgba(3,10,24,.82);display:flex;box-sizing:border-box;align-items:center;justify-content:center;padding:14px;font-family:Inter,Arial,sans-serif}
    .belm-pos-wrap::backdrop{background:transparent}.belm-pos-card{width:min(560px,100%);background:#0d1b33;color:#fff;border:1px solid #ffffff22;border-top:3px solid #FFE400;border-radius:14px;padding:16px;display:grid;gap:12px;box-shadow:0 20px 60px rgba(0,0,0,.5)}
    .belm-pos-head{display:grid;gap:2px}.belm-pos-head b{font-size:16px}.belm-pos-head span{font-size:12px;color:#9fb7ce}
    .belm-pos-frame{position:relative;width:100%;aspect-ratio:16/10;overflow:hidden;border-radius:10px;background:#0b2138;touch-action:none;cursor:grab;outline:2px solid #154BAE}
    .belm-pos-frame:active{cursor:grabbing}.belm-pos-frame img{position:absolute;left:0;top:0;max-width:none!important;user-select:none;-webkit-user-drag:none;pointer-events:none}
    .belm-pos-grid{position:absolute;inset:0;pointer-events:none;background:linear-gradient(#ffffff26,#ffffff26) 33.33% 0/1px 100% no-repeat,linear-gradient(#ffffff26,#ffffff26) 66.66% 0/1px 100% no-repeat,linear-gradient(#ffffff26,#ffffff26) 0 33.33%/100% 1px no-repeat,linear-gradient(#ffffff26,#ffffff26) 0 66.66%/100% 1px no-repeat}
    .belm-pos-zoom{display:flex;align-items:center;gap:10px;font-size:13px;color:#c9d8f2}.belm-pos-zoom input{flex:1;accent-color:#FFE400}
    .belm-pos-btns{display:grid;grid-template-columns:1fr 1fr 1.3fr;gap:8px}.belm-pos-btns button{min-height:44px;border-radius:8px;border:1px solid #ffffff30;background:#ffffff10;color:#fff;font:700 14px Inter,Arial,sans-serif;cursor:pointer}
    .belm-pos-btns [data-ok]{background:#0F8F2E;border-color:#0F8F2E}
  `;
  const style=document.createElement('style');style.id='belm-machine-photo-style-v760';style.textContent=css;document.head.appendChild(style);

  function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
  function machineId(card){
    const direct=card.getAttribute('data-machine-id')||card.getAttribute('data-belm-machine-id')||card.querySelector('[data-machine-id]')?.getAttribute('data-machine-id')||card.querySelector('[data-belm-machine-id]')?.getAttribute('data-belm-machine-id')||card.querySelector('[data-operational-status]')?.getAttribute('data-operational-status')||card.querySelector('[data-service-due-badge]')?.getAttribute('data-service-due-badge');
    if(direct)return direct;
    const links=[...card.querySelectorAll('a[href],button[data-machine-reports]')];
    for(const el of links){
      if(el.dataset.machineReports)return el.dataset.machineReports;
      try{const u=new URL(el.getAttribute('href')||'',location.origin);const id=u.searchParams.get('machine')||u.searchParams.get('machineId');if(id)return id}catch(_){}
    }
    return '';
  }
  async function request(id,opt={}){
    const scope=sessionStorage.getItem('belm_tech_customer_scope')||'';
    const r=await fetch('/api/machine-card-photo/'+encodeURIComponent(id),{...opt,cache:'no-store',headers:{Authorization:'Bearer '+token,...(scope?{'X-BELM-Customer-Scope':scope}:{}),...(opt.body?{'Content-Type':'application/json'}:{}),...(opt.headers||{})}});
    const t=await r.text();let d={};try{d=t?JSON.parse(t):{}}catch(_){}
    if(!r.ok)throw new Error(d.error||`Machine photo request failed (${r.status}).`);return d;
  }
  function fileToSmallJpeg(file){
    return new Promise((resolve,reject)=>{
      if(!file||!String(file.type||'').startsWith('image/')){reject(new Error('Select an image file.'));return}
      const reader=new FileReader();
      reader.onerror=()=>reject(new Error('Could not read the image.'));
      reader.onload=()=>{
        const img=new Image();
        img.onerror=()=>reject(new Error('Could not open the image.'));
        img.onload=()=>{
          const max=640,scale=Math.min(1,max/Math.max(img.naturalWidth||1,img.naturalHeight||1));
          const w=Math.max(1,Math.round((img.naturalWidth||1)*scale)),h=Math.max(1,Math.round((img.naturalHeight||1)*scale));
          const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
          const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,w,h);
          resolve(canvas.toDataURL('image/jpeg',.72));
        };
        img.src=String(reader.result||'');
      };
      reader.readAsDataURL(file);
    });
  }

  // V1092: Position the machine photo before upload. The photo is placed in a
  // 16:10 frame (same shape as the machine cards); drag to move, slider to zoom.
  // The saved photo is exactly that frame, so it fills the card with no empty bands.
  function openPositioner(file){
    return new Promise((resolve,reject)=>{
      if(!file){reject(new Error('Select a photo.'));return}
      if(file.type&&!String(file.type).startsWith('image/')){reject(new Error('Select a JPG, PNG or WEBP photo.'));return}
      const url=URL.createObjectURL(file);const img=new Image();
      img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error(/hei[cf]/i.test(file.type||file.name||'')?'This photo is HEIC and cannot be opened here. Set the camera to JPG and try again.':'Could not open this photo.'))};
      img.onload=()=>{
        const W=img.naturalWidth,H=img.naturalHeight,R=16/10;
        const wrap=document.createElement('dialog');wrap.className='belm-pos-wrap';
        wrap.innerHTML='<div class="belm-pos-card"><div class="belm-pos-head"><b>Position machine photo</b><span>Drag to move &middot; use the slider to zoom</span></div><div class="belm-pos-frame"><img alt="Machine photo"><i class="belm-pos-grid"></i></div><label class="belm-pos-zoom"><span>Zoom</span><input type="range" min="1" max="4" step="0.01" value="1"></label><div class="belm-pos-btns"><button type="button" data-fit>Fit whole photo</button><button type="button" data-cancel>Cancel</button><button type="button" data-ok>Use photo</button></div></div>';
        document.body.appendChild(wrap);
        // V1093: a real modal dialog sits on top of an open Edit Machine dialog (a plain div was blocked behind it).
        try{wrap.showModal()}catch(_){wrap.setAttribute('open','')}
        wrap.addEventListener('cancel',e=>{e.preventDefault();wrap.querySelector('[data-cancel]').click()});
        const frame=wrap.querySelector('.belm-pos-frame'),pic=frame.querySelector('img'),zoom=wrap.querySelector('input[type=range]');pic.src=url;
        let fw=0,fh=0,base=1,z=1,x=0,y=0,fit=false;
        const measure=()=>{fw=frame.clientWidth;fh=frame.clientHeight;base=Math.max(fw/W,fh/H)};
        const clamp=()=>{const s=base*z,iw=W*s,ih=H*s;if(fit){x=(fw-iw)/2;y=(fh-ih)/2;return}x=Math.min(0,Math.max(fw-iw,x));y=Math.min(0,Math.max(fh-ih,y))};
        const draw=()=>{clamp();const s=base*z;pic.style.width=W*s+'px';pic.style.height=H*s+'px';pic.style.transform='translate('+x+'px,'+y+'px)'};
        measure();x=(fw-W*base)/2;y=(fh-H*base)/2;draw();
        zoom.oninput=()=>{fit=false;const cx=fw/2,cy=fh/2,old=base*z;z=Number(zoom.value);const s=base*z;x=cx-(cx-x)*s/old;y=cy-(cy-y)*s/old;draw()};
        wrap.querySelector('[data-fit]').onclick=()=>{fit=true;z=Math.min(fw/W,fh/H)/base;zoom.value=1;draw()};
        let drag=null;
        frame.addEventListener('pointerdown',e=>{if(fit)return;drag={px:e.clientX,py:e.clientY,x,y};frame.setPointerCapture(e.pointerId)});
        frame.addEventListener('pointermove',e=>{if(!drag)return;x=drag.x+e.clientX-drag.px;y=drag.y+e.clientY-drag.py;draw()});
        const end=()=>{drag=null};frame.addEventListener('pointerup',end);frame.addEventListener('pointercancel',end);
        const onResize=()=>{const rx=fw?x/fw:0,ry=fh?y/fh:0;measure();x=rx*fw;y=ry*fh;draw()};window.addEventListener('resize',onResize);
        const close=()=>{window.removeEventListener('resize',onResize);try{wrap.close()}catch(_){}wrap.remove();URL.revokeObjectURL(url)};
        wrap.querySelector('[data-cancel]').onclick=()=>{close();reject(Object.assign(new Error('Photo not changed.'),{cancelled:true}))};
        wrap.querySelector('[data-ok]').onclick=()=>{
          const OW=1120,OH=Math.round(OW/R),k=OW/fw,c=document.createElement('canvas');c.width=OW;c.height=OH;
          const ctx=c.getContext('2d');ctx.fillStyle='#0b2138';ctx.fillRect(0,0,OW,OH);
          const s=base*z;ctx.imageSmoothingQuality='high';ctx.drawImage(img,x*k,y*k,W*s*k,H*s*k);
          let q=.82,out=c.toDataURL('image/jpeg',q);while(out.length>850000&&q>.4){q-=.1;out=c.toDataURL('image/jpeg',q)}
          close();resolve(out);
        };
      };
      img.src=url;
    });
  }
  window.BELMPhotoPositioner={open:openPositioner};
  // V1094: a card can hold more than one summary picture (HOD summary + the shared card copy),
  // and the HOD summary may be built after the photo arrives. Fill every one, now and later.
  function updateSummaryVisual(card,photo){
    card.__belmMachinePhoto=photo||'';
    card.querySelectorAll('.belm-machine-summary-visual').forEach(visual=>{
      const old=visual.querySelector(':scope>.belm-machine-summary-photo');
      if(old&&photo&&old.getAttribute('src')===photo)return;
      old?.remove();
      visual.classList.toggle('belm-has-machine-photo',!!photo);
      if(photo){const img=document.createElement('img');img.className='belm-machine-summary-photo';img.alt='Machine photo';img.src=photo;visual.prepend(img)}
    });
  }
  function refillSummaryVisuals(){
    document.querySelectorAll('[data-belm-machine-photo-ready="1"]').forEach(card=>{
      const photo=card.__belmMachinePhoto;if(!photo)return;
      if([...card.querySelectorAll('.belm-machine-summary-visual')].some(v=>!v.querySelector(':scope>.belm-machine-summary-photo')))updateSummaryVisual(card,photo);
    });
  }
  const photoState=new WeakMap(),actionState=new WeakMap();
  function renderActions(card,box,id,data){
    if(actionState.get(box)===data)return;
    actionState.set(box,data);
    box.querySelector(':scope > .belm-machine-photo-actions')?.remove();
    box.classList.remove('is-saving');
    // V1037: the photo is set when the machine is registered; once saved there is no Change/Remove button on the card.
    if(data.canUpload&&!data.photoData){
      const actions=document.createElement('div');actions.className='belm-machine-photo-actions';
      const upload=document.createElement('button');upload.type='button';{const t=data.photoData?'Change Photo':'Upload Photo';upload.innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg><span class="belm-pa-label">'+t+'</span>';upload.title=t;upload.setAttribute('aria-label',t);}
      const input=document.createElement('input');input.type='file';input.accept='image/*';input.hidden=true;
      upload.onclick=event=>{event.preventDefault();event.stopPropagation();input.click();};
      actions.addEventListener('click',event=>event.stopPropagation());
      input.onchange=async()=>{
        const file=input.files?.[0];if(!file)return;
        try{box.classList.add('is-saving');upload.disabled=true;let photoData;try{photoData=await openPositioner(file)}catch(pe){input.value='';box.classList.remove('is-saving');upload.disabled=false;if(!pe.cancelled)alert(pe.message);return}const saved=await request(id,{method:'PUT',body:JSON.stringify({photoData})});renderBox(card,id,saved)}catch(e){box.classList.remove('is-saving');upload.disabled=false;alert(e.message||'Could not save machine photo.')}
      };
      actions.append(upload,input);
      if(data.photoData){const remove=document.createElement('button');remove.type='button';remove.innerHTML='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg><span class="belm-pa-label">Remove</span>';remove.title='Remove photo';remove.setAttribute('aria-label','Remove photo');remove.onclick=async event=>{event.preventDefault();event.stopPropagation();if(!confirm('Remove this machine photo?'))return;try{box.classList.add('is-saving');const d=await request(id,{method:'DELETE'});renderBox(card,id,d)}catch(e){box.classList.remove('is-saving');alert(e.message||'Could not remove machine photo.')}};actions.appendChild(remove)}
      box.appendChild(actions);
    }
  }
  window.BELMMachinePhotos={save:async(id,file)=>request(id,{method:'PUT',body:JSON.stringify({photoData:typeof file==='string'?file:await fileToSmallJpeg(file)})}),position:openPositioner,get:card=>photoState.get(card),mount:(card,host)=>{const data=photoState.get(card);if(data)renderActions(card,host,machineId(card),data)}};
  if(!window.BelmMachineTypes&&!document.querySelector('script[data-belm-type-catalog]')){const c=document.createElement('script');c.src='/machine-types/catalog.js?v=1';c.dataset.belmTypeCatalog='1';c.onload=()=>window.dispatchEvent(new CustomEvent('belm:machine-photo-changed'));document.head.appendChild(c)}
  function typePlaceholder(card){
    const name=card.dataset.machineType||card.querySelector('[data-machine-type]')?.getAttribute('data-machine-type')||'';
    if(name&&window.BelmMachineTypes)return `<div class="belm-machine-photo-placeholder belm-machine-type-picture"><img src="${esc(window.BelmMachineTypes.imageFor(name))}" alt="${esc(name)}" style="max-height:150px;max-width:100%;object-fit:contain;border-radius:10px;background:#e8eef5"><br><small>${esc(name)} · reference picture — upload the actual photo</small></div>`;
    return '<div class="belm-machine-photo-placeholder">MACHINE PHOTO<br><small>Upload actual photo</small></div>';
  }
  function renderBox(card,id,data){
    photoState.set(card,data);
    window.dispatchEvent(new CustomEvent('belm:machine-photo-changed',{detail:{machineId:id}}));
    if(card.dataset.summaryPhotoOnly==='1'){
      card.querySelectorAll('.belm-machine-photo-box').forEach(box=>box.remove());
      updateSummaryVisual(card,data.photoData||'');
      return;
    }
    let box=card.querySelector('.belm-machine-photo-box');
    if(!box){
      box=document.createElement('div');box.className='belm-machine-photo-box';box.dataset.machinePhotoFor=id;
      const top=card.querySelector('.machine-card-top');
      if(top)top.insertAdjacentElement('afterend',box);
      else{
        const first=card.firstElementChild;
        if(first&&first.classList.contains('belm-machine-summary'))first.querySelector('.belm-machine-summary-head')?.insertAdjacentElement('afterend',box);
        else card.insertBefore(box,card.firstChild);
      }
    }
    box.classList.remove('is-loading','is-saving');
    box.innerHTML=data.photoData?`<img src="${esc(data.photoData)}" alt="Machine photo">`:typePlaceholder(card);
    updateSummaryVisual(card,data.photoData||'');
    renderActions(card,box,id,data);
  }

  async function enhance(card){
    if(card.dataset.belmMachinePhotoReady==='1')return;
    const id=machineId(card);if(!id)return;
    card.dataset.belmMachinePhotoReady='1';card.dataset.machineId=id;
    try{
      if(card.dataset.summaryPhotoOnly!=='1'){
        let temp=card.querySelector('.belm-machine-photo-box');if(!temp){temp=document.createElement('div');temp.className='belm-machine-photo-box is-loading';const top=card.querySelector('.machine-card-top');top?top.insertAdjacentElement('afterend',temp):card.insertBefore(temp,card.firstChild)}
      }
      const data=await request(id);renderBox(card,id,data);
    }catch(_){card.dataset.belmMachinePhotoReady='error'}
  }
  function scan(){
    const selectors=['.fleet-machine-card','.machine-card','.assigned-machine-card','.belm-customer-machine-card','.belm-technician-machine-card'];
    document.querySelectorAll(selectors.join(',')).forEach(enhance);
  }
  scan();
  let refillTimer=0;const observer=new MutationObserver(()=>{scan();clearTimeout(refillTimer);refillTimer=setTimeout(refillSummaryVisuals,60)});observer.observe(document.body,{childList:true,subtree:true});
  setTimeout(scan,400);setTimeout(scan,1400);
})();
