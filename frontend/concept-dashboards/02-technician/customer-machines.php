<?php
header('Cache-Control: no-store, no-cache, must-revalidate');
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Assigned Customer Machines — BELM Technician</title>
  <link rel="stylesheet" href="assets/css/belm-technician-dashboard.css">
  <link rel="stylesheet" href="assets/css/belm-technician-assigned-scope.css?v=8">
  <link rel="stylesheet" href="assets/css/belm-technician-customer-card.css?v=938">
  <style>
    @keyframes belmJobCardAlertBlink{
      0%,100%{background:rgba(255,255,255,.07);box-shadow:0 0 0 rgba(255,193,7,0);filter:brightness(1)}
      50%{background:linear-gradient(135deg,#f6c51e,#ff9f1a);color:#14243a;box-shadow:0 0 0 2px rgba(255,255,255,.18),0 0 24px rgba(246,197,30,.85);filter:brightness(1.15)}
    }
    .belm-nav__item.job-card-alert-blink{animation:belmJobCardAlertBlink 1s ease-in-out infinite;border:1px solid rgba(246,197,30,.85)}
    .belm-nav__item.job-card-alert-blink span{font-weight:950}
    .technician-customer-card{width:min(860px,100%)!important;min-height:0!important;margin:18px auto 24px!important;display:block!important;align-items:stretch!important}
    .technician-customer-summary-v824{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(300px,.8fr);grid-template-areas:"head feed" "actions actions" "note note";align-items:stretch}
    .technician-customer-card.machine-mode{width:min(1180px,100%)!important}
    .technician-customer-card.machine-mode .technician-customer-summary-v824{display:none!important}
    .technician-customer-card.machine-mode .customer-machine-view-v824{display:block!important}
    .technician-customer-head{grid-area:head!important;padding:26px 26px 18px!important}
    .technician-customer-title h2{font-size:clamp(30px,4vw,42px)!important;margin-bottom:18px!important}
    .technician-customer-contact{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:10px!important}
    .technician-customer-contact div{display:block!important;padding:10px 11px!important;border:1px solid #173c5e!important;border-radius:10px!important;background:#07192b!important}
    .technician-customer-contact span{display:block!important;margin-bottom:4px!important}
    .technician-customer-contact b{display:block!important;white-space:normal!important;overflow-wrap:anywhere!important}
    .technician-customer-controls{align-items:flex-start!important;flex-direction:row!important;flex-wrap:wrap!important;margin-top:18px!important}
    .technician-customer-feed{grid-area:feed!important;flex:0 0 auto!important;min-height:0!important;margin:24px 24px 18px 0!important;padding:14px!important}
    .technician-customer-feed-head{margin-bottom:10px!important}
    .technician-customer-feed-head strong{font-size:15px!important}
    .technician-customer-feed-head a{min-width:96px!important;padding:8px 10px!important}
    .technician-customer-feed-body{display:block!important;min-height:0!important;overflow:hidden!important}
    .technician-customer-feed-row{min-height:92px!important;max-height:112px!important;overflow:hidden;padding:11px 12px!important}
    .technician-customer-feed-row p{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;margin:5px 0!important;line-height:1.32!important}
    .technician-customer-feed-row small{display:block;margin-top:4px}
    .technician-customer-actions-v823{grid-area:actions;display:grid;grid-template-columns:minmax(180px,1fr) minmax(180px,.55fr);gap:10px;padding:0 24px 18px}
    .technician-customer-actions-v823 button{min-height:50px;border-radius:11px;font:950 11px Inter,Arial,sans-serif;cursor:pointer}
    .technician-customer-view-machines{border:1px solid #17a869;background:linear-gradient(135deg,#0ca65f,#087844);color:#fff;box-shadow:0 9px 22px rgba(5,141,79,.23)}
    .technician-customer-change{border:1px solid #315c80;background:#0a2945;color:#dcebfa}
    .technician-customer-note{grid-area:note!important;margin:0 24px 15px!important}
    .customer-machine-view-v824{display:none;padding:22px 22px 24px}
    .customer-machine-view-v824[hidden]{display:none!important}
    .customer-machine-view-v824.is-open{display:block!important;animation:belmMachinePanelIn .2s ease-out}
    .customer-machine-view-v824 .machine-board-head{margin:0 0 14px}
    .customer-machine-view-v824 .assigned-machine-grid{margin:0}
    .machine-board[hidden]{display:none!important}
    .machine-board.is-open{animation:belmMachinePanelIn .2s ease-out}
    @keyframes belmMachinePanelIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
    .customer-code-gate{width:min(620px,100%);margin:34px auto;padding:26px;border:1px solid rgba(61,148,211,.48);border-radius:18px;background:linear-gradient(180deg,#0c2239,#071626);box-shadow:0 22px 60px rgba(0,0,0,.25)}
    .customer-code-gate small{color:#58d99c;font:950 10px Inter,Arial,sans-serif;letter-spacing:.1em}.customer-code-gate h2{margin:8px 0;color:#fff;font-size:25px}.customer-code-gate p{color:#9ab0c5;line-height:1.55}.customer-code-form{display:grid;grid-template-columns:1fr auto;gap:10px;margin-top:18px}.customer-code-form input{min-width:0;padding:14px 15px;border:1px solid #37698f;border-radius:10px;background:#06111f;color:#fff;font:900 17px Inter,Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;outline:none}.customer-code-form input:focus{border-color:#55b7f2;box-shadow:0 0 0 3px rgba(61,157,221,.15)}.customer-code-form button{border:0;border-radius:10px;background:#0e8b55;color:#fff;padding:0 20px;font:950 11px Inter,Arial,sans-serif;cursor:pointer}.customer-code-error{min-height:18px;margin:10px 0 0!important;color:#ff8f8f!important;font-weight:800}.customer-code-security{margin-top:16px;padding:11px 12px;border-left:3px solid #f4c542;background:rgba(244,197,66,.08);color:#c9d6e2!important;font-size:11px}
    .machine-board{margin:10px auto 0;width:min(1120px,100%)}
    .machine-board-head{display:flex;align-items:end;justify-content:space-between;gap:16px;margin-bottom:14px;padding:14px 16px;border:1px solid rgba(82,157,217,.35);border-radius:14px;background:#071d34}
    .machine-board-head small{display:block;color:#58d99c;font-size:9px;font-weight:950;letter-spacing:.08em}.machine-board-head h2{margin:4px 0 2px;color:#fff;font-size:22px}.machine-board-head p{margin:0;color:#8faac3;font-size:11px}.machine-board-back{border:1px solid #2b87ca;border-radius:9px;background:#0b4d80;color:#fff;padding:10px 13px;font-weight:900;cursor:pointer}
    .assigned-machine-grid{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:14px!important}.assigned-machine-card{margin:0!important;min-width:0!important}.customer-machine-view-v824 .assigned-machine-card .belm-machine-photo-box{height:220px!important;margin:12px 0 15px!important;border-radius:14px!important;background:#eef2f6!important;border-color:#294b69!important}.customer-machine-view-v824 .assigned-machine-card .belm-machine-photo-box img{width:100%!important;height:100%!important;object-fit:contain!important;object-position:center!important;background:#eef2f6!important}.customer-machine-view-v824 .assigned-machine-card .belm-machine-photo-placeholder{color:#6f8499!important;font-size:12px!important}.customer-machine-view-v824 .assigned-machine-card .belm-machine-photo-actions{display:none!important}.machine-actions{grid-template-columns:repeat(3,minmax(0,1fr))!important}.machine-actions button{width:100%;border:1px solid #2e7ebc;border-radius:8px;background:#0c67a3;color:#fff;font:800 11px Inter,Arial,sans-serif;cursor:pointer}.machine-actions .reports-button{background:#111f39;border-color:#46a8ea}
    /* V826 — Technician Customer Machine cards mirror the approved BELM machine summary card. */
    .customer-machine-view-v824 .assigned-machine-grid{grid-template-columns:repeat(auto-fit,minmax(340px,1fr))!important;align-items:stretch!important}
    .customer-machine-view-v824 .assigned-machine-card.tech-summary-card{--summary-level:#73879c;position:relative;padding:0!important;border:1px solid #1b3a57!important;border-radius:18px!important;background:#071526!important;overflow:hidden!important;box-shadow:0 12px 30px rgba(0,0,0,.22)!important;min-height:680px!important;display:flex!important;flex-direction:column!important}
    .customer-machine-view-v824 .assigned-machine-card.tech-summary-card.level-red{--summary-level:#ef4d43}
    .customer-machine-view-v824 .assigned-machine-card.tech-summary-card.level-yellow{--summary-level:#f0c300}
    .customer-machine-view-v824 .assigned-machine-card.tech-summary-card.level-green{--summary-level:#20b85d}
    .tech-machine-summary{display:flex;flex-direction:column;flex:1 1 auto;padding:18px;color:#eef5ff;background:linear-gradient(180deg,#0b213a 0%,#071526 54%,#050d16 100%)}
    .tech-machine-summary-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px}
    .tech-machine-summary-fleet{display:inline-flex;padding:7px 10px;border-radius:9px;background:#061324;border:1px solid #1a3857;color:#e5f01a;font:900 14px/1.1 Inter,Arial,sans-serif;letter-spacing:.02em}
    .tech-machine-summary-activity{display:inline-flex;align-items:center;gap:7px;padding:7px 10px;border-radius:999px;background:#182536;border:1px solid #36485e;color:#f4f7fb;font:800 12px/1 Inter,Arial,sans-serif}
    .tech-machine-summary-activity:before{content:'';width:8px;height:8px;border-radius:50%;background:#16c45b;box-shadow:0 0 10px rgba(22,196,91,.65)}
    .tech-machine-summary-activity.is-checkup:before,.tech-machine-summary-activity.is-service:before{background:#f2c400;box-shadow:0 0 10px rgba(242,196,0,.55)}
    .tech-machine-summary-activity.is-grounded:before{background:#ef4343;box-shadow:0 0 10px rgba(239,67,67,.65)}
    .tech-machine-summary .belm-machine-summary-visual{display:flex;align-items:center;justify-content:center;width:100%;aspect-ratio:16/10;height:auto!important;min-height:0!important;max-height:245px!important;margin:0 0 16px;border:1px solid #1a334e;border-radius:14px;background:radial-gradient(circle at 50% 38%,#173a5f 0,#0c223b 48%,#071526 100%);text-align:center;padding:22px;overflow:hidden}
    .tech-machine-summary .belm-machine-summary-visual.belm-has-machine-photo{padding:0!important;background:#eef2f6!important}
    .tech-machine-summary .belm-machine-summary-visual .belm-machine-summary-photo{width:100%!important;height:100%!important;min-height:0!important;max-height:245px!important;object-fit:contain!important;object-position:center!important;background:#eef2f6!important}
    .tech-machine-summary .belm-machine-summary-visual>span{font:900 22px/1.15 Inter,Arial,sans-serif;color:#fff;max-width:90%}
    .tech-machine-summary h3{margin:0 0 5px;font-size:23px;line-height:1.15;color:#fff}
    .tech-machine-summary-meta{margin:0;color:#a9bfd8;font-size:12px;line-height:1.4;min-height:30px}
    .tech-machine-summary-facts{display:grid;grid-template-columns:1fr 1fr;gap:0;margin-top:15px;border-top:1px dashed rgba(164,188,215,.2);border-bottom:1px dashed rgba(164,188,215,.2)}
    .tech-machine-summary-fact{padding:13px 5px;min-width:0}
    .tech-machine-summary-fact:nth-child(odd){padding-right:10px}.tech-machine-summary-fact:nth-child(even){padding-left:10px}
    .tech-machine-summary-fact span{display:block;margin-bottom:5px;color:#88a5c5;font-size:10px;font-weight:850;text-transform:uppercase;letter-spacing:.04em}
    .tech-machine-summary-fact b{display:block;color:#f5f7fa;font-size:13px;line-height:1.35;overflow-wrap:anywhere}
    .tech-machine-summary-fact.alert-box{margin:6px 4px 6px 6px;padding:10px!important;border:1px solid #29425c;border-radius:10px;background:rgba(8,25,42,.72)}
    .tech-summary-card.level-red .alert-box{border-color:#ef4d43;background:rgba(115,23,27,.24);animation:techMachineAlertRed 1.05s ease-in-out infinite}
    .tech-summary-card.level-yellow .alert-box{border-color:#f0c300;background:rgba(111,87,5,.22);animation:techMachineAlertYellow 1.45s ease-in-out infinite}
    @keyframes techMachineAlertRed{0%,100%{box-shadow:0 0 0 0 rgba(239,77,67,.12)}50%{box-shadow:0 0 0 3px rgba(239,77,67,.24),0 0 18px rgba(239,77,67,.34)}}
    @keyframes techMachineAlertYellow{0%,100%{box-shadow:0 0 0 0 rgba(240,195,0,.10)}50%{box-shadow:0 0 0 3px rgba(240,195,0,.20),0 0 16px rgba(240,195,0,.28)}}
    .tech-machine-summary-service{margin-top:13px;color:#b5c8da;font-size:12px;line-height:1.35}
    .tech-machine-summary-bar{height:5px;margin:10px 0 18px;border-radius:999px;background:#142439;overflow:hidden}
    .tech-machine-summary-bar i{display:block;width:72%;height:100%;border-radius:inherit;background:var(--summary-level)}
    .tech-machine-summary-actions{display:grid;grid-template-columns:1fr 1.25fr;gap:9px;margin-top:auto}
    .tech-machine-summary-actions a,.tech-machine-summary-actions button{min-height:48px;display:flex;align-items:center;justify-content:center;border-radius:10px;text-decoration:none;font:900 11px Inter,Arial,sans-serif;cursor:pointer}
    .tech-machine-summary-job{border:1px solid #30445c;background:#07111d;color:#fff}
    .tech-machine-summary-view{border:1px solid #ffda00;background:#ffdf00;color:#07111d}
    .tech-machine-detail-v827{display:none;padding:18px;color:#eef5ff;background:#071526}
    .tech-summary-card.detail-open>.tech-machine-summary{display:none}
    .tech-summary-card.detail-open>.tech-machine-detail-v827{display:block}
    .tech-machine-detail-back{display:flex;align-items:center;justify-content:center;width:100%;margin-bottom:14px;padding:9px 12px;border:1px solid #2d7bc2;border-radius:9px;background:#0b3358;color:#fff;font-weight:900;cursor:pointer}
    .tech-machine-detail-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0}
    .tech-machine-detail-grid div{padding:12px;border:1px solid #24445f;border-radius:10px;background:#0a1d31}.tech-machine-detail-grid span{display:block;color:#88a5c5;font-size:9px;font-weight:900;text-transform:uppercase}.tech-machine-detail-grid b{display:block;margin-top:4px;color:#fff;font-size:13px}
    .tech-machine-detail-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin-top:14px}.tech-machine-detail-actions a,.tech-machine-detail-actions button{min-height:44px;display:flex;align-items:center;justify-content:center;border:1px solid #315170;border-radius:9px;background:#0c3154;color:#fff;text-decoration:none;font-weight:900;cursor:pointer}
    .assigned-machine-grid.single-detail-open>.tech-summary-card:not(.detail-open){display:none!important}.assigned-machine-grid.single-detail-open>.tech-summary-card.detail-open{grid-column:1/-1!important}
    @media(prefers-reduced-motion:reduce){.tech-summary-card.level-red .alert-box,.tech-summary-card.level-yellow .alert-box{animation:none!important}}
    @media(max-width:760px){.customer-machine-view-v824 .assigned-machine-grid{grid-template-columns:1fr!important}.customer-machine-view-v824 .assigned-machine-card.tech-summary-card{min-height:0!important}.tech-machine-detail-grid,.tech-machine-detail-actions{grid-template-columns:1fr!important}}
    #techMachineReportsDialog{width:min(1040px,95vw);max-height:90vh;padding:0;border:1px solid #355a7d;border-radius:18px;background:#081728;color:#eef6ff;box-shadow:0 28px 80px rgba(0,0,0,.58)}#techMachineReportsDialog::backdrop{background:rgba(1,8,18,.78);backdrop-filter:blur(4px)}.tmr-head{display:flex;justify-content:space-between;gap:16px;padding:20px 22px;border-bottom:1px solid #274563;background:linear-gradient(135deg,#123a65,#0a2038)}.tmr-head small{color:#68e394;font-weight:900;letter-spacing:.08em}.tmr-head h2{margin:4px 0}.tmr-head p{margin:0;color:#9fb5ca;font-size:12px}.tmr-close{border:0;background:transparent;color:#fff;font-size:28px;cursor:pointer}.tmr-body{padding:18px;overflow:auto}.tmr-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.tmr-card{padding:16px;border:1px solid #315170;border-radius:14px;background:linear-gradient(180deg,#10243b,#091727)}.tmr-card h3{margin:0;color:#fff;font-size:17px}.tmr-card p{margin:6px 0 14px;color:#91a9c0;font-size:11px}.tmr-period{display:grid;grid-template-columns:1fr 1fr;gap:9px}.tmr-period label{display:grid;gap:5px;color:#9fb4c8;font-size:9px;font-weight:900;text-transform:uppercase}.tmr-period input{width:100%;padding:9px;border:1px solid #3b5d7a;border-radius:8px;background:#06111f;color:#fff;color-scheme:dark}.tmr-actions{display:grid;grid-template-columns:1fr 1.15fr 1.15fr;gap:8px;margin-top:12px}.tmr-actions button{min-height:38px;border-radius:8px;border:1px solid #3a5f7f;color:#fff;font-weight:900;font-size:10px;cursor:pointer}.tmr-view{background:#1976d2}.tmr-pdf{background:#0f8b4c}.tmr-csv{background:#c99b00;color:#101820!important}.tmr-actions button:disabled{opacity:.35;cursor:not-allowed}.tmr-note{margin-top:8px!important;font-size:9px!important;color:#7f9bb6!important}
    @media(max-width:760px){.customer-code-form{grid-template-columns:1fr}.customer-code-form button{min-height:46px}.technician-customer-card{margin-top:12px!important}.technician-customer-summary-v824{grid-template-columns:1fr!important;grid-template-areas:"head" "feed" "actions" "note"!important}.technician-customer-head{display:block!important;padding:24px 18px 14px!important}.technician-customer-contact{grid-template-columns:1fr!important}.technician-customer-controls{margin-top:14px!important}.technician-customer-feed{margin:0 18px 14px!important}.technician-customer-actions-v823{grid-template-columns:1fr!important;padding:0 18px 14px}.technician-customer-note{margin:0 18px 14px!important}.customer-machine-view-v824{padding:16px}.assigned-machine-grid,.tmr-grid{grid-template-columns:1fr!important}.machine-board-head{align-items:stretch;flex-direction:column}.machine-actions{grid-template-columns:1fr!important}.tmr-actions{grid-template-columns:1fr}.tmr-period{grid-template-columns:1fr 1fr}}
    @media(prefers-reduced-motion:reduce){.belm-nav__item.job-card-alert-blink{animation:none;background:#f6c51e;color:#14243a;box-shadow:0 0 0 2px rgba(246,197,30,.3)}}
  </style>
<script src="/navigation-context-v763.js?v=936-session"></script>
<script src="/machine-card-photo-v760.js?v=81-machine-photo-upload" defer></script>
<link rel="stylesheet" href="/theme-global.css?v=54">
<script defer src="/theme-manager.js?v=54"></script>
<script defer src="/language-preferences.js?v=54"></script>
<script defer src="/belm-i18n.js?v=927-lang"></script>
<link rel="stylesheet" href="/dashboard-preferences.css?v=931-prefs">
<script defer src="/dashboard-preferences.js?v=931-prefs"></script>
</head>
<body class="belm-admin belm-assigned-page" data-assigned-page="machines">
<div class="belm-shell" id="belmShell">
  <aside class="belm-sidebar">
    <div class="belm-brand"><div class="belm-brand__name">BELM<span class="belm-brand__slash">/</span></div><div class="belm-brand__tag">OPERATIONS PLATFORM</div></div>
    <nav class="belm-nav">
      <a href="index.html" class="belm-nav__item" data-nav="home">⌂ <span>Home</span></a>
      <a href="my-job-cards.php" class="belm-nav__item" id="myJobCardsNav">▤ <span>My Job Cards</span></a>
      <a href="customer-machines.php" class="belm-nav__item is-active" data-nav="machines">🚜 <span>Customer Machines</span></a>
      <a href="diagnosis-repair.php" class="belm-nav__item">🔧 <span>Diagnosis Report</span></a>
      <a href="spare-requests.php" class="belm-nav__item">⬡ <span>Spare Requests</span></a>
      <a href="testing-completion.php" class="belm-nav__item">✓ <span>Testing &amp; Completion</span></a>
      <a href="communication.php" class="belm-nav__item">✉ <span>Communication</span></a>
      <a href="my-reports.php" class="belm-nav__item">▥ <span>My Reports</span></a>
      <a href="my-profile.php" class="belm-nav__item">♙ <span>My Profile</span></a>
    </nav>
    <div class="belm-nav__divider"></div>
    <div class="belm-sidebar__foot"><a href="logout.php" class="belm-nav__item">↪ <span>Log out</span></a></div>
  </aside>

  <div class="belm-main">
    <header class="belm-topbar"><div class="belm-topbar__left"><button class="belm-topbar__menu" id="sidebarToggle" type="button">☰</button><span class="belm-topbar__kicker">ASSIGNED CUSTOMER SCOPE</span></div><div class="belm-user"><div><div class="belm-user__name">TECHNICIAN</div><div class="belm-user__role">TECHNICAL DEPARTMENT</div></div></div></header>
    <main class="belm-content">
      <section class="assigned-page-head"><div><small>BELM TECHNICIAN · CUSTOMER SITE ACCESS</small><h1>Customer Machines</h1><p>BELM Technician enters the registered Customer / Company Name as the Customer Code. Customer Technician roles remain inside their own company and do not use this gate.</p></div><span class="scope-pill">ASSIGNMENT PROTECTED</span></section>
      <div id="assignedCustomerRoot" class="assigned-loading">Checking Technician assignment…</div>
    </main>
  </div>
</div>
<dialog id="techMachineReportsDialog"></dialog>
<script>
(function(){
  'use strict';
  const adminPreview=localStorage.getItem('belm_active_account_type')==='admin' && !!localStorage.getItem('belm_admin_token');
  const token=adminPreview?localStorage.getItem('belm_admin_token'):(localStorage.getItem('belm_tech_token')||'');
  const checklistView=new URLSearchParams(location.search).get('view')==='checklist';
  const root=document.getElementById('assignedCustomerRoot');
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
  const val=(o,...keys)=>{for(const k of keys)if(o&&o[k]!=null&&o[k]!=='')return o[k];return''};
  const bool=v=>v===true||v===1||v==='1'||String(v||'').toLowerCase()==='true';
  const status=m=>{const s=String(val(m,'status','machineStatus','machine_status')||'UNKNOWN').toUpperCase();if(s.includes('RED')||s.includes('CRITICAL'))return['red','RED'];if(s.includes('YELLOW')||s.includes('ATTENTION')||s.includes('WARNING'))return['yellow','ATTENTION'];if(s.includes('GREEN')||s.includes('NORMAL')||s.includes('OK'))return['green','NORMAL'];return['neutral','NOT CHECKED']};
  const fmt=v=>{if(!v)return'';const d=new Date(v);return Number.isNaN(d.getTime())?String(v):d.toLocaleString('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})};
  function customerScope(){return sessionStorage.getItem('belm_tech_customer_scope')||''}
  async function api(url,options={}){const scope=customerScope();const headers={Authorization:'Bearer '+token,...(scope?{'X-BELM-Customer-Scope':scope}:{}),...(options.headers||{})};const init={cache:'no-store',...options,headers};if(init.body&&typeof init.body!=='string'){init.headers={'Content-Type':'application/json',...headers};init.body=JSON.stringify(init.body)}const r=await fetch(url,init);const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Could not load assigned customer.');return d}
  function uniqueMachines(rows){const seen=new Set();return (Array.isArray(rows)?rows:[]).filter(m=>{const key=String(val(m,'id')||val(m,'serialNumber','serial_number')||val(m,'fleetNumber','fleet_number')||val(m,'regNumber','reg_number')||'').trim().toLowerCase();if(!key||seen.has(key))return false;seen.add(key);return true})}
  function machineLabel(m){return val(m,'label')||[val(m,'brand'),val(m,'model')].filter(Boolean).join(' ')||val(m,'machineType','machine_type')||'Machine'}
  function enrichMachines(report,customer,machines){
    const checklists=Array.isArray(report?.checklists)?report.checklists:[];
    const operators=Array.isArray(report?.operatorReports)?report.operatorReports:[];
    const services=Array.isArray(report?.maintenanceSummary)?report.maintenanceSummary:[];
    const jobs=Array.isArray(report?.jobCards)?report.jobCards:[];
    return machines.map(machine=>{
      const id=String(val(machine,'id'));
      const latestChecklist=checklists.find(row=>String(row.machineId)===id)||null;
      const latestOperator=operators.find(row=>String(row.machineId)===id&&String(row.status||'').toUpperCase()!=='RESOLVED')||operators.find(row=>String(row.machineId)===id)||null;
      const service=services.find(row=>String(row.machineId)===id)||null;
      const openJob=jobs.find(row=>String(row.machineId)===id&&!['COMPLETED','CANCELLED'].includes(String(row.status||'').toUpperCase()))||null;
      const summaryLevel=String(latestChecklist?.status||val(machine,'status')||service?.level||'UNKNOWN').toUpperCase();
      const operatorMessage=latestOperator?.message?String(latestOperator.message):'No operator message reported yet.';
      const alertMessage=latestOperator?.message?String(latestOperator.message):(openJob?.faultDescription||openJob?.title||'');
      let serviceText='Service due: not available';
      if(service?.statusText)serviceText=String(service.statusText);
      else if(service?.dueHour!=null)serviceText='Next service: '+service.dueHour+' hrs';
      let activityLabel='Working';
      const jobStatus=String(openJob?.status||'').toUpperCase();
      if(jobStatus==='TESTING')activityLabel='Testing';
      else if(jobStatus==='WAITING_FOR_PARTS')activityLabel='Maintenance';
      else if(openJob)activityLabel='Check-up';
      return {...machine,customerName:customer?.name||'Customer',summaryLevel,operatorMessage,alertMessage,serviceText,activityLabel};
    });
  }
  function cardLevel(m){const raw=String(val(m,'summaryLevel','checkStatus','status')||'').toUpperCase();if(raw.includes('RED')||raw.includes('CRITICAL'))return'red';if(raw.includes('YELLOW')||raw.includes('ATTENTION')||raw.includes('WARNING'))return'yellow';if(raw.includes('GREEN')||raw.includes('NORMAL')||raw.includes('OK'))return'green';return'neutral'}
  function conditionText(level){return level==='red'?"Red — Don't operate":level==='yellow'?'Yellow — Attention':level==='green'?'Green — Normal':'Not checked'}
  function machineCard(m){const id=val(m,'id'),label=machineLabel(m),fleet=val(m,'fleetNumber','fleet_number')||'—',serial=val(m,'serialNumber','serial_number')||'—',reg=val(m,'regNumber','reg_number')||'—',type=val(m,'machineType','machine_type')||'Machine',level=cardLevel(m),customer=val(m,'customerName')||'Customer',operator=val(m,'operatorMessage')||'No operator message reported yet.',alert=val(m,'alertMessage')||(level==='red'?'Machine requires immediate attention.':level==='yellow'?'Machine requires attention.':'Machine condition normal.'),service=val(m,'serviceText')||'Service due: not available',activity=val(m,'activityLabel')||'Working',activityClass=String(activity).toLowerCase().includes('ground')?'is-grounded':String(activity).toLowerCase().includes('check')?'is-checkup':String(activity).toLowerCase().includes('service')||String(activity).toLowerCase().includes('maint')?'is-service':'';return `<article class="assigned-machine-card tech-summary-card level-${level}" data-machine-id="${esc(id)}" data-summary-photo-only="1"><section class="tech-machine-summary"><div class="tech-machine-summary-head"><span class="tech-machine-summary-fleet">${esc(fleet)}</span><span class="tech-machine-summary-activity ${activityClass}">${esc(activity)}</span></div><div class="belm-machine-summary-visual"><span>${esc(label)}</span></div><h3>${esc(label)}</h3><p class="tech-machine-summary-meta">Machine details</p><div class="tech-machine-summary-facts"><div class="tech-machine-summary-fact"><span>Customer</span><b>${esc(customer)}</b></div><div class="tech-machine-summary-fact"><span>Condition</span><b>${esc(conditionText(level))}</b></div><div class="tech-machine-summary-fact"><span>Operator / Message</span><b>${esc(operator)}</b></div><div class="tech-machine-summary-fact alert-box"><span>Alert</span><b>${esc(alert)}</b></div></div><div class="tech-machine-summary-service">${esc(service)}</div><div class="tech-machine-summary-bar"><i></i></div><div class="tech-machine-summary-actions"><a class="tech-machine-summary-job" href="/technician-job-cards/?machine=${encodeURIComponent(id)}">Job Card</a><a class="tech-machine-summary-job" href="/concept-dashboards/08-daily-checklist/?actor=technician&machine=${encodeURIComponent(id)}">Daily Checklist</a><button type="button" class="tech-machine-summary-view" data-machine-details="${esc(id)}">View Details</button></div></section><section class="tech-machine-detail-v827"><button type="button" class="tech-machine-detail-back" data-machine-details-back>← Back to Machine Card</button><h3>${esc(label)}</h3><div class="tech-machine-detail-grid"><div><span>Customer</span><b>${esc(customer)}</b></div><div><span>Fleet No.</span><b>${esc(fleet)}</b></div><div><span>Machine Type</span><b>${esc(type)}</b></div><div><span>Serial No.</span><b>${esc(serial)}</b></div><div><span>Registration</span><b>${esc(reg)}</b></div><div><span>Condition</span><b>${esc(conditionText(level))}</b></div></div><div class="tech-machine-detail-actions"><a href="/concept-dashboards/08-daily-checklist/?actor=technician&machine=${encodeURIComponent(id)}">Check Up</a><button type="button" data-machine-reports="${esc(id)}">Reports</button><a href="/technician-job-cards/?machine=${encodeURIComponent(id)}">Job Card</a></div></section></article>`}
  function readonlyToggle(label,on,stateOn,stateOff){return `<div class="tech-readonly-toggle ${on?'on':'off'}"><span class="toggle-label">${esc(label)}</span><span class="tech-toggle-track" aria-hidden="true"></span><span class="toggle-state">${esc(on?stateOn:stateOff)}</span></div>`}
  const communicationSlots=[{key:'service',title:'Service Reminder',empty:'No new service reminder.',match:/service reminder|service due|maintenance due|service overdue|next service|scheduled service/i},{key:'operator',title:'Operator Report',empty:'No new operator report.',match:/operator report|operator|operation report|daily check|daily checklist/i},{key:'job',title:'Job Card Alert',empty:'No new job card alert.',match:/job card|jobcard|technician dispatch|assigned job|diagnosis report|waiting for spare|testing|completed/i}];
  const communicationText=item=>[item?.subject,item?.title,item?.message,item?.body,item?.description,item?.type,item?.category].filter(Boolean).join(' ');const randomItem=items=>items[Math.floor(Math.random()*items.length)];
  function communicationCard(slot,items){const matches=(Array.isArray(items)?items:[]).filter(item=>slot.match.test(communicationText(item)));const item=matches.length?randomItem(matches):null;if(!item)return `<article class="technician-customer-feed-row is-placeholder feed-${slot.key}"><b>${esc(slot.title)}</b><p>${esc(slot.empty)}</p><small>Standing alert slot</small></article>`;return `<article class="technician-customer-feed-row feed-${slot.key}"><b>${esc(slot.title)}</b><p>${esc(item.message||item.body||item.description||item.subject||item.title||'New message available.')}</p><small>${esc(fmt(item.createdAt||item.created_at||item.updatedAt||item.updated_at))}</small></article>`}
  let communicationOrder=[],communicationIndex=0;function nextCommunicationSlot(){if(communicationIndex>=communicationOrder.length){communicationOrder=[...communicationSlots];for(let i=communicationOrder.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[communicationOrder[i],communicationOrder[j]]=[communicationOrder[j],communicationOrder[i]]}communicationIndex=0}return communicationOrder[communicationIndex++]}
  function startCommunicationRotation(items){const body=document.getElementById('communicationFeedBody');if(!body)return;const render=()=>{body.innerHTML=communicationCard(nextCommunicationSlot(),items)};render();window.setInterval(render,9000)}
  function jobNeedsAttention(job){const s=String(job?.status||'').toUpperCase();const stage=String(job?.current_stage||job?.currentStage||'').toUpperCase();if(['COMPLETED','CANCELLED'].includes(s)||stage==='COMPLETED')return false;const explicitNew=['ASSIGNED','OPEN','OPENED','NEW','DISPATCHED','PENDING_RECEIVE'].includes(s)||['ASSIGNED','OPENED','DISPATCHED','PENDING_RECEIVE'].includes(stage);if(explicitNew)return true;const started=Boolean(job?.started_at||job?.startedAt);const hasProgress=Boolean(String(job?.diagnosis||'').trim()||String(job?.work_done||job?.workDone||'').trim()||String(job?.test_result||job?.testResult||'').trim());return !started&&!hasProgress&&s!=='RECEIVED'&&stage!=='RECEIVED'}
  async function syncJobCardAlert(){const nav=document.getElementById('myJobCardsNav');if(!nav||!token)return;try{const jobs=await api('/api/breakdown-workflow/technician-jobs');const count=Array.isArray(jobs)?jobs.filter(jobNeedsAttention).length:0;nav.classList.toggle('job-card-alert-blink',count>0)}catch(_){nav.classList.remove('job-card-alert-blink')}}
  function startJobCardAlertWatch(){syncJobCardAlert();window.setInterval(syncJobCardAlert,15000)}
  const reportCategories=[['checklists','Checklist Report','Daily, inspection and check-up records'],['operator','Operator Report','Operator messages and condition records'],['fuel','Fuel Report','Fuel quantity, cost and consumption'],['job-cards','Job Card Report','Assigned, active and completed Job Cards'],['maintenance','Maintenance Report','Service and maintenance history']];
  function periodParams(card,category,machineId,requireDates){const from=card.querySelector('[data-from]').value||'',to=card.querySelector('[data-to]').value||'';if(requireDates&&(!from||!to))throw new Error('Select both From and To dates first.');if(from&&to&&from>to)throw new Error('From date cannot be after To date.');const p=new URLSearchParams({category,machineId:String(machineId)});if(from)p.set('from',from);if(to)p.set('to',to);return p}
  async function downloadReport(url,name,button){const old=button.textContent;button.disabled=true;button.textContent='Preparing...';try{const r=await fetch(url,{cache:'no-store',headers:{Authorization:'Bearer '+token}});if(!r.ok){const e=await r.json().catch(()=>({}));throw new Error(e.error||`Download failed (${r.status})`)}const blob=await r.blob(),href=URL.createObjectURL(blob),a=document.createElement('a');a.href=href;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),60000)}finally{button.disabled=false;button.textContent=old}}
  function openReports(machine){const dialog=document.getElementById('techMachineReportsDialog'),id=val(machine,'id'),label=machineLabel(machine),fleet=val(machine,'fleetNumber','fleet_number')||'—';dialog.innerHTML=`<div class="tmr-head"><div><small>MACHINE GENERAL REPORT</small><h2>${esc(label)}</h2><p>Fleet ${esc(fleet)} · Select report type and date range.</p></div><button class="tmr-close" type="button">×</button></div><div class="tmr-body"><div class="tmr-grid">${reportCategories.map(([key,title,note])=>`<article class="tmr-card" data-category="${key}"><h3>${esc(title)}</h3><p>${esc(note)}</p><div class="tmr-period"><label>From<input type="date" data-from></label><label>To<input type="date" data-to></label></div><div class="tmr-actions"><button type="button" class="tmr-view" data-view>VIEW</button><button type="button" class="tmr-pdf" data-pdf disabled>DOWNLOAD PDF</button><button type="button" class="tmr-csv" data-csv disabled>DOWNLOAD CSV</button></div><p class="tmr-note">Choose both dates to enable PDF/CSV.</p></article>`).join('')}</div></div>`;dialog.querySelector('.tmr-close').onclick=()=>dialog.close();dialog.querySelectorAll('.tmr-card').forEach(card=>{const category=card.dataset.category,from=card.querySelector('[data-from]'),to=card.querySelector('[data-to]'),pdf=card.querySelector('[data-pdf]'),csv=card.querySelector('[data-csv]'),note=card.querySelector('.tmr-note');const sync=()=>{const ready=Boolean(from.value&&to.value);pdf.disabled=!ready;csv.disabled=!ready;note.textContent=ready?'Date range selected — download is ready.':'Choose both dates to enable PDF/CSV.'};from.addEventListener('change',sync);to.addEventListener('change',sync);card.querySelector('[data-view]').onclick=()=>{try{location.href=`/tech-report/?${periodParams(card,category,id,false).toString()}`}catch(e){alert(e.message)}};pdf.onclick=e=>{try{const p=periodParams(card,category,id,true);downloadReport(`/api/checklist-reports/technician-general/pdf?${p}`,`BELM-${label}-${category}-${from.value}-to-${to.value}.pdf`,e.currentTarget).catch(x=>alert(x.message))}catch(x){alert(x.message)}};csv.onclick=e=>{try{const p=periodParams(card,category,id,true);downloadReport(`/api/checklist-reports/technician-general/csv?${p}`,`BELM-${label}-${category}-${from.value}-to-${to.value}.csv`,e.currentTarget).catch(x=>alert(x.message))}catch(x){alert(x.message)}};sync()});if(!dialog.open)dialog.showModal()}
  function bindMachineBoard(machines){const panel=document.getElementById('customerMachinePanel');if(!panel)return;panel.addEventListener('click',e=>{const reports=e.target.closest('[data-machine-reports]');if(reports){const machine=machines.find(m=>String(val(m,'id'))===String(reports.getAttribute('data-machine-reports')));if(machine)openReports(machine);return}const open=e.target.closest('[data-machine-details]');if(open){const card=open.closest('.tech-summary-card'),grid=card?.closest('.assigned-machine-grid');if(card&&grid){grid.classList.add('single-detail-open');card.classList.add('detail-open');card.scrollIntoView({behavior:'smooth',block:'start'})}return}const back=e.target.closest('[data-machine-details-back]');if(back){const card=back.closest('.tech-summary-card'),grid=card?.closest('.assigned-machine-grid');if(card){card.classList.remove('detail-open');grid?.classList.remove('single-detail-open');card.scrollIntoView({behavior:'smooth',block:'nearest'})}}})}
  function renderCodeGate(message=''){sessionStorage.removeItem('belm_tech_customer_scope');root.className='';root.innerHTML=`<section class="customer-code-gate"><small>BELM TECHNICIAN ONLY · CUSTOMER SITE VERIFICATION</small><h2>Enter Customer Name</h2><p>Use the registered Customer / Company Name as the access code for the customer site assigned to you. Example: <b>J LTD</b>. Customer names and machines stay hidden until verification succeeds.</p><form id="customerCodeForm" class="customer-code-form" autocomplete="off"><input id="customerCodeInput" name="customerCode" maxlength="120" placeholder="J LTD" aria-label="Customer Name / Customer Code" required><button type="submit">OPEN MACHINES</button></form><p id="customerCodeError" class="customer-code-error">${esc(message)}</p><p class="customer-code-security">Customer Name + Technician assignment are both required. Entering another company's name will not open that customer's machines.</p></section>`;const form=document.getElementById('customerCodeForm'),input=document.getElementById('customerCodeInput'),error=document.getElementById('customerCodeError');input?.focus();form?.addEventListener('submit',async e=>{e.preventDefault();const code=String(input.value||'').trim();if(!code){error.textContent='Enter the registered Customer / Company Name.';return}const button=form.querySelector('button');button.disabled=true;button.textContent='VERIFYING...';error.textContent='';try{const verified=await api('/api/checklist-reports/technician-customer-access',{method:'POST',body:{customerCode:code}});if(verified?.scopeToken)sessionStorage.setItem('belm_tech_customer_scope',verified.scopeToken);await loadAssignedCustomer()}catch(err){error.textContent=err.message||'Customer Name / Code was not accepted.';input.select()}finally{button.disabled=false;button.textContent='OPEN MACHINES'}})}
  function fleetCustomerCard(customer,machines,active){
    const attention=machines.filter(m=>['red','yellow'].includes(cardLevel(m))).length;
    const name=String(customer.name||'Customer').toUpperCase();
    const location=String(customer.address||'').trim().toUpperCase()||'LOCATION NOT RECORDED';
    const initials=esc(String(customer.name||'C').split(/\s+/).map(p=>p[0]||'').join('').slice(0,3).toUpperCase());
    const logo=customer.logoData?`<img src="${esc(customer.logoData)}" alt="${esc(name)} logo">`:`<span class="fleet-customer-initials">${initials}</span>`;
    const list=machines.length?machines.slice(0,3).map(m=>esc(machineLabel(m))).join(' · ')+(machines.length>3?` · +${machines.length-3} MORE`:''):'No machines registered yet.';
    return `<article class="fleet-customer-card" data-customer-id="${esc(customer.id||'')}">
      <header class="machine-card-top fleet-card-heading"><span class="eyebrow">CUSTOMER</span><span class="fleet-activity ${attention||!active?'op-GROUNDED':'op-NORMAL'}">${!active?'INACTIVE':attention?`${attention} NEED ATTENTION`:'NORMAL'}</span></header>
      <div class="fleet-customer-logo">${logo}</div>
      <div class="fleet-card-heading"><div><h2 class="fleet-customer-name">${esc(name)}</h2><p class="fleet-customer-location">${esc(location)}</p></div></div>
      <section class="fleet-machine-report" aria-label="Customer machines"><strong>${machines.length} ${machines.length===1?'MACHINE':'MACHINES'}</strong><p>${list}</p></section>
      <button type="button" class="primary fleet-maintenance-link" id="viewCustomerMachines">View Customer Machine</button>
      <button type="button" class="fleet-change-customer" id="changeCustomerCodeTop">Lock / Change Customer</button>
    </article>`;
  }
  async function loadAssignedCustomer(){root.className='assigned-loading';root.textContent='Loading verified customer machines…';try{const report=await api('/api/checklist-reports/technician-general');let customer={...(report.customer||{})},machines=enrichMachines(report,report.customer||{},uniqueMachines(report.machines));let comm=[];const active=bool(val(customer,'isActive','is_active')??true),belmProvider=!bool(val(customer,'isMachineryAdmin','is_machinery_admin'));root.className='';root.innerHTML=`<section class="technician-customer-card" id="technicianCustomerWorkspace"><div class="technician-customer-summary-v824 tech-fleet-wrap" id="customerSummaryView">${fleetCustomerCard(customer,machines,active)}</div><section id="customerMachinePanel" class="customer-machine-view-v824" hidden><div class="machine-board-head"><div><small>VERIFIED CUSTOMER MACHINES</small><h2>${esc(customer.name)} Machines</h2><p>${machines.length} registered machine${machines.length===1?'':'s'} · customer summary is hidden while this view is open.</p></div><button type="button" class="machine-board-back" id="closeCustomerMachines">← BACK TO CUSTOMER</button></div><div class="assigned-machine-grid">${machines.length?machines.map(machineCard).join(''):'<div class="assigned-empty">No registered machines found for this customer.</div>'}</div></section></section>`;const workspace=document.getElementById('technicianCustomerWorkspace'),machinePanel=document.getElementById('customerMachinePanel');document.getElementById('viewCustomerMachines')?.addEventListener('click',()=>{machinePanel.hidden=false;machinePanel.classList.add('is-open');workspace.classList.add('machine-mode');workspace.scrollIntoView({behavior:'smooth',block:'start'})});document.getElementById('closeCustomerMachines')?.addEventListener('click',()=>{machinePanel.hidden=true;machinePanel.classList.remove('is-open');workspace.classList.remove('machine-mode');workspace.scrollIntoView({behavior:'smooth',block:'start'})});document.getElementById('changeCustomerCodeTop')?.addEventListener('click',()=>renderCodeGate());bindMachineBoard(machines);if(checklistView)document.getElementById('viewCustomerMachines')?.click();startCommunicationRotation(comm);startJobCardAlertWatch()}catch(e){root.className='assigned-error';root.textContent=e.message}}
  async function bootstrap(){if(adminPreview){root.className='';try{const rows=await api('/api/checklist-reports?action=assistance-technicians');root.innerHTML='<h2>Assist Technician</h2><p>Choose a BELM technician. Checklists are recorded under your own admin name.</p><select id="assistTech"><option value="">Select technician</option>'+rows.map(t=>`<option value="${esc(t.id)}">${esc(t.name)} — ${esc(t.customer_name)}</option>`).join('')+'</select><div id="assistMachines"></div>';const select=document.getElementById('assistTech'),panel=document.getElementById('assistMachines');select.onchange=async()=>{const id=select.value;panel.textContent='';if(!id)return;try{const data=await api('/api/checklist-reports?action=assistance-machines',{headers:{'X-BELM-Assist-Technician':id}});if(select.value!==id)return;panel.innerHTML=`<h3>${esc(data.customer.name)} · ${data.machines.length} machines</h3><div class="assigned-machine-grid">${data.machines.map(m=>`<article class="assigned-machine-card tech-summary-card"><h3>${esc(machineLabel(m))}</h3><p>${esc(m.fleet_number||m.serial_number||'')}</p><a class="tech-machine-summary-job" href="/concept-dashboards/08-daily-checklist/?actor=technician&machine=${encodeURIComponent(m.id)}&assist=${encodeURIComponent(id)}">Daily Checklist / Check Up</a></article>`).join('')||'No authorized machines.'}</div>`}catch(e){panel.textContent=e.message}}}catch(e){root.textContent=e.message}return}if(!token){location.replace('/login');return}try{const gate=await api('/api/checklist-reports/technician-customer-access');if(gate.requiresCode)throw new Error('Customer assignment requires Workshop Manager review.');await loadAssignedCustomer()}catch(e){root.className='assigned-error';root.textContent=e.message}}
  document.getElementById('sidebarToggle')?.addEventListener('click',()=>document.getElementById('belmShell')?.classList.toggle('is-sidebar-open'));bootstrap();
})();
</script>
<script src="/shared-machine-card-v827.js?v=904-report-malfunction"></script>
</body>
</html>
