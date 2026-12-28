(function(){
  'use strict';
  if(window.__belmNavigationContext763)return;
  window.__belmNavigationContext763=true;

  // V936: no automatic login on a fresh launch. A tab keeps its session while it
  // lives (sessionStorage) or while any other BELM tab pinged in the last 2 minutes.
  // Closing the app/browser and opening it later asks for the password again.
  (function sessionGuard(){
    try{
      const SEEN='belm_last_seen',now=Date.now(),last=Number(localStorage.getItem(SEEN)||0);
      const tokenKeys=['belm_admin_token','belm_tech_token','belm_customer_token','belm_operator_token'];
      const hasToken=tokenKeys.some(k=>localStorage.getItem(k));
      const tabAlive=sessionStorage.getItem('belm_tab_alive')==='1';
      const path=location.pathname.replace(/\/+$/,'')||'/';
      const publicPage=['/','/login','/customer-app.html','/forgot-password','/index.html'].includes(path)||path.startsWith('/forgot-password');
      if(hasToken&&!tabAlive&&!(last&&now-last<120000)){
        tokenKeys.concat(['belm_tech_user','belm_admin_user','belm_active_account_type']).forEach(k=>localStorage.removeItem(k));
        if(!publicPage){location.replace('/login?session=ended');return;}
      }
      sessionStorage.setItem('belm_tab_alive','1');
      const beat=()=>{try{localStorage.setItem(SEEN,String(Date.now()))}catch(_){}};
      beat();setInterval(beat,15000);
      document.addEventListener('visibilitychange',beat);
      window.addEventListener('pagehide',beat);
    }catch(_){}
  })();


  if(!window.__belmBackButton&&!document.querySelector('script[src^="/back-button.js"]')){const backScript=document.createElement('script');backScript.src='/back-button.js?v=1103';document.head.appendChild(backScript);}
  if(!document.querySelector('script[src^="/role-theme-selector-v809.js"]')){
    const themeScript=document.createElement('script');
    themeScript.src='/role-theme-selector-v809.js?v=55-sidebar-report-fix';
    document.head.appendChild(themeScript);
  }
  if(!document.querySelector('script[src^="/customer-company-role-brand-v810.js"]')){
    const customerBrandScript=document.createElement('script');
    customerBrandScript.src='/customer-company-role-brand-v810.js?v=1082-company-wm';
    document.head.appendChild(customerBrandScript);
  }

  function sessionToken(){
    const active=String(localStorage.getItem('belm_active_account_type')||'').toLowerCase();
    const activeKey={customer:'belm_customer_token',technician:'belm_tech_token',admin:'belm_admin_token',operator:'belm_operator_token'}[active]||'';
    const keys=[activeKey,'belm_admin_token','belm_tech_token','belm_customer_token','belm_operator_token'].filter((v,i,a)=>v&&a.indexOf(v)===i);
    for(const key of keys){
      const value=localStorage.getItem(key)||'';
      if(!value)continue;
      try{let raw=value.split('.')[1]||'';raw=raw.replace(/-/g,'+').replace(/_/g,'/');raw+='='.repeat((4-raw.length%4)%4);const payload=JSON.parse(atob(raw));if(payload.exp&&payload.exp*1000<=Date.now())continue;}catch(_){}
      return value;
    }
    return '';
  }
  // V838: every Logout control ends the whole session. The sign-in page now
  // reopens a still-valid session automatically, so a Logout link that only
  // navigated to /login (without clearing tokens) must clear them here.
  document.addEventListener('click',function(event){
    const el=event.target&&event.target.closest&&event.target.closest('#logout,#logoutButton,.btn-logout,[data-customer-logout],[data-logout],a[href="/logout.php"]');
    if(!el)return;
    ['belm_customer_token','belm_tech_token','belm_tech_user','belm_admin_token','belm_admin_user','belm_operator_token','belm_active_account_type','belm_preview_token'].forEach(function(k){try{localStorage.removeItem(k)}catch(_){}});
    if(el.tagName==='A'){event.preventDefault();location.replace('/login?signed_out=1')}
  },true);

  const token=sessionToken();
  if(!token)return;

  function decode(value){
    try{let raw=value.split('.')[1]||'';raw=raw.replace(/-/g,'+').replace(/_/g,'/');raw+='='.repeat((4-raw.length%4)%4);return JSON.parse(decodeURIComponent(Array.from(atob(raw)).map(c=>'%'+c.charCodeAt(0).toString(16).padStart(2,'0')).join('')))}catch(_){return {}}
  }
  const session=decode(token);
  const cleanPath=(location.pathname.replace(/\/+$/,'')||'/');
  const query=new URLSearchParams(location.search);

  const customerAliases={owner:'customer_admin',admin:'customer_admin',customer_admin:'customer_admin',workshop_manager:'workshop_manager',technician:'technician',operator:'operator',procurement:'procurement',store_keeper:'store_keeper',accounts:'accounts',finance:'accounts',accountant:'accounts'};
  const staffAliases={'Super Admin':'super_admin','Workshop Manager':'workshop_manager','Engineer':'workshop_manager','Technician':'technician','Operator':'operator','Machine Operator':'operator','Procurement':'procurement','Store Keeper':'store_keeper','Registration & Sales':'registration_sales','Finance / Accounts':'finance_accounts','Bank Controller':'bank_controller','System Coordinator':'system_coordinator'};

  function roleKey(){
    if(session.type==='customer')return customerAliases[String(session.customerRole||(session.actorType==='owner'?'owner':'')).toLowerCase()]||'customer_admin';
    if(session.type==='operator')return 'operator';
    return Object.entries(staffAliases).find(([name])=>name.toLowerCase()===String(session.roleName||'').trim().toLowerCase())?.[1]||'unknown';
  }
  function roleHome(){
    const r=roleKey();
    if(session.type==='customer'||session.type==='operator'||(session.isCustomerManaged&&session.assignedCustomerId)){
      return ({customer_admin:'/customer-admin-dashboard/',workshop_manager:'/customer-workshop-manager/',technician:'/customer-technician-dashboard/',operator:'/customer-operator-dashboard/',procurement:'/customer-procurement-dashboard/',store_keeper:'/customer-store-dashboard/',accounts:'/customer-finance/'})[r]||'/portal-cwm/';
    }
    return ({operator:'/concept-dashboards/07-operator/',super_admin:'/concept-dashboards/01-admin-home/',workshop_manager:'/concept-dashboards/11-workshop-manager/',technician:'/concept-dashboards/02-technician/',procurement:'/concept-dashboards/03-procurement/',store_keeper:'/concept-dashboards/06-storekeeper/',registration_sales:'/concept-dashboards/04-customer-registration/',finance_accounts:'/concept-dashboards/09-finance-accounts/',bank_controller:'/bank-controller/',system_coordinator:'/settings-manager/'})[r]||'/portal-v2/';
  }

  const moduleParents={settings:'/settings-manager/',registration:'/concept-dashboards/04-customer-registration/',finance:'/concept-dashboards/09-finance-accounts/',workshop:'/concept-dashboards/11-workshop-manager/',inventory:'/concept-dashboards/06-storekeeper/',procurement:'/concept-dashboards/03-procurement/',bank:'/bank-controller/',reports:'/role-reports/','customer-overview':'/customers-manager/','roles-users':'/roles-manager/'};
  const prefixes=[
    ['/general-report/report','/general-report/'],['/general-report/record','/general-report/'],
    ['/tech-checked-report','/tech'],['/tech-record-detail','/tech'],['/tech-report','/tech'],['/technician-job-cards','/tech'],['/technician-tasks','/tech'],
    ['/customer-procurement-workspace','/customer-procurement-dashboard/'],['/customer-procurement-home','/customer-procurement-dashboard/'],
    ['/customer-finance-workspace','/customer-finance/'],['/customer-sales-documents','/customer-finance/'],['/customer-petty-cash','/customer-finance/'],
    ['/customer-store-audit','/customer-store-dashboard/'],['/customer-tools-register','/customer-store-dashboard/'],['/customer-store','/customer-store-dashboard/'],
    ['/customer-checkup','/portal/dashboard?view=machines'],['/customer-fuel-usage','/customer-operator-dashboard/'],['/customer-job-card','/customer-workshop/?actor=customer'],
    ['/workshop-analysis','/concept-dashboards/11-workshop-manager/'],['/workshop-communication','/concept-dashboards/11-workshop-manager/'],['/workshop-requests','/concept-dashboards/11-workshop-manager/'],
    ['/billing-manager','/concept-dashboards/09-finance-accounts/'],['/suppliers-manager','/belm-procurement/'],['/spare-parts-manager','/concept-dashboards/06-storekeeper/'],
    ['/checklist-manager','/settings-manager/'],['/recycle-bin','/settings-manager/'],['/coordinator/','/settings-manager/'],
    ['/role-communications',null],['/role-reports',null],['/general-report','/role-reports/']
  ];
  const roots=new Set(['/','/login','/portal-cwm','/customer-admin-dashboard','/customer-operator-dashboard','/customer-technician-dashboard','/customer-workshop-manager','/customer-procurement-dashboard','/customer-store-dashboard','/customer-finance','/customer-workshop','/belm-workshop','/belm-procurement','/bank-controller','/settings-manager','/customers-manager','/roles-manager','/reports-manager','/concept-dashboards/01-admin-home','/concept-dashboards/02-technician','/concept-dashboards/03-procurement','/concept-dashboards/04-customer-registration','/concept-dashboards/05-inspection-repair','/concept-dashboards/06-storekeeper','/concept-dashboards/07-operator','/concept-dashboards/08-daily-checklist','/concept-dashboards/09-finance-accounts','/concept-dashboards/10-system-settings','/concept-dashboards/11-workshop-manager','/tech']);

  function safeLocal(url){try{if(!url)return '';const u=new URL(url,location.origin);return u.origin===location.origin&&u.pathname!==location.pathname&&!/(?:^|\/)(?:login|logout(?:\.php|\.html)?|customer-app\.html|forgot-password)(?:\/|$)/i.test(u.pathname)?u.pathname+u.search+u.hash:''}catch(_){return ''}}
  const requestedBack=safeLocal(query.get('returnTo')||query.get('back')||'');
  function destination(){
    if(requestedBack)return requestedBack;
    if(cleanPath==='/tech-checked-report'||cleanPath.startsWith('/tech-checked-report/')||cleanPath==='/tech-record-detail'||cleanPath.startsWith('/tech-record-detail/')||cleanPath==='/tech-report'||cleanPath.startsWith('/tech-report/')){
      if(String(query.get('source')||'').toLowerCase()==='coordinator')return '/coordinator/general-report/checklist-report/';
      if(session.type==='customer'||session.type==='operator')return roleHome();
      return '/tech';
    }
    const mod=String(query.get('module')||'').toLowerCase();
    if(mod&&moduleParents[mod]&&cleanPath.replace(/\/+$/,'')!==moduleParents[mod].replace(/\/+$/,''))return moduleParents[mod];
    for(const [prefix,parent] of prefixes){if(cleanPath===prefix||cleanPath.startsWith(prefix+'/'))return parent||roleHome();}
    try{const ref=document.referrer?new URL(document.referrer):null;if(ref&&safeLocal(ref.href))return safeLocal(ref.href)}catch(_){}
    return roleHome();
  }
  function labelFor(target){
    if(target.includes('role-reports'))return '← My Reports';
    if(target.includes('settings-manager'))return '← System Settings';
    if(target.includes('customer-procurement-dashboard'))return '← Procurement';
    if(target.includes('customer-store-dashboard'))return '← Store';
    if(target.includes('customer-finance'))return '← Finance';
    if(target.includes('customer-workshop'))return '← Workshop';
    if(target.includes('belm-workshop'))return '← Workshop';
    if(target==='/tech'||target.startsWith('/tech?'))return '← Technician Dashboard';
    return '← Back';
  }
  const target=destination();

  function installMobileSidebarPull(){
    return; // V817: mobile sidebar is now handled globally by /mobile-sidebar-v817.js
    const shell=document.getElementById('belmShell');
    const sidebar=shell&&shell.querySelector('.belm-sidebar');
    if(!shell||!sidebar)return;
    if(document.getElementById('belmMobileSidebarPullV773'))return;

    if(!document.getElementById('belmMobileSidebarPullV773Style')){
      const style=document.createElement('style');
      style.id='belmMobileSidebarPullV773Style';
      style.textContent='.belm-mobile-sidebar-pull-v773,.belm-mobile-sidebar-scrim-v773{display:none}@media(max-width:900px){#sidebarToggle{display:none!important}.belm-sidebar{width:min(264px,86vw)!important;max-width:86vw!important}.belm-mobile-sidebar-pull-v773{position:fixed;left:0;top:50%;transform:translateY(-50%);z-index:99996;width:46px;height:62px;border:1px solid rgba(4,16,31,.35);border-left:0;border-radius:0 15px 15px 0;background:#f5c518;color:#04101f;display:flex;align-items:center;justify-content:center;font:900 24px/1 Arial,sans-serif;box-shadow:0 10px 28px rgba(0,0,0,.34);transition:left .2s ease,background .2s ease,color .2s ease;touch-action:manipulation;-webkit-tap-highlight-color:transparent}.belm-mobile-sidebar-pull-v773:active{transform:translateY(-50%) scale(.96)}.belm-mobile-sidebar-pull-v773.is-open{left:min(264px,86vw);background:#0d2742;color:#fff;border-color:#49657d}.belm-mobile-sidebar-scrim-v773{position:fixed;inset:0;z-index:39;background:rgba(1,9,18,.55);backdrop-filter:blur(2px);display:block}.belm-mobile-sidebar-scrim-v773[hidden]{display:none!important}body.belm-mobile-sidebar-open-v773{overflow:hidden}}';
      document.head.appendChild(style);
    }

    const scrim=document.createElement('div');
    scrim.id='belmMobileSidebarScrimV773';
    scrim.className='belm-mobile-sidebar-scrim-v773';
    scrim.hidden=true;
    document.body.appendChild(scrim);

    const button=document.createElement('button');
    button.id='belmMobileSidebarPullV773';
    button.className='belm-mobile-sidebar-pull-v773';
    button.type='button';
    button.setAttribute('aria-label','Open sidebar menu');
    button.setAttribute('aria-controls','belmShell');
    button.setAttribute('aria-expanded','false');
    button.textContent='☰';
    document.body.appendChild(button);

    function setOpen(open){
      shell.classList.toggle('is-sidebar-open',open);
      button.classList.toggle('is-open',open);
      button.setAttribute('aria-expanded',String(open));
      button.setAttribute('aria-label',open?'Close sidebar menu':'Open sidebar menu');
      button.textContent=open?'‹':'☰';
      scrim.hidden=!open;
      document.body.classList.toggle('belm-mobile-sidebar-open-v773',open);
    }

    button.addEventListener('click',()=>setOpen(!shell.classList.contains('is-sidebar-open')));
    scrim.addEventListener('click',()=>setOpen(false));
    sidebar.addEventListener('click',e=>{if(e.target.closest('a[href]')&&window.innerWidth<=900)setOpen(false)});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&shell.classList.contains('is-sidebar-open'))setOpen(false)});
    window.addEventListener('resize',()=>{if(window.innerWidth>900&&shell.classList.contains('is-sidebar-open'))setOpen(false)});
  }

  function go(e){if(e){e.preventDefault();e.stopImmediatePropagation();}location.assign(target)}
  function install(){
    if(document.querySelector('[data-belm-page-back]'))return;
    if(!document.body)return;
    // A role/dashboard root keeps its own designed Home/Role back control.
    // Only an explicit returnTo/back context may override a root page.
    if(roots.has(cleanPath)&&!requestedBack)return;
    const header=document.querySelector('header,.topbar,.management-topbar,.topheader,.head,.belm-topbar');
    const candidates=header?Array.from(header.querySelectorAll('a[href],button')):[];
    let existing=candidates.find(el=>{
      const text=String(el.textContent||'').replace(/\s+/g,' ').trim().toLowerCase();
      const cls=String(el.className||'').toLowerCase();
      return text.startsWith('←')||text==='back'||text.startsWith('back to ')||cls.includes('back-button')||cls.split(/\s+/).includes('back');
    });
    if(existing){
      existing.dataset.belmContextBack='1';
      existing.setAttribute('title','Return to the correct parent dashboard');
      if(existing.tagName==='A')existing.setAttribute('href',target);
      existing.textContent=labelFor(target);
      existing.addEventListener('click',go,true);
      return;
    }
    if(document.getElementById('belmContextBackV763'))return;
    const a=document.createElement('a');a.id='belmContextBackV763';a.href=target;a.textContent=labelFor(target);a.className='belm-context-back-v763';a.addEventListener('click',go,true);document.body.appendChild(a);
    if(!document.getElementById('belmContextBackV763Style')){const s=document.createElement('style');s.id='belmContextBackV763Style';s.textContent='.belm-context-back-v763{position:fixed;left:16px;bottom:16px;top:auto;z-index:99997;display:inline-flex;align-items:center;min-height:38px;padding:8px 12px;border:1px solid #49657d;border-radius:10px;background:#0d2742;color:#fff;text-decoration:none;font:800 12px Arial,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.18)}.belm-context-back-v763:hover{background:#123859}@media(max-width:600px){.belm-context-back-v763{left:10px;bottom:10px;top:auto;min-height:36px;padding:7px 11px;font-size:12px}}body{padding-bottom:max(env(safe-area-inset-bottom),0px)}';document.head.appendChild(s)}
  }
  function boot(){installMobileSidebarPull();install()}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
  setTimeout(()=>{installMobileSidebarPull();install()},250);
  // Refresh the live account role after Role Manager changes the database.
  if(session.type==='staff'){
    fetch('/api/auth.php?action=refresh',{method:'POST',headers:{Authorization:'Bearer '+token,Accept:'application/json'}})
      .then(response=>response.ok?response.json():null)
      .then(data=>{
        if(!data?.token)return;
        const fresh=decode(data.token);
        const currentRole=String(session.roleName||'').trim().toLowerCase();
        const freshRole=String(fresh.roleName||'').trim().toLowerCase();
        if(!freshRole||freshRole===currentRole)return;
        const key=String(localStorage.getItem('belm_active_account_type')||'').toLowerCase()==='admin'?'belm_admin_token':'belm_tech_token';
        localStorage.setItem(key,data.token);
        localStorage.setItem(key.replace('_token','_user'),JSON.stringify({id:fresh.id,name:fresh.name,email:fresh.email,role:fresh.roleName,roleName:fresh.roleName,roleNames:fresh.roleNames||[],allowedPages:fresh.allowedPages||[]}));
        const oldRoots=['/concept-dashboards/02-technician','/tech'];
        if(oldRoots.includes(cleanPath))location.replace(({operator:'/concept-dashboards/07-operator/',technician:'/concept-dashboards/02-technician/'}[staffAliases[fresh.roleName]||'']||roleHome()));
      }).catch(()=>{});
  }
})();
