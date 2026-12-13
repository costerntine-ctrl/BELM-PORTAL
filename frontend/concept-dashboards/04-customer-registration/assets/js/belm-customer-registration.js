document.addEventListener('DOMContentLoaded', function () {
  var shell = document.getElementById('belmShell');
  var sidebarToggle = document.getElementById('sidebarToggle');
  var themeToggle = document.getElementById('themeToggle');
  var searchInput = document.querySelector('.belm-search input');
  var token = localStorage.getItem('belm_admin_token') || '';
  var customers = [];

  if (sidebarToggle) sidebarToggle.addEventListener('click', function () { shell.classList.toggle('is-sidebar-open'); });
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

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c];
    });
  }

  // V1037: the logo is set once at registration. PNG copy (card) + faded JPEG copy (PDF watermark).
  function readLogo(file) {
    return new Promise(function (resolve, reject) {
      if (!file || String(file.type || '').indexOf('image/') !== 0) return reject(new Error('Select an image file.'));
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('Could not read the image.')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('Could not open the image.')); };
        img.onload = function () {
          var scale = Math.min(1, 320 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          var w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
          var c = document.createElement('canvas'); c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          var png = c.toDataURL('image/png');
          var big = document.createElement('canvas'); big.width = Math.max(1, img.naturalWidth); big.height = Math.max(1, img.naturalHeight);
          var g = big.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, big.width, big.height); g.globalAlpha = 0.13; g.drawImage(img, 0, 0);
          resolve({ logoData: png, watermarkData: big.toDataURL('image/jpeg', 0.9).replace(/^data:image\/jpeg;base64,/, '') });
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }
  async function saveLogo(customerId, file) {
    var data = await readLogo(file);
    await api('/api/customers/' + encodeURIComponent(customerId) + '/logo', { method:'PUT', body:JSON.stringify(data) });
  }

  async function api(path, options) {
    options = options || {};
    var headers = Object.assign({}, options.headers || {});
    if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    var response = await fetch(path, Object.assign({}, options, {cache:'no-store', headers:headers}));
    var text = await response.text();
    var data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) {}
    if (!response.ok) throw new Error((data && data.error) || 'Request failed.');
    return data;
  }
  function stat(label, value) {
    document.querySelectorAll('.belm-stat-card').forEach(function (card) {
      var l = card.querySelector('.belm-stat-card__label');
      var v = card.querySelector('.belm-stat-card__value');
      if (l && v && l.textContent.trim() === label) v.textContent = String(value);
    });
  }
  function statusHtml(active) {
    return '<span class="belm-status-dot ' + (active ? 'belm-status-dot--active' : 'belm-status-dot--pending') + '">' + (active ? 'Active' : 'Pending') + '</span>';
  }
  function providerLabel(c) {
    return c && c.belmServiceProviderActive ? 'BELM Managed' : 'Self Managed';
  }
  function limitLabel(c) {
    var used = Number(c && c.portalUserCount || 0);
    var limit = c && c.userLimit != null ? Number(c.userLimit) : 3;
    return used + ' / ' + (limit >= 9999 ? 'Unlimited' : (limit > 0 ? limit : 3));
  }
  function actionButtons(customer) {
    var id = encodeURIComponent(customer && customer.id || "");
    return '<div class="belm-action-group">' +
      '<a href="/customers-manager/?customer=' + id + '&view=machines" class="belm-btn-xs belm-btn-xs--view"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>View</a>' +
      '<a href="/customers-manager/?customer=' + id + '&action=edit" class="belm-btn-xs belm-btn-xs--edit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>Edit</a>' +
      '<a href="/customers-manager/?customer=' + id + '&action=reset" class="belm-btn-xs belm-btn-xs--reset"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 4v6h6"/><path d="M20 20v-6h-6"/><path d="M5.5 9A7 7 0 0119 8.5M18.5 15A7 7 0 015 15.5"/></svg>Reset Access</a>' +
      '<a href="/customers-manager/?customer=' + id + '&action=manage" class="belm-btn-xs belm-btn-xs--manage"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.9M4.6 9a1.7 1.7 0 00-.3-1.9"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/></svg>Manage</a>' +
      '</div>';
  }
  function renderRows(list) {
    var tbody = document.querySelector('.belm-table tbody');
    if (!tbody) return;
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:28px">No registered customers yet.</td></tr>';
      return;
    }
    tbody.innerHTML = list.map(function (c) {
      var machines = Array.isArray(c.machines) ? c.machines.length : Number(c.machineCount || 0);
      return '<tr data-customer-id="' + esc(c.id) + '">' +
        '<td>' + esc(c.name || 'Customer') + '</td>' +
        '<td>' + esc(c.address || '—') + '</td>' +
        '<td>' + statusHtml(c.is_active !== 0 && c.isActive !== false) + '</td>' +
        '<td>' + esc(limitLabel(c)) + '</td>' +
        '<td>' + esc(providerLabel(c)) + '</td>' +
        '<td>' + esc(machines) + '</td>' +
        '<td>' + actionButtons(c) + '</td>' +
      '</tr>';
    }).join('');
  }
  async function loadDashboard() {
    if (!token) return;
    try {
      var results = await Promise.allSettled([
        api('/api/customers'),
        api('/api/applications?status=PENDING'),
        api('/api/contracts?action=summary')
      ]);
      customers = results[0].status === 'fulfilled' && Array.isArray(results[0].value) ? results[0].value : [];
      var pendingData = results[1].status === 'fulfilled' ? results[1].value : null;
      var pending = Array.isArray(pendingData) ? pendingData.length : (pendingData && Array.isArray(pendingData.applications) ? pendingData.applications.length : 0);
      var contracts = results[2].status === 'fulfilled' ? Number(results[2].value.activeContracts || results[2].value.active_contracts || 0) : 0;
      var machines = customers.reduce(function (n, c) { return n + (Array.isArray(c.machines) ? c.machines.length : 0); }, 0);
      stat('Active Customers', customers.filter(function (c) { return c.is_active !== 0 && c.isActive !== false; }).length);
      stat('Pending Approval', pending);
      stat('Active Contracts', contracts);
      stat('Registered Machines', machines);
      renderRows(customers);
      if (searchInput) searchInput.dispatchEvent(new Event('input'));
    } catch (error) {
      console.error('Registration dashboard load failed:', error);
    }
  }

  if (searchInput) {
    searchInput.addEventListener('input', function () {
      var q = searchInput.value.trim().toLowerCase();
      document.querySelectorAll('.belm-table tbody tr').forEach(function (row) {
        row.style.display = row.textContent.toLowerCase().indexOf(q) === -1 ? 'none' : '';
      });
    });
  }

  var form = document.getElementById('registerForm');
  if (form) {
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!token) { alert('Login as BELM Workshop Manager before registering a customer.'); return; }
      var companyName = document.getElementById('companyName').value.trim();
      var locationValue = document.getElementById('location').value.trim();
      var email = document.getElementById('email').value.trim();
      var phone = document.getElementById('phone').value.trim();
      if (!companyName || !locationValue || !email || !phone) {
        alert('Company Name, Location, Email and Phone are required.');
        return;
      }
      var serviceProvider = document.getElementById('serviceProvider').value;
      var registrationMode = /self/i.test(serviceProvider) ? 'PORTAL_CWM' : 'TECHNICAL_DEP';
      var userLimitText = document.getElementById('userLimit').value || '3 Users';
      var userLimit = /unlimited/i.test(userLimitText) ? 9999 : (parseInt(userLimitText, 10) || 3);
      var contractStart = document.getElementById('contractStart').value || '';
      var contractEnd = document.getElementById('contractEnd').value || '';
      if ((contractStart && !contractEnd) || (!contractStart && contractEnd)) {
        alert('Enter both Contract Start and Contract End, or leave both empty.');
        return;
      }
      var submit = form.querySelector('button[type="submit"]');
      var oldText = submit.textContent;
      submit.disabled = true;
      submit.lastChild.textContent = ' Saving...';
      try {
        var result = await api('/api/customers', {
          method:'POST',
          body:JSON.stringify({
            name:companyName,
            address:locationValue,
            tinNumber:document.getElementById('tin').value.trim(),
            vrn:document.getElementById('vrn').value.trim(),
            email:email,
            phone:phone,
            registrationMode:registrationMode,
            userLimit:userLimit
          })
        });
        var contractNote = '';
        if (contractStart && contractEnd && result && result.id) {
          var contractNumber = 'BELM-' + new Date().getFullYear() + '-' + String(result.id).replace(/-/g, '').slice(0, 8).toUpperCase();
          try {
            await api('/api/contracts', {
              method:'POST',
              body:JSON.stringify({
                customerId:result.id,
                contractNumber:contractNumber,
                title:'Service & Maintenance Contract',
                startDate:contractStart,
                endDate:contractEnd,
                slaResponseHours:24,
                preventiveMaintenanceIncluded:true,
                labourIncluded:true,
                partsIncluded:false
              })
            });
            contractNote = '\nContract: ' + contractNumber + ' (' + contractStart + ' to ' + contractEnd + ')';
          } catch (contractError) {
            contractNote = '\nIMPORTANT: Customer was created, but contract creation needs attention: ' + (contractError.message || 'contract could not be saved');
          }
        }
        var logoNote = '';
        var logoInput = document.getElementById('companyLogo');
        if (logoInput && logoInput.files && logoInput.files[0] && result && result.id) {
          try { await saveLogo(result.id, logoInput.files[0]); logoNote = '\nLogo: saved'; }
          catch (logoError) { logoNote = '\nIMPORTANT: Customer was created, but the logo was not saved: ' + (logoError.message || 'try again from Customers'); }
        }
        var info = result.portalLoginInfo || {};
        var modeLabel = registrationMode === 'PORTAL_CWM' ? 'Customer Workshop Portal' : 'BELM Managed';
        var message = 'CUSTOMER REGISTERED SUCCESSFULLY\n\n' +
          'Company: ' + companyName + '\n' +
          'Service Mode: ' + modeLabel + '\n' +
          'Portal ID: ' + (info.portalId || '—') + '\n' +
          'Temporary Password: ' + (info.temporaryPassword || '—') + '\n' +
          'Recovery Code: ' + (info.recoveryCode || '—') + '\n' +
          'Portal URL: ' + (info.portalUrl || info.portalLink || '—') + contractNote + logoNote;
        try { await navigator.clipboard.writeText(message); } catch (_) {}
        alert(message + '\n\nCredentials were also copied where browser permission allows.');
        form.reset();
        await loadDashboard();
      } catch (error) {
        alert(error.message || 'Could not register customer.');
      } finally {
        submit.disabled = false;
        submit.lastChild.textContent = oldText.replace(/^\s*/, ' ');
      }
    });
  }

  // V1066: View / Edit / Reset / Manage (incl. Delete) open over this page, so after a delete the admin
  // stays in Customer Registration & Management and the list refreshes, instead of landing in Customers & Machines.
  function closeCustomerOverlay() {
    var o = document.getElementById('belmCustomerOverlay');
    if (o) o.remove();
    document.body.style.overflow = '';
    loadDashboard();
  }
  document.addEventListener('click', function (event) {
    var a = event.target.closest && event.target.closest('.belm-action-group a[href^="/customers-manager/"]');
    if (!a || event.ctrlKey || event.metaKey || event.shiftKey || event.button) return;
    event.preventDefault();
    var old = document.getElementById('belmCustomerOverlay'); if (old) old.remove();
    var href = a.getAttribute('href');
    var url = href + (href.indexOf('?') >= 0 ? '&' : '?') + 'embed=1';
    var o = document.createElement('div');
    o.id = 'belmCustomerOverlay';
    // The persistent sidebar sits above everything: start the window to its right so nothing hides under it.
    var rail = 0;
    if (document.body.classList.contains('belm-persistent-ready') && window.innerWidth > 767) {
      rail = parseInt(getComputedStyle(document.body).getPropertyValue('--belm-rail-width'), 10) || 248;
    }
    o.style.cssText = 'position:fixed;top:0;right:0;bottom:0;left:' + rail + 'px;z-index:99999;background:rgba(5,12,24,.78);display:flex;align-items:stretch;justify-content:center;padding:18px';
    o.innerHTML = '<div style="position:relative;flex:1;max-width:1400px;background:#0b1728;border-radius:14px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.6)">' +
      '<button type="button" id="belmCustomerOverlayClose" style="position:absolute;top:10px;right:12px;z-index:2;border:0;border-radius:10px;padding:8px 14px;font-weight:800;cursor:pointer;background:#f5b301;color:#102542">Close &#10005;</button>' +
      '<iframe title="Customer" style="width:100%;height:100%;border:0" src="' + url.replace(/"/g, '&quot;') + '"></iframe></div>';
    document.body.appendChild(o);
    document.body.style.overflow = 'hidden';
    document.getElementById('belmCustomerOverlayClose').addEventListener('click', closeCustomerOverlay);
    o.addEventListener('click', function (e) { if (e.target === o) closeCustomerOverlay(); });
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && document.getElementById('belmCustomerOverlay')) closeCustomerOverlay(); });

  loadDashboard();
});
