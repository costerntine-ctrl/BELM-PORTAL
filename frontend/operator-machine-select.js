/* Operator machine selector: a customer may own several machines but has one Operator login.
   Stores the chosen machine, sends it as X-Operator-Machine on operator API calls,
   and renders a selector in the dashboard hero. */
(function(){
  'use strict';
  var KEY='belm_operator_selected_machine';
  var tok=function(){try{return localStorage.getItem('belm_operator_token')||'';}catch(_){return '';}};
  var get=function(){try{return localStorage.getItem(KEY)||'';}catch(_){return '';}};
  var set=function(v){try{v?localStorage.setItem(KEY,v):localStorage.removeItem(KEY);}catch(_){}};
  if(!tok())return;
  if(!window.__belmOpFetch){
    window.__belmOpFetch=true;
    var of=window.fetch.bind(window);
    window.fetch=function(input,init){
      try{
        var url=typeof input==='string'?input:(input&&input.url)||'';
        var id=get();
        if(id&&/^(https?:\/\/[^/]+)?\/api\/(operator|machine-live-status|machine-profile)/.test(url)){
          init=Object.assign({},init||{});
          var h=new Headers(init.headers||(typeof input!=='string'&&input.headers)||{});
          if(!h.has('X-Operator-Machine'))h.set('X-Operator-Machine',id);
          init.headers=h;
        }
      }catch(_){}
      return of(input,init);
    };
  }
  var esc=function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c];});};
  function statusDot(s){s=String(s||'').toUpperCase();return s==='RED'?'🔴':s==='YELLOW'?'🟡':s==='GREEN'?'🟢':'⚪';}
  async function init(){
    var host=document.querySelector('.belm-hero__body');
    if(!host||document.getElementById('opMachinePicker'))return;
    var data;
    try{
      var r=await fetch('/api/operator?action=machines',{cache:'no-store',headers:{Authorization:'Bearer '+tok()}});
      if(!r.ok)return; data=await r.json();
    }catch(_){return;}
    var list=data.machines||[];
    if(list.length<2)return; // single machine: nothing to choose
    var cur=get();
    if(!list.some(function(m){return m.id===cur;})){cur=data.defaultMachineId||list[0].id;set(cur);}
    var box=document.createElement('div');
    box.id='opMachinePicker';
    box.style.cssText='margin-top:12px;display:flex;flex-wrap:wrap;gap:8px;align-items:center';
    box.innerHTML='<label for="opMachineSel" style="font-weight:700;font-size:13px;color:#fff">Chagua Mashine / Select Machine</label>'+
      '<select id="opMachineSel" style="min-height:42px;min-width:240px;max-width:100%;padding:8px 12px;border-radius:10px;border:2px solid #ffe500;background:#003577;color:#fff;font-weight:700;font-size:14px">'+
      list.map(function(m){var t=statusDot(m.lastStatus)+' '+esc(m.label)+(m.fleetNumber?' · '+esc(m.fleetNumber):'')+(m.serialNumber?' · SN '+esc(m.serialNumber):'');
        return '<option value="'+esc(m.id)+'"'+(m.id===cur?' selected':'')+'>'+t+'</option>';}).join('')+'</select>'+
      '<span style="font-size:12px;color:#cfe0ff">'+list.length+' mashine</span>';
    host.appendChild(box);
    document.getElementById('opMachineSel').addEventListener('change',function(e){set(e.target.value);location.reload();});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
  setTimeout(init,1500); // hero may be rendered by the dashboard after load
})();
