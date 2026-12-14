/* V1075 - jump bar: smooth scroll, active section highlight, quick actions. */
(function () {
  'use strict';
  var bar = document.getElementById('bankJumpbar');
  if (!bar) return;
  var alias = document.getElementById('debtProfitSection');
  if (alias && !document.getElementById('secDebt')) alias.id = 'secDebt';
  function sizeTop() {
    var h = document.querySelector('.management-topbar'), v = 0;
    if (h && /fixed|sticky/.test(getComputedStyle(h).position)) v = Math.round(h.getBoundingClientRect().height);
    document.documentElement.style.setProperty('--bank-topbar-h', v + 'px');
  }
  sizeTop(); window.addEventListener('resize', sizeTop);
  var links = Array.prototype.slice.call(bar.querySelectorAll('a[href^="#"]'));
  function target(a) { return document.getElementById(a.getAttribute('href').slice(1)); }
  links.forEach(function (a) {
    a.addEventListener('click', function (e) {
      var t = target(a); if (!t) return;
      e.preventDefault();
      t.scrollIntoView({ behavior: 'smooth', block: 'start' });
      history.replaceState(null, '', '#' + t.id);
    });
  });
  function mark() {
    var current = null, y = 160;
    links.forEach(function (a) { var t = target(a); if (t && t.getBoundingClientRect().top <= y) current = a; });
    links.forEach(function (a) { a.classList.toggle('is-active', a === (current || links[0])); });
  }
  window.addEventListener('scroll', mark, { passive: true });
  mark();
  function click(id) { var b = document.getElementById(id); if (b) b.click(); }
  var w = document.getElementById('quickAddWithdrawal'), a = document.getElementById('quickAddAccount');
  if (w) w.addEventListener('click', function () {
    var sel = document.getElementById('accountSelect');
    if (sel && !sel.value) {
      var acc = document.getElementById('secAccounts');
      if (acc) acc.scrollIntoView({ behavior: 'smooth', block: 'start' });
      var pa = document.getElementById('pageAlert');
      if (pa) { pa.textContent = 'Select a bank account first, then press Record Withdrawal.'; pa.className = 'alert error'; setTimeout(function () { pa.className = 'alert hidden'; }, 5000); }
      return;
    }
    click('addWithdrawalButton');
  });
  if (a) a.addEventListener('click', function () { click('addAccountButton'); });
})();
