/* V1071 - Financial Snapshot cards are real buttons: each one opens the page that explains its number.
   Works on cards from app.js and on the ones other scripts add (VAT balance, inventory), so it only reads their label. */
(function () {
  'use strict';
  var box = document.getElementById('companyMetrics');
  if (!box) return;
  // [label contains, order, where it goes, hint]
  var MAP = [
    ['BANK BALANCE', 1, 'secAccounts', 'Select & manage account'],
    ['PAYMENTS', 2, 'secAccounts', 'Account analysis'],
    ['EXPENSES', 3, 'financeReviewPanel', 'Financial review'],
    ['WITHDRAWALS', 4, 'secWithdrawals', 'Withdrawal records'],
    ['CUSTOMER DEBT', 5, 'secCustomerDebt', 'Who owes, invoice by invoice'],
    ['OUTPUT VAT', 6, 'secVat', 'VAT & TRA ledger'],
    ['VAT BALANCE', 7, 'secVat', 'VAT & TRA ledger'],
    ['COST OF GOODS', 8, 'secDebt', 'Company debt & profit'],
    ['OPERATING', 9, 'secDebt', 'Company debt & profit'],
    ['INVENTORY', 10, '/concept-dashboards/06-storekeeper/', 'Open Store & Inventory']
  ];
  function find(label) {
    label = (label || '').toUpperCase();
    for (var i = 0; i < MAP.length; i++) if (label.indexOf(MAP[i][0]) >= 0) return MAP[i];
    return null;
  }
  function enhance() {
    box.querySelectorAll('.metric-card').forEach(function (card) {
      if (card.dataset.metricBtn === '1') return;
      var span = card.querySelector('span');
      var m = find(span && span.textContent);
      if (!m) return;
      card.dataset.metricBtn = '1';
      card.dataset.go = m[2];
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.classList.add('clickable', 'metric-button');
      card.style.order = String(m[1]);
      var hint = document.createElement('small');
      hint.className = 'metric-go';
      hint.textContent = m[3] + ' ›';
      card.appendChild(hint);
    });
  }
  function go(card) {
    var to = card.dataset.go || '';
    if (to.charAt(0) === '/') { window.location.href = to; return; }
    if (typeof window.belmBankPage === 'function') window.belmBankPage(to);
  }
  box.addEventListener('click', function (e) {
    var card = e.target.closest('.metric-button');
    if (card) go(card);
  });
  box.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var card = e.target.closest('.metric-button');
    if (!card) return;
    e.preventDefault();
    go(card);
  });
  new MutationObserver(enhance).observe(box, { childList: true });
  enhance();
})();
