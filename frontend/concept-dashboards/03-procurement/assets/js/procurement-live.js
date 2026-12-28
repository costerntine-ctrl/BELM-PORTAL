/* V1102 - Procurement dashboard: live purchases only, no sample rows. */
(function () {
  'use strict';
  var box = document.getElementById('procurementLive'), token = localStorage.getItem('belm_admin_token') || '';
  if (!box || !token) return;
  var LABEL = { SOURCING: 'Getting quotations', APPROVAL: 'Waiting Finance', APPROVED: 'Ready to order', ORDERED: 'Ordered', IN_TRANSIT: 'In transit' };
  var SHIP = { SHIPPED: 'Shipped', AT_PORT: 'Arrived in Dar', CUSTOMS: 'In customs', TO_STORE: 'On the way to Store' };
  // Admin opens this page as "Procurement"; keep that menu on the next page too.
  var ctx = new URLSearchParams(location.search).get('roleContext') || 'procurement';
  function url(q) { return '/procurement-flow/?' + (q ? q + '&' : '') + 'roleContext=' + encodeURIComponent(ctx); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function day(v) { if (!v) return ''; var d = new Date(String(v).length === 10 ? v + 'T00:00:00' : v); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); }
  function open(r) { return esc(url('source=' + r.source + '&id=' + encodeURIComponent(r.id))); }
  function mach(r) { return [r.customer || 'BELM stock', r.machine ? r.machine + (r.fleetNumber ? ' #' + r.fleetNumber : '') : ''].filter(Boolean).join(' · '); }
  function card(title, href, link, body) { return '<section class="pf-card"><div class="pf-cardhead"><h2>' + title + '</h2><a class="pf-btn alt" href="' + esc(href) + '">' + link + '</a></div>' + body + '</section>'; }
  function none(t) { return '<p class="pf-empty">' + t + '</p>'; }
  var busy = false, shown = false;
  async function load() {
    if (busy) return; busy = true;
    try {
      var res = await fetch('/api/procurement-flow?action=list', { cache: 'no-store', headers: { Authorization: 'Bearer ' + token } }), d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Purchases could not be loaded.');
      var L = d.items, by = function () { var a = Array.prototype.slice.call(arguments); return L.filter(function (r) { return a.includes(r.stage); }); };
      var src = by('SOURCING'), bare = src.filter(function (r) { return !r.quotes.length; }), quoted = src.filter(function (r) { return r.quotes.length; }), way = by('ORDERED', 'IN_TRANSIT').sort(function (a, b) { return String(a.expectedAt || '9').localeCompare(String(b.expectedAt || '9')); });
      var todo = L.filter(function (r) { return r.stage === 'SOURCING' || r.stage === 'APPROVED' || r.overdue; }).slice(0, 8);
      box.innerHTML = '<nav class="pf-line" aria-label="Purchases by step">' + [['', bare.length, 'To source', 'Procurement'], ['proforma', quoted.length, 'Pending proforma', 'Procurement'], ['approval', by('APPROVAL').length, 'Finance approval', 'Finance / Accounts'], ['orders', by('APPROVED').length, 'Ready to order', 'Procurement'], ['delivery', way.length, 'Awaiting delivery', d.overdue ? d.overdue + ' overdue' : 'Store Keeper receives']].map(function (x) { return '<a href="' + esc(url(x[0] && 'view=' + x[0])) + '"><b>' + x[1] + '</b><span>' + x[2] + '</span><small>' + x[3] + '</small></a>'; }).join('') + '</nav>'
        + card('Your next actions', url('view=all'), 'All purchases', todo.length ? '<div class="pf-table-wrap"><table class="pf-table pf-list"><thead><tr><th>Item</th><th>For</th><th>Quantity</th><th>Requested</th><th>Status</th><th></th></tr></thead><tbody>' + todo.map(function (r) {
          return '<tr><td><b>' + esc(r.item) + '</b>' + (r.urgent ? ' <span class="pf-pill bad">Urgent</span>' : '') + '<small>' + esc([r.partNumber, r.reference].filter(Boolean).join(' · ')) + '</small></td><td>' + esc(mach(r)) + '</td><td class="pf-num" data-l="Quantity">' + Number(r.quantity) + ' ' + esc(r.unit) + '</td><td class="pf-num" data-l="Requested">' + esc(day(r.requestedAt)) + '</td><td>' + (r.overdue ? '<span class="pf-pill bad">Delivery overdue</span>' : r.returnedNote && r.stage === 'SOURCING' ? '<span class="pf-pill bad">Returned by Finance</span>' : '<span class="pf-pill' + (r.stage === 'SOURCING' ? ' wait' : ' good') + '">' + LABEL[r.stage] + '</span>') + '</td><td><a class="pf-btn" href="' + open(r) + '">' + (r.overdue ? 'Follow up' : r.stage === 'APPROVED' ? 'Create PO' : r.quotes.length ? 'Compare quotations' : 'Add quotation') + '</a></td></tr>';
        }).join('') + '</tbody></table></div>' : none('Nothing is waiting for Procurement now.'))
        + '<div class="pf-two">' + card('With Finance', url('view=approval'), 'View all', by('APPROVAL').slice(0, 4).map(function (r) { return '<div class="pf-item"><div><b>' + esc(r.item) + '</b><small>' + esc((r.supplier || 'No supplier') + ' · submitted ' + day(r.submittedAt)) + '</small></div><a class="pf-btn alt" href="' + open(r) + '">Open</a></div>'; }).join('') || none('No purchase is waiting for Finance.'))
        + card('Delivery tracking', url('view=delivery'), 'View all', way.slice(0, 4).map(function (r) { return '<div class="pf-item"><div><b>' + esc(r.item) + '</b><small>' + esc([r.poNumber, r.supplier, r.expectedAt ? 'expected ' + day(r.expectedAt) : 'no date'].filter(Boolean).join(' · ')) + '</small></div><span class="pf-pill' + (r.overdue ? ' bad' : '') + '">' + (r.overdue ? 'Overdue' : SHIP[r.shipStep] || LABEL[r.stage]) + '</span><a class="pf-btn alt" href="' + open(r) + '">Open</a></div>'; }).join('') || none('No delivery is expected now.')) + '</div>';
      shown = true;
    } catch (e) { if (!shown) box.innerHTML = '<p class="pf-note bad">' + esc(e.message) + '</p>'; }
    busy = false;
  }
  load(); setInterval(function () { if (!document.hidden) load(); }, 45000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); }); window.addEventListener('pageshow', function (e) { if (e.persisted) load(); });
})();
