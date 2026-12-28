/* V1103 - One red Back button, always at the top left of the page (beside Menu on a phone).
   Pages keep their own Back control and its behaviour; it is only moved out of sight and this button presses it.
   When a page has opened something inside itself (a record, a section), Back closes that first. */
(function () {
  'use strict';
  if (window.__belmBackButton || /^\/(?:login|forgot-password)(?:\/|$)/.test(location.pathname)) return;
  window.__belmBackButton = true;
  var HEAD = 'header,.topbar,.management-topbar,.topheader,.head,.belm-topbar', button, target = null, timer = 0;

  function isBack(el) {
    var t = String(el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!t || t.length > 60 || !(/^[←⬅]\s*\S/.test(t) || /^back(?: to .+)?$/i.test(t))) return false;
    // "← Previous ... Next →" turns pages of a list; it is not Back.
    return !/previous/i.test(t) && !(el.parentElement && Array.prototype.some.call(el.parentElement.children, function (x) { return x !== el && /^(?:A|BUTTON)$/.test(x.tagName) && /→\s*$/.test(x.textContent || ''); }));
  }
  function shown(el) { return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'; }
  function mark(el, name, on) { if (el.classList.contains(name) !== on) el.classList.toggle(name, on); }

  function scan() {
    timer = 0;
    if (!document.body) return;
    var all = Array.prototype.filter.call(document.querySelectorAll('a,button'), function (el) { return el !== button && !el.closest('#belmPersistentNav,.belm-replaced-sidebar') && isBack(el); });
    var live = all.filter(shown), page = live.filter(function (el) { return !el.closest('dialog,[role=dialog]'); });
    var outer = page.filter(function (el) { return el.id === 'belmContextBackV763' || el.closest(HEAD); }), inner = page.filter(function (el) { return outer.indexOf(el) < 0; });
    target = inner[inner.length - 1] || outer.filter(function (el) { return el.id !== 'belmContextBackV763'; })[0] || outer[0] || null;
    all.forEach(function (el) { var away = !!target && (el === target || outer.indexOf(el) >= 0); mark(el, 'belm-back-away', away); mark(el, 'belm-back-red', !away); if (away && el.tabIndex !== -1) el.tabIndex = -1; else if (!away && el.getAttribute('tabindex') === '-1') el.removeAttribute('tabindex'); });
    if (button.hidden === !!target) button.hidden = !target;
    mark(document.body, 'belm-has-back', !!target);
    if (target) room();
  }
  // Keep the page title clear of the button: move the header text to the right, or start the page lower when it has no header bar.
  function room() {
    var phone = innerWidth < 768, own = !phone && !document.body.classList.contains('belm-persistent-ready') && Array.prototype.find.call(document.querySelectorAll(HEAD), function (el) { var h = el.getBoundingClientRect(); return shown(el) && !el.closest('dialog') && h.top + scrollY <= 24 && h.left >= 150 && h.left <= 340 && h.right >= innerWidth - 24; });
    // A page with its own side menu: start beside that menu, not on top of it.
    var menu = phone && document.getElementById('belmPersistentMenu'), m = menu && shown(menu) && menu.getBoundingClientRect();
    var x = m ? Math.round(m.right + 8) + 'px' : own ? Math.round(own.getBoundingClientRect().left + 14) + 'px' : ''; if (button.style.left !== x) button.style.left = x;
    var r = button.getBoundingClientRect(), bar = null;
    if (!phone) Array.prototype.some.call(document.querySelectorAll(HEAD), function (el) {
      if (el.closest('dialog,#belmPersistentNav') || !shown(el)) return false;
      var h = el.getBoundingClientRect(), top = h.top + (getComputedStyle(el).position === 'fixed' || getComputedStyle(el).position === 'sticky' ? 0 : scrollY);
      if (document.body.classList.contains('belm-back-strip')) top -= 54;
      if (top <= 24 && h.left <= r.left && h.height <= 170 && h.width >= (innerWidth - r.left) * .6) { bar = el; return true; }
      return false;
    });
    clear(bar);
    if (bar) {
      var need = Math.round(r.right - bar.getBoundingClientRect().left + 18) + 'px';
      if (bar.style.getPropertyValue('padding-left') !== need) { bar.setAttribute('data-belm-back-room', ''); bar.style.setProperty('box-sizing', 'border-box', 'important'); bar.style.setProperty('padding-left', need, 'important'); }
    }
    mark(document.body, 'belm-back-strip', !bar && !(phone && document.body.classList.contains('belm-persistent-ready')));
  }
  function clear(keep) { Array.prototype.forEach.call(document.querySelectorAll('[data-belm-back-room]'), function (el) { if (el !== keep) { el.style.removeProperty('padding-left'); el.style.removeProperty('box-sizing'); el.removeAttribute('data-belm-back-room'); } }); }
  function soon() { if (!timer) timer = setTimeout(scan, 80); }
  function boot() {
    var css = document.createElement('style');
    css.textContent = '#belmBackButton,.belm-back-red{background:#c62828!important;border:1px solid #c62828!important;color:#fff!important}#belmBackButton:hover,.belm-back-red:hover{background:#a81f1f!important}'
      + '#belmBackButton{position:fixed;top:10px;left:14px;z-index:2147482000;display:inline-flex;align-items:center;min-height:40px;margin:0;padding:8px 16px;border-radius:10px;font:800 14px/1.2 Inter,Arial,sans-serif;cursor:pointer;white-space:nowrap}#belmBackButton[hidden]{display:none}#belmBackButton:focus-visible{outline:3px solid #6ea8ff;outline-offset:2px}'
      + 'body.belm-persistent-ready #belmBackButton{left:calc(var(--belm-rail-width,248px) + 14px)}'
      + '.belm-back-away{position:absolute!important;width:1px!important;height:1px!important;min-width:0!important;min-height:0!important;margin:0!important;padding:0!important;border:0!important;overflow:hidden!important;clip-path:inset(50%)!important;white-space:nowrap!important;pointer-events:none!important}'
      + 'body.belm-back-strip{padding-top:60px!important}'
      + '@media(max-width:767px){#belmBackButton,body.belm-persistent-ready #belmBackButton{top:8px;left:8px;min-height:38px;padding:8px 14px}body.belm-persistent-ready #belmBackButton{left:104px}body.belm-persistent-open #belmBackButton{display:none}}'
      + '@media print{#belmBackButton{display:none!important}body.belm-back-strip{padding-top:0!important}}';
    document.head.appendChild(css);
    button = document.createElement('button'); button.id = 'belmBackButton'; button.type = 'button'; button.textContent = '← Back'; button.hidden = true;
    button.onclick = function () { scan(); if (target) target.click(); soon(); };
    document.body.appendChild(button);
    scan();
    new MutationObserver(soon).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'style', 'open'] });
    addEventListener('resize', soon);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
