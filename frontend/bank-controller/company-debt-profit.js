/* Company Debt & Company Profit, shown after the Input/Output VAT ledger. Read-only; uses existing APIs. */
(function(){
  'use strict';
  var token=localStorage.getItem('belm_admin_token')||'';
  if(!token)return;
  var money=new Intl.NumberFormat('en-TZ',{style:'currency',currency:'TZS',maximumFractionDigits:2});
  var $=function(id){return document.getElementById(id);};
  var h={Authorization:'Bearer '+token};
  var get=function(u){return fetch(u,{cache:'no-store',headers:h}).then(function(r){return r.ok?r.json():null;}).catch(function(){return null;});};
  function lines(el,rows){el.innerHTML=rows.map(function(r){var c=r[2]?' class="tot"':'';return '<dt'+c+'>'+r[0]+'</dt><dd'+c+'>'+money.format(r[1])+'</dd>';}).join('');}
  async function sync(){
    var res=await Promise.all([get('/api/bank-vat-summary'),get('/api/belm-vat-ledger')]);
    var s=res[0]||{},l=res[1];
    if(!res[0]&&!l){$('dpSynced').textContent='Could not sync';return;}
    // Debt: VAT owed to TRA (estimate from ledger). Never negative: a credit means nothing is owed.
    if(l){
      var out=0,inp=0,inc=0,dec=0,tra=0;
      (l.months||[]).forEach(function(m){out+=+m.outputVat||0;inp+=+m.inputVat||0;inc+=+m.adjustmentIncrease||0;dec+=+m.adjustmentDecrease||0;tra+=+m.traPayments||0;});
      var bal=+l.estimatedCumulativeBalance||0, debt=Math.max(0,bal);
      $('dpDebtValue').textContent=money.format(debt);
      $('dpDebt').className='dp-card dp-debt '+(debt>0?'owing':'clear');
      lines($('dpDebtLines'),[['Output VAT (invoices)',out],['− Input VAT',inp],['+ Adjustments (increase)',inc],['− Adjustments (decrease)',dec],['− TRA payments',tra],[bal<0?'VAT credit (nothing owed)':'Estimated VAT owed',bal,true]]);
    }else{$('dpDebtValue').textContent='—';}
    if(res[0]){
      var sales=+s.salesExVat||0,cogs=+s.costOfGoodsSold||0,exp=+s.companyExpenses||0;
      var profit=(typeof s.provisionalOperatingResult==='number')?s.provisionalOperatingResult:(sales-cogs-exp);
      $('dpProfitValue').textContent=money.format(profit);
      $('dpProfit').className='dp-card dp-profit '+(profit>=0?'gain':'lossy');
      lines($('dpProfitLines'),[['Sales (excl. VAT)',sales],['− Cost of goods sold',cogs],['− Company expenses',exp],[profit>=0?'Company profit':'Company loss',profit,true]]);
      if(s.profitMeaning)$('dpProfitNote').textContent=s.profitMeaning;
    }
    $('dpSynced').textContent='Synced '+new Date().toLocaleTimeString();
  }
  window.addEventListener('load',function(){setTimeout(sync,400);setInterval(sync,60000);});
  document.addEventListener('click',function(e){if(e.target.closest('#refreshButton,#vatRefreshButton,#vatSaveButton'))setTimeout(sync,900);});
})();
