/* BELM unified cards (V941).
 * ONE customer card and ONE machine card for the whole portal.
 *  - BelmCards.customerCard(): the BELM Admin customer card (logo, name, location, machines, button).
 *  - BelmCards.machineArticle(): a native machine article that /shared-machine-card-v827.js
 *    converts into the single approved machine card (same card Admin, Technician and Customer see).
 * Customer-side users never get a customer card: they are the customer, so they see machine cards only.
 */
(function () {
  'use strict';
  if (window.BelmCards) return;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]));
  const val = (o, ...keys) => { for (const k of keys) if (o && o[k] != null && o[k] !== '') return o[k]; return ''; };
  const machineName = (m) => val(m, 'label') || [val(m, 'brand'), val(m, 'model')].filter(Boolean).join(' ') || val(m, 'machineType', 'machine_type') || 'Machine';
  const levelOf = (m) => {
    const raw = String(val(m, 'summaryLevel', 'checkStatus', 'status', 'machineStatus', 'machine_status') || '').toUpperCase();
    if (/RED|CRITICAL/.test(raw)) return 'red';
    if (/YELLOW|ATTENTION|WARNING/.test(raw)) return 'yellow';
    if (/GREEN|NORMAL|OK/.test(raw)) return 'green';
    return 'neutral';
  };

  if (!document.querySelector('link[href^="/belm-unified-cards.css"]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/belm-unified-cards.css?v=1069-standard-cards';
    document.head.appendChild(link);
  }

  /** @param {{customer:object, machines:object[], active?:boolean, buttonId?:string, buttonLabel?:string, extraHtml?:string, href?:string}} o */
  function customerCard(o) {
    const customer = o.customer || {};
    const machines = Array.isArray(o.machines) ? o.machines : [];
    const active = o.active !== false;
    const attention = machines.filter((m) => ['red', 'yellow'].includes(levelOf(m))).length;
    const name = String(customer.name || 'Customer').toUpperCase();
    const location = String(customer.address || '').trim().toUpperCase() || 'LOCATION NOT RECORDED';
    const initials = esc(String(customer.name || 'C').split(/\s+/).map((p) => p[0] || '').join('').slice(0, 3).toUpperCase());
    const logoData = customer.logoData || customer.logo_data || '';
    const logo = logoData ? `<img src="${esc(logoData)}" alt="${esc(name)} logo">` : `<span class="fleet-customer-initials">${initials}</span>`;
    const list = machines.length
      ? machines.slice(0, 3).map((m) => esc(machineName(m))).join(' · ') + (machines.length > 3 ? ` · +${machines.length - 3} MORE` : '')
      : 'No machines registered yet.';
    const label = esc(o.buttonLabel || 'View Customer Machine');
    const button = o.href
      ? `<a class="primary fleet-maintenance-link" ${o.buttonId ? `id="${esc(o.buttonId)}"` : ''} href="${esc(o.href)}">${label}</a>`
      : `<button type="button" class="primary fleet-maintenance-link" ${o.buttonId ? `id="${esc(o.buttonId)}"` : ''}>${label}</button>`;
    return `<article class="fleet-customer-card" data-customer-id="${esc(customer.id || '')}">
      <header class="machine-card-top fleet-card-heading"><span class="eyebrow">CUSTOMER</span><span class="fleet-activity ${!active ? 'op-GROUNDED' : attention ? 'op-ATTENTION' : 'op-NORMAL'}">${!active ? 'INACTIVE' : attention ? `${attention} NEED ATTENTION` : 'NORMAL'}</span></header>
      <div class="fleet-customer-logo">${logo}</div>
      <div class="fleet-card-heading"><div><h2 class="fleet-customer-name"><span class="fleet-lbl">Company:</span> ${esc(name)}</h2><p class="fleet-customer-location"><span class="fleet-lbl">Location:</span> ${esc(location)}</p></div></div>
      <section class="fleet-machine-report" aria-label="Customer machines"><strong>${machines.length} ${machines.length === 1 ? 'MACHINE' : 'MACHINES'}</strong><p>${list}</p></section>
      ${button}${o.extraHtml || ''}
    </article>`;
  }

  /** Native machine article; shared-machine-card-v827.js turns it into THE machine card. */
  function machineArticle(m, o) {
    o = o || {};
    const id = val(m, 'id');
    const title = machineName(m);
    const fleet = val(m, 'fleetNumber', 'fleet_number') || val(m, 'regNumber', 'reg_number') || '—';
    const type = val(m, 'machineType', 'machine_type') || 'Machine';
    const customer = o.customerName || val(m, 'customerName') || 'Customer';
    const meta = [val(m, 'brand'), val(m, 'model')].filter(Boolean).join(' ') || type;
    const level = levelOf(m);
    const actions = (o.actions || []).map((a) => a.href
      ? `<a href="${esc(a.href)}">${esc(a.label)}</a>`
      : `<button type="button" ${a.attrs || ''}>${esc(a.label)}</button>`).join('');
    return `<article class="machine-card belm-unified-machine status-${level}" data-belm-condition-range="${level.toUpperCase()}" data-machine-id="${esc(id)}" data-belm-machine-fleet="${esc(fleet)}" data-belm-machine-title="${esc(type)}" data-belm-machine-meta="${esc(meta)}" data-belm-machine-customer="${esc(customer)}" data-status="${esc(level.toUpperCase())}">
      <div class="machine-title-row"><h4>${esc(type)}</h4></div><p>${esc(meta)}</p>
      <span class="machine-fleet-number"><b>${esc(fleet)}</b></span>
      <div class="belm-unified-actions">${actions}</div>
    </article>`;
  }

  window.BelmCards = { customerCard, machineArticle, machineName, levelOf, esc };
})();
