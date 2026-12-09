(function(){'use strict';if(window.__belmMaintenanceAlerts)return;window.__belmMaintenanceAlerts=true;
let root, timer, generation=0, account='', seen=new Set(), rows=[], first=true, viewer={};
const session=()=>window.BELMSession?.current();
const make=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
function read(){try{return new Set(JSON.parse(localStorage.getItem('belm-alert-views:'+account)||'[]'))}catch(e){return new Set()}}
function save(){try{localStorage.setItem('belm-alert-views:'+account,JSON.stringify([...seen]))}catch(e){}}
let filter='all';
const SEV={critical:['Critical','🛑'],warning:['Warning','⚠️']};
function setSummary(count,critical,err){const sm=root?.querySelector('summary');if(!sm)return;sm.replaceChildren();sm.append(make('span','🔔'));sm.append(make('span',err||'Alerts'));if(!err){const b=make('b',String(count));b.className='belm-alert-badge'+(count?(critical?' crit':' has'):'');sm.append(b)}}
const AGE=m=>m==null?'':(m<60?m+' min':m<1440?Math.floor(m/60)+' h':Math.floor(m/1440)+' d');
function render(){if(!root)return;const unread=rows.filter(r=>!seen.has(r.id));const critUnread=unread.some(r=>r.priority==='critical');const todo=rows.filter(r=>r.unassigned),late=rows.filter(r=>r.overdue);setSummary(unread.length||todo.length,critUnread||late.length>0);
 const counts={all:rows.length,critical:rows.filter(r=>r.priority==='critical').length,warning:rows.filter(r=>r.priority==='warning').length,unassigned:todo.length,overdue:late.length,unread:unread.length};
 const nt=root.querySelector('.belm-alert-note');if(nt&&viewer.readOnly)nt.textContent='Information only. Alerts come from operator reports, checklists and services. The Workshop Manager / Admin assigns the work; you can see the work status here.';
 const sub=root.querySelector('.belm-alert-sub');if(sub)sub.textContent=rows.length?(rows.length+' active · '+(viewer.readOnly?'':todo.length+' unassigned · '+late.length+' overdue · ')+unread.length+' unread'):'All clear';
 const bar=root.querySelector('.belm-alert-filters');bar.replaceChildren();for(const [k,l] of [['all','All'],['critical','Critical'],['warning','Warning'],...(viewer.readOnly?[]:[['unassigned','Unassigned'],['overdue','Overdue']]),['unread','Unread']]){const c=make('button',l+' ('+counts[k]+')');c.type='button';c.className='chip'+(filter===k?' on':'');c.onclick=()=>{filter=k;render()};bar.append(c)}
 const markAll=root.querySelector('[data-mark-all]');if(markAll)markAll.disabled=!unread.length;
 const list=root.querySelector('.belm-alert-list');list.replaceChildren();
 let shown=rows.filter(r=>filter==='all'||(filter==='unread'?!seen.has(r.id):filter==='unassigned'?r.unassigned:filter==='overdue'?r.overdue:r.priority===filter));
 shown=[...shown].sort((a,b)=>(Number(!!b.overdue)-Number(!!a.overdue))||(Number(b.priority==='critical')-Number(a.priority==='critical'))||(Number(!!b.unassigned)-Number(!!a.unassigned))||((b.ageMinutes||0)-(a.ageMinutes||0))||(Number(!seen.has(b.id))-Number(!seen.has(a.id))));
 if(!shown.length){const e=make('div');e.className='belm-alert-empty';e.append(make('span','✅'),make('p',rows.length?'No alerts in this filter.':'No active alerts.'));list.append(e)}
 for(const r of shown){const isNew=!seen.has(r.id);const item=make('article');item.dataset.priority=r.priority||'info';if(isNew)item.dataset.new='1';
  const head=make('div');head.className='a-head';const sev=SEV[r.priority]||['Info','ℹ️'];const chip=make('span',sev[1]+' '+sev[0]);chip.className='sev';head.append(chip);if(r.overdue){const o=make('span','⏰ OVERDUE');o.className='new';o.style.background='#c0392b';head.append(o)}if(isNew){const d=make('span','NEW');d.className='new';head.append(d)}if(r.ageMinutes!=null){const ag=make('small','⏱ '+AGE(r.ageMinutes));ag.style.marginLeft='auto';ag.title=r.createdAt||'';head.append(ag)}item.append(head);
  item.append(make('strong',r.title||'Alert'));
  const meta=make('p');meta.className='a-machine';const cust=make('span',r.customer||'');cust.className='cust';const mach=make('b',r.machine||'');meta.append(mach,cust);item.append(meta);
  if(r.detail){const d=make('p',r.detail);d.className='a-detail';item.append(d)}
  if(r.stageText){const sg=make('p','Work status: '+r.stageText+(r.jobCardNo?' · '+r.jobCardNo:''));sg.className='a-detail';sg.style.fontWeight='700';sg.style.color=r.unassigned?'#d97706':'#16a34a';item.append(sg)}
  const foot=make('div');foot.className='a-foot';if(r.state){const st=make('small',String(r.state).replaceAll('_',' '));st.className='state';foot.append(st)}
  const acts=make('div');acts.className='acts';
  if(r.url){try{const u=new URL(r.url,location.origin);if(u.origin===location.origin){const a=make('a','Open workspace →');a.className='primary';a.href=u.pathname+u.search;a.onclick=()=>{seen.add(r.id);save()};acts.append(a)}}catch(e){}}
  for(const x of (r.actions||[])){try{const u=new URL(x.url,location.origin);if(u.origin!==location.origin)continue;const a=make('a',x.label);a.className=x.kind==='job'?'primary':'ghost';a.href=u.pathname+u.search+u.hash;a.onclick=()=>{seen.add(r.id);save()};acts.append(a)}catch(e){}}
  const btn=make('button',isNew?'Mark viewed':'Viewed ✓');btn.type='button';btn.disabled=!isNew;btn.className='ghost';btn.onclick=()=>{seen.add(r.id);save();render()};acts.append(btn);
  foot.append(acts);item.append(foot);list.append(item)}}
function mount(){root=make('details');root.id='belmMaintenanceAlerts';const summary=make('summary','🔔 Alerts');const panel=make('section');
 const head=make('div');head.className='belm-alert-head';const t=make('div');t.append(make('h2','Maintenance alerts'),make('p','Loading…'));t.lastChild.className='belm-alert-sub';head.append(t);
 const tools=make('div');tools.className='belm-alert-tools';
 const all=make('button','✓ Mark all viewed');all.type='button';all.dataset.markAll='1';all.setAttribute('data-mark-all','');all.onclick=()=>{rows.forEach(r=>seen.add(r.id));save();render()};
 const enable=make('button','🔔 Notify');enable.type='button';enable.title='Enable device notifications';enable.onclick=async()=>{if(!('Notification'in window)){enable.textContent='Not supported';return}try{const p=await Notification.requestPermission();enable.textContent=p==='granted'?'🔔 On':'🔔 '+p}catch(e){enable.textContent='Unavailable'}};
 tools.append(all,enable);head.append(tools);
 const note=make('p','Viewing an alert does not resolve it. An alert closes by itself when the work is done (Job Card closed or a clean checklist). Critical alerts with no technician after 2 h, and warnings after 24 h, are marked OVERDUE.');note.className='belm-alert-note';
 const bar=make('div');bar.className='belm-alert-filters';
 const list=make('div');list.className='belm-alert-list';
 panel.append(head,note,bar,list);root.append(summary,panel);document.body.append(root)}
async function refresh(){const s=session();if(!s){root?.remove();root=null;account='';generation++;return}const p=s.payload;const key=[p.type,p.id,p.actorId||''].join(':');if(account!==key){account=key;generation++;seen=read();rows=[];first=true;root?.remove();root=null}const g=generation;try{const res=await fetch('/api/maintenance-alerts',{cache:'no-store',headers:{Authorization:'Bearer '+s.token}});if(g!==generation||session()?.token!==s.token)return;if(res.status===403||res.status===401){root?.remove();root=null;return}if(!res.ok)throw Error('Unavailable');const data=await res.json();const previous=new Set(rows.map(r=>r.id));rows=Array.isArray(data.alerts)?data.alerts:[];viewer=data.viewer||{};if(!root)mount();render();if(!first&&'Notification'in window&&Notification.permission==='granted'){const fresh=rows.filter(r=>!previous.has(r.id)&&!seen.has(r.id));if(fresh.length){const reg=await navigator.serviceWorker?.getRegistration();if(reg&&g===generation)await reg.showNotification('BELM maintenance alert',{body:fresh.length+' new alert(s). Open the portal to review.',tag:'belm-maintenance',data:{url:location.pathname+location.search}})}}first=false}catch(e){if(root&&g===generation)setSummary(0,false,'Alerts — offline')}}
function start(){refresh();timer=setInterval(()=>{if(!document.hidden)refresh()},45000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});window.addEventListener('storage',()=>{refresh()});window.addEventListener('pageshow',refresh)}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();})();
