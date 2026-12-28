/* V1101 - The dashboard shows only the Financial Snapshot. Every other section is a full page of its own with its own
   link (?view=accounts, ?view=vat ...): nothing is laid over the dashboard, and Back returns to it.
   The sections keep their ids, so all existing scripts keep working. */
(function () {
  'use strict';
  var bar = document.getElementById('bankJumpbar'), page = document.querySelector('.management-shell');
  if (!bar || !page) return;
  var debt = document.getElementById('debtProfitSection');
  if (debt && !document.getElementById('secDebt')) debt.id = 'secDebt';
  function sizeTop() {
    var h = document.querySelector('.management-topbar'), v = 0;
    if (h && /fixed|sticky/.test(getComputedStyle(h).position)) v = Math.round(h.getBoundingClientRect().height);
    document.documentElement.style.setProperty('--bank-topbar-h', v + 'px');
  }
  sizeTop(); window.addEventListener('resize', sizeTop);

  // view name in the link -> [section, page title]
  var PAGES = {
    accounts: ['secAccounts', 'Bank Accounts'], debt: ['secDebt', 'Debt & Profit'], vat: ['secVat', 'VAT & TRA'],
    review: ['financeReviewPanel', 'Financial Review'], withdrawals: ['secWithdrawals', 'Withdrawals'],
    audit: ['secAudit', 'Bank Audit'], 'customer-debt': ['secCustomerDebt', 'Customer Debt']
  };
  var ALIAS = { deposits: 'accounts', transactions: 'withdrawals', reconciliation: 'review', approvals: 'audit' };
  var baseTitle = document.title;
  var head = document.createElement('div');
  head.className = 'bank-page-head';
  head.innerHTML = '<button type="button" id="bankPageBack">← Bank Dashboard</button><h1 id="bankPageTitle"></h1>';
  page.prepend(head);
  var title = head.querySelector('h1'), select = document.getElementById('accountSelect'), alertBox = document.getElementById('pageAlert');

  function viewNow() {
    var v = new URLSearchParams(location.search).get('view') || '';
    v = ALIAS[v] || v;
    if (PAGES[v]) return v;
    var id = location.hash.slice(1);
    if (id === 'debtProfitSection') id = 'secDebt';
    return nameOf(id);
  }
  function nameOf(id) { for (var k in PAGES) if (PAGES[k][0] === id) return k; return ''; }
  function urlOf(view) {
    var p = new URLSearchParams(location.search);
    if (view) p.set('view', view); else p.delete('view');
    var q = p.toString();
    return location.pathname + (q ? '?' + q : '');
  }
  // With one bank account there is nothing to choose: show it at once.
  function pickOnlyAccount() {
    if (!select || select.value) return;
    var real = Array.prototype.filter.call(select.options, function (o) { return o.value; });
    if (real.length === 1) { select.value = real[0].value; select.dispatchEvent(new Event('change', { bubbles: true })); }
  }
  function render() {
    var view = viewNow();
    document.body.classList.toggle('bank-page-open', !!view);
    for (var k in PAGES) { var s = document.getElementById(PAGES[k][0]); if (s) s.classList.toggle('bank-page-current', k === view); }
    title.textContent = view ? PAGES[view][1] : '';
    document.title = view ? PAGES[view][1] + ' — Bank Controller' : baseTitle;
    if (alertBox) alertBox.className = 'alert hidden';
    if (view === 'accounts') pickOnlyAccount();
    if (view === 'customer-debt' && window.belmOpenCustomerDebt) window.belmOpenCustomerDebt();
    window.scrollTo(0, 0);
  }
  function open(id) {
    var view = nameOf(id);
    if (!view) return false;
    if (view !== viewNow()) history.pushState({ bankPage: true }, '', urlOf(view));
    render();
    return true;
  }
  document.getElementById('bankPageBack').addEventListener('click', function () {
    if (history.state && history.state.bankPage) history.back();
    else { history.replaceState(null, '', urlOf('')); render(); }
  });
  window.addEventListener('popstate', render);
  window.belmBankPage = open;

  // Real links: they can also be opened in a new tab.
  Array.prototype.forEach.call(bar.querySelectorAll('a[href^="#"]'), function (a) {
    var id = a.getAttribute('href').slice(1);
    a.href = urlOf(nameOf(id));
    a.addEventListener('click', function (e) {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (open(id)) e.preventDefault();
    });
  });
  if (select) new MutationObserver(function () { if (viewNow() === 'accounts') pickOnlyAccount(); }).observe(select, { childList: true });

  function click(id) { var b = document.getElementById(id); if (b) b.click(); }
  var w = document.getElementById('quickAddWithdrawal'), a = document.getElementById('quickAddAccount');
  if (w) w.addEventListener('click', function () {
    pickOnlyAccount();
    if (select && !select.value) {
      open('secAccounts');
      if (alertBox) { alertBox.textContent = 'Select a bank account first, then press Record Withdrawal.'; alertBox.className = 'alert error'; setTimeout(function () { alertBox.className = 'alert hidden'; }, 5000); }
      return;
    }
    click('addWithdrawalButton');
  });
  if (a) a.addEventListener('click', function () { click('addAccountButton'); });
  render();
})();
