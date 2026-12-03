(function(){'use strict';
const active=String(localStorage.getItem('belm_active_account_type')||'').toLowerCase();
const keys=[{customer:'belm_customer_token',technician:'belm_tech_token',admin:'belm_admin_token'}[active],'belm_tech_token','belm_admin_token'].filter(Boolean);
const token=keys.map(k=>localStorage.getItem(k)||'').find(Boolean)||'';
if(!token){location.replace('/login');return;}
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let days=90,tech=new URLSearchParams(location.search).get('technicianId')||'';
const cls=s=>s===null||s===undefined?'':s>=80?'good':s>=60?'mid':'bad';
const val=(v,u='')=>v===null||v===undefined?'—':v+u;
function meter(p){return`<div class="meter"><i style="width:${Math.max(0,Math.min(100,p||0))}%"></i></div>`}
function row(l,v){return`<div class="row"><span>${l}</span><b>${v}</b></div>`}
function fmt(d){if(!d)return'—';const x=new Date(d);return isNaN(x)?String(d):x.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'})}
async function load(){
  try{
    const r=await fetch('/api/technician-analysis?days='+days+(tech?'&technicianId='+encodeURIComponent(tech):''),{headers:{Authorization:'Bearer '+token},cache:'no-store'});
    const d=await r.json().catch(()=>({}));
    if(r.status===401){location.replace('/login');return}
    if(!r.ok)throw Error(d.error||'Could not load analysis.');
    draw(d);
  }catch(e){$('out').innerHTML='<div class="card">'+esc(e.message)+'</div>'}
}
function draw(d){
  const t=d.timeliness,q=d.quality,w=d.workload;
  const sel=$('tech');
  if(d.isManager){sel.hidden=false;sel.innerHTML=d.technicians.map(x=>`<option value="${esc(x.id)}" ${x.id===d.technicianId?'selected':''}>${esc(x.name||x.id)}</option>`).join('');if(!d.technicians.some(x=>x.id===d.technicianId))sel.insertAdjacentHTML('afterbegin',`<option value="${esc(d.technicianId)}" selected>Me</option>`);$('who').textContent='Technician Performance'}
  const maxA=Math.max(1,...d.trend.map(x=>x.assigned));
  $('out').innerHTML=`<div class="score">
  <div class="card"><div class="lbl">Overall score</div><div class="big ${cls(d.overall)}">${val(d.overall,'%')}</div><p class="note">Average of timeliness and quality.</p></div>
  <div class="card"><div class="lbl">Timeliness</div><div class="big ${cls(t.score)}">${val(t.score,'%')}</div>${meter(t.score)}<p class="note">${t.withDue?'70% on-time completion, 30% overdue jobs still open.':'No due dates set on completed jobs — score is based on overdue open jobs only.'}</p></div>
  <div class="card"><div class="lbl">Quality</div><div class="big ${cls(q.score)}">${val(q.score,'%')}</div>${meter(q.score)}<p class="note">Documentation, testing recorded and no repeat issues.</p></div></div>
  <div class="grid"><div class="card"><div class="lbl">Timeliness details</div>
  ${row('Completed on or before due date',val(t.onTimeRate,'%')+' ('+t.onTime+' of '+t.withDue+')')}
  ${row('Completed late',t.late+(t.avgDaysLate!==null?' · avg '+t.avgDaysLate+' days late':''))}
  ${row('Open jobs past due date','<span class="'+(t.overdueOpen?'bad':'good')+'">'+t.overdueOpen+'</span>')}
  ${row('Average response (assigned → received/started)',val(t.avgResponseHours,' h'))}
  ${row('Average repair time (start → complete)',val(t.avgRepairHours,' h'))}</div>
  <div class="card"><div class="lbl">Quality details</div>
  ${row('Diagnosis and work done recorded',val(q.documentedRate,'%'))}
  ${row('Test result recorded',val(q.testedRate,'%'))}
  ${row('Repeat issues (same fault returned)',q.repeatIssues+(q.repeatRate!==null?' · '+q.repeatRate+'%':''))}
  <div class="lbl" style="margin-top:14px">Workload</div>
  ${row('Assigned',w.assigned)}${row('Completed',w.completed)}${row('Still open',w.open)}</div></div>
  <div class="card" style="margin-bottom:14px"><div class="lbl">Monthly jobs (light = assigned, dark = completed)</div><div class="trend">${d.trend.length?d.trend.map(x=>`<div><div class="bars"><i class="a" title="Assigned ${x.assigned}" style="height:${x.assigned/maxA*100}px"></i><i class="c" title="Completed ${x.completed}" style="height:${x.completed/maxA*100}px"></i></div>${esc(x.month.slice(2))}<br>${x.completed}/${x.assigned}</div>`).join(''):'No job cards in this period.'}</div></div>
  <div class="card"><div class="lbl">Recent job cards</div><div style="overflow:auto"><table><thead><tr><th>Job card</th><th>Title</th><th>Status</th><th>Due</th><th>Completed</th><th>Timing</th></tr></thead><tbody>${d.recent.length?d.recent.map(x=>`<tr><td>${esc(x.jobCardNo)}</td><td>${esc(x.title)}${x.repeat?' <span class="pill late">repeat</span>':''}</td><td>${esc(String(x.status).replaceAll('_',' '))}</td><td>${fmt(x.dueDate)}</td><td>${fmt(x.completedAt)}</td><td>${x.dueDate?`<span class="pill ${x.late?'late':'ok'}">${x.late?'Late':'On time'}</span>`:'—'}</td></tr>`).join(''):'<tr><td colspan="6">No job cards.</td></tr>'}</tbody></table></div></div>`;
}
$('bar').onclick=e=>{const b=e.target.closest('button[data-d]');if(!b)return;days=+b.dataset.d;document.querySelectorAll('#bar button').forEach(x=>x.classList.toggle('on',x===b));load()};
$('tech').onchange=e=>{tech=e.target.value;load()};$('refresh').onclick=load;load();
})();
