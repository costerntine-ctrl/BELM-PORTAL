/* Shared personal controls for every signed-in dashboard. */
(function () {
  'use strict';
  if (window.__belmDashboardPreferences) return;
  window.__belmDashboardPreferences = true;
  // Dock the settings launcher inside the page header (icon only) so it never covers page content.
  const HEADER_TARGETS = ['.belm-header-actions','.belm-header__actions','.header-actions','.top-actions','.topbar-actions','header.management-topbar','header.top','.belm-topbar','.topbar','header'];
  function placeWidget(root) {
    let host = null;
    for (const sel of HEADER_TARGETS) {
      const el = document.querySelector(sel);
      if (el && !el.closest('#belmPersistentNav') && el.offsetParent !== null) { host = el; break; }
    }
    root.classList.toggle('is-docked', !!host);
    root.classList.toggle('is-floating', !host);
    if (host) {
      let tools = host.querySelector(':scope > #belmHeaderTools');
      if (!tools) { tools = document.createElement('div'); tools.id = 'belmHeaderTools'; tools.dataset.noTranslate = ''; host.appendChild(tools); }
      tools.appendChild(root);
      dockAlerts(root);
    } else document.body.appendChild(root);
  }
  function dockAlerts(root) {
    const alerts = document.getElementById('belmMaintenanceAlerts');
    const tools = root.parentElement && root.parentElement.id === 'belmHeaderTools' ? root.parentElement : null;
    if (!alerts || !tools || alerts.parentElement === tools) return;
    alerts.classList.add('is-docked');
    tools.insertBefore(alerts, root);
  }
  function keepWidgetPlaced() {
    const root = document.getElementById('belmDashboardPreferences');
    if (!root) { if (window.BELMSession?.current()) boot(); return; }
    dockAlerts(root);
    if (!document.body.contains(root) || (root.classList.contains('is-floating') && document.querySelector(HEADER_TARGETS.join(',')))) placeWidget(root);
  }
  function boot() {
    if (!window.BELMSession?.current() || document.getElementById('belmDashboardPreferences')) return;
    const root = document.createElement('details');
    root.id = 'belmDashboardPreferences';
    root.className = 'belm-dashboard-preferences';
    root.dataset.noTranslate = '';
    root.innerHTML = '<summary aria-label="Appearance and language settings">⚙ Appearance / Lugha / 语言</summary><section class="belm-preferences-panel" aria-label="Personal display settings"><h2>Appearance / Muonekano / 外观</h2><div class="belm-preferences-theme"><button type="button" data-theme-choice="light">☀ Light / Mwanga / 浅色</button><button type="button" data-theme-choice="dark">☾ Dark / Giza / 深色</button></div><div data-personal-language></div><button type="button" data-close-preferences>Close / Funga / 关闭</button></section>';
    root.querySelector('summary').title = 'Appearance / Lugha / 语言';
    placeWidget(root);
    window.BelmLanguagePreferences?.mount(root.querySelector('[data-personal-language]'));
    // Older settings markup attempted to mount before deferred scripts loaded.
    const settings = document.getElementById('personalLanguagePreference');
    if (settings) window.BelmLanguagePreferences?.mount(settings);
    root.querySelector('[data-close-preferences]').addEventListener('click', () => { root.open = false; root.querySelector('summary').focus(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && root.open) { root.open = false; root.querySelector('summary').focus(); } });
    window.BELMTheme?.updateLabels();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true});
  else boot();
  setInterval(keepWidgetPlaced, 2500);
})();

(function(){if(document.querySelector('script[data-belm-alert-loader]'))return;const s=document.createElement("script");s.src="/maintenance-alerts.js?v=980-alert-readonly";s.dataset.belmAlertLoader="1";document.head.appendChild(s);})();
