document.addEventListener('DOMContentLoaded', function () {
  var shell = document.getElementById('belmShell');
  var sidebarToggle = document.getElementById('sidebarToggle');
  var themeToggle = document.getElementById('themeToggle');

  if (sidebarToggle && shell) {
    sidebarToggle.addEventListener('click', function () {
      shell.classList.toggle('is-sidebar-open');
    });
  }

  if (themeToggle) {
    if (localStorage.getItem('belm-theme') === 'light') {
      document.body.classList.add('belm-light');
      themeToggle.lastChild.textContent = ' Dark mode';
    }

    themeToggle.addEventListener('click', function () {
      var isLight = document.body.classList.toggle('belm-light');
      localStorage.setItem('belm-theme', isLight ? 'light' : 'dark');
      themeToggle.lastChild.textContent = isLight ? ' Dark mode' : ' Light mode';
    });
  }

  function parseToken(token) {
    if (!token) return null;
    try {
      var raw = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      raw += '='.repeat((4 - raw.length % 4) % 4);
      return JSON.parse(decodeURIComponent(Array.from(atob(raw)).map(function (c) {
        return '%' + c.charCodeAt(0).toString(16).padStart(2, '0');
      }).join('')));
    } catch (_) { return null; }
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot',"'":'&#039;'})[c];
    });
  }

  function fmtDate(value) {
    if (!value) return '—';
    var d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    var now = new Date();
    var sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    var yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    var wasYesterday = d.getFullYear() === yesterday.getFullYear() && d.getMonth() === yesterday.getMonth() && d.getDate() === yesterday.getDate();
    var time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    if (sameDay) return 'Today ' + time;
    if (wasYesterday) return 'Yesterday ' + time;
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ' ' + time;
  }

  var techToken = localStorage.getItem('belm_tech_token');
  var customerToken = localStorage.getItem('belm_customer_token');
  var techPayload = parseToken(techToken);
  var customerPayload = parseToken(customerToken);
  var customerRole = String(customerPayload && (customerPayload.roleName || customerPayload.customerRole || customerPayload.role) || '').toLowerCase();
  var token = techPayload && String(techPayload.roleName || techPayload.role || '').toLowerCase().includes('technician')
    ? techToken
    : customerRole.includes('technician') ? customerToken : '';
  var adminToken = localStorage.getItem('belm_admin_token');
  var adminPayload = parseToken(adminToken);
  var adminWorkspace = Boolean(adminPayload && String(adminPayload.roleName || adminPayload.role || '').toLowerCase() === 'super admin' && (localStorage.getItem('belm_active_account_type') === 'admin' || !token));
  if (adminWorkspace) token = adminToken;
  var liveJobs = [], doneJobs = [], selectedFilter = 'Assigned Jobs';
  var customerScopedTechnician = Boolean(
    (techPayload && techPayload.isCustomerManaged) || customerRole.includes('technician')
  );

  function stageFor(job) {
    var stage = String(job.current_stage || '').toUpperCase();
    var status = String(job.status || '').toUpperCase();
    var caseStatus = String(job.case_status || '').toUpperCase();
    var waiting = status === 'WAITING_FOR_PARTS' || Number(job.openSpareRequests || 0) > 0 || ['BOSS_APPROVAL','STORE_CHECK','PROCUREMENT','ACCOUNTS'].includes(stage);
    if (caseStatus === 'COMPLETED' || stage === 'COMPLETED' || status === 'COMPLETED') return 'Completed';
    if (stage === 'PENDING_APPROVAL' || status === 'PENDING_APPROVAL') return 'Completion Report';
    if (status === 'TESTING' || String(job.test_result || '').trim()) return 'Testing';
    if (waiting) return 'Waiting for Spare';
    if (String(job.work_done || '').trim() || job.maintenanceApproved) return 'Repair';
    if (String(job.diagnosis || '').trim()) return 'Diagnosis Report';
    if (job.started_at || job.received_at || status === 'RECEIVED' || status === 'IN_PROGRESS') return 'Inspection / Diagnosis';
    return 'Assigned / Accept';
  }

  function nextAction(stage) {
    if (stage === 'Assigned / Accept') return ['Accept Job Card', '/technician-job-cards/'];
    if (stage === 'Inspection / Diagnosis') return ['Save Diagnosis Report', '/technician-job-cards/'];
    if (stage === 'Diagnosis Report') return ['Continue to Repair', '/technician-job-cards/'];
    if (stage === 'Waiting for Spare') return ['View Spare Status', customerScopedTechnician ? '/technician-job-cards/' : '/spare-parts-manager/?view=requests&source=technician'];
    if (stage === 'Repair') return ['Update Repair', '/technician-job-cards/'];
    if (stage === 'Testing') return ['Complete Test Report', '/technician-job-cards/?view=testing'];
    if (stage === 'Completion Report') return ['Awaiting Approval', '/technician-job-cards/'];
    return ['View Report', '/technician-job-cards/?view=reports'];
  }

  function ensureWorkflowPanel() {
    if (document.getElementById('technicianServiceWorkflow')) return;
    var stats = document.querySelector('.belm-stats');
    if (!stats) return;
    var section = document.createElement('section');
    section.id = 'technicianServiceWorkflow';
    section.className = 'belm-tech-workflow';
    section.innerHTML = [
      '<div class="belm-tech-workflow__head"><div><small>TECHNICIAN SERVICE WORKFLOW</small><h2>Job Card Process</h2><p>Inspection / diagnosis must produce a report before repair continues.</p></div><a href="/concept-dashboards/02-technician/my-job-cards.php" class="belm-tech-workflow__checklist">Open Job Cards</a></div>',
      '<div class="belm-tech-workflow__steps">',
      ['Received','Inspection / Diagnosis','Diagnosis Report','Waiting for Spare','Repair','Testing','Completion Report','Completed'].map(function (label, index) {
        var optional = label === 'Waiting for Spare' ? '<em>IF REQUIRED</em>' : '';
        return '<div class="belm-tech-workflow__step" data-workflow-step="' + label + '"><span>' + (index + 1) + '</span><b>' + label + '</b>' + optional + '</div>';
      }).join(''),
      '</div>'
    ].join('');
    stats.insertAdjacentElement('afterend', section);

    var style = document.createElement('style');
    style.textContent = '.belm-tech-workflow{margin:18px 0 24px;padding:20px;border:1px solid rgba(61,140,230,.45);border-radius:16px;background:linear-gradient(135deg,rgba(0,38,90,.96),rgba(3,77,170,.9));box-shadow:0 12px 30px rgba(0,0,0,.16)}.belm-tech-workflow__head{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:16px}.belm-tech-workflow__head small{color:#ffe500;font-size:10px;font-weight:900;letter-spacing:.1em}.belm-tech-workflow__head h2{margin:4px 0 3px;color:#fff;font-size:20px}.belm-tech-workflow__head p{margin:0;color:#afc7e1;font-size:12px}.belm-tech-workflow__checklist{flex:0 0 auto;padding:10px 14px;border-radius:9px;background:#ffe500;color:#17263b;text-decoration:none;font-size:11px;font-weight:900}.belm-tech-workflow__steps{display:grid;grid-template-columns:repeat(8,minmax(90px,1fr));gap:8px;overflow-x:auto;padding-bottom:4px}.belm-tech-workflow__step{position:relative;min-width:108px;padding:12px 8px;border:1px solid rgba(109,173,236,.35);border-radius:11px;background:rgba(5,20,39,.5);text-align:center}.belm-tech-workflow__step span{display:grid;place-items:center;width:28px;height:28px;margin:0 auto 8px;border:2px solid #29a5f5;border-radius:50%;color:#fff;font-size:11px;font-weight:900}.belm-tech-workflow__step b{display:block;color:#fff;font-size:10px;line-height:1.25}.belm-tech-workflow__step em{display:block;margin-top:5px;color:#ffe500;font-size:8px;font-style:normal;font-weight:900;letter-spacing:.05em}.belm-live-blink{animation:belmLiveSyncBlink 1.15s ease-in-out infinite;will-change:filter,box-shadow,transform}.belm-tech-workflow__step.belm-live-blink{z-index:2;border-color:rgba(70,195,255,.95)}@keyframes belmLiveSyncBlink{0%,100%{filter:brightness(1);box-shadow:0 0 0 rgba(39,169,255,0);transform:translateY(0)}50%{filter:brightness(1.34);box-shadow:0 0 0 2px rgba(255,255,255,.18),0 0 22px rgba(39,169,255,.72);transform:translateY(-2px)}}@media(prefers-reduced-motion:reduce){.belm-live-blink{animation:none!important;filter:brightness(1.18);box-shadow:0 0 0 2px rgba(39,169,255,.35)}}@media(max-width:760px){.belm-tech-workflow__head{align-items:stretch;flex-direction:column}.belm-tech-workflow__checklist{text-align:center}.belm-tech-workflow__steps{grid-template-columns:repeat(8,118px)}}';
    document.head.appendChild(style);
  }

  function updateStaticNavigation() {
    document.querySelectorAll('.belm-nav__item').forEach(function (link) {
      var text = String(link.textContent || '').replace(/\s+/g, ' ').trim();
      if (text === 'Diagnosis & Repair' || text === 'Inspection / Diagnosis & Report') {
        var nodes = Array.from(link.childNodes).filter(function (node) { return node.nodeType === Node.TEXT_NODE; });
        if (nodes.length) nodes[nodes.length - 1].textContent = ' Diagnosis Report';
        link.setAttribute('aria-label', 'Diagnosis Report');
        link.setAttribute('title', 'Diagnosis Report');
      }
      if (text === 'Customer Machines') {
        link.setAttribute('href', '/concept-dashboards/02-technician/customer-machines.php');
      }
      if (text === 'Daily Checklists') {
        link.remove();
        return;
      }
      if (text === 'Spare Requests' && customerScopedTechnician) {
        link.setAttribute('href', '/technician-job-cards/');
        link.setAttribute('title', 'Spare status through Customer Job Card workflow');
      }
    });
  }

  function syncBlinkIndicators(stages, cardValues) {
    var blinkLabels = ['In Progress', 'Waiting for Spares', 'Ready for Testing'];
    document.querySelectorAll('.belm-stat-card').forEach(function (card) {
      var labelEl = card.querySelector('.belm-stat-card__label');
      var label = labelEl ? labelEl.textContent.trim() : '';
      var shouldBlink = blinkLabels.includes(label) && Number(cardValues[label] || 0) > 0;
      card.classList.toggle('belm-live-blink', shouldBlink);
      if (shouldBlink) card.setAttribute('aria-label', label + ': live active status');
      else card.removeAttribute('aria-label');
    });

    var counts = {
      'Received': stages.filter(function (s) { return s === 'Assigned / Accept'; }).length,
      'Inspection / Diagnosis': stages.filter(function (s) { return s === 'Inspection / Diagnosis'; }).length,
      'Diagnosis Report': stages.filter(function (s) { return s === 'Diagnosis Report'; }).length,
      'Waiting for Spare': stages.filter(function (s) { return s === 'Waiting for Spare'; }).length,
      'Repair': stages.filter(function (s) { return s === 'Repair'; }).length,
      'Testing': stages.filter(function (s) { return s === 'Testing'; }).length,
      'Completion Report': stages.filter(function (s) { return s === 'Completion Report'; }).length,
      'Completed': 0
    };

    document.querySelectorAll('.belm-tech-workflow__step').forEach(function (step) {
      var label = step.getAttribute('data-workflow-step') || '';
      var count = Number(counts[label] || 0);
      step.classList.toggle('belm-live-blink', count > 0);
      if (count > 0) step.setAttribute('aria-label', label + ': ' + count + ' active job' + (count === 1 ? '' : 's'));
      else step.removeAttribute('aria-label');
    });
  }


  // V948: dashboard insights (same idea as the Workshop Manager dashboard): today bar, priority jobs, weekly workload, quick actions.
  function ensureInsights() {
    if (document.getElementById('technicianInsights')) return;
    var stats = document.querySelector('.belm-stats');
    if (!stats) return;
    var wrap = document.createElement('section');
    wrap.id = 'technicianInsights';
    wrap.className = 'belm-insights';
    var spare = customerScopedTechnician ? '/technician-job-cards/' : 'spare-requests.php';
    var actions = [
      ['My Job Cards', 'my-job-cards.php', 'blue'], ['Diagnosis Report', 'diagnosis-repair.php', 'green'],
      ['Testing & Completion', 'testing-completion.php', 'gold'], ['Spare Requests', spare, 'blue'],
      ['Customer Machines', 'customer-machines.php', 'green'], ['My Reports', 'my-reports.php', 'gold']
    ];
    wrap.innerHTML =
      '<div class="belm-insights__today"><div><small id="insDate">Today</small><strong id="insHeadline">Syncing live Job Cards…</strong></div><div class="belm-insights__chips" id="insChips"></div></div>' +
      '<div class="belm-insights__grid">' +
        '<div class="belm-panel"><div class="belm-panel__head"><div class="belm-panel__title">Priority Jobs</div><a href="my-job-cards.php" class="belm-panel__link">View all</a></div><div id="insPriority" class="belm-insights__list"></div></div>' +
        '<div class="belm-panel"><div class="belm-panel__head"><div class="belm-panel__title">My Workload — Last 7 Days</div></div><div id="insChart" class="belm-wl"></div><div class="belm-wl__legend"><span><i class="a"></i>Assigned</span><span><i class="c"></i>Completed</span></div></div>' +
        '<div class="belm-panel"><div class="belm-panel__head"><div class="belm-panel__title">Quick Actions</div></div><div class="belm-qa">' +
          actions.map(function (a) { return '<a class="belm-qa__btn belm-qa__btn--' + a[2] + '" href="' + a[1] + '">' + a[0] + '</a>'; }).join('') +
        '</div></div>' +
      '</div>';
    stats.insertAdjacentElement('afterend', wrap);
  }
  function renderInsights() {
    ensureInsights();
    var dateEl = document.getElementById('insDate');
    if (!dateEl) return;
    var now = new Date();
    dateEl.textContent = now.toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
    var overdue = liveJobs.filter(isOverdue).length;
    var action = liveJobs.filter(function (j) { var st = stageFor(j); return st === 'Assigned / Accept' || st === 'Testing'; }).length;
    var waiting = liveJobs.filter(function (j) { return stageFor(j) === 'Waiting for Spare'; }).length;
    document.getElementById('insHeadline').textContent = liveJobs.length
      ? (overdue ? overdue + ' overdue · ' : '') + liveJobs.length + ' active Job Card' + (liveJobs.length === 1 ? '' : 's')
      : 'No active Job Cards assigned to you';
    document.getElementById('insChips').innerHTML =
      '<span class="chip chip--blue">Needs action: ' + action + '</span><span class="chip chip--gold">Waiting spares: ' + waiting + '</span><span class="chip chip--' + (overdue ? 'red' : 'green') + '">Overdue: ' + overdue + '</span>';
    var rank = { URGENT: 0, CRITICAL: 0, HIGH: 1, MEDIUM: 2, NORMAL: 2, LOW: 3 };
    var top = liveJobs.slice().sort(function (a, b) {
      var oa = isOverdue(a) ? 0 : 1, ob = isOverdue(b) ? 0 : 1;
      if (oa !== ob) return oa - ob;
      var pa = rank[String(a.priority || '').toUpperCase()], pb = rank[String(b.priority || '').toUpperCase()];
      pa = pa == null ? 2 : pa; pb = pb == null ? 2 : pb;
      if (pa !== pb) return pa - pb;
      return new Date(a.due_date || a.created_at || 0) - new Date(b.due_date || b.created_at || 0);
    }).slice(0, 5);
    document.getElementById('insPriority').innerHTML = top.length ? top.map(function (job) {
      var stage = stageFor(job), act = nextAction(stage), od = isOverdue(job);
      return '<a class="belm-insights__row' + (od ? ' is-overdue' : '') + '" href="' + esc(act[1]) + '"><span><b>' + esc(job.job_card_no || 'Job Card') + ' · ' + esc(job.machineLabel || 'Machine') + '</b><small>' +
        esc(job.customer_name || 'Customer') + ' · ' + esc(stage) + (job.due_date ? ' · Due ' + esc(fmtDate(job.due_date).replace(/ \d\d:\d\d$/, '')) : '') + '</small></span><em>' + esc(act[0]) + '</em></a>';
    }).join('') : '<p class="belm-insights__empty">Nothing needs your attention right now.</p>';
    var days = [], all = liveJobs.concat(doneJobs);
    for (var i = 6; i >= 0; i--) { var d = startOfToday(); d.setDate(d.getDate() - i); days.push(d); }
    var same = function (v, d) { if (!v) return false; var x = new Date(v); return x.getFullYear() === d.getFullYear() && x.getMonth() === d.getMonth() && x.getDate() === d.getDate(); };
    var data = days.map(function (d) {
      return { label: d.toLocaleDateString('en-GB', { weekday: 'short' }),
        a: all.filter(function (j) { return same(j.issued_at || j.created_at, d); }).length,
        c: all.filter(function (j) { return same(j.completed_at, d); }).length };
    });
    var max = Math.max(1, Math.max.apply(null, data.map(function (x) { return Math.max(x.a, x.c); })));
    document.getElementById('insChart').innerHTML = data.map(function (x) {
      return '<div class="belm-wl__col"><div class="belm-wl__pair"><i class="a" style="height:' + Math.round(x.a / max * 100) + '%" title="Assigned ' + x.a + '"></i><i class="c" style="height:' + Math.round(x.c / max * 100) + '%" title="Completed ' + x.c + '"></i></div><span>' + esc(x.label) + '</span></div>';
    }).join('');
  }

  function startOfToday() { var d = new Date(); d.setHours(0, 0, 0, 0); return d; }
  function isOverdue(job) {
    if (!job || !job.due_date) return false;
    var due = new Date(job.due_date);
    return !Number.isNaN(due.getTime()) && due < startOfToday();
  }
  function completedRecently(job) {
    var t = new Date(job.completed_at || job.updated_at || 0).getTime();
    return t && Date.now() - t <= 7 * 86400000;
  }
  function matchesFilter(job, label) {
    var stage = stageFor(job);
    if (label === 'Overdue') return isOverdue(job);
    if (label === 'Completed') return String(job.status || '').toUpperCase() === 'COMPLETED';
    if (label === 'Assigned Jobs') return true;
    if (label === 'In Progress') return ['Inspection / Diagnosis','Diagnosis Report','Repair','Testing'].includes(stage);
    if (label === 'Waiting for Spares') return stage === 'Waiting for Spare';
    if (label === 'Ready for Testing') return stage === 'Testing' || stage === 'Completion Report';
    return stage === label;
  }
  function renderJobs() {
    var cardValues = {};
    document.querySelectorAll('.belm-stat-card').forEach(function(card) {
      var label = card.querySelector('.belm-stat-card__label').textContent.trim();
      cardValues[label] = label === 'Completed' ? doneJobs.filter(completedRecently).length : liveJobs.filter(function(j){return matchesFilter(j,label);}).length;
      card.querySelector('.belm-stat-card__value').textContent = String(cardValues[label]);
      card.setAttribute('role','button'); card.tabIndex=0;
      card.setAttribute('aria-pressed',String(selectedFilter===label));
      card.onclick=function(){selectedFilter=label;renderJobs();document.querySelector('.belm-table').scrollIntoView({block:'nearest'});};
      card.onkeydown=function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();card.click();}};
    });
    syncBlinkIndicators(liveJobs.map(stageFor),cardValues);
    renderInsights();
    var body = document.querySelector('.belm-table tbody');
    if (!body) return;
    var rows = (selectedFilter === 'Completed' ? doneJobs : liveJobs).filter(function(j){return matchesFilter(j,selectedFilter);});
    document.getElementById('liveJobFilter').textContent=selectedFilter+' ('+rows.length+')';
    body.innerHTML = rows.length ? rows.map(function(job){
      var stage=stageFor(job);
      return '<tr><td>'+esc(job.machineLabel||'Machine')+'</td><td>'+esc(job.customer_name||'Customer')+'</td><td>'+esc(job.job_card_no)+'<br><small>'+esc(job.assignedTechnicianName||job.technician_name||'')+'</small></td><td><span class="belm-pill belm-pill--diagnosis">'+esc(stage)+'</span></td><td><button type="button" class="belm-btn-sm belm-btn-sm--solid-green" data-jc-detail="'+esc(job.id)+'">Open Job Card</button>'+(!adminWorkspace?'<a class="belm-btn-sm belm-btn-sm--outline-blue" href="/technician-job-cards/?jobId='+encodeURIComponent(job.id)+'">Work on Job</a>':'')+'</td></tr>';
    }).join('') : '<tr><td colspan="5">No Job Cards in this category.</td></tr>';
  }
  async function loadTechnicianJobs() {
    if (!token) throw new Error('Login required');
    var headers={Authorization:'Bearer '+token};
    var jobs=[];
    if(adminWorkspace){
      var page=1, pages=1;
      do {
        var r=await fetch('/api/job-card-workflow-v814?action=list&state=active&page='+page,{cache:'no-store',headers:headers});
        if(!r.ok)throw new Error('Job Card sync failed ('+r.status+')');
        var data=await r.json();
        if(!Array.isArray(data.items))throw new Error('Invalid Job Card response');
        pages=Number(data.pagination?.pages||1);
        jobs.push(...data.items.filter(j=>j.technicianId).map(j=>({...j,job_card_no:j.jobCardNo,customer_name:j.customerName,technician_name:j.technicianName,current_stage:j.currentStage,started_at:j.startedAt,received_at:j.receivedAt,work_done:j.workDone,test_result:j.finalResult})));
        page++;
      }while(page<=pages);
    }else{
      var response=await fetch('/api/breakdown-workflow/technician-jobs',{cache:'no-store',headers:headers});
      if(!response.ok)throw new Error('Job Card sync failed ('+response.status+')');
      jobs=await response.json();
      if(!Array.isArray(jobs))throw new Error('Invalid Job Card response');
    }
    doneJobs=Array.from(new Map(jobs.filter(j=>String(j.status||'').toUpperCase()==='COMPLETED').map(j=>[String(j.id),j])).values());
    liveJobs=Array.from(new Map(jobs.filter(j=>!['COMPLETED','CANCELLED'].includes(String(j.status||'').toUpperCase())).map(j=>[String(j.id),j])).values());
    renderJobs();
  }
  function showJobError(error){
    document.querySelectorAll('.belm-stat-card__value').forEach(el=>el.textContent='—');
    var body=document.querySelector('.belm-table tbody');
    if(body)body.innerHTML='<tr><td colspan="5">'+esc(error.message)+'</td></tr>';
  }

  async function loadTechnicianCommunications() {
    if (adminWorkspace) {document.querySelector('.belm-comm-list').textContent='Open a Job Card to view its recorded communication and activity history.';return;}
    if (!token) return;
    var response = await fetch('/api/technician-dashboard', {
      cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token }
    });
    if (!response.ok) throw new Error('Communication sync failed (' + response.status + ')');
    var data = await response.json();
    var items = data && Array.isArray(data.communications) ? data.communications : [];
    var list = document.querySelector('.belm-comm-list');
    if (!list) return;

    list.innerHTML = items.length ? items.slice(0, 5).map(function (row) {
      var direction = String(row.direction || '').toUpperCase();
      var iconClass = direction === 'CUSTOMER_TO_BELM' ? 'belm-comm-row__icon--green' : 'belm-comm-row__icon--blue';
      var name = row.customer_name || row.created_by_name || 'BELM';
      var subject = String(row.subject || '').trim();
      var message = String(row.message || '').trim();
      var text = subject && message ? subject + ': ' + message : (message || subject || 'Communication update');
      return '<div class="belm-comm-row">' +
        '<span class="belm-comm-row__icon ' + iconClass + '">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M4 4h16v12H8l-4 4V4z"/></svg>' +
        '</span>' +
        '<div class="belm-comm-row__body">' +
          '<div class="belm-comm-row__top"><span class="belm-comm-row__name">' + esc(name) + '</span><span class="belm-comm-row__time">' + esc(fmtDate(row.created_at)) + '</span></div>' +
          '<div class="belm-comm-row__msg">' + esc(text) + '</div>' +
        '</div>' +
      '</div>';
    }).join('') : '<div class="belm-comm-row"><div class="belm-comm-row__body"><div class="belm-comm-row__msg">No live communication recorded for your assigned Job Cards yet.</div></div></div>';
  }

  function loadLiveDashboard() {
    return Promise.all([loadTechnicianJobs().catch(showJobError), loadTechnicianCommunications()]);
  }

  if(adminWorkspace){
    document.querySelector('.belm-stat-card__hint').textContent='Active jobs allocated to BELM technicians';
    document.querySelectorAll('.belm-nav__item,.belm-panel__link').forEach(function(a){if(/^(My Job Cards|View all)$/i.test(a.textContent.trim())){a.addEventListener('click',function(e){e.preventDefault();selectedFilter='Assigned Jobs';renderJobs();document.querySelector('.belm-table').scrollIntoView({block:'nearest'});});}});
  }
  window.addEventListener('belm-job-card-changed',()=>loadTechnicianJobs().catch(showJobError));
  ensureWorkflowPanel();
  ensureInsights();
  updateStaticNavigation();
  window.setTimeout(updateStaticNavigation, 250);

  if (token) {
    var initialCommList = document.querySelector('.belm-comm-list');
    if (initialCommList) initialCommList.innerHTML = '<div class="belm-comm-row"><div class="belm-comm-row__body"><div class="belm-comm-row__msg">Synchronizing live communication…</div></div></div>';
    var initialJobBody = document.querySelector('.belm-table tbody');
    if (initialJobBody) initialJobBody.innerHTML = '<tr><td colspan="5">Synchronizing live Job Cards…</td></tr>';
  }

  loadLiveDashboard().catch(function (error) { console.warn('BELM technician dashboard live sync:', error); });
  window.setInterval(function () { if (!document.hidden) loadLiveDashboard().catch(function () {}); }, 30000);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) loadLiveDashboard().catch(function () {});
  });
});
