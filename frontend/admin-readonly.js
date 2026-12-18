/* V1080 - "Interact Roles": when an Admin (BELM or customer) opens another role's workspace
   (HOD, Technician, Machine Operator, Procurement, Store, Finance, Emergency Contact) the view is READ-ONLY:
   the Admin can read and download (PDF / CSV / print) but cannot add, edit, delete, approve or send. */
(function () {
  'use strict';
  // V1083: switched OFF while the other roles are being completed (Admin can edit everywhere again).
  // Set to true to turn the read-only guard back on in Interact Roles.
  var ENABLED = false;
  if (!ENABLED) return;
  try {
    if (window.__belmReadOnlyGuard || window.top !== window.self) return;
    var qs = new URLSearchParams(location.search);
    if (qs.get('embed') === '1') return;
    var path = location.pathname;
    if (/^\/(?:login|logout|customer-app|forgot-password|reset-password|portal-v2)(?:[/.]|$)/.test(path)) return;
    var active = localStorage.getItem('belm_active_account_type') || '';
    var pref = { admin: 'belm_admin_token', technician: 'belm_tech_token', customer: 'belm_customer_token', operator: 'belm_operator_token' }[active];
    var token = [pref, 'belm_admin_token', 'belm_tech_token', 'belm_customer_token', 'belm_operator_token'].filter(Boolean).map(function (k) { return localStorage.getItem(k); }).find(Boolean);
    if (!token) return;
    var u; try { var raw = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); u = JSON.parse(atob(raw + '='.repeat((4 - raw.length % 4) % 4))); } catch (e) { return; }
    var isAdmin = (u.type === 'staff' && /^super admin$/i.test(String(u.roleName || '')) && !u.isCustomerManaged) ||
                  (u.type === 'customer' && /^(owner|admin|customer_admin)$/i.test(String(u.customerRole || u.actorType || 'owner')));
    if (!isAdmin) return;
    var ROLE_PATHS = [
      ['workshop', ['/concept-dashboards/11-workshop-manager/', '/customer-workshop-manager/']],
      ['technician', ['/concept-dashboards/02-technician/', '/customer-technician-dashboard/']],
      ['operator', ['/concept-dashboards/07-operator/', '/customer-operator-dashboard/']],
      ['procurement', ['/concept-dashboards/03-procurement/', '/customer-procurement-dashboard/']],
      ['store', ['/concept-dashboards/06-storekeeper/', '/customer-store-dashboard/']],
      ['finance', ['/concept-dashboards/09-finance-accounts/', '/customer-finance/']]
    ];
    var READ_ROLES = ['workshop', 'technician', 'operator', 'procurement', 'store', 'finance'];
    var ctx = qs.get('roleContext') || '';
    var byPath = '';
    ROLE_PATHS.forEach(function (r) { r[1].forEach(function (p) { if (path === p.slice(0, -1) || path.indexOf(p) === 0) byPath = r[0]; }); });
    var role = byPath || ctx;
    var readOnly = READ_ROLES.indexOf(role) >= 0 || /^\/emergency-contact(?:\/|$)/.test(path);
    // Admin's own dashboard stays fully editable.
    if (/^\/(?:concept-dashboards\/01-admin-home|customer-admin-dashboard)(?:\/|$)/.test(path)) readOnly = false;
    if (!readOnly) return;
    window.__belmReadOnlyGuard = true;
    window.__belmReadOnly = true;

    var MSG = 'Read-only view: Admin can read and download here, not edit.';
    function toast() {
      try {
        var t = document.getElementById('belmReadOnlyToast');
        if (!t) {
          t = document.createElement('div'); t.id = 'belmReadOnlyToast';
          t.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;background:#0a2a63;color:#fff;border:2px solid #ffe400;border-radius:12px;padding:12px 18px;font:700 14px system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.4);max-width:92vw';
          (document.body || document.documentElement).appendChild(t);
        }
        t.textContent = '🔒 ' + MSG; t.style.display = 'block';
        clearTimeout(t._h); t._h = setTimeout(function () { t.style.display = 'none'; }, 3500);
      } catch (e) {}
    }
    // Allowed writes: sign-out, personal display preferences, and file generation / download endpoints.
    function allowed(urlStr) {
      try {
        var p = new URL(urlStr, location.origin);
        if (p.origin !== location.origin || p.pathname.indexOf('/api/') !== 0) return true;
        if (/^\/api\/(?:auth\/(?:logout|sign-out)|preferences|language-preferences)(?:\/|$)/.test(p.pathname)) return true;
        if (/(?:pdf|csv|export|download|print)(?:[/?.-]|$)/i.test(p.pathname)) return true;
        return false;
      } catch (e) { return true; }
    }
    var origFetch = window.fetch;
    if (origFetch) window.fetch = function (input, init) {
      var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && !allowed(url)) {
        toast();
        return Promise.resolve(new Response(JSON.stringify({ error: MSG }), { status: 403, headers: { 'Content-Type': 'application/json' } }));
      }
      return origFetch.apply(this, arguments);
    };
    var XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, url) { this.__ro = { m: String(m).toUpperCase(), u: String(url) }; return XO.apply(this, arguments); };
    XMLHttpRequest.prototype.send = function () {
      var r = this.__ro;
      if (r && r.m !== 'GET' && r.m !== 'HEAD' && !allowed(r.u)) { toast(); try { this.abort(); } catch (e) {} return; }
      return XS.apply(this, arguments);
    };

    function boot() {
      // Banner
      if (!document.getElementById('belmReadOnlyBanner')) {
        var b = document.createElement('div'); b.id = 'belmReadOnlyBanner';
        b.textContent = '🔒 Read-only view · Admin can read and download (PDF / CSV / print) — editing is disabled in Interact Roles';
        b.style.cssText = 'position:fixed;right:12px;top:8px;z-index:2147483000;background:#ffe400;color:#0a2a63;border-radius:999px;padding:6px 14px;font:800 12px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.3);pointer-events:none;max-width:70vw';
        document.body.appendChild(b);
      }
      var st = document.createElement('style');
      st.textContent = '[data-belm-ro="1"]{opacity:.42!important;cursor:not-allowed!important;filter:grayscale(.5)}';
      document.head.appendChild(st);
      var WRITE = /^\s*(?:\+\s*)?(?:save|add|new|create|delete|remove|approve|reject|decline|submit|send|edit|update|issue|record|assign|confirm|register|complete|resolve|adjust|stock|request|issue|receive|start|reset|clear|forget|upload|mark|cancel request|post|pay|apply|generate invoice|convert|restore|merge|disable|enable|activate|deactivate)\b/i;
      var SAFE = /(?:download|print|pdf|csv|export|extract|view|open|refresh|filter|search|close|back|cancel|reset filter|clear filter|show|hide|toggle|next|previous|page|sort|report|history|details|light mode|dark mode|log out|logout)/i;
      function mark(root) {
        (root.querySelectorAll ? root.querySelectorAll('button,input[type=submit],a.button,a.btn,a[role=button]') : []).forEach(function (el) {
          if (el.dataset.belmRo || el.closest('#belmPersistentRail,.belm-persistent-rail,nav.belm-persistent-nav,#belmReadOnlyBanner')) return;
          if (el.hasAttribute('data-readonly-allow')) return;
          var txt = (el.textContent || el.value || '').replace(/\s+/g, ' ').trim();
          if (!txt || txt.length > 60) return;
          var isSubmit = el.type === 'submit';
          if ((WRITE.test(txt) && !/^\s*(?:view|open|print|download)/i.test(txt)) || (isSubmit && !SAFE.test(txt))) {
            if (/^\s*(?:close|cancel)\b/i.test(txt)) return;
            el.dataset.belmRo = '1'; el.title = MSG; el.setAttribute('aria-disabled', 'true');
          }
        });
      }
      mark(document);
      new MutationObserver(function (ms) { ms.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType === 1) mark(n); }); }); })
        .observe(document.body, { childList: true, subtree: true });
      // Block clicks on marked controls and every non-GET form submit.
      document.addEventListener('click', function (e) {
        var el = e.target.closest && e.target.closest('[data-belm-ro="1"]');
        if (el) { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); toast(); }
      }, true);
      document.addEventListener('submit', function (e) {
        var f = e.target; var m = String((f && f.method) || 'get').toLowerCase();
        if (m !== 'get' && !(f.hasAttribute && f.hasAttribute('data-readonly-allow'))) { e.preventDefault(); e.stopPropagation(); toast(); }
      }, true);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  } catch (err) { /* never break a page */ }
})();
