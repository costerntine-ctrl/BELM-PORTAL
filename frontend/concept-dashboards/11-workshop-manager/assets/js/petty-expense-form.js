// V985 - Petty Cash "Record Expense" panel: Category (Spares / Oil / Fuel / Grease ...), description,
// part number, qty and price per item. The total is deducted from the BELM Workshop Petty Cash account.
(function(){
  'use strict';
  const token=localStorage.getItem('belm_admin_token')||'';
  const root=document.getElementById('pcxForm'); if(!root||!token) return;
  const $=id=>document.getElementById(id);
  const CATS=['Spares','Oil','Fuel','Grease','Coolant','Filters','Tools','Transport','Other'];
  const money=v=>'TZS '+Number(v||0).toLocaleString('en-TZ',{maximumFractionDigits:0});
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let balance=0, machines=[], n=0;
  $('pcxDate').value=new Date().toISOString().slice(0,10);

  function itemHtml(){
    n++;
    return '<div class="pcx-item"><div class="hd"><span>ITEM</span><button type="button" class="rm" title="Remove">×</button></div>'
      +'<label>Category<select class="i-cat"><option value="">Select…</option>'+CATS.map(c=>'<option>'+c+'</option>').join('')+'</select></label>'
      +'<label>Description<input class="i-desc" maxlength="150" placeholder="e.g. Hydraulic hose, 15W-40 engine oil"></label>'
      +'<div class="g2"><label>Part No.<input class="i-pn" maxlength="60" placeholder="optional"></label><label>Size<input class="i-size" maxlength="60" placeholder="e.g. M12, 20L, 1/2&quot;"></label></div>'
      +'<div class="g3"><label>Kg<input class="i-kg" type="number" min="0" step="any" inputmode="decimal" placeholder="optional"></label><label>Qty<input class="i-qty" type="number" min="0" step="any" value="1" inputmode="decimal"></label><label>Price (TZS)<input class="i-price" type="number" min="0" step="any" inputmode="decimal" placeholder="each"></label></div>'
      +'<label>For machine<select class="i-mach"><option value="">Same as above / general</option></select></label>'
      +'<label>Used for / problem solved<input class="i-purpose" maxlength="200" placeholder="e.g. Fix hydraulic leak on boom cylinder"></label>'
      +'<div class="lt">Line total: <span class="i-tot">TZS 0</span></div></div>';
  }
  function machineOptions(){const c=$('pcxCustomer').value;return '<option value="">Same as above / general</option>'+machines.filter(m=>!c||m.customerId===c).map(m=>'<option value="'+esc(m.id)+'">'+esc(m.label+(m.fleetNumber?' · '+m.fleetNumber:''))+'</option>').join('');}
  function refreshItemMachines(){rows().forEach(r=>{const s=r.querySelector('.i-mach'),cur=s.value;s.innerHTML=machineOptions();s.value=[...s.options].some(o=>o.value===cur)?cur:'';});}
  function addItem(){const d=document.createElement('div');d.innerHTML=itemHtml();$('pcxItems').appendChild(d.firstChild);refreshItemMachines();recalc();}
  function rows(){return [...$('pcxItems').querySelectorAll('.pcx-item')];}
  function read(r){return{category:r.querySelector('.i-cat').value,description:r.querySelector('.i-desc').value.trim(),partNumber:r.querySelector('.i-pn').value.trim(),size:r.querySelector('.i-size').value.trim(),kg:r.querySelector('.i-kg').value,machineId:r.querySelector('.i-mach').value||$('pcxMachine').value,purpose:r.querySelector('.i-purpose').value.trim(),qty:Number(r.querySelector('.i-qty').value||0),unitPrice:Number(r.querySelector('.i-price').value||0)};}
  function recalc(){
    let total=0;
    rows().forEach(r=>{const x=read(r),t=x.qty*x.unitPrice;total+=t;r.querySelector('.i-tot').textContent=money(t);});
    $('pcxTotal').textContent=money(total);$('pcxNow').textContent=money(balance);
    const after=balance-total;const a=$('pcxAfter');a.textContent=money(after);a.classList.toggle('neg',after<0);
    return total;
  }
  function say(t,ok){const m=$('pcxMsg');m.textContent=t||'';m.classList.toggle('ok',!!ok);}
  function fillMachines(){
    const c=$('pcxCustomer').value;const sel=$('pcxMachine');const cur=sel.value;
    sel.innerHTML='<option value="">General / no machine</option>'+machines.filter(m=>!c||m.customerId===c).map(m=>'<option value="'+esc(m.id)+'">'+esc(m.label+(m.fleetNumber?' · '+m.fleetNumber:''))+'</option>').join('');
    sel.value=cur&&[...sel.options].some(o=>o.value===cur)?cur:'';refreshItemMachines();
  }
  window.addEventListener('belm-petty-data',e=>{
    const d=e.detail||{};balance=Number(d.balance||0);machines=d.machines||[];
    const cs=$('pcxCustomer'),cur=cs.value;
    cs.innerHTML='<option value="">BELM / General</option>'+(d.customers||[]).map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+'</option>').join('');
    cs.value=cur;fillMachines();recalc();
  });
  $('pcxCustomer').addEventListener('change',fillMachines);
  $('pcxAdd').addEventListener('click',addItem);
  $('pcxItems').addEventListener('input',recalc);
  $('pcxItems').addEventListener('click',e=>{const b=e.target.closest('.rm');if(!b)return;if(rows().length>1)b.closest('.pcx-item').remove();recalc();});
  function fileData(f){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result));r.onerror=()=>rej(new Error('Could not read the receipt.'));r.readAsDataURL(f);});}
  $('pcxSave').addEventListener('click',async function(){
    say('');const btn=this;
    const items=rows().map(read);
    for(let i=0;i<items.length;i++){const x=items[i];
      if(!x.category) return say('Item '+(i+1)+': choose a category.');
      if(!x.description) return say('Item '+(i+1)+': write the description.');
      if(!x.purpose) return say('Item '+(i+1)+': write which machine it is for or which problem it solves.');
      if(!(x.qty>0)) return say('Item '+(i+1)+': quantity must be more than zero.');
      if(!(x.unitPrice>=0)||!x.unitPrice) return say('Item '+(i+1)+': enter the price.');}
    const total=recalc(); if(total<=0) return say('Total must be more than zero.');
    if(total>balance+0.005) return say('Not enough Petty Cash. Balance is '+money(balance)+'.');
    const confirmation=window.belmConfirmEdit?await window.belmConfirmEdit({title:'Save Petty Cash expense?',message:'Enter Edit PIN to confirm this transaction.'}):null;
    if(!confirmation) return;
    btn.disabled=true;
    try{
      const f=$('pcxReceipt').files[0];
      const payload={type:'EXPENSE',transactionDate:$('pcxDate').value,customerId:$('pcxCustomer').value,machineId:$('pcxMachine').value,reference:$('pcxRef').value.trim(),description:$('pcxNote').value.trim(),items,editPin:confirmation.editPin,receiptPhoto:f?await fileData(f):'',receiptName:f?f.name:''};
      const r=await fetch('/api/workshop-service-maintenance?section=petty-cash',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(payload)});
      const t=await r.text();let d={};try{d=t?JSON.parse(t):{}}catch(_){}
      if(!r.ok) throw new Error(d.error||('Request failed ('+r.status+').'));
      say('Saved · '+(d.reference||'')+' · '+money(total)+' deducted.',true);
      $('pcxItems').innerHTML='';addItem();$('pcxNote').value='';$('pcxRef').value='';$('pcxReceipt').value='';
      if(window.belmPettyReload) await window.belmPettyReload();
    }catch(err){say(err.message);} finally{btn.disabled=false;}
  });
  addItem();
})();
