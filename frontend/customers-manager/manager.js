(function () {
  const token = localStorage.getItem("belm_admin_token");
  const embeddedInBelmWorkshop = new URLSearchParams(location.search).get("embed") === "1" && window.parent !== window;
  let customers = [];
  let pendingEditPin = null;
  let deepLinkHandled = false;
  let servicePartsState = null;
  let isSuperAdmin = false;
  let isTechnicianRole = false;
  let currentUser = null;
  try {
    currentUser = JSON.parse(localStorage.getItem("belm_admin_user") || "null");
    isSuperAdmin = currentUser?.role === "Super Admin";
    // V444: defense-in-depth to match the backend's require_not_technician_role
    // guard — a Technician account should never see machine admin controls
    // here even if their allowedPages was misconfigured to include this page.
    isTechnicianRole = currentUser?.role === "Technician";
  } catch (_) {}

  // V276 - "Back" must reliably close whatever dialog is open (Report,
  // Check Up, Expense Receipts, Service Parts, Edit, Delete confirm,
  // Message Customer, etc.) instead of navigating away from this page.
  // Native <dialog> elements don't touch browser history on their own,
  // so pressing Back while one is open would otherwise leave the whole
  // Customers Manager page. This wires EVERY dialog on this page at
  // once: opening any of them pushes one history entry; Back (or the
  // phone's system back gesture) pops it and closes the dialog instead
  // of leaving. Closing normally (Cancel/X/ESC/successful save) cleans
  // up that same history entry so Back afterwards behaves normally
  // again, with no extra empty step left behind either way.
  (function wireDialogBackButton() {
    let ignoreNextPopstate = false;
    let closingViaBack = false;
    const nativeShowModal = HTMLDialogElement.prototype.showModal;
    HTMLDialogElement.prototype.showModal = function (...args) {
      const result = nativeShowModal.apply(this, args);
      if (this.id === "machineListDialog" && new URLSearchParams(location.search).get("view") === "all-machines" && new URLSearchParams(location.search).get("embed") === "1") return result;
      history.pushState({ belmDialogOpen: true, belmDialogId: this.id || null }, "", location.href);
      return result;
    };
    // The native 'close' event fires no matter how a <dialog> closes -
    // an explicit .close() call, the ESC key, or a `formmethod="dialog"`
    // submit button - so listening for it (with capture, since 'close'
    // doesn't bubble) is more reliable than only patching .close().
    document.addEventListener("close", (event) => {
      if (event.target.tagName !== "DIALOG") return;
      if (closingViaBack) return; // already unwound by popstate below
      if (history.state?.belmDialogOpen) {
        ignoreNextPopstate = true;
        history.back();
      }
    }, true);
    window.addEventListener("popstate", () => {
      if (ignoreNextPopstate) { ignoreNextPopstate = false; return; }
      const openDialog = document.querySelector("dialog[open]:not(.machine-report-window)");
      if (openDialog) {
        closingViaBack = true;
        openDialog.close();
        closingViaBack = false;
      }
    });
  })();

  // V480 - when Customer Overview is opened inside BELM Operations Portal, keep
  // Job Card navigation in the parent Workshop shell instead of nesting a
  // second Workshop page inside this iframe.
  if (embeddedInBelmWorkshop) {
    document.addEventListener("click", (event) => {
      const link = event.target.closest('a[href^="/concept-dashboards/11-workshop-manager/"]');
      if (!link) return;
      event.preventDefault();
      let machine = "";
      try { machine = new URL(link.href, location.origin).searchParams.get("machine") || ""; } catch (_) {}
      window.parent.postMessage({ type: "belm-workshop-open-module", module: "job-cards", machine }, location.origin);
    });
  }


  // V491: if Registration & Role Approval creates/approves a customer in
  // another tab, refresh this Customer Overview immediately. Every workspace
  // still reads the same backend customer/company_id; this only refreshes UI.
  window.addEventListener('storage', (event) => {
    if (event.key !== 'belm_customer_registry_changed' || !event.newValue) return;
    load().catch(() => {});
  });

  // V835: keep the whole confirmation ({ editPin } or { adminPassword }) so the
  // save request can send whichever the user chose.
  async function confirmThenOpen(title, message, openFn, options = {}) {
    const confirmation = await window.belmConfirmEdit({ title, message, ...options });
    if (!confirmation) return;
    pendingEditPin = confirmation;
    openFn();
  }

  // V835: a dialog opened from a deep link (?action=edit) or re-used after a
  // failed save has no pending confirmation. Ask for it at Save time instead of
  // silently ignoring the Save button.
  async function ensurePendingConfirmation(title, message, options = {}) {
    if (pendingEditPin) return pendingEditPin;
    const confirmation = await window.belmConfirmEdit({ title, message, ...options });
    if (!confirmation) return null;
    pendingEditPin = confirmation;
    return confirmation;
  }

  // Dark/light mode is handled centrally by admin-sidebar.js (per-admin
  // localStorage preference) — this page no longer sets its own theme or
  // reads/writes a shared company-wide setting.

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
  })[character]);
  const formatDateTime = (value) => {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    return `${day}/${month}/${date.getFullYear()}, ${hours}:${minutes}`;
  };
  const statusLabel = (status) => ({
    GREEN: "Green — Normal", OK: "Green — Normal",
    YELLOW: "Yellow — Attention", ATTENTION: "Yellow — Attention",
    RED: "Red — Don't operate", CRITICAL: "Red — Don't operate",
    NOT_CHECKED: "Not checked", UNKNOWN: "Unknown",
    NONE: "—",
  })[status] || status || "Not checked";
  const isAttention = (status) => ["YELLOW", "ATTENTION", "RED", "CRITICAL"].includes(status);

  // V382 - One visual range for the whole machine card. The strongest state
  // wins across the latest machine condition and the live service range.
  const machineRangeLevel = (value) => {
    const status = String(value || "UNKNOWN").toUpperCase();
    if (["RED", "CRITICAL"].includes(status)) return "red";
    if (["YELLOW", "ATTENTION"].includes(status)) return "yellow";
    if (["GREEN", "OK"].includes(status)) return "green";
    return "unknown";
  };
  const machineRangeRank = { unknown: 0, green: 1, yellow: 2, red: 3 };
  function applyAdminMachineRange(card) {
    if (!card) return;
    const conditionLevel = machineRangeLevel(card.dataset.machineConditionLevel);
    const serviceLevel = machineRangeLevel(card.dataset.machineServiceLevel);
    const level = machineRangeRank[serviceLevel] > machineRangeRank[conditionLevel] ? serviceLevel : conditionLevel;
    card.classList.remove("machine-range-green", "machine-range-yellow", "machine-range-red", "machine-range-unknown");
    card.classList.add(`machine-range-${level}`);
    card.dataset.machineEffectiveRange = level.toUpperCase();
  }

  async function api(path, options = {}) {
    const response = await fetch(`/api${path}`, {
      ...options,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token || ""}`,
        ...(options.headers || {}),
      },
    });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) {}
    if (!response.ok) throw new Error(data?.error || `Request failed (${response.status}).`);
    return data;
  }

  function showAlert(message, error = false) {
    const box = document.getElementById("pageAlert");
    box.textContent = message;
    box.className = `alert${error ? " error" : ""}`;
    box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  async function showCustomerDataDiagnostic() {
    const grid = document.getElementById("customerGrid");
    try {
      const info = await api("/customers/diagnostics");
      if (Number(info.visibleCustomers || 0) > 0) {
        grid.innerHTML = `<div class="empty"><strong>${Number(info.visibleCustomers).toLocaleString()} customer record(s) exist in the connected database.</strong><br>The current screen did not render them. Click <b>Refresh customers</b>; if needed use <b>Clear filters</b>.</div>`;
        return;
      }
      if (Number(info.deletedCustomers || 0) > 0) {
        grid.innerHTML = `<div class="empty"><strong>No active customer records are visible.</strong><br>${Number(info.deletedCustomers).toLocaleString()} customer record(s) are in the Recycle Bin. <a href="/recycle-bin/">Open Recycle Bin</a>.</div>`;
        return;
      }
      grid.innerHTML = `<div class="empty"><strong>The connected database currently contains 0 customer records.</strong><br>If customers existed before the latest deployment, do not register replacements yet. Check Render <b>DATABASE_URL</b> and confirm this service is connected to the original BELM PostgreSQL database.</div>`;
    } catch (error) {
      grid.innerHTML = `<div class="empty"><strong>Customer data check failed.</strong><br>${escapeHtml(error.message || "Could not read customer diagnostics.")}</div>`;
    }
  }

  function formError(id, message) {
    const box = document.getElementById(id);
    box.textContent = message;
    box.className = "alert error";
  }

  function showButtonSuccess(button, text = "✓ Saved") {
    button.classList.add("success");
    const original = button.dataset.originalText || button.textContent;
    button.textContent = text;
    return new Promise((resolve) => setTimeout(() => {
      button.classList.remove("success");
      button.textContent = original;
      resolve();
    }, 900));
  }

  function customerPortalUrl(customer) {
    return new URL('/login', window.location.origin).href;
  }

  async function copyText(text, successMessage = "Copied.") {
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    showAlert(successMessage);
  }

  function updateMetrics() {
    // V450: the metrics cards themselves were removed from the page (see
    // customers-manager/index.html) - this stays as a safe no-op instead
    // of deleting the function outright, so any future re-add of the
    // cards works without touching manager.js again.
    const machines = customers.flatMap((customer) => customer.machines || []);
    const customerCountEl = document.getElementById("customerCount");
    const machineCountEl = document.getElementById("machineCount");
    const greenCountEl = document.getElementById("greenCount");
    const attentionCountEl = document.getElementById("attentionCount");
    if (customerCountEl) customerCountEl.textContent = customers.length.toLocaleString();
    if (machineCountEl) machineCountEl.textContent = machines.length.toLocaleString();
    if (greenCountEl) greenCountEl.textContent = machines.filter((machine) => ["GREEN", "OK"].includes(machine.status)).length.toLocaleString();
    if (attentionCountEl) attentionCountEl.textContent = machines.filter((machine) => isAttention(machine.status)).length.toLocaleString();
  }

  const OPERATIONAL_STATUS_LABELS = {
    NORMAL: "Normal",
    SERVICE_IN_PROGRESS: "Service in progress",
    CHECKUP_IN_PROGRESS: "Check-up in progress",
    MAINTENANCE_IN_PROGRESS: "Maintenance in progress",
    GROUNDED: "Grounded (not operational)",
  };

  function machineCard(customerId, machine, belmServiceProviderActive, privacyAccess = {}, customerName = "") {
    const status = String(machine.status || "NOT_CHECKED").toUpperCase();
    const reasons = Array.isArray(machine.alertReasons) ? machine.alertReasons : [];
    const opStatus = String(machine.operationalStatus || "NORMAL").toUpperCase();
    const canMaintenance = machine.privacyMaintenanceAccess ?? (privacyAccess.maintenanceRecords !== false);
    const canExpenses = machine.privacyExpenseAccess ?? (privacyAccess.expenseReceipts !== false);
    const canParts = machine.privacyPartsAccess ?? (privacyAccess.storeAndParts !== false);
    const privacyButton = (label, allowed, attrs) => allowed
      ? `<button ${attrs}>${label}</button>`
      : `<button type="button" class="privacy-locked" disabled title="Customer privacy setting blocks BELM access">🔒 ${label}</button>`;
    const machineTitle = [machine.brand, machine.model].filter(Boolean).join(" ") || machine.machineType;
    const fleetNumber = machine.fleetNumber || machine.fleet_number || "—";
    const conditionRange = machineRangeLevel(status);
    const conditionMessage = reasons.length
      ? reasons[0]
      : conditionRange === "red"
        ? "Critical machine alert — do not operate until corrected."
        : conditionRange === "yellow"
          ? "Machine needs attention — inspection or maintenance is required."
          : conditionRange === "green"
            ? "Machine condition normal."
            : "Machine condition has not been checked yet.";
    const operatorReport = machine.latestOperatorMessage || machine.latest_operator_message || null;
    const operatorText = String(operatorReport?.message || "").trim() || "No operator message reported yet.";
    const operatorName = String(operatorReport?.operatorName || operatorReport?.operator_name || "Operator").trim() || "Operator";
    const operatorContact = String(operatorReport?.operatorContact || operatorReport?.operator_contact || "").trim();
    const operatorStatus = String(operatorReport?.status || "NONE").toUpperCase();
    const operatorCreated = operatorReport?.createdAt || operatorReport?.created_at || null;
    const operatorMeta = operatorReport
      ? `Role: Operator · ${operatorName}${operatorContact ? ` · ${operatorContact}` : ""}${operatorCreated ? ` · ${formatDateTime(operatorCreated)}` : ""} · ${operatorStatus}`
      : "Waiting for Operator report";
    return `<article class="machine-card machine-card-v409 machine-card-v417 ${escapeHtml(status)} machine-range-${escapeHtml(conditionRange)}" data-machine-condition-level="${escapeHtml(status)}" data-machine-type="${escapeHtml(machine.machineType || '')}" data-belm-machine-customer="${escapeHtml(customerName || '')}" data-machine-capacity="${escapeHtml(machine.capacity || '')}" data-machine-location="${escapeHtml(machine.location || '')}" data-machine-operator-name="${escapeHtml(operatorReport?.operatorName || operatorReport?.operator_name || '')}" ${reasons.length > 1 ? `data-reasons='${escapeHtml(JSON.stringify(reasons))}'` : ""}>
      <div>
        <div class="machine-title-row">
          <h4>${escapeHtml(machineTitle)}</h4>
          <span class="machine-fleet-number" title="Fleet Number: ${escapeHtml(fleetNumber)}"><small>Fleet No.</small><b>${escapeHtml(fleetNumber)}</b></span>
        </div>
        ${customerName ? `<span class="machine-customer-tag" title="Registered customer">${escapeHtml(customerName)}</span>` : ""}
        <p>${escapeHtml(machine.machineType)} · Reg: ${escapeHtml(machine.regNumber || "—")} · Serial: ${escapeHtml(machine.serialNumber || "—")}</p>
        <span class="machine-status">${escapeHtml(statusLabel(status))}</span>
        <div class="machine-alert-copy" aria-live="polite">
          <div class="machine-operator-message${operatorStatus === "OPEN" ? " is-open" : ""}">
            <span class="machine-message-kicker">Operator Message</span>
            <strong>${escapeHtml(operatorText)}</strong>
            <small>${escapeHtml(operatorMeta)}</small>
          </div>
          <div class="machine-condition-message">
            <span class="machine-alert-reason">${escapeHtml(conditionMessage)}</span>
            <span class="machine-service-alert-copy" data-machine-service-alert-copy>${canMaintenance ? "Service range: checking…" : "Service range: customer private"}</span>
          </div>
        </div>
        <span class="service-due-badge" ${canMaintenance ? `data-service-due-badge="${escapeHtml(machine.id)}"` : ""}>${canMaintenance ? "Service due: checking…" : "Service due: 🔒 Customer private"}</span>
      </div>
      <label class="operational-status-picker machine-activity-status-bottom op-${escapeHtml(opStatus)}">Activity status
        <select data-operational-status="${escapeHtml(machine.id)}">
          ${Object.entries(OPERATIONAL_STATUS_LABELS).map(([value, label]) =>
            `<option value="${value}" ${value === opStatus ? "selected" : ""}>${label}</option>`).join("")}
        </select>
      </label>
      <div class="machine-actions">
        ${privacyButton("Report", canMaintenance, `data-view-reports="${escapeHtml(machine.id)}" data-machine-name="${escapeHtml([machine.brand, machine.model].filter(Boolean).join(" ") || machine.machineType)}"`)}
        ${privacyButton("Check Up", canMaintenance, `data-checkup="${escapeHtml(machine.id)}" data-machine-type="${escapeHtml(machine.machineType)}" data-machine-name="${escapeHtml([machine.brand, machine.model].filter(Boolean).join(" ") || machine.machineType)}"`)}
        ${privacyButton("Service Parts", canParts, `data-service-parts="${escapeHtml(machine.id)}" data-machine-name="${escapeHtml([machine.brand, machine.model].filter(Boolean).join(" ") || machine.machineType)}"`)}
        <!-- V453: "Job Card" quick-action restored, now pointing to the
             new standalone BELM WORKSHOP page. -->
        ${belmServiceProviderActive ? `<a class="belm-maintenance-process-link" href="/concept-dashboards/11-workshop-manager/job-cards.html?machine=${encodeURIComponent(machine.id)}">Job Card</a>` : ""}
      </div>
      <div class="machine-admin-actions" aria-label="BELM Workshop Manager machine management">
        ${!isTechnicianRole ? `<button type="button" class="machine-admin-edit" data-edit-machine="${escapeHtml(machine.id)}" data-customer="${escapeHtml(customerId)}">Edit Machine</button>` : ""}
        ${!isTechnicianRole ? `<button type="button" class="machine-admin-delete" data-delete-machine="${escapeHtml(machine.id)}">Delete Machine</button>` : ""}
        ${isSuperAdmin && !isTechnicianRole ? `<button type="button" class="machine-admin-forget" data-forget-machine="${escapeHtml(machine.id)}">Forget Permanently</button>` : ""}
      </div>
    </article>`;
  }

  // Uses the SAME endpoint and SAME GREEN/YELLOW/RED thresholds (60hrs
  // reminder window) as the Customer Portal's "Next Service" panel, so
  // admin sees exactly what the customer sees — no separate, conflicting
  // source of truth for service-due status.
  async function loadServiceDueBadges() {
    document.querySelectorAll("[data-service-due-badge]").forEach(async (badge) => {
      const machineId = badge.dataset.serviceDueBadge;
      try {
        const status = await api(`/checklist-reports/service-status/${machineId}`);
        const remaining = Math.round(status.hoursRemaining);
        const level = String(status.level || "GREEN").toUpperCase();
        const overdueBy = Math.max(0, Math.abs(Math.min(0, remaining)));
        const serviceType = status.serviceType || `${status.intervalHours}-Hour Service`;
        const state = remaining < 0
          ? `OVERDUE BY ${overdueBy} HRS`
          : remaining === 0 ? 'DUE NOW' : `NEXT ${status.dueHour} HRS · ${remaining} HRS LEFT`;
        badge.textContent = `${serviceType} · ${state}`;
        badge.className = `service-due-badge ${level}`;
        const card = badge.closest(".machine-card");
        if (card) {
          card.dataset.machineServiceLevel = level;
          if(Number(status.intervalHours)>0 && status.totalHours!=null && status.dueHour!=null)card.dataset.machineServiceProgress=String(Math.max(0,Math.min(100,(Number(status.totalHours)-Number(status.dueHour)+Number(status.intervalHours))/Number(status.intervalHours)*100)));
          if(status.totalHours !== null && status.totalHours !== undefined)card.dataset.machineHours = Number(status.totalHours).toLocaleString('en-GB') + ' hrs';
          const serviceCopy = card.querySelector("[data-machine-service-alert-copy]");
          if (serviceCopy) serviceCopy.textContent = `Service range: ${serviceType} · ${state}`;
          applyAdminMachineRange(card);
        }
      } catch (_) {
        badge.textContent = "Service due: not available";
        const card = badge.closest(".machine-card");
        const serviceCopy = card?.querySelector("[data-machine-service-alert-copy]");
        if (serviceCopy) serviceCopy.textContent = "Service range: not available";
        applyAdminMachineRange(card);
      }
    });
  }

  function rotateMachineAlertReasons() {
    document.querySelectorAll(".machine-card[data-reasons]").forEach((card) => {
      let reasons;
      try {
        reasons = JSON.parse(card.dataset.reasons || "[]");
      } catch (_) {
        return;
      }
      if (!Array.isArray(reasons) || reasons.length < 2) return;
      const index = (Number(card.dataset.reasonIndex || 0) + 1) % reasons.length;
      card.dataset.reasonIndex = String(index);
      const label = card.querySelector(".machine-alert-reason");
      if (label) label.textContent = reasons[index];
    });
  }
  setInterval(rotateMachineAlertReasons, 3000);

  function populateMachineryAdminDropdown() {
    const select = document.getElementById("machineryAdminCustomerSelect");
    if (!select) return;
    const previousValue = select.value;
    select.innerHTML = '<option value="">Select customer…</option>'
      + customers.map((customer) => `<option value="${escapeHtml(customer.id)}">${escapeHtml(customer.name)}${customer.belmServiceProviderActive || !customer.isMachineryAdmin ? " (BELM Provider ON)" : ""}</option>`).join("");
    if (previousValue) select.value = previousValue;
  }

  const pageParams = new URLSearchParams(location.search);
  const maintenancePage = pageParams.get("view") === "maintenance";
  const machineReportPage = pageParams.get("view") === "machine-report";
  const reportTypes = {
    checklist: "Check-up Report → Daily Check List Report",
    jobcard: "Maintenance Report",
    daily: "Daily Report",
    operator: "Operator Reports",
    analysis: "Machine Analysis",
    fuel: "Fuel Consumption Report",
    history: "Report History",
  };
  const machineReportHubTypes = ["checklist", "jobcard", "operator", "fuel", "history"];

  function machineReportWindowUrl(machineId, type) {
    const query = new URLSearchParams({ view: "machine-report", machine: machineId, report: type });
    return `/customers-manager/?${query}`;
  }

  async function renderMachineReportPage() {
    const machineId = pageParams.get("machine");
    const type = pageParams.get("report");
    const customer = customers.find(entry => (entry.machines || []).some(machine => machine.id === machineId));
    const machine = customer?.machines.find(entry => entry.id === machineId);
    const panel = document.getElementById("reportsDialog");
    if (!machine || !Object.hasOwn(reportTypes, type)) {
      maintenancePanel.innerHTML = '<p class="empty">This machine report is unavailable for this account.</p><a href="/customers-manager/">← Machines</a>';
      maintenancePanel.hidden = false;
      return;
    }
    currentReportMachineId = machineId;
    currentReportMachineName = machineName(machine);
    currentMachineListCustomerName = customer.name;
    currentReportTab = type;
    document.title = `${reportTypes[type]} — ${currentReportMachineName}`;
    document.getElementById("reportsDialogTitle").textContent = `${customer.name} — ${currentReportMachineName} — ${reportTypes[type]}`;
    panel.classList.add("machine-report-window");
    panel.querySelector('[data-close="reportsDialog"]').hidden = true;
    const back = panel.querySelector("[data-machine-report-back]") || document.createElement("a");
    back.dataset.machineReportBack = "1";
    back.className = "ghost";
    back.textContent = "← Machine Maintenance";
    back.href = `/customers-manager/?${new URLSearchParams({ view: "maintenance", machine: machineId })}`;
    panel.querySelector(".dialog-head").appendChild(back);
    document.querySelector("main.shell").appendChild(panel);
    panel.setAttribute("open", "");
    syncMachineReportFilterFields();
    await renderMachineReportCenter();
  }
  const maintenanceMachineId = pageParams.get("machine") || "";
  const maintenancePanel = document.getElementById("machineMaintenancePage");
  const fleetGrid = document.getElementById("customerGrid");
  const activityOptions = {
    NORMAL: "Normal",
    MAINTENANCE_IN_PROGRESS: "On Maintenance",
    GROUNDED: "Out of Operation (Grounded)",
  };

  function machineName(machine) {
    return [machine.brand, machine.model].filter(Boolean).join(" ") || machine.machineType || "Machine";
  }

  function activityStatus(machine) {
    const status = String(machine.operationalStatus || "NORMAL").toUpperCase();
    return ["SERVICE_IN_PROGRESS", "CHECKUP_IN_PROGRESS"].includes(status) ? "MAINTENANCE_IN_PROGRESS" : status;
  }

  function renderFleetCard(customer, machine) {
    const name = machineName(machine);
    const activity = activityStatus(machine);
    const checklistMessages = machine.alertReasons?.length
      ? machine.alertReasons
      : machine.lastCheckedAt ? [statusLabel(machine.status)] : [];
    const reports = machine.privacyMaintenanceAccess === false ? [] : [
      ...(machine.recentOperatorReports || (machine.latestOperatorMessage ? [machine.latestOperatorMessage] : []))
        .filter(report => report.message?.trim())
        .map(report => ({ title: "Operator Report", message: report.message, date: report.createdAt })),
      ...checklistMessages.map(reason => ({ title: "Checklist Report", message: reason, date: machine.lastCheckedAt })),
    ];
    const maintenanceUrl = new URLSearchParams({ view: "maintenance", machine: machine.id });
    const firstReport = reports[0];
    return `<article class="fleet-machine-card" data-machine-id="${escapeHtml(machine.id)}" data-summary-photo-only="1">
      <header class="machine-card-top fleet-card-heading">
        <span class="eyebrow">${escapeHtml(String(machine.fleetNumber || machine.regNumber || machine.serialNumber || "Machine").toUpperCase())}</span>
        <span class="fleet-activity op-${escapeHtml(activity)}">${escapeHtml(activityOptions[activity] || activity)}</span>
      </header>
      <div class="belm-machine-summary-visual fleet-machine-photo" style="background:#e8eef5 url('${typeof window !== "undefined" && window.BelmMachineTypes ? window.BelmMachineTypes.imageFor(machine.machineType) : ""}') center/contain no-repeat"><span>${escapeHtml(machine.machineType || "Machine")}</span></div>
      <div class="fleet-card-heading">
        <div><h2>${escapeHtml(name)}</h2><p>${escapeHtml(customer.name)} · ${escapeHtml(machine.machineType || "Machine")}</p></div>
      </div>
      <section class="fleet-machine-report" data-fleet-reports="${escapeHtml(JSON.stringify(reports))}" aria-label="Machine reports">
        <div class="fleet-card-heading">
          <strong data-fleet-report-title>${escapeHtml(firstReport?.title || "Machine Reports")}</strong>
          <span data-fleet-report-count>${reports.length > 1 ? `1 / ${reports.length}` : ""}</span>
        </div>
        <p data-fleet-report-message>${escapeHtml(firstReport?.message || (machine.privacyMaintenanceAccess === false ? "Reports restricted by customer settings." : "No machine report updates yet."))}</p>
        <small data-fleet-report-date>${firstReport?.date ? formatDateTime(firstReport.date) : ""}</small>
        ${reports.length > 1 ? '<button type="button" data-fleet-report-next>Next report</button> <button type="button" data-fleet-report-pause aria-pressed="false">Pause updates</button>' : ""}
      </section>
      <a class="primary fleet-maintenance-link" href="/customers-manager/?${maintenanceUrl}"${embeddedInBelmWorkshop ? ' target="_top"' : ""}>Maintenance</a>
    </article>`;
  }

  function renderMaintenancePage() {
    const customer = customers.find(entry => (entry.machines || []).some(machine => machine.id === maintenanceMachineId));
    const machine = customer?.machines.find(entry => entry.id === maintenanceMachineId);
    if (!machine) {
      maintenancePanel.innerHTML = '<a href="/customers-manager/">← Machines</a><p class="empty">Machine unavailable for this account.</p>';
      return;
    }
    currentMachineListCustomerName = customer.name;
    const name = machineName(machine);
    const id = escapeHtml(machine.id);
    const nameAttr = escapeHtml(name);
    const activity = activityStatus(machine);
    const maintenanceAllowed = machine.privacyMaintenanceAccess ?? (customer.privacyAccess?.maintenanceRecords !== false);
    const partsAllowed = machine.privacyPartsAccess ?? (customer.privacyAccess?.storeAndParts !== false);
    const action = (label, attrs, allowed) => allowed
      ? `<button type="button" ${attrs}>${label}</button>`
      : `<button type="button" disabled title="Customer access settings restrict this action">${label}</button>`;
    const jobCard = maintenanceAllowed && customer.belmServiceProviderActive !== false
      ? `<a href="/concept-dashboards/11-workshop-manager/job-cards.html?machine=${encodeURIComponent(machine.id)}">Job Card</a>`
      : action("Job Card", `data-view-reports="${id}" data-machine-name="${nameAttr}" data-start-report-tab="jobcard"`, maintenanceAllowed);
    const fleetNo = escapeHtml(machine.fleetNumber || machine.fleet_number || machine.regNumber || machine.reg_number || "");
    const MM_ICONS = {"check": "<svg viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M9 11l3 3 8-8\"/><path d=\"M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9\"/></svg>", "job": "<svg viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"3\" y=\"7\" width=\"18\" height=\"13\" rx=\"2\"/><path d=\"M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18\"/></svg>", "hist": "<svg viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 8v5l3 2\"/><path d=\"M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3 9\"/><path d=\"M3 4v5h5\"/></svg>", "parts": "<svg viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z\"/></svg>", "edit": "<svg viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 20h9\"/><path d=\"M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z\"/></svg>", "del": "<svg viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6\"/></svg>", "op": "<svg viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"8\" r=\"4\"/><path d=\"M4 21a8 8 0 0 1 16 0\"/></svg>", "fuel": "<svg viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M14 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3\"/><path d=\"M7 8h4\"/></svg>", "doc": "<svg viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z\"/><path d=\"M14 3v5h5M9 13h6M9 17h6\"/></svg>", "cal": "<svg viewBox=\"0 0 24 24\" width=\"20\" height=\"20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M8 3v4M16 3v4M3 10h18\"/></svg>"};
    const ico = (key, label) => `<span class="mm-ico mm-ico-${key}" aria-hidden="true">${MM_ICONS[key] || ""}</span><span class="mm-label">${label}</span>`;
    maintenancePanel.innerHTML = `
      <a class="fleet-back" href="/customers-manager/">← Machines</a>
      <header class="mm-head">
        <div><small>MACHINE MAINTENANCE</small><h1>${escapeHtml(name)}</h1><p>${escapeHtml(customer.name || "")}${fleetNo ? ` · Fleet ${fleetNo}` : ""}</p></div>
        <span class="mm-status op-${escapeHtml(activity)}" data-maintenance-activity>${escapeHtml(activityOptions[activity] || activity)}</span>
      </header>
      <div class="fleet-maintenance-layout">
        <aside class="fleet-maintenance-sidebar" aria-label="Maintenance sidebar" id="mmPanel">
          <div class="mm-panel-head"><strong>Machine Actions</strong><button type="button" class="mm-panel-close" data-mm-close aria-label="Close">×</button></div>
          <label class="operational-status-picker op-${escapeHtml(activity)}">Machine Status
            <select data-operational-status="${id}" ${maintenanceAllowed ? "" : "disabled"}>
              ${Object.entries(activityOptions).map(([value, label]) =>
                `<option value="${value}" ${value === activity ? "selected" : ""}>${label}</option>`).join("")}
            </select>
          </label>
          <div class="mm-group"><span class="mm-group-title">Service &amp; Reports</span>
            <nav aria-label="Machine maintenance">
              ${action(ico("check", "Machine Check-up"), `data-checkup="${id}" data-machine-type="${escapeHtml(machine.machineType)}" data-machine-name="${nameAttr}"`, maintenanceAllowed)}
              ${jobCard.replace(">Job Card<", `>${ico("job", "Job Card")}<`)}
              ${action(ico("hist", "Report History"), `data-view-reports="${id}" data-machine-name="${nameAttr}"`, maintenanceAllowed)}
            </nav></div>
          <div class="mm-group"><span class="mm-group-title">Parts</span>
            <nav>${action(ico("parts", "Machine Parts"), `data-service-parts="${id}" data-machine-name="${nameAttr}"`, partsAllowed)}</nav></div>
          ${!isTechnicianRole ? `<div class="mm-group mm-manage"><span class="mm-group-title">Manage Machine</span>
            <nav>${action(ico("edit", "Edit Machine"), `data-edit-machine="${id}" data-customer="${escapeHtml(customer.id)}"`, true)}
            ${action(ico("del", "Delete Machine"), `class="fleet-delete-machine" data-delete-machine="${id}"`, true)}</nav></div>` : ""}
        </aside>
        <section class="fleet-machine-card fleet-maintenance-summary" data-machine-id="${id}">
          <div class="fleet-shared-card-slot">${typeof machineCard === "function" ? machineCard(customer.id, machine, customer.belmServiceProviderActive, customer.privacyAccess || {}, customer.name) : ""}</div>
          <button type="button" class="mm-viewdetails" data-mm-open aria-controls="mmPanel">View Details</button>
        </section>
      </div>`;
  }

  // V1022: Machine Maintenance page = one compact machine card + "View Details" that opens the actions panel.
  if (typeof document.addEventListener === "function") document.addEventListener("click", (event) => {
    const page = document.getElementById("machineMaintenancePage");
    if (!page) return;
    if (event.target.closest("[data-mm-open]")) { page.classList.add("mm-panel-open"); return; }
    if (event.target.closest("[data-mm-close]") || event.target.classList.contains("fleet-maintenance-layout")) { page.classList.remove("mm-panel-open"); return; }
    if (page.classList.contains("mm-panel-open") && event.target.closest("#mmPanel nav :is(button,a)")) setTimeout(() => page.classList.remove("mm-panel-open"), 0);
  });
  if (typeof document.addEventListener === "function") document.addEventListener("keydown", (event) => { if (event.key === "Escape") document.getElementById("machineMaintenancePage")?.classList.remove("mm-panel-open"); });

  function renderCustomerCard(customer) {
    const machines = customer.machines || [];
    const attention = machines.filter(machine => ["YELLOW", "ATTENTION", "RED", "CRITICAL"].includes(machine.status)).length;
    const name = String(customer.name || "Customer").toUpperCase();
    const location = String(customer.address || "").trim().toUpperCase() || "LOCATION NOT RECORDED";
    const initials = escapeHtml(String(customer.name || "C").split(/\s+/).map(part => part[0] || "").join("").slice(0, 3).toUpperCase());
    const logo = customer.logoData
      ? `<img src="${escapeHtml(customer.logoData)}" alt="${escapeHtml(name)} logo">`
      : `<span class="fleet-customer-initials">${initials}</span>`;
    const canEditLogo = !isTechnicianRole;
    // V1037: the logo is set when the customer is registered; once saved the card shows no Change/Remove buttons.
    const logoActions = canEditLogo && !customer.logoData
      ? `<div class="fleet-customer-logo-actions"><button type="button" data-customer-logo-pick="${escapeHtml(customer.id)}">Upload Photo</button><input type="file" accept="image/*" hidden data-customer-logo-input="${escapeHtml(customer.id)}"></div>`
      : "";
    return `<article class="fleet-customer-card" data-customer-id="${escapeHtml(customer.id)}">
      <header class="machine-card-top fleet-card-heading">
        <span class="eyebrow">CUSTOMER</span>
        <span class="fleet-activity ${attention ? "op-ATTENTION" : "op-NORMAL"}">${attention ? `${attention} NEED ATTENTION` : "NORMAL"}</span>
      </header>
      <div class="fleet-customer-logo">${logo}${logoActions}</div>
      <div class="fleet-card-heading"><div><h2 class="fleet-customer-name"><span class="fleet-lbl">Company:</span> ${escapeHtml(name)}</h2><p class="fleet-customer-location"><span class="fleet-lbl">Location:</span> ${escapeHtml(location)}</p></div></div>
      <section class="fleet-machine-report" aria-label="Customer machines">
        <strong>${machines.length} ${machines.length === 1 ? "MACHINE" : "MACHINES"}</strong>
        <p>${machines.length ? machines.slice(0, 3).map(machine => escapeHtml(machineName(machine))).join(" · ") + (machines.length > 3 ? ` · +${machines.length - 3} MORE` : "") : "No machines registered yet."}</p>
      </section>
      <button type="button" class="primary fleet-maintenance-link" data-view-machines="${escapeHtml(customer.id)}">View Customer Machine</button>
    </article>`;
  }

  function customerLogoFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !String(file.type || "").startsWith("image/")) return reject(new Error("Select an image file."));
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read the image."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Could not open the image."));
        img.onload = () => {
          const scale = Math.min(1, 320 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/png"));
        };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
  }

  // V1036: faded JPEG copy of the logo (white background) - used as the watermark of the customer's PDF files.
  function logoToJpeg(dataUrl) {
    return new Promise(resolve => {
      if (!dataUrl) return resolve("");
      const img = new Image();
      img.onerror = () => resolve("");
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, img.naturalWidth || 1); canvas.height = Math.max(1, img.naturalHeight || 1);
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.globalAlpha = 0.13; // faded, so the text printed over it stays easy to read
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL("image/jpeg", 0.9).replace(/^data:image\/jpeg;base64,/, ""));
        } catch (_) { resolve(""); }
      };
      img.src = dataUrl;
    });
  }

  // Removing or replacing a saved logo needs the Edit PIN (checked again by the server).
  function askLogoPin(action) {
    const pin = window.prompt(`Enter the Edit PIN to ${action} this logo.`, "");
    return pin === null ? null : String(pin).trim();
  }

  async function saveCustomerLogo(customerId, logoData, editPin) {
    const customer = customers.find(entry => entry.id === customerId);
    const watermarkData = logoData ? await logoToJpeg(logoData) : "";
    await api(`/customers/${encodeURIComponent(customerId)}/logo`, { method: "PUT", body: JSON.stringify({ logoData, watermarkData, editPin: editPin || "" }) });
    if (customer) { customer.logoData = logoData || null; customer.hasLogoWatermark = !!(logoData && watermarkData); }
    renderCustomers();
  }

  // Customers whose logo was saved before V1036 get their PDF watermark prepared once, silently.
  let logoBackfillDone = false;
  async function backfillLogoWatermarks() {
    if (logoBackfillDone || isTechnicianRole) return;
    logoBackfillDone = true;
    for (const customer of customers) {
      if (!customer.logoData || customer.hasLogoWatermark) continue;
      try {
        const watermarkData = await logoToJpeg(customer.logoData);
        if (!watermarkData) continue;
        await api(`/customers/${encodeURIComponent(customer.id)}/logo`, { method: "PUT", body: JSON.stringify({ logoData: customer.logoData, watermarkData }) });
        customer.hasLogoWatermark = true;
      } catch (_) { /* try again next visit */ }
    }
  }

  function renderCustomers() {
    if (machineReportPage) {
      renderMachineReportPage().catch(error => showAlert(error.message, true));
      return;
    }
    if (maintenancePage) {
      renderMaintenancePage();
      if (typeof loadServiceDueBadges === "function") loadServiceDueBadges();
      return;
    }
    const query = document.getElementById("searchInput").value.trim().toLowerCase();
    const filter = document.getElementById("statusFilter").value;
    const filtered = customers.filter(customer => {
      const machines = customer.machines || [];
      const searchable = [customer.name, customer.address, ...machines.flatMap(machine => [machineName(machine), machine.machineType, machine.fleetNumber, machine.regNumber, machine.serialNumber])];
      return searchable.some(value => String(value || "").toLowerCase().includes(query))
        && (!filter || (filter === "ATTENTION" && machines.some(machine => isAttention(machine.status)))
          || (filter === "ACTIVE" && Number(customer.isActive) === 1)
          || (filter === "INACTIVE" && Number(customer.isActive) !== 1));
    });
    fleetGrid.innerHTML = filtered.length
      ? filtered.map(renderCustomerCard).join("")
      : '<p class="empty">No customers match these filters.</p>';
  }

  function advanceFleetReport(panel) {
    const reports = JSON.parse(panel.dataset.fleetReports);
    if (reports.length < 2) return;
    const index = (Number(panel.dataset.reportIndex || 0) + 1) % reports.length;
    const report = reports[index];
    panel.dataset.reportIndex = String(index);
    panel.querySelector("[data-fleet-report-title]").textContent = report.title;
    panel.querySelector("[data-fleet-report-message]").textContent = report.message;
    panel.querySelector("[data-fleet-report-count]").textContent = `${index + 1} / ${reports.length}`;
    panel.querySelector("[data-fleet-report-date]").textContent = report.date ? formatDateTime(report.date) : "";
  }

  fleetGrid.addEventListener("click", async event => {
    const pick = event.target.closest("[data-customer-logo-pick]");
    if (pick) {
      const existing = customers.find(entry => entry.id === pick.dataset.customerLogoPick);
      if (existing && existing.logoData && !window.confirm("This customer already has a logo. Replace it? (The Edit PIN will be asked after you choose the new image.)")) return;
      pick.parentElement.querySelector("[data-customer-logo-input]")?.click(); return;
    }
    const remove = event.target.closest("[data-customer-logo-remove]");
    if (remove) {
      const pin = askLogoPin("remove");
      if (pin === null) return;
      try { await saveCustomerLogo(remove.dataset.customerLogoRemove, null, pin); } catch (error) { showAlert(error.message, true); }
      return;
    }
    const next = event.target.closest("[data-fleet-report-next]");
    if (next) advanceFleetReport(next.closest("[data-fleet-reports]"));
    const button = event.target.closest("[data-fleet-report-pause]");
    if (!button) return;
    const paused = button.getAttribute("aria-pressed") === "true";
    button.setAttribute("aria-pressed", String(!paused));
    button.textContent = paused ? "Pause updates" : "Resume updates";
  });

  fleetGrid.addEventListener("change", async event => {
    const input = event.target.closest("[data-customer-logo-input]");
    if (!input || !input.files?.[0]) return;
    const id = input.dataset.customerLogoInput;
    const existing = customers.find(entry => entry.id === id);
    try {
      const data = await customerLogoFile(input.files[0]);
      let pin = "";
      if (existing && existing.logoData) { pin = askLogoPin("change"); if (pin === null) { input.value = ""; return; } }
      await saveCustomerLogo(id, data, pin);
    } catch (error) { showAlert(error.message, true); }
    input.value = "";
  });

  if (!maintenancePage && !machineReportPage) {
    setInterval(() => {
      if (document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      for (const panel of fleetGrid.querySelectorAll("[data-fleet-reports]")) {
        if (panel.matches(":hover, :focus-within") || panel.querySelector('[aria-pressed="true"]')) continue;
        advanceFleetReport(panel);
      }
    }, 7000);
  }

  let currentMachineListCustomerName = "";

  function communicationDirectionLabel(item, fallbackCustomerName = "Customer") {
    const customerName = item.customerName || item.customer || item.companyName || fallbackCustomerName || "Customer";
    return item.direction === "CUSTOMER_TO_BELM" ? `${customerName} → BELM` : `BELM → ${customerName}`;
  }

  function communicationStatusMarkup(item, fallbackCustomerName = "Customer") {
    if (item.actionable) {
      return `<button type="button" class="badge badge-resolve" data-resolve-message>${escapeHtml(item.actionStatus || "OPEN")}</button>`;
    }
    return `<span class="badge">${escapeHtml(communicationDirectionLabel(item, fallbackCustomerName))}</span>`;
  }

  // V284 - cache the compact card feed and fetch every visible customer's
  // newest unread messages in ONE request. Re-rendering cards while the
  // admin types in Search no longer starts a request per customer/key press.
  const customerFeedCache = new Map();
  const customerFeedPending = new Set();
  const customerFeedGeneration = new Map();

  function renderCustomerFeed(customer, items) {
    const body = document.getElementById(`feed-${customer.id}`)?.querySelector(".customer-feed-body");
    if (!body) return;
    body.innerHTML = items.length
      ? items.slice(0, 3).map((item) => `
          <div class="customer-feed-row" data-communication-id="${escapeHtml(item.id)}" ${item.actionable ? `data-message-type="${escapeHtml(item.actionType)}" data-message-id="${escapeHtml(item.relatedId)}"` : ""}>
            <div class="customer-feed-row-head">
              <strong>${escapeHtml(item.subject || "Communication")}</strong>
              ${communicationStatusMarkup(item, customer.name)}
            </div>
            <p>${escapeHtml(item.message || "—")}</p>
            <small>${escapeHtml(communicationDirectionLabel(item, customer.name))}${item.machineLabel ? ` · ${escapeHtml(item.machineLabel)}` : ""} · ${formatDateTime(item.createdAt)}</small>
            <button type="button" class="view-messages-button" data-view-communication="${escapeHtml(item.id)}" data-customer-id="${escapeHtml(customer.id)}" data-customer-name="${escapeHtml(customer.name)}">View</button>
          </div>`).join("")
      : '<p class="customer-feed-empty">No new communication. Use <strong>View all</strong> for history.</p>';
  }

  async function loadCustomerFeeds(customerList, force = false) {
    const uniqueCustomers = Array.from(new Map(
      customerList.filter((customer) => customer?.id).map((customer) => [customer.id, customer])
    ).values());

    uniqueCustomers.forEach((customer) => {
      if (!force && customerFeedCache.has(customer.id)) {
        renderCustomerFeed(customer, customerFeedCache.get(customer.id));
      }
    });

    const needsFetch = force
      ? uniqueCustomers
      : uniqueCustomers.filter((customer) => !customerFeedCache.has(customer.id) && !customerFeedPending.has(customer.id));
    if (!needsFetch.length) return;

    const requestGenerations = new Map();
    needsFetch.forEach((customer) => {
      const generation = (customerFeedGeneration.get(customer.id) || 0) + 1;
      customerFeedGeneration.set(customer.id, generation);
      requestGenerations.set(customer.id, generation);
      customerFeedPending.add(customer.id);
    });
    const chunks = [];
    for (let index = 0; index < needsFetch.length; index += 75) {
      chunks.push(needsFetch.slice(index, index + 75));
    }
    try {
      const responses = await Promise.all(chunks.map((chunk) => {
        const ids = chunk.map((customer) => customer.id).join(",");
        return api(`/customers/communication-feed?ids=${encodeURIComponent(ids)}`);
      }));
      const grouped = Object.assign({}, ...responses);
      needsFetch.forEach((customer) => {
        if (customerFeedGeneration.get(customer.id) !== requestGenerations.get(customer.id)) return;
        const items = Array.isArray(grouped?.[customer.id]) ? grouped[customer.id] : [];
        const unreadItems = items.filter((item) => !item.isRead);
        customerFeedCache.set(customer.id, unreadItems);
        renderCustomerFeed(customer, unreadItems);
      });
    } catch (error) {
      needsFetch.forEach((customer) => {
        const body = document.getElementById(`feed-${customer.id}`)?.querySelector(".customer-feed-body");
        if (body) body.innerHTML = `<p class="customer-feed-empty">${escapeHtml(error.message || "Could not load communication history.")}</p>`;
      });
    } finally {
      needsFetch.forEach((customer) => {
        if (customerFeedGeneration.get(customer.id) === requestGenerations.get(customer.id)) {
          customerFeedPending.delete(customer.id);
        }
      });
    }
  }

  async function resolveCustomerMessage(type, id) {
    if (type === "operator-report") {
      await api(`/job-cards?action=operator-reports&id=${encodeURIComponent(id)}`, { method: "PUT" });
    } else {
      await api(`/job-cards/${encodeURIComponent(id)}/status`, {
        method: "PUT",
        body: JSON.stringify({ status: "COMPLETED" }),
      });
    }
  }

  async function markCustomerCommunicationRead(customerId, communicationId) {
    if (!customerId || !communicationId) return;
    await api(`/customers/${encodeURIComponent(customerId)}/communications/${encodeURIComponent(communicationId)}/read`, { method: "PUT" });
  }

  async function markCustomerCommunicationsRead(customerId, items) {
    const unread = (Array.isArray(items) ? items : []).filter((item) => item?.id && !item.isRead);
    if (!unread.length) return;
    await Promise.allSettled(unread.map((item) => markCustomerCommunicationRead(customerId, item.id)));
  }

  async function openCustomerMessages(customerId, customerName) {
    document.getElementById("customerMessagesTitle").textContent = `${customerName} — Communication History`;
    const body = document.getElementById("customerMessagesBody");
    body.innerHTML = '<p class="muted">Loading communication history…</p>';
    document.getElementById("customerMessagesDialog").showModal();
    try {
      const items = await api(`/customers/${encodeURIComponent(customerId)}/communications`);
      body.innerHTML = items.length
        ? `<div class="customer-messages-list">${items.map((item) => `
            <article class="customer-message-row" ${item.actionable ? `data-message-type="${escapeHtml(item.actionType)}" data-message-id="${escapeHtml(item.relatedId)}"` : ""}>
              <div class="customer-message-head">
                <strong>${escapeHtml(item.subject || "Communication")}</strong>
                <span class="badge">${item.isRead ? "READ" : "NEW"}</span>
                ${communicationStatusMarkup(item, customerName)}
              </div>
              <p>${escapeHtml(item.message || "—")}</p>
              <small>${escapeHtml(communicationDirectionLabel(item, customerName))}${item.createdByName ? ` · ${escapeHtml(item.createdByName)}` : ""}${item.machineLabel ? ` · ${escapeHtml(item.machineLabel)}` : ""} · ${formatDateTime(item.createdAt)}</small>
            </article>`).join("")}</div>`
        : '<p class="muted">No communication history yet.</p>';
      await markCustomerCommunicationsRead(customerId, items);
      body.querySelectorAll(".customer-message-head .badge").forEach((badge) => {
        if (badge.textContent === "NEW") badge.textContent = "READ";
      });
      const customer = customers.find((entry) => entry.id === customerId);
      if (customer) loadCustomerFeeds([customer], true);
    } catch (error) {
      body.innerHTML = `<p class="muted">${escapeHtml(error.message || "Could not load communication history.")}</p>`;
    }
  }

  function openSendCustomerMessage(customer, preselectMachineId = "") {
    if (!customer) return;
    document.getElementById("sendCustomerMessageCustomerId").value = customer.id;
    document.getElementById("sendCustomerMessageTitle").textContent = `Message ${customer.name}`;
    document.getElementById("sendCustomerMessageSubject").value = "Message from BELM";
    document.getElementById("sendCustomerMessageBody").value = "";
    document.getElementById("sendCustomerMessageEmailGroup").checked = false;
    const machineSelect = document.getElementById("sendCustomerMessageMachine");
    machineSelect.innerHTML = '<option value="">General / customer account</option>' + (customer.machines || []).map((machine) => {
      const label = [machine.brand, machine.model, machine.machineType].filter(Boolean).join(" ") || "Machine";
      return `<option value="${escapeHtml(machine.id)}" data-machine-type="${escapeHtml(machine.machineType || "")}" data-machine-name="${escapeHtml(label)}">${escapeHtml(label)}</option>`;
    }).join("");
    if (preselectMachineId) machineSelect.value = preselectMachineId;
    const checkupJumpButton = document.getElementById("sendCustomerMessageCheckup");
    const syncCheckupJumpButton = () => { checkupJumpButton.disabled = !machineSelect.value; };
    machineSelect.onchange = syncCheckupJumpButton;
    syncCheckupJumpButton();
    checkupJumpButton.onclick = () => {
      const option = machineSelect.selectedOptions[0];
      if (!option || !option.value) return;
      document.getElementById("sendCustomerMessageDialog").close();
      openMachineCheckup(option.value, option.dataset.machineType || "", option.dataset.machineName || "Machine");
    };
    document.getElementById("sendCustomerMessageDialog").showModal();
    setTimeout(() => document.getElementById("sendCustomerMessageBody").focus(), 0);
  }

  document.getElementById("customerMessagesBody")?.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-resolve-message]");
    if (!button) return;
    const row = button.closest("[data-message-id]");
    button.disabled = true;
    try {
      await resolveCustomerMessage(row.dataset.messageType, row.dataset.messageId);
      row.style.transition = "opacity .2s";
      row.style.opacity = "0";
      setTimeout(() => row.remove(), 200);
    } catch (error) {
      button.disabled = false;
      showAlert(error.message || "Could not resolve this message.", true);
    }
  });

  // V1040: HOD - WORKSHOP "Registered Machines" (?view=all-machines&embed=1)
  // shows every registered machine card from every customer in one list.
  // Nothing opened the machine list for this view before, so the embedded
  // page stayed on "Loading registered machine cards…" forever.
  const allMachinesView = new URLSearchParams(location.search).get("view") === "all-machines"
    && new URLSearchParams(location.search).get("embed") === "1"
    && !new URLSearchParams(location.search).get("customer");

  function openAllMachinesList() {
    const dialog = document.getElementById("machineListDialog");
    const body = document.getElementById("machineListBody");
    if (!dialog || !body) return;
    const owners = customers.filter((customer) => (customer.machines || []).length);
    const total = owners.reduce((sum, customer) => sum + customer.machines.length, 0);
    currentMachineListCustomerName = "";
    document.getElementById("machineListTitle").textContent = `All Registered Machines (${total})`;
    document.getElementById("machineListAddButton").classList.add("hidden");
    body.innerHTML = total
      ? `<div class="machine-list">${owners.map((customer) => customer.machines.map((machine) => machineCard(customer.id, machine, customer.belmServiceProviderActive, customer.privacyAccess || {}, customer.name)).join("")).join("")}</div>`
      : '<div class="empty">No registered machines found.</div>';
    if (!dialog.open) dialog.showModal();
    if (total) loadServiceDueBadges();
  }

  if (allMachinesView) {
    // Re-show the full list whenever an action dialog (Report, Check Up,
    // Edit, Delete…) closes, so the embedded page never goes blank.
    document.addEventListener("close", () => {
      window.setTimeout(() => {
        if (!document.querySelector("dialog[open]") && customers.length) openAllMachinesList();
      }, 0);
    }, true);
  }

  function openMachineList(customer) {
    if (allMachinesView) { openAllMachinesList(); return; }
    if (!customer) return;
    const machines = customer.machines || [];
    currentMachineListCustomerName = customer.name || "";
    document.getElementById("machineListTitle").textContent = `${customer.name} — Machines (${machines.length})`;
    document.getElementById("machineListAddButton").dataset.addMachine = customer.id;
    document.getElementById("machineListAddButton").classList.remove("hidden");
    document.getElementById("machineListBody").innerHTML = machines.length
      ? `<div class="machine-list">${machines.map((machine) => machineCard(customer.id, machine, customer.belmServiceProviderActive, customer.privacyAccess || {}, customer.name)).join("")}</div>`
      : '<div class="empty">No machines registered for this customer yet.</div>';
    document.getElementById("machineListDialog").showModal();
    if (machines.length) loadServiceDueBadges();
  }

  async function load() {
    if (!token) {
      window.location.href = "/login";
      return;
    }
    try {
      customers = await api("/customers");
      updateMetrics();
      renderCustomers();
      backfillLogoWatermarks();
        populateMachineryAdminDropdown();
      const deepLinkParams = new URLSearchParams(window.location.search);
      const requestedCustomerId = String(deepLinkParams.get("customer") || "").trim();
      const requestedView = String(deepLinkParams.get("view") || "").trim().toLowerCase();
      const requestedAction = String(deepLinkParams.get("action") || "").trim().toLowerCase();
      // Explicit customer machine deep link. Keep the older customer-only link
      // compatible; when view=machines is present, open only that selected
      // customer's machine dialog. No other customer's machines are rendered
      // because openMachineList receives only requestedCustomer.
      if (requestedCustomerId && !deepLinkHandled) {
        const requestedCustomer = customers.find((customer) => String(customer.id) === requestedCustomerId);
        if (requestedCustomer) {
          // V835: a deep link is handled once per page visit, not on every reload.
          deepLinkHandled = true;
          window.setTimeout(() => {
            if (requestedAction === "edit") openCustomer(requestedCustomer);
            else if (requestedAction === "manage") openManageCustomer(requestedCustomer);
            else if (requestedAction === "reset") resetCustomerLogin(requestedCustomer.id);
            else if (!requestedView || requestedView === "machines") openMachineList(requestedCustomer);
            // V835: handle a deep-link action once. Without this, every load()
            // after Save re-opened the editor/reset dialog from the same URL.
            if (requestedAction) {
              try {
                const cleanUrl = new URL(window.location.href);
                cleanUrl.searchParams.delete("action");
                window.history.replaceState(window.history.state, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
              } catch (_) {}
            }
          }, 0);
        }
      }
      // Direct Machine Check-up (Checklist): ?machine=<id>&action=checkup opens that
      // machine's checklist at once, with no extra login or customer picking.
      const requestedMachineId = String(deepLinkParams.get("machine") || "").trim();
      if (requestedMachineId && requestedAction === "checkup" && !deepLinkHandled) {
        for (const customer of customers) {
          const machine = (customer.machines || []).find((m) => String(m.id) === requestedMachineId);
          if (!machine) continue;
          deepLinkHandled = true;
          const name = [machine.brand, machine.model].filter(Boolean).join(" ") || machine.machineType || "Machine";
          window.setTimeout(() => {
            openMachineCheckup(machine.id, machine.machineType || "", name);
            try {
              const cleanUrl = new URL(window.location.href);
              cleanUrl.searchParams.delete("action");
              window.history.replaceState(window.history.state, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
            } catch (_) {}
          }, 0);
          break;
        }
      }
      if (allMachinesView) openAllMachinesList();
      if (!customers.length) await showCustomerDataDiagnostic();
    } catch (error) {
      const message = String(error.message || "Could not load customers.");
      if (machineReportPage) maintenancePanel.hidden = false;
      const permissionHint = /access|permission|403/i.test(message)
        ? '<br>This login may not have <b>Customers & Machines</b> permission.'
        : '';
      ((maintenancePage || machineReportPage) ? maintenancePanel : fleetGrid).innerHTML = `<div class="empty"><strong>Could not load machines.</strong><br>${escapeHtml(message)}${permissionHint}<br><button type="button" class="secondary" data-retry-customers>Retry</button></div>`;
      showAlert(message, true);
    }
  }

  function openCustomer(customer = null) {
    document.getElementById("customerForm").reset();
    document.getElementById("customerId").value = customer?.id || "";
    document.getElementById("customerDialogTitle").textContent = customer ? `Edit ${customer.name}` : "Register customer";
    document.getElementById("customerName").value = customer?.name || "";
    document.getElementById("customerEmail").value = customer?.email || "";
    document.getElementById("customerPhone").value = customer?.phone || "";
    document.getElementById("customerAddress").value = customer?.address || "";
    document.getElementById("customerTin").value = customer?.tinNumber || "";
    document.getElementById("customerVrn").value = customer?.vrn || "";
    document.getElementById("customerActive").checked = customer ? Number(customer.isActive) === 1 : true;
    document.getElementById("customerActiveField").classList.toggle("hidden", !customer);
    document.getElementById("customerLogoLabel").textContent = customer?.logoData ? "Change logo (the Edit PIN is asked)" : "Company logo";
    document.getElementById("customerFormAlert").className = "alert error hidden";
    document.getElementById("customerDialog").showModal();
  }

  function openManageCustomer(customer) {
    if (!customer) return;
    const dialog = document.getElementById("manageCustomerDialog");
    dialog.dataset.customerId = customer.id;
    document.getElementById("manageCustomerDialogTitle").textContent = `Manage ${customer.name}`;
    document.getElementById("manageCustomerDialogName").textContent = customer.name;
    document.getElementById("manageForgetCustomerButton").hidden = !isSuperAdmin;
    dialog.showModal();
  }

  function openCustomerUsersControl(customer) {
    if (!customer) return;
    const dialog = document.getElementById("customerUsersControlDialog");
    const used = Number.isFinite(Number(customer.portalUserCount)) ? Number(customer.portalUserCount) : (Array.isArray(customer.users) ? customer.users.length : 0);
    const limit = customer.userLimit != null ? Number(customer.userLimit) : 3;
    dialog.dataset.customerId = customer.id;
    document.getElementById("customerUsersControlTitle").textContent = `Users Control — ${customer.name}`;
    document.getElementById("customerUsersControlName").textContent = customer.name;
    document.getElementById("customerUsersControlUsed").textContent = String(used);
    document.getElementById("customerUsersControlLimit").textContent = String(limit);
    document.getElementById("customerUsersControlInput").value = String(limit);
    dialog.showModal();
  }

  function showCredentials(customer, loginInfo) {
    const link = loginInfo?.portalUrl || loginInfo?.portalLink || customerPortalUrl(customer);
    const absoluteLink = new URL(link, window.location.origin).href;
    document.getElementById("credentialEmail").value = customer.email;
    document.getElementById("credentialPassword").value = loginInfo?.temporaryPassword || "";
    document.getElementById("credentialRecovery").value = loginInfo?.recoveryCode || "";
    document.getElementById("credentialLink").value = absoluteLink;
    document.getElementById("openCredentialLink").href = absoluteLink;
    document.getElementById("credentialsDialog").showModal();
  }

  async function saveCustomer(event) {
    event.preventDefault();
    const button = document.getElementById("saveCustomerButton");
    if (button.disabled) return;
    const id = document.getElementById("customerId").value;
    const payload = {
      name: document.getElementById("customerName").value.trim(),
      email: document.getElementById("customerEmail").value.trim(),
      phone: document.getElementById("customerPhone").value.trim(),
      address: document.getElementById("customerAddress").value.trim(),
      tinNumber: document.getElementById("customerTin").value.trim(),
      vrn: document.getElementById("customerVrn").value.trim(),
      isActive: document.getElementById("customerActive").checked,
    };
    let confirmation = null;
    if (id) {
      confirmation = await ensurePendingConfirmation(
        "Save customer changes?",
        `Confirm the customer and login email changes for ${payload.name}.`,
        { allowPassword: true }
      );
      if (!confirmation) return;
      Object.assign(payload, confirmation);
    }
    button.disabled = true;
    button.dataset.originalText = "Save customer";
    button.textContent = "Saving…";
    try {
      const result = await api(id ? `/customers/${id}` : "/customers", {
        method: id ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      await showButtonSuccess(button);
      document.getElementById("customerDialog").close();
      pendingEditPin = null;
      const logoFile = document.getElementById("customerLogoFile").files?.[0];
      if (logoFile) {
        try {
          const existing = customers.find(entry => entry.id === (id || result.id));
          const pin = existing && existing.logoData ? (confirmation && confirmation.editPin) || askLogoPin("change") : "";
          if (pin !== null) await saveCustomerLogo(id || result.id, await customerLogoFile(logoFile), pin);
        } catch (logoError) { showAlert("Customer saved, but the logo was not saved: " + logoError.message, true); }
      }
      await load();
      const savedCustomer = customers.find((customer) => customer.id === (id || result.id));
      if (!id && savedCustomer) showCredentials(savedCustomer, result.portalLoginInfo);
      showAlert(id ? "Customer information and portal link updated." : "Customer registered successfully.");
    } catch (error) {
      // V835: never re-send a rejected confirmation; the next Save asks again.
      pendingEditPin = null;
      formError("customerFormAlert", error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Save customer";
    }
  }

  let machineTypesCache = null;

  // V267 - the same canonical machine-type list used on the public
  // registration form (/apply/), so a customer self-registering and
  // BELM Admin adding/editing a machine here always pick from the same
  // set of names. Picking a matching name here is what lets a Checklist
  // Template "sync" with the machine (Check Up looks up templates by
  // exact machineType match) - typing something slightly different by
  // hand was the easiest way to accidentally break that match.
  const BELM_MACHINE_TYPE_CATALOG = (window.BelmMachineTypes && window.BelmMachineTypes.list) || [
    "Reach Stacker", "Forklift", "Mobile Crane", "Crawler Crane", "Excavator",
    "Wheel Loader", "Bulldozer", "Motor Grader", "Road Roller", "Dump Truck",
    "Concrete Pump", "Truck", "Generator", "Compressor",
  ];

  async function ensureMachineTypesLoaded(force) {
    if (force) machineTypesCache = null;
    if (machineTypesCache) return machineTypesCache;
    try {
      const templates = await api("/checklist-templates");
      const seen = new Set();
      machineTypesCache = templates
        .map((t) => t.machineType)
        .concat(BELM_MACHINE_TYPE_CATALOG)
        .filter((type) => {
          const key = String(type || "").trim().toLowerCase();
          if (!key || seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .sort((a, b) => a.localeCompare(b));
    } catch (_) {
      machineTypesCache = BELM_MACHINE_TYPE_CATALOG.slice().sort((a, b) => a.localeCompare(b));
    }
    return machineTypesCache;
  }

  async function populateMachineTypeSelect(selectedType) {
    const select = document.getElementById("machineType");
    const types = await ensureMachineTypesLoaded(false);
    const matchesExisting = types.some((type) => type.toLowerCase() === String(selectedType || "").trim().toLowerCase());
    select.innerHTML = '<option value="">Select machine type…</option>' +
      types.map((type) => `<option value="${escapeHtml(type)}">${escapeHtml(type)}</option>`).join("") +
      '<option value="__other__">+ New machine type…</option>';

    // The "New machine type" dropdown: standard catalog types not
    // already covered by an existing Checklist Template, plus a
    // "Custom" option for anything genuinely outside the catalog.
    const otherSelect = document.getElementById("machineTypeOther");
    const catalogRemaining = BELM_MACHINE_TYPE_CATALOG.filter(
      (type) => !types.some((existing) => existing.toLowerCase() === type.toLowerCase())
    );
    otherSelect.innerHTML = '<option value="">Select machine type…</option>' +
      catalogRemaining.map((type) => `<option value="${escapeHtml(type)}">${escapeHtml(type)}</option>`).join("") +
      '<option value="__custom__">— Custom (not listed) —</option>';

    const matchesCatalog = BELM_MACHINE_TYPE_CATALOG.some((type) => type.toLowerCase() === String(selectedType || "").trim().toLowerCase());
    if (selectedType && !matchesExisting) {
      select.value = "__other__";
      document.getElementById("machineTypeOtherWrap").classList.remove("hidden");
      if (matchesCatalog) {
        otherSelect.value = catalogRemaining.some((type) => type.toLowerCase() === selectedType.toLowerCase()) ? selectedType : "";
        document.getElementById("machineTypeCustomWrap").classList.add("hidden");
        document.getElementById("machineTypeCustom").value = "";
      } else {
        otherSelect.value = "__custom__";
        document.getElementById("machineTypeCustomWrap").classList.remove("hidden");
        document.getElementById("machineTypeCustom").value = selectedType;
      }
    } else {
      select.value = selectedType || "";
      document.getElementById("machineTypeOtherWrap").classList.add("hidden");
      document.getElementById("machineTypeCustomWrap").classList.add("hidden");
      otherSelect.value = "";
      document.getElementById("machineTypeCustom").value = "";
    }
    updateMachineTypePreview();
  }

  function updateMachineTypePreview() {
    const sel = document.getElementById("machineType");
    const box = document.getElementById("machineTypePreview");
    if (!box || !window.BelmMachineTypes) return;
    const v = sel.value;
    if (!v || v === "__other__") { box.classList.add("hidden"); return; }
    box.innerHTML = `<img src="${window.BelmMachineTypes.imageFor(v)}" alt="${escapeHtml(v)}"><span>${escapeHtml(v)}</span>`;
    box.classList.remove("hidden");
  }
  document.getElementById("machineType").addEventListener("change", updateMachineTypePreview);
  document.getElementById("machineType").addEventListener("change", (event) => {
    document.getElementById("machineTypeOtherWrap").classList.toggle("hidden", event.target.value !== "__other__");
    if (event.target.value !== "__other__") {
      document.getElementById("machineTypeCustomWrap").classList.add("hidden");
      document.getElementById("machineTypeOther").value = "";
      document.getElementById("machineTypeCustom").value = "";
    }
  });
  document.getElementById("machineTypeOther").addEventListener("change", (event) => {
    document.getElementById("machineTypeCustomWrap").classList.toggle("hidden", event.target.value !== "__custom__");
    if (event.target.value !== "__custom__") document.getElementById("machineTypeCustom").value = "";
  });


  function servicePartRow(part = {}) {
    const stock = part.stockQty ?? part.stock_qty;
    const matched = Boolean(part.sparePartId || part.spare_part_id || part.inventoryName || part.inventory_name);
    const badge = matched
      ? `<span class="badge on">Inventory: ${escapeHtml(stock ?? 0)} available</span>`
      : '<span class="badge off">Not matched in BELM Inventory</span>';
    return `<div class="report-row service-part-edit-row" data-service-part-row>
      <div class="form-grid" style="width:100%;">
        <label>Spare name<input data-service-field="spareName" value="${escapeHtml(part.spareName || part.spare_name || "")}" placeholder="Engine oil filter"></label>
        <label>Part number / reference<input data-service-field="partNumber" value="${escapeHtml(part.partNumber || part.part_number || "")}" placeholder="P/N"></label>
        <label>Required qty<input data-service-field="quantity" type="number" min="0.01" step="0.01" value="${escapeHtml(part.quantity || 1)}"></label>
        <label>Unit<input data-service-field="unit" maxlength="20" value="${escapeHtml(part.unit || "PC")}" placeholder="PC / L / SET"></label>
        <div class="full" style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
          ${badge}
          <button class="delete" type="button" data-remove-service-part>Remove</button>
        </div>
      </div>
    </div>`;
  }

  function servicePartsForInterval(interval, useTemplateFallback = true) {
    if (!servicePartsState) return [];
    const own = (servicePartsState.parts || []).filter((part) => Number(part.serviceIntervalHours || part.service_interval_hours) === Number(interval));
    if (own.length || !useTemplateFallback) return own;
    const template = servicePartsState.templateParts?.[String(interval)] || [];
    return template.map((part) => ({ ...part, _templateSuggestion: true }));
  }

  function renderServicePartsEditor(forceTemplate = false) {
    const interval = Number(document.getElementById("servicePartsInterval").value || 250);
    let parts = servicePartsForInterval(interval, !forceTemplate);
    if (forceTemplate) {
      parts = (servicePartsState?.templateParts?.[String(interval)] || []).map((part) => ({ ...part, _templateSuggestion: true }));
    }
    const rows = document.getElementById("servicePartsRows");
    rows.innerHTML = parts.length ? parts.map(servicePartRow).join("") : '<div class="empty">No service parts configured for this interval. Add parts or load them from the matching Checklist Template.</div>';
    const ownCount = servicePartsForInterval(interval, false).length;
    const alert = document.getElementById("servicePartsAlert");
    if (!ownCount && parts.length) {
      alert.textContent = "Template parts are shown as a starting point. Click Save Service Parts to make them specific to this machine.";
      alert.className = "alert";
    } else {
      alert.className = "alert hidden";
    }
  }

  async function openServiceParts(machineId, machineName) {
    try {
      servicePartsState = await api(`/customers/machines/${encodeURIComponent(machineId)}/service-parts`);
      document.getElementById("servicePartsMachineId").value = machineId;
      document.getElementById("servicePartsTitle").textContent = `${machineName || "Machine"} — Service Parts`;
      document.getElementById("servicePartsInterval").value = "250";
      renderServicePartsEditor();
      document.getElementById("servicePartsDialog").showModal();
    } catch (error) {
      showAlert(error.message || "Could not load machine service parts.", true);
    }
  }

  async function saveServiceParts() {
    const machineId = document.getElementById("servicePartsMachineId").value;
    const intervalHours = Number(document.getElementById("servicePartsInterval").value || 250);
    const rows = [...document.querySelectorAll("#servicePartsRows [data-service-part-row]")];
    const parts = rows.map((row) => ({
      spareName: row.querySelector('[data-service-field="spareName"]').value.trim(),
      partNumber: row.querySelector('[data-service-field="partNumber"]').value.trim(),
      quantity: Number(row.querySelector('[data-service-field="quantity"]').value || 0),
      unit: row.querySelector('[data-service-field="unit"]').value.trim() || "PC",
    })).filter((part) => part.spareName || part.partNumber);
    const button = document.getElementById("servicePartsSaveButton");
    button.disabled = true;
    try {
      await api(`/customers/machines/${encodeURIComponent(machineId)}/service-parts`, {
        method: "PUT",
        body: JSON.stringify({ intervalHours, parts }),
      });
      servicePartsState = await api(`/customers/machines/${encodeURIComponent(machineId)}/service-parts`);
      renderServicePartsEditor();
      showAlert(`${intervalHours}-hour service parts saved. They will be used for the automatic service alert, inventory check and Draft PI.`);
    } catch (error) {
      const alert = document.getElementById("servicePartsAlert");
      alert.textContent = error.message || "Could not save service parts.";
      alert.className = "alert error";
    } finally {
      button.disabled = false;
    }
  }

  function openMachine(customer, machine = null) {
    document.getElementById("machineForm").reset();
    document.getElementById("machineCustomerId").value = customer.id;
    document.getElementById("machineId").value = machine?.id || "";
    document.getElementById("machineDialogTitle").textContent = machine ? `Edit ${machine.model}` : `Add machine — ${customer.name}`;
    populateMachineTypeSelect(machine?.machineType || "");
    document.getElementById("machineBrand").value = machine?.brand || "";
    document.getElementById("machineModel").value = machine?.model || "";
    document.getElementById("machineRegNumber").value = machine?.regNumber || "";
    document.getElementById("machineFleetNumber").value = machine?.fleetNumber || "";
    document.getElementById("machineCapacity").value = machine?.capacity || "";
    document.getElementById("machineLocation").value = machine?.location || "";
    document.getElementById("machineSerialNumber").value = machine?.serialNumber || "";
    document.getElementById("machineServiceKit").value = machine?.serviceKit || "OK";
    resetMachinePhotoField(machine);
    document.getElementById("machineFormAlert").className = "alert error hidden";
    const moveWrap = document.getElementById("machineMoveCustomerWrap");
    if (machine) {
      moveWrap.classList.remove("hidden");
      const moveSelect = document.getElementById("machineMoveCustomer");
      moveSelect.innerHTML = customers.map((c) =>
        `<option value="${escapeHtml(c.id)}" ${c.id === customer.id ? "selected" : ""}>${escapeHtml(c.name)}</option>`).join("");
    } else {
      moveWrap.classList.add("hidden");
    }
    // V277 - lets you message the customer about THIS specific machine
    // right from Edit Machine, without leaving to find the customer
    // card first. Reuses the exact same Message Customer dialog (no
    // separate messaging implementation) - just pre-selects this
    // machine and jumps straight to it.
    document.getElementById("machineSendMessageButton").onclick = () => {
      document.getElementById("machineDialog").close();
      openSendCustomerMessage(customer, machine?.id || "");
    };
    document.getElementById("machineDialog").showModal();
  }

  async function saveMachine(event) {
    event.preventDefault();
    const button = document.getElementById("saveMachineButton");
    if (button.disabled) return;
    const customerId = document.getElementById("machineCustomerId").value;
    const id = document.getElementById("machineId").value;
    const typeSelectValue = document.getElementById("machineType").value;
    let machineTypeValue = typeSelectValue;
    if (typeSelectValue === "__other__") {
      const otherValue = document.getElementById("machineTypeOther").value;
      machineTypeValue = otherValue === "__custom__"
        ? document.getElementById("machineTypeCustom").value.trim()
        : otherValue;
    }
    const payload = {
      machineType: machineTypeValue,
      brand: document.getElementById("machineBrand").value.trim(),
      model: document.getElementById("machineModel").value.trim(),
      regNumber: document.getElementById("machineRegNumber").value.trim(),
      fleetNumber: document.getElementById("machineFleetNumber").value.trim(),
      capacity: document.getElementById("machineCapacity").value.trim(),
      location: document.getElementById("machineLocation").value.trim(),
      serialNumber: document.getElementById("machineSerialNumber").value.trim(),
      serviceKit: document.getElementById("machineServiceKit").value,
    };
    if (!payload.machineType) {
      formError("machineFormAlert", "Select or type a machine type.");
      return;
    }
    let targetCustomerId = customerId;
    if (id) {
      const confirmation = await ensurePendingConfirmation(
        "Save machine changes?",
        "Enter the Edit PIN to confirm these machine changes."
      );
      if (!confirmation) return;
      Object.assign(payload, confirmation);
      const moveSelect = document.getElementById("machineMoveCustomer");
      if (moveSelect.value && moveSelect.value !== customerId) {
        payload.customerId = moveSelect.value;
        targetCustomerId = moveSelect.value;
      }
    }
    button.disabled = true;
    button.dataset.originalText = "Save machine";
    button.textContent = "Saving…";
    try {
      const machineResult = await api(id ? `/customers/machines/${id}` : `/customers/${customerId}/machines`, {
        method: id ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      await showButtonSuccess(button);
      document.getElementById("machineDialog").close();
      pendingEditPin = null;
      const photoInput = document.getElementById("machinePhotoFile");
      const photoFile = photoInput.dataset.positioned || photoInput.files?.[0];
      if (photoFile && window.BELMMachinePhotos && window.BELMMachinePhotos.save) {
        try { await window.BELMMachinePhotos.save(id || (machineResult && machineResult.id), photoFile); }
        catch (photoError) { showAlert("Machine saved, but the photo was not saved: " + photoError.message, true); }
      }
      await load();
      if (document.getElementById("machineListDialog").open) {
        openMachineList(customers.find((customer) => customer.id === targetCustomerId));
      }
      showAlert(id && targetCustomerId !== customerId
        ? "Machine moved to the selected customer."
        : id ? "Machine updated successfully." : "Machine added to customer card.");
    } catch (error) {
      pendingEditPin = null;
      formError("machineFormAlert", error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Save machine";
    }
  }

  async function removeCustomer(id) {
    const customer = customers.find((item) => item.id === id);
    if (!customer) return;
    const confirmation = await window.belmConfirmDelete({
      title: "Delete customer?",
      message: `Delete customer ${customer.name}? The record will move to the Recycle Bin.`,
    });
    if (!confirmation) return;
    try {
      await api(`/customers/${id}`, { method: "DELETE", body: JSON.stringify(confirmation) });
      await load();
      showAlert("Customer moved to the Recycle Bin.");
    } catch (error) { showAlert(error.message, true); }
  }

  async function forgetCustomer(id) {
    const customer = customers.find((item) => item.id === id);
    if (!customer) return;
    const confirmation = await window.belmConfirmDelete({
      title: "Forget customer permanently?",
      message: `This permanently erases "${customer.name}" and all their machines, invoices, checklist reports and Job Cards. It skips the Recycle Bin entirely — there is no undo and no restore. Use "Delete" instead if you might need this back later.`,
    });
    if (!confirmation) return;
    try {
      await api(`/customers/${id}?permanent=1`, { method: "DELETE", body: JSON.stringify(confirmation) });
      await load();
      showAlert(`"${customer.name}" has been permanently forgotten.`);
    } catch (error) { showAlert(error.message, true); }
  }

  async function resetCustomerLogin(id) {
    const customer = customers.find((item) => item.id === id);
    if (!customer) return;
    const confirmation = await window.belmConfirmEdit({
      title: "Reset customer login?",
      message: `Generate a new password and recovery code for ${customer.name}? The old password and recovery code will stop working. Confirm with the Edit PIN or your current admin password.`,
      allowPassword: true,
    });
    if (!confirmation) return;
    try {
      const result = await api(`/customers/${id}/reset-password`, { method: "PUT", body: JSON.stringify(confirmation) });
      showCredentials(customer, result);
      showAlert("New customer credentials generated. Copy them before closing the window.");
    } catch (error) {
      showAlert(error.message, true);
    }
  }

  async function removeMachine(id) {
    const machine = customers.flatMap((customer) => customer.machines || []).find((item) => item.id === id);
    if (!machine) return;
    const customerId = customers.find((customer) => (customer.machines || []).some((m) => m.id === id))?.id;
    const confirmation = await window.belmConfirmDelete({
      title: "Delete machine?",
      message: `Delete machine ${machine.model}? The record will move to the Recycle Bin.`,
    });
    if (!confirmation) return;
    try {
      await api(`/customers/machines/${id}`, { method: "DELETE", body: JSON.stringify(confirmation) });
      await load();
      if (document.getElementById("machineListDialog").open && customerId) {
        openMachineList(customers.find((customer) => customer.id === customerId));
      }
      showAlert("Machine moved to the Recycle Bin.");
    } catch (error) { showAlert(error.message, true); }
  }

  async function forgetMachine(id) {
    if (!isSuperAdmin) {
      showAlert("Forget Permanently is restricted to BELM Super Admin.", true);
      return;
    }
    const machine = customers.flatMap((customer) => customer.machines || []).find((item) => item.id === id);
    if (!machine) return;
    const customerId = customers.find((customer) => (customer.machines || []).some((m) => m.id === id))?.id;
    const label = [machine.brand, machine.model].filter(Boolean).join(" ") || machine.machineType || "this machine";
    const confirmation = await window.belmConfirmDelete({
      title: "Forget machine permanently?",
      message: `Permanently erase ${label} and its machine-only history? This skips the Recycle Bin and cannot be restored. The customer and all other machines stay untouched.`,
    });
    if (!confirmation) return;
    try {
      await api(`/customers/machines/${id}?permanent=1`, { method: "DELETE", body: JSON.stringify(confirmation) });
      await load();
      if (document.getElementById("machineListDialog").open && customerId) {
        openMachineList(customers.find((customer) => customer.id === customerId));
      }
      showAlert(`${label} has been permanently forgotten.`);
    } catch (error) {
      showAlert(error.message || "Could not permanently forget this machine.", true);
    }
  }

  let cachedMachineReports = [];
  let cachedMachineReportsKey = "";
  let cachedMachineJobCards = [];
  let cachedMachineJobCardsKey = "";
  let cachedMachineOperatorReports = [];
  let cachedMachineOperatorReportsKey = "";
  let currentReportMachineId = "";
  let currentReportMachineName = "";
  let currentReportTab = "checklist";

  let currentExpenseReceipts = [];

  async function openExpenseReceipts(machineId, machineName) {
    document.getElementById("expenseReceiptsTitle").textContent = `Procurement receipts — ${machineName || "Machine"}`;
    const body = document.getElementById("expenseReceiptsBody");
    body.innerHTML = '<p class="muted">Loading…</p>';
    currentExpenseReceipts = [];
    document.getElementById("expenseReceiptsDialog").showModal();
    try {
      const receipts = await api(`/customers/machines/${encodeURIComponent(machineId)}/expense-receipts`);
      currentExpenseReceipts = receipts;
      body.innerHTML = receipts.length ? `<table><thead><tr><th>Date</th><th>Item</th><th>Qty</th><th>Cost</th><th>Recorded by</th><th style="text-align:right">Receipt</th></tr></thead>
        <tbody>${receipts.map((r) => `<tr>
          <td>${formatDate(r.date)}</td>
          <td>${escapeHtml(r.description || r.partNumber || "—")}</td>
          <td>${escapeHtml(r.quantity)} ${escapeHtml(r.unit || "")}</td>
          <td>${escapeHtml(Number(r.cost || 0).toLocaleString("en-TZ"))}</td>
          <td>${escapeHtml(r.recordedBy || "—")}</td>
          <td style="text-align:right">
            <button type="button" data-view-single-receipt="${escapeHtml(r.id)}">View</button>
            <button type="button" data-download-single-receipt="${escapeHtml(r.id)}">Download</button>
          </td>
        </tr>`).join("")}</tbody></table>`
        : '<p class="muted">No receipts uploaded for this machine yet.</p>';
    } catch (error) {
      body.innerHTML = `<p class="alert error">${escapeHtml(error.message)}</p>`;
    }
  }

  document.getElementById("downloadAllExpenseReceiptsButton")?.addEventListener("click", async () => {
    const button = document.getElementById("downloadAllExpenseReceiptsButton");
    if (!currentExpenseReceipts.length) {
      showAlert("No receipts to download for this machine.", true);
      return;
    }
    button.disabled = true;
    const total = currentExpenseReceipts.length;
    button.textContent = `Downloading 0/${total}…`;
    try {
      for (let i = 0; i < total; i++) {
        const item = currentExpenseReceipts[i];
        const response = await fetch(`/api/customers/expense-receipt/${encodeURIComponent(item.id)}?download=1`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) continue;
        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = item.receiptName || `receipt-${item.id}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(objectUrl);
        button.textContent = `Downloading ${i + 1}/${total}…`;
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
      showAlert(`Downloaded ${total} receipt(s).`, false);
    } catch (error) {
      showAlert(error.message || "Could not download receipts.", true);
    } finally {
      button.disabled = false;
      button.textContent = "Download All";
    }
  });

  document.getElementById("expenseReceiptsBody")?.addEventListener("click", async (event) => {
    const viewButton = event.target.closest("[data-view-single-receipt]");
    const downloadButton = event.target.closest("[data-download-single-receipt]");
    const expenseId = viewButton?.dataset.viewSingleReceipt || downloadButton?.dataset.downloadSingleReceipt;
    if (!expenseId) return;
    try {
      const url = `/api/customers/expense-receipt/${encodeURIComponent(expenseId)}${downloadButton ? "?download=1" : ""}`;
      const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error("Could not load receipt.");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      if (downloadButton) {
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = "receipt";
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else {
        window.open(objectUrl, "_blank");
      }
      setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    } catch (error) {
      showAlert(error.message, true);
    }
  });

  function tanzaniaReportDateKey(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Dar_es_Salaam", year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(date).reduce((acc, part) => { acc[part.type] = part.value; return acc; }, {});
    return `${parts.year}-${parts.month}-${parts.day}`;
  }

  function reportFilterRange() {
    const mode = document.getElementById("machineReportFilterMode")?.value || "all";
    if (mode === "day") {
      const value = document.getElementById("machineReportDay")?.value || "";
      return { from: value, to: value, label: value ? `Date: ${value}` : "Select a date" };
    }
    if (mode === "month") {
      const value = document.getElementById("machineReportMonth")?.value || "";
      if (!/^\d{4}-\d{2}$/.test(value)) return { from: "", to: "", label: "Select a month", invalid: true };
      const [year, month] = value.split("-").map(Number);
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      return { from: `${value}-01`, to: `${value}-${String(lastDay).padStart(2, "0")}`, label: `Month: ${value}` };
    }
    if (mode === "year") {
      const value = String(document.getElementById("machineReportYear")?.value || "").trim();
      if (!/^\d{4}$/.test(value)) return { from: "", to: "", label: "Enter a valid year", invalid: true };
      return { from: `${value}-01-01`, to: `${value}-12-31`, label: `Year: ${value}` };
    }
    return { from: "", to: "", label: "All time" };
  }

  function syncMachineReportFilterFields() {
    const mode = document.getElementById("machineReportFilterMode")?.value || "all";
    document.getElementById("machineReportDayField")?.classList.toggle("hidden", mode !== "day");
    document.getElementById("machineReportMonthField")?.classList.toggle("hidden", mode !== "month");
    document.getElementById("machineReportYearField")?.classList.toggle("hidden", mode !== "year");
  }

  function machineReportQuery(range) {
    const params = new URLSearchParams();
    if (range?.from) params.set("from", range.from);
    if (range?.to) params.set("to", range.to);
    return params.toString();
  }

  function machineReportRangeKey(machineId, range) {
    return `${machineId}|${range?.from || ""}|${range?.to || ""}`;
  }

  async function getChecklistReportsForRange(range) {
    const key = machineReportRangeKey(currentReportMachineId, range);
    if (cachedMachineReportsKey === key) return cachedMachineReports;
    const qs = machineReportQuery(range);
    cachedMachineReports = await api(`/checklist-reports/machine/${encodeURIComponent(currentReportMachineId)}${qs ? `?${qs}` : ""}`);
    cachedMachineReportsKey = key;
    return cachedMachineReports;
  }

  async function getJobCardsForRange(range) {
    const key = machineReportRangeKey(currentReportMachineId, range);
    if (cachedMachineJobCardsKey === key) return cachedMachineJobCards;
    const qs = new URLSearchParams({ machineId: currentReportMachineId });
    if (range?.from) qs.set("from", range.from);
    if (range?.to) qs.set("to", range.to);
    cachedMachineJobCards = await api(`/breakdown-workflow/machine-job-cards?${qs.toString()}`);
    cachedMachineJobCardsKey = key;
    return cachedMachineJobCards;
  }

  async function getOperatorReportsForRange(range) {
    const key = machineReportRangeKey(currentReportMachineId, range);
    if (cachedMachineOperatorReportsKey === key) return cachedMachineOperatorReports;
    const qs = machineReportQuery(range);
    cachedMachineOperatorReports = await api(`/checklist-reports/operator-reports/${encodeURIComponent(currentReportMachineId)}${qs ? `?${qs}` : ""}`);
    cachedMachineOperatorReportsKey = key;
    return cachedMachineOperatorReports;
  }

  function percent(value, total) {
    return total > 0 ? Math.round((value / total) * 100) : 0;
  }

  function machineAnalysisHtml(reports, jobCards, operatorReports) {
    const checkups = Array.isArray(reports) ? reports : [];
    const jobs = Array.isArray(jobCards) ? jobCards : [];
    const ops = Array.isArray(operatorReports) ? operatorReports : [];
    const statusOf = (value) => String(value || "").toUpperCase();
    const completed = jobs.filter((j) => statusOf(j.status) === "COMPLETED");
    const openJobs = jobs.filter((j) => !["COMPLETED", "CANCELLED"].includes(statusOf(j.status)));
    const repeats = completed.filter((j) => Number(j.repeatIssue ?? j.repeat_issue ?? 0) === 1);
    const firstFix = Math.max(0, completed.length - repeats.length);
    const redChecks = checkups.filter((r) => ["RED", "CRITICAL"].includes(statusOf(r.overallStatus || r.overall_status)));
    const yellowChecks = checkups.filter((r) => ["YELLOW", "ATTENTION"].includes(statusOf(r.overallStatus || r.overall_status)));
    const openOperator = ops.filter((r) => statusOf(r.status) !== "RESOLVED");
    const resolvedOperator = ops.filter((r) => statusOf(r.status) === "RESOLVED");
    const latestCheck = checkups[0] || null;
    const hourValues = checkups.map((r) => Number(r.hourMeterReading ?? r.hour_meter_reading)).filter(Number.isFinite);
    const latestHours = hourValues.length ? hourValues[0] : null;
    const oldestHours = hourValues.length ? hourValues[hourValues.length - 1] : null;
    const hourMovement = latestHours !== null && oldestHours !== null ? Math.max(0, latestHours - oldestHours) : null;
    const resolutionHours = completed.map((j) => {
      const start = new Date(j.startedAt || j.started_at || j.createdAt || j.created_at || "");
      const end = new Date(j.completedAt || j.completed_at || "");
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return null;
      return (end.getTime() - start.getTime()) / 3600000;
    }).filter((v) => v !== null);
    const avgRepair = resolutionHours.length ? (resolutionHours.reduce((a,b)=>a+b,0) / resolutionHours.length) : 0;
    const faultCounts = new Map();
    jobs.forEach((j) => {
      const key = String(j.faultDescription || j.fault_description || j.title || "Unspecified job").trim() || "Unspecified job";
      const item = faultCounts.get(key) || { count: 0, repeat: 0 };
      item.count += 1;
      if (Number(j.repeatIssue ?? j.repeat_issue ?? 0) === 1) item.repeat += 1;
      faultCounts.set(key, item);
    });
    const commonFaults = [...faultCounts.entries()].sort((a,b) => b[1].count - a[1].count || b[1].repeat - a[1].repeat).slice(0,5);
    const condition = latestCheck ? statusLabel(String(latestCheck.overallStatus || latestCheck.overall_status || "GREEN").toUpperCase()) : "Not checked";
    return `<div class="machine-analysis-shell">
      <div class="machine-analysis-kpis">
        <div class="machine-analysis-kpi"><span>Machine Condition</span><strong>${escapeHtml(condition)}</strong></div>
        <div class="machine-analysis-kpi"><span>Open Job Cards</span><strong>${openJobs.length}</strong></div>
        <div class="machine-analysis-kpi"><span>First-Time Fix</span><strong>${percent(firstFix, completed.length)}%</strong></div>
        <div class="machine-analysis-kpi"><span>Open Operator Issues</span><strong>${openOperator.length}</strong></div>
      </div>
      <div class="machine-analysis-grid">
        <section class="machine-analysis-panel"><h3>Machine Health</h3><div class="machine-analysis-list">
          <div class="machine-analysis-row"><span>Checklist reports</span><b>${checkups.length}</b></div>
          <div class="machine-analysis-row"><span>Red / Don't operate</span><b>${redChecks.length}</b></div>
          <div class="machine-analysis-row"><span>Yellow / Attention</span><b>${yellowChecks.length}</b></div>
          <div class="machine-analysis-row"><span>Latest hour meter</span><b>${latestHours === null ? "—" : escapeHtml(latestHours)}</b></div>
          <div class="machine-analysis-row"><span>Hours movement in period</span><b>${hourMovement === null ? "—" : `${escapeHtml(hourMovement)} HRS`}</b></div>
        </div></section>
        <section class="machine-analysis-panel"><h3>Job Card Performance</h3><div class="machine-analysis-list">
          <div class="machine-analysis-row"><span>Job Cards</span><b>${jobs.length}</b></div>
          <div class="machine-analysis-row"><span>Completed</span><b>${completed.length}</b></div>
          <div class="machine-analysis-row"><span>Repeat / rework</span><b>${repeats.length}</b></div>
          <div class="machine-analysis-row"><span>Completion rate</span><b>${percent(completed.length, jobs.length)}%</b></div>
          <div class="machine-analysis-row"><span>Average repair time</span><b>${avgRepair.toFixed(1)} hrs</b></div>
        </div></section>
        <section class="machine-analysis-panel"><h3>Operator Reports</h3><div class="machine-analysis-list">
          <div class="machine-analysis-row"><span>Total reports</span><b>${ops.length}</b></div>
          <div class="machine-analysis-row"><span>Open</span><b>${openOperator.length}</b></div>
          <div class="machine-analysis-row"><span>Resolved</span><b>${resolvedOperator.length}</b></div>
          <div class="machine-analysis-row"><span>Resolution rate</span><b>${percent(resolvedOperator.length, ops.length)}%</b></div>
        </div></section>
        <section class="machine-analysis-panel"><h3>Common Faults / Jobs</h3><div class="machine-analysis-faults">
          ${commonFaults.length ? commonFaults.map(([name,info]) => `<div class="machine-analysis-fault"><span title="${escapeHtml(name)}">${escapeHtml(name)}</span><b>${info.count}${info.repeat ? ` · ${info.repeat} repeat` : ""}</b></div>`).join("") : '<p class="muted">No Job Card fault history in this period.</p>'}
        </div></section>
      </div>
      <p class="muted">This analysis is limited to <strong>${escapeHtml(currentReportMachineName)}</strong> only and follows the selected reporting period.</p>
    </div>`;
  }

  // V1015/V1016: ONE line inside the report row saying WHY it is Attention / Don't operate (items + technician note)
  function reportReasonsHtml(report) {
    const level = String(report.overallStatus || "GREEN").toUpperCase();
    if (level !== "YELLOW" && level !== "RED") return "";
    const answers = Array.isArray(report.answers) ? report.answers : [];
    const flagged = answers.filter((a) => a.id && ["YELLOW", "RED"].includes(String(a.safetyLevel || "").toUpperCase()));
    const parts = flagged.map((a) => {
      let value = String(a.value ?? "").trim();
      if (/^data:image\//i.test(value)) value = "";
      const note = String(a.note || "").trim();
      return `${a.label || "Item"}${value ? `: ${value}` : ""}${note ? ` — ${note}` : ""}`;
    });
    const text = parts.length ? parts.join("  ·  ") : "Reason not recorded — open View Report";
    return `<span class="report-why ${level === "RED" ? "why-red" : "why-yellow"}" title="${escapeHtml(text)}">${level === "RED" ? "Don't operate" : "Attention"}: ${escapeHtml(text)}</span>`;
  }

  // V1015: download through a normal request so an error is shown instead of a blank tab
  async function downloadReportFile(href) {
    try {
      showAlert("Preparing download…");
      const response = await fetch(href, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      const type = response.headers.get("content-type") || "";
      if (!response.ok || !/pdf|octet-stream|csv/i.test(type)) {
        let message = `Download failed (${response.status}).`;
        try { const data = await response.json(); if (data?.error) message = data.error; } catch (_) {}
        showAlert(message, true);
        return;
      }
      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition") || "";
      const match = /filename="?([^";]+)"?/i.exec(disposition);
      const name = match ? match[1] : "BELM-report.pdf";
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = name;
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 15000);
      showAlert("Download ready.");
    } catch (error) {
      showAlert(error?.message || "Download failed.", true);
    }
  }
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a.report-download-link");
    if (!link || !link.getAttribute("href")) return;
    event.preventDefault();
    downloadReportFile(link.href);
  });

  function reportDownloadHref(path, range) {
    const qs = new URLSearchParams();
    if (range?.from) qs.set("from", range.from);
    if (range?.to) qs.set("to", range.to);
    if (token) qs.set("token", token);
    return `${path}${path.includes("?") ? "&" : "?"}${qs.toString()}`;
  }

  async function renderMachineReportCenter() {
    const range = reportFilterRange();
    const list = document.getElementById("reportsList");
    const periodLabel = document.getElementById("machineReportPeriodLabel");
    const downloadButton = document.getElementById("machineReportDownloadButton");
    if (range.invalid || ((document.getElementById("machineReportFilterMode")?.value || "all") !== "all" && !range.from)) {
      list.innerHTML = '<p class="alert error">Choose a valid Date, Month or Year, then click View Reports.</p>';
      periodLabel.textContent = range.label || "Choose a reporting period.";
      return;
    }
    const tabLabels = {
      fuel: "Fuel Consumption Report",
      history: "Report History",
      checklist: "Checklist Reports",
      jobcard: "Job Card Report / Maintenance Report",
      daily: "Daily Reports",
      operator: "Operator Report",
      analysis: "Machine Analysis",
    };
    periodLabel.textContent = `Showing ${range.label.toLowerCase()} · ${tabLabels[currentReportTab] || "Reports"} · ${currentReportMachineName} only.`;
    document.querySelectorAll("[data-report-tab]").forEach((button) => button.classList.toggle("active", button.dataset.reportTab === currentReportTab));
    if (downloadButton) downloadButton.textContent = currentReportTab === "analysis" ? "Download Analysis" : "Download Report";
    list.innerHTML = '<p class="muted">Loading reports…</p>';

    try {
      if (currentReportTab === "jobcard") {
        const jobCards = await getJobCardsForRange(range);
        list.innerHTML = Array.isArray(jobCards) && jobCards.length ? jobCards.map((jc) => `
          <article class="report-item">
            <div>
              <strong>${escapeHtml(jc.jobCardNo || jc.job_card_no || "Job Card")}${jc.title ? ` — ${escapeHtml(jc.title)}` : ""}</strong>
              <span>${formatDateTime(jc.createdAt || jc.created_at)} · Technician: ${escapeHtml(jc.technicianName || jc.technician_name || "Unassigned")}</span>
            </div>
            <span class="machine-status ${escapeHtml(String(jc.status || "").toUpperCase())}">${escapeHtml(jc.status || "")}</span>
            <div class="report-center-actions">
              <button type="button" data-view-job-card-report="${escapeHtml(jc.id)}">View Report</button>
              <a class="report-download-link" href="/api/breakdown-workflow/job-card-pdf/${encodeURIComponent(jc.id)}?token=${encodeURIComponent(token || "")}" target="_blank" rel="noopener">Download Report</a>
            </div>
          </article>`).join("") : '<p class="muted">No Job Card reports found for this period.</p>';
        return;
      }

      if (currentReportTab === "operator") {
        const operatorReports = await getOperatorReportsForRange(range);
        list.innerHTML = Array.isArray(operatorReports) && operatorReports.length ? operatorReports.map((report) => {
          const status = String(report.status || "OPEN").toUpperCase();
          return `<article class="report-item operator-report-item">
            <div class="operator-report-message">
              <strong>${escapeHtml(report.operatorName || report.operator_name || "Operator")}${(report.operatorContact || report.operator_contact) ? ` · ${escapeHtml(report.operatorContact || report.operator_contact)}` : ""}</strong>
              <span>${formatDateTime(report.createdAt || report.created_at)}${(report.resolvedAt || report.resolved_at) ? ` · Resolved ${formatDateTime(report.resolvedAt || report.resolved_at)}` : ""}</span>
              <p>${escapeHtml(report.message || "No message recorded.")}</p>
            </div>
            <span class="machine-status ${status === "RESOLVED" ? "GREEN" : "YELLOW"}">${escapeHtml(status)}</span>
            <div></div>
          </article>`;
        }).join("") : '<p class="muted">No Operator Reported records found for this machine in this period.</p>';
        return;
      }

      if (currentReportTab === "fuel") {
        const data = await api("/operator-report-centre?type=fuel");
        const rows = (data.rows || []).filter(row => String(row.machine_id) === String(currentReportMachineId));
        list.innerHTML = rows.length ? rows.map(row => `<article class="report-item">
            <div><strong>${escapeHtml(row.detail || "Fuel record")}</strong><span>${formatDateTime(row.report_date)} · Logged by: ${escapeHtml(row.author || "Not recorded")}</span></div>
            <span class="machine-status GREEN">${escapeHtml(row.status || "RECORDED")}</span><div></div>
          </article>`).join("") : '<p class="muted">No Fuel Consumption records found for this machine.</p>';
        return;
      }

      if (currentReportTab === "history") {
        const [chk, jcs, ops] = await Promise.all([getChecklistReportsForRange(range), getJobCardsForRange(range), getOperatorReportsForRange(range)]);
        const items = [
          ...(Array.isArray(chk) ? chk : []).map(r => ({ type: "Daily Check List", date: r.createdAt, title: r.templateName || r.title || "Checklist report", by: r.filledBy, status: r.overallStatus })),
          ...(Array.isArray(jcs) ? jcs : []).map(r => ({ type: "Maintenance / Job Card", date: r.createdAt || r.created_at, title: `${r.jobCardNo || r.job_card_no || "Job Card"}${r.title ? " — " + r.title : ""}`, by: r.technicianName || r.technician_name, status: r.status })),
          ...(Array.isArray(ops) ? ops : []).map(r => ({ type: "Operator Report", date: r.createdAt || r.created_at, title: r.message || "Operator report", by: r.operatorName || r.operator_name, status: r.status })),
        ].filter(i => i.date).sort((a, b) => String(b.date).localeCompare(String(a.date)));
        list.innerHTML = items.length ? items.map(i => `<article class="report-item">
            <div><strong>${escapeHtml(i.type)} — ${escapeHtml(String(i.title).slice(0, 140))}</strong><span>${formatDateTime(i.date)} · ${escapeHtml(i.by || "Not recorded")}</span></div>
            <span class="machine-status ${escapeHtml(String(i.status || "").toUpperCase())}">${escapeHtml(i.status || "")}</span><div></div>
          </article>`).join("") : '<p class="muted">No report history found for this machine in this period.</p>';
        return;
      }

      if (currentReportTab === "analysis") {
        const [reports, jobCards, operatorReports] = await Promise.all([
          getChecklistReportsForRange(range),
          getJobCardsForRange(range),
          getOperatorReportsForRange(range),
        ]);
        list.innerHTML = machineAnalysisHtml(reports, jobCards, operatorReports);
        return;
      }

      const reports = await getChecklistReportsForRange(range);
      if (currentReportTab === "daily") {
        const groups = new Map();
        (Array.isArray(reports) ? reports : []).forEach((report) => {
          const key = tanzaniaReportDateKey(report.createdAt);
          if (!key) return;
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(report);
        });
        const dailyGroups = [...groups.entries()].sort((a, b) => b[0].localeCompare(a[0]));
        list.innerHTML = dailyGroups.length ? dailyGroups.map(([dateKey, dayReports]) => {
          const rank = { GREEN: 0, YELLOW: 1, RED: 2 };
          const worst = dayReports.reduce((value, report) => rank[String(report.overallStatus || "GREEN").toUpperCase()] > rank[value] ? String(report.overallStatus || "GREEN").toUpperCase() : value, "GREEN");
          const technicians = [...new Set(dayReports.map((report) => report.filledBy).filter(Boolean))];
          return `<article class="report-item">
            <div class="daily-report-summary">
              <strong>Daily Report — ${escapeHtml(dateKey)}</strong>
              <span>${dayReports.length} checklist report${dayReports.length === 1 ? "" : "s"} recorded</span>
              <small>Technician(s): ${escapeHtml(technicians.join(", ") || "Not recorded")}</small>
            </div>
            <span class="machine-status ${escapeHtml(worst)}">${escapeHtml(statusLabel(worst))}</span>
            <div class="report-center-actions">
              <button type="button" data-view-daily-report="${escapeHtml(dateKey)}">View Report</button>
              <a class="report-download-link" href="${escapeHtml(reportDownloadHref(`/api/checklist-reports/machine/${encodeURIComponent(currentReportMachineId)}/history-pdf`, { from: dateKey, to: dateKey }))}" target="_blank" rel="noopener">Download Report</a>
            </div>
          </article>`;
        }).join("") : '<p class="muted">No Daily Reports found for this period.</p>';
        return;
      }

      list.innerHTML = Array.isArray(reports) && reports.length ? reports.map((report) => `
        <article class="report-item">
          <div>
            <strong>${escapeHtml(report.templateName || "Checklist Report")}</strong>
            <span>${formatDateTime(report.createdAt)} · Hour meter: ${escapeHtml(report.hourMeterReading ?? "—")} · Submitted by: ${escapeHtml(report.filledBy || report.filled_by || "Not recorded")}</span>
            ${reportReasonsHtml(report)}
          </div>
          <span class="machine-status ${escapeHtml(String(report.overallStatus || "GREEN").toUpperCase())}">${escapeHtml(statusLabel(report.overallStatus))}</span>
          <div class="report-center-actions">
            <button type="button" data-view-report="${escapeHtml(report.id)}">View Report</button>
            <a class="report-download-link" href="/api/checklist-reports/${escapeHtml(report.id)}/pdf?token=${encodeURIComponent(token || "")}" target="_blank" rel="noopener">Download Report</a>
          </div>
        </article>`).join("") : '<p class="muted">No Checklist Reports found for this period.</p>';
    } catch (error) {
      list.innerHTML = `<p class="alert error">${escapeHtml(error.message || "Could not load reports.")}</p>`;
    }
  }

  async function openMachineReports(machineId, machineName, initialTab) {
    if (initialTab && Object.hasOwn(reportTypes, initialTab)) {
      window.open(machineReportWindowUrl(machineId, initialTab), "_blank", "noopener");
      return;
    }
    document.getElementById("machineListDialog").close();
    currentReportMachineId = String(machineId || "");
    currentReportMachineName = machineName || "Machine";
    const panel = document.getElementById("reportsDialog");
    panel.classList.add("machine-report-picker");
    const owner = customers.find(customer => (customer.machines || []).some(machine => machine.id === currentReportMachineId));
    document.getElementById("reportsDialogTitle").textContent = `${owner?.name || currentMachineListCustomerName} — ${currentReportMachineName} Reports`;
    panel.querySelectorAll("[data-report-tab]").forEach(link => {
      link.href = machineReportWindowUrl(currentReportMachineId, link.dataset.reportTab);
    });
    panel.showModal();
  }

  function viewJobCardReport(jobCardId) {
    const job = cachedMachineJobCards.find((item) => String(item.id) === String(jobCardId));
    const body = document.getElementById("reportViewBody");
    document.getElementById("reportViewDialog").showModal();
    document.getElementById("reportViewEyebrow").textContent = "Job Card Report / Maintenance Report";
    if (!job) {
      document.getElementById("reportViewTitle").textContent = "Job Card Report / Maintenance Report";
      body.innerHTML = '<p class="muted">Job Card report not found.</p>';
      return;
    }
    document.getElementById("reportViewTitle").textContent = `${job.jobCardNo || job.job_card_no || "Job Card"} — ${job.title || currentReportMachineName}`;
    document.getElementById("reportViewDownloadLink").href = `/api/breakdown-workflow/job-card-pdf/${encodeURIComponent(job.id)}?token=${encodeURIComponent(token || "")}`;
    body.innerHTML = `<div class="report-top-summary">
      <div class="report-top-fact"><span>Status</span><strong>${escapeHtml(job.status || "—")}</strong></div>
      <div class="report-top-fact"><span>Technician</span><strong>${escapeHtml(job.technicianName || job.technician_name || "Unassigned")}</strong></div>
      <div class="report-top-fact"><span>Created</span><strong>${formatDateTime(job.createdAt || job.created_at)}</strong></div>
      <div class="report-top-fact"><span>Completed</span><strong>${formatDateTime(job.completedAt || job.completed_at)}</strong></div>
    </div>
    <table><tbody>
      <tr><th>Fault / Job</th><td>${escapeHtml(job.faultDescription || job.fault_description || job.title || "—")}</td></tr>
      <tr><th>Diagnosis</th><td>${escapeHtml(job.diagnosis || "—")}</td></tr>
      <tr><th>Work done</th><td>${escapeHtml(job.workDone || job.work_done || "—")}</td></tr>
      <tr><th>Test result</th><td>${escapeHtml(job.testResult || job.test_result || "—")}</td></tr>
      <tr><th>Completion note</th><td>${escapeHtml(job.completionNote || job.completion_note || "—")}</td></tr>
      <tr><th>Repeat / Rework</th><td>${Number(job.repeatIssue ?? job.repeat_issue ?? 0) ? "YES" : "NO"}</td></tr>
    </tbody></table>`;
  }

  function viewDailyReport(dateKey) {
    const reports = cachedMachineReports.filter((report) => tanzaniaReportDateKey(report.createdAt) === dateKey);
    const body = document.getElementById("reportViewBody");
    document.getElementById("reportViewDialog").showModal();
    document.getElementById("reportViewEyebrow").textContent = "Daily Report";
    document.getElementById("reportViewTitle").textContent = `${currentReportMachineName} — ${dateKey}`;
    document.getElementById("reportViewDownloadLink").href = reportDownloadHref(
      `/api/checklist-reports/machine/${encodeURIComponent(currentReportMachineId)}/history-pdf`,
      { from: dateKey, to: dateKey }
    );
    if (!reports.length) {
      body.innerHTML = '<p class="muted">No Daily Report records found.</p>';
      return;
    }
    body.innerHTML = `<div class="report-top-summary">
      <div class="report-top-fact"><span>Date</span><strong>${escapeHtml(dateKey)}</strong></div>
      <div class="report-top-fact"><span>Reports</span><strong>${reports.length}</strong></div>
      <div class="report-top-fact"><span>Machine</span><strong>${escapeHtml(currentReportMachineName)}</strong></div>
    </div>
    <table><thead><tr><th>Time</th><th>Checklist</th><th>Technician</th><th>Hour meter</th><th>Status</th></tr></thead><tbody>
      ${reports.map((report) => `<tr>
        <td>${formatDateTime(report.createdAt)}</td>
        <td>${escapeHtml(report.templateName || "Checklist Report")}</td>
        <td>${escapeHtml(report.filledBy || "—")}</td>
        <td>${escapeHtml(report.hourMeterReading ?? "—")}</td>
        <td><span class="machine-status ${escapeHtml(String(report.overallStatus || "GREEN").toUpperCase())}">${escapeHtml(statusLabel(report.overallStatus))}</span></td>
      </tr>`).join("")}
    </tbody></table>`;
  }

  function downloadMachineReportPeriod() {
    const range = reportFilterRange();
    if (range.invalid || ((document.getElementById("machineReportFilterMode")?.value || "all") !== "all" && !range.from)) {
      showAlert("Choose a valid Date, Month or Year before downloading.", true);
      return;
    }
    let path;
    if (currentReportTab === "jobcard") {
      path = `/api/breakdown-workflow/machine-job-cards-pdf?machineId=${encodeURIComponent(currentReportMachineId)}`;
    } else if (currentReportTab === "operator") {
      path = `/api/checklist-reports/operator-reports/${encodeURIComponent(currentReportMachineId)}/pdf`;
    } else if (currentReportTab === "analysis") {
      path = `/api/breakdown-workflow/machine-analysis-pdf?machineId=${encodeURIComponent(currentReportMachineId)}`;
    } else {
      path = `/api/checklist-reports/machine/${encodeURIComponent(currentReportMachineId)}/history-pdf`;
    }
    downloadReportFile(reportDownloadHref(path, range));
  }

  function viewReport(reportId) {
    const report = cachedMachineReports.find((item) => String(item.id) === String(reportId));
    const body = document.getElementById("reportViewBody");
    document.getElementById("reportViewDialog").showModal();
    document.getElementById("reportViewEyebrow").textContent = "Checklist Report";
    if (!report) {
      body.innerHTML = '<p class="muted">Report not found.</p>';
      return;
    }
    document.getElementById("reportViewTitle").textContent =
      `${currentMachineListCustomerName ? currentMachineListCustomerName.toUpperCase() + " — " : ""}${report.templateName || "Report detail"}`;
    document.getElementById("reportViewDownloadLink").href =
      `/api/checklist-reports/${encodeURIComponent(report.id)}/pdf?token=${encodeURIComponent(token)}`;
    const answers = Array.isArray(report.answers) ? report.answers : [];
    const displayPhotoUrl = String(report.displayPhotoUrl || "").trim();
    body.innerHTML = `
      <div class="report-top-summary">
        <div class="report-top-fact"><span>Hour Meter</span><strong>${escapeHtml(report.hourMeterReading ?? "—")}</strong></div>
        <div class="report-top-fact"><span>Submitted By (Technician)</span><strong>${escapeHtml(report.filledBy || report.filled_by || "Not recorded")}</strong></div>
        <div class="report-top-fact"><span>Date</span><strong>${formatDateTime(report.createdAt)}</strong></div>
        ${displayPhotoUrl ? `<div class="report-top-fact report-top-photo"><span>Display Photo</span><img src="${escapeHtml(displayPhotoUrl)}" alt="Display photo" class="report-display-photo" data-view-evidence-photo="${escapeHtml(displayPhotoUrl)}"></div>` : ""}
      </div>
      <table class="rv-table"><thead><tr><th>Item</th><th>Result</th><th>Status</th><th style="text-align:right">Evidence</th></tr></thead>
      <tbody>${answers.length ? answers.map((answer, answerIndex) => {
        const photoUrl = String(answer.photoUrl || "").trim();
        const rawValue = String(answer.value ?? "");
        const valueAsPhoto = /^data:image\//i.test(rawValue) ? rawValue : "";
        const resultCell = valueAsPhoto
          ? `<img src="${escapeHtml(valueAsPhoto)}" alt="Photo for ${escapeHtml(answer.label)}" class="evidence-thumb" data-view-evidence-photo="${escapeHtml(valueAsPhoto)}" style="width:52px;height:52px;object-fit:cover;border-radius:8px;border:1px solid var(--line);cursor:pointer">`
          : (rawValue.trim() ? escapeHtml(rawValue) : '<span class="rv-none">Not recorded</span>');
        const level = String(answer.safetyLevel || "GREEN").toUpperCase();
        const statusCell = level === "NONE" ? '<span class="rv-none">Not recorded</span>' : `<span class="machine-status ${escapeHtml(level)}">${escapeHtml(statusLabel(level))}</span>`;
        const note = String(answer.note || "").trim();
        return `<tr>
          <td class="rv-item" data-label="Item">${answerIndex + 1}. ${escapeHtml(answer.label)}</td>
          <td data-label="Result">${resultCell}${note ? `<div class="checkup-issue-note-display">Issue: ${escapeHtml(note)}</div>` : ""}</td>
          <td data-label="Status">${statusCell}</td>
          <td class="rv-evid" data-label="Evidence" style="text-align:right">${photoUrl ? `<img src="${escapeHtml(photoUrl)}" alt="Evidence" class="evidence-thumb" data-view-evidence-photo="${escapeHtml(photoUrl)}" style="width:52px;height:52px;object-fit:cover;border-radius:8px;border:1px solid var(--line);cursor:pointer">` : "—"}</td>
        </tr>`;
      }).join("") : '<tr><td colspan="4" class="muted">No answers recorded.</td></tr>'}</tbody></table>`;
  }

  document.getElementById("reportViewBody")?.addEventListener("click", (event) => {
    const thumb = event.target.closest("[data-view-evidence-photo]");
    if (!thumb) return;
    openEvidencePhotoLightbox(thumb.dataset.viewEvidencePhoto);
  });

  function openEvidencePhotoLightbox(photoUrl) {
    let overlay = document.getElementById("evidencePhotoLightbox");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "evidencePhotoLightbox";
      overlay.className = "evidence-photo-lightbox";
      overlay.innerHTML = `
        <button type="button" class="evidence-photo-lightbox-close" aria-label="Close">×</button>
        <img alt="Evidence photo — full size">`;
      document.body.appendChild(overlay);
      overlay.addEventListener("click", (event) => {
        if (event.target === overlay || event.target.closest(".evidence-photo-lightbox-close")) {
          overlay.classList.remove("open");
        }
      });
    }
    overlay.querySelector("img").src = photoUrl;
    overlay.classList.add("open");
  }

  function checkupItemControl(item) {
    const inputType = String(item.inputType || "TEXT").toUpperCase();
    const options = Array.isArray(item.options) ? item.options : [];
    const required = item.isRequired ? "required" : "";
    const common = `data-checkup-item="${escapeHtml(item.id)}" ${required}`;
    if (inputType === "DROPDOWN" || inputType === "YES_NO") {
      const selectOptions = options.length ? options : (inputType === "YES_NO" ? ["Yes", "No"] : []);
      const optionSafety = item.optionSafety || {};
      const selectHtml = `<select ${common} ${inputType === "YES_NO" ? 'data-yes-no-select="1"' : ""}><option value="">Select result</option>${selectOptions.map((option) =>
        `<option value="${escapeHtml(option)}">${escapeHtml(option)}</option>`).join("")}</select>`;
      if (inputType !== "YES_NO") return selectHtml;
      return `${selectHtml}
        <div class="checkup-issue-note hidden" data-issue-note-for="${escapeHtml(item.id)}" data-option-safety='${escapeHtml(JSON.stringify(optionSafety))}'>
          <label>Describe the issue<textarea data-checkup-issue-note="${escapeHtml(item.id)}" rows="2" placeholder="What did you observe?"></textarea></label>
        </div>`;
    }
    if (inputType === "NUMBER") return `<input ${common} type="number" step="any">`;
    if (inputType === "DATE") return `<input ${common} type="date">`;
    if (inputType === "PHOTO") {
      return `<input type="hidden" ${common} data-checkup-item-type="PHOTO" value="">
        <div class="checkup-photo-uploader" data-photo-uploader-for="${escapeHtml(item.id)}">
          <label class="checkup-photo-picker">
            <span>Take photo / choose from gallery</span>
            <small>JPG, PNG or WEBP — compressed automatically</small>
            <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment">
          </label>
          <div class="checkup-photo-preview" hidden><img alt="Photo preview"><span></span></div>
          <p class="checkup-photo-error" hidden></p>
        </div>`;
    }
    return `<input ${common} type="text">`;
  }

  // ------------------------------------------------------------------
  // PHOTO capture for checklist items — take a picture with the device
  // camera or pick one from the gallery, compress it client-side, and
  // store it as a small data: URL on the hidden field the submit
  // handler reads. Mirrors the same compression approach the
  // Technician app uses, so both sides behave the same way.
  // ------------------------------------------------------------------
  const CHECKUP_PHOTO_MAX_SOURCE_BYTES = 40 * 1024 * 1024;
  const CHECKUP_PHOTO_TARGET_BYTES = 450 * 1024;

  function checkupPhotoDataUrlBytes(dataUrl) {
    const encoded = String(dataUrl || "").split(",")[1] || "";
    return Math.ceil((encoded.length * 3) / 4);
  }

  function loadCheckupPhoto(file) {
    // V1088: open big phone-camera photos (50–108 MP, 12–30 MB) without reading
    // the whole file into a data URL first — that ran phones out of memory.
    const isHeic = /hei[cf]/i.test(String(file && file.type || "")) || /\.hei[cf]$/i.test(String(file && file.name || ""));
    const fail = () => new Error(isHeic
      ? "This photo is HEIC and cannot be opened here. Set the camera to JPG, or take a screenshot of the photo and upload that."
      : "Could not open this photo. Take the photo again or choose another one from the gallery.");
    const viaImage = () => new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => { setTimeout(() => URL.revokeObjectURL(url), 2000); resolve(image); };
      image.onerror = () => { URL.revokeObjectURL(url); reject(fail()); };
      image.src = url;
    });
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => viaImage());
    }
    return viaImage();
  }


  async function compressCheckupPhoto(file) {
    if (!file || (String(file.type || "") !== "" && !String(file.type || "").startsWith("image/"))) throw new Error("Select a photo (JPG, PNG or WEBP).");
    if (file.size > CHECKUP_PHOTO_MAX_SOURCE_BYTES) throw new Error("Photo is above 40 MB. Select a smaller photo.");

    const image = await loadCheckupPhoto(file);
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser cannot compress the selected photo.");

    const imageWidth = image.naturalWidth || image.width;
    const imageHeight = image.naturalHeight || image.height;
    const longestSide = Math.max(imageWidth, imageHeight);
    let scale = Math.min(1, 1280 / Math.max(1, longestSide));
    let quality = 0.68;
    let compressed = "";

    for (let attempt = 0; attempt < 9; attempt += 1) {
      canvas.width = Math.max(1, Math.round(imageWidth * scale));
      canvas.height = Math.max(1, Math.round(imageHeight * scale));
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      compressed = canvas.toDataURL("image/jpeg", quality);
      if (checkupPhotoDataUrlBytes(compressed) <= CHECKUP_PHOTO_TARGET_BYTES) break;
      if (quality > 0.42) quality -= 0.08;
      else { scale *= 0.78; quality = 0.56; }
    }

    const compressedBytes = checkupPhotoDataUrlBytes(compressed);
    if (!compressed || compressedBytes > 500 * 1024) {
      throw new Error("Photo could not be reduced enough. Crop it or select a smaller photo.");
    }
    return { dataUrl: compressed, originalBytes: file.size, compressedBytes };
  }

  document.getElementById("checkupItems")?.addEventListener("change", async (event) => {
    const yesNoSelect = event.target.closest("[data-yes-no-select]");
    if (yesNoSelect) {
      const itemId = yesNoSelect.dataset.checkupItem;
      const noteBlock = document.querySelector(`[data-issue-note-for="${itemId}"]`);
      if (noteBlock) {
        let optionSafety = {};
        try { optionSafety = JSON.parse(noteBlock.dataset.optionSafety || "{}"); } catch (_) {}
        const selected = yesNoSelect.value.trim().toUpperCase();
        const level = String(
          optionSafety[selected] || optionSafety[yesNoSelect.value.trim()] || "GREEN"
        ).toUpperCase();
        noteBlock.classList.toggle("hidden", !["YELLOW", "RED"].includes(level));
      }
      return;
    }
    const fileInput = event.target.closest('.checkup-photo-uploader input[type="file"]');
    if (!fileInput) return;
    const uploader = fileInput.closest(".checkup-photo-uploader");
    const itemId = uploader.dataset.photoUploaderFor;
    const hiddenField = document.querySelector(`input[type="hidden"][data-checkup-item="${itemId}"]`);
    const preview = uploader.querySelector(".checkup-photo-preview");
    const previewImage = preview.querySelector("img");
    const previewText = preview.querySelector("span");
    const errorBox = uploader.querySelector(".checkup-photo-error");
    const file = fileInput.files?.[0];
    if (!file || !hiddenField) return;

    fileInput.disabled = true;
    errorBox.hidden = true;
    preview.hidden = false;
    previewImage.removeAttribute("src");
    previewText.textContent = "Compressing photo…";
    try {
      const result = await compressCheckupPhoto(file);
      hiddenField.value = result.dataUrl;
      previewImage.src = result.dataUrl;
      previewText.textContent = `Ready · ${(result.originalBytes / 1024 / 1024).toFixed(2)} MB reduced to ${Math.ceil(result.compressedBytes / 1024)} KB`;
    } catch (error) {
      hiddenField.value = "";
      fileInput.value = "";
      preview.hidden = true;
      errorBox.textContent = error.message || "Photo could not be prepared.";
      errorBox.hidden = false;
    } finally {
      fileInput.disabled = false;
    }
  });

  async function openMachineCheckup(machineId, machineType, machineName) {
    document.getElementById("machineListDialog").close();
    document.getElementById("checkupDialogTitle").textContent = `${machineName} — Check Up`;
    document.getElementById("checkupMachineId").value = machineId;
    document.getElementById("checkupForm").reset();
    const checkupFilledBy = document.getElementById("checkupFilledBy");
    if (checkupFilledBy) {
      checkupFilledBy.value = String(currentUser?.name || currentUser?.fullName || "").trim();
      checkupFilledBy.readOnly = true;
    }
    document.getElementById("checkupFormAlert").classList.add("hidden");
    document.getElementById("checkupServiceFields").classList.add("hidden");
    document.getElementById("checkupDisplayPhotoValue").value = "";
    document.getElementById("checkupDisplayPhotoPreview").src = "";
    document.getElementById("checkupDisplayPhotoPreview").classList.add("hidden");
    document.getElementById("checkupItems").innerHTML = '<p class="muted">Loading checklist template…</p>';
    document.getElementById("checkupLastHourMeter").textContent = "(loading last recorded hours…)";
    const todayIso = new Date().toISOString().slice(0, 10);
    const serviceDateInput = document.getElementById("checkupServiceDate");
    serviceDateInput.max = todayIso;
    serviceDateInput.value = todayIso;
    document.getElementById("checkupDialog").showModal();
    api(`/checklist-reports?action=service-status&machineId=${encodeURIComponent(machineId)}`)
      .then((status) => {
        const lastHours = Number(status?.totalHours || 0);
        document.getElementById("checkupLastHourMeter").textContent =
          `(last recorded: ${lastHours.toLocaleString("en-TZ")} hrs — today's reading must be the same or higher)`;
      })
      .catch(() => {
        document.getElementById("checkupLastHourMeter").textContent = "(last recorded hours unavailable)";
      });
    try {
      const templates = await api(`/checklist-templates?machineType=${encodeURIComponent(machineType)}`);
      const active = templates.filter((template) => template.isActive);
      const select = document.getElementById("checkupTemplate");
      select.innerHTML = active.length
        ? active.map((template) => `<option value="${escapeHtml(template.id)}">${escapeHtml(template.name)}</option>`).join("")
        : '<option value="">No checklist template for this machine type</option>';
      select.dataset.templates = JSON.stringify(active);
      renderCheckupItems();
      select.onchange = renderCheckupItems;
    } catch (error) {
      document.getElementById("checkupItems").innerHTML = `<p class="muted">${escapeHtml(error.message)}</p>`;
    }
  }

  function renderCheckupItems() {
    const select = document.getElementById("checkupTemplate");
    let templates = [];
    try { templates = JSON.parse(select.dataset.templates || "[]"); } catch (_) {}
    const template = templates.find((item) => item.id === select.value);
    const container = document.getElementById("checkupItems");
    if (!template) {
      container.innerHTML = '<p class="muted">Select a checklist template.</p>';
      return;
    }
    const items = Array.isArray(template.items) ? template.items : [];
    container.innerHTML = items.length
      ? items.map((item) => `<label class="wide">${escapeHtml(item.label)}${item.isRequired ? " *" : ""}${checkupItemControl(item)}</label>`).join("")
      : '<p class="muted">This template has no checklist items.</p>';
  }


  // V1093: Edit Machine shows the current machine photo with a "Re-upload machine photo"
  // button. The new photo is positioned (16:10) and saved together with Save machine.
  let machinePhotoCurrentSrc = "";
  function showMachinePhoto(src, isNew) {
    const img = document.getElementById("machinePhotoCurrent");
    const empty = document.getElementById("machinePhotoEmpty");
    img.hidden = !src; if (src) img.src = src; else img.removeAttribute("src");
    empty.hidden = !!src;
    document.getElementById("machinePhotoBadge").hidden = !isNew;
    document.getElementById("machinePhotoUndo").classList.toggle("hidden", !isNew);
  }
  function resetMachinePhotoField(machine) {
    const input = document.getElementById("machinePhotoFile");
    input.value = ""; delete input.dataset.positioned;
    machinePhotoCurrentSrc = "";
    document.getElementById("machinePhotoLabel").textContent = "Machine photo";
    document.getElementById("machinePhotoHint").textContent = machine ? "" : "(set it once here)";
    document.getElementById("machinePhotoButton").textContent = machine ? "Re-upload machine photo" : "Upload machine photo";
    document.getElementById("machinePhotoEmpty").textContent = machine ? "Loading photo…" : "No machine photo yet";
    showMachinePhoto("", false);
    if (machine?.id) {
      const wanted = machine.id;
      api(`/machine-card-photo/${encodeURIComponent(wanted)}`)
        .then((data) => {
          if (document.getElementById("machineId").value !== wanted || input.dataset.positioned) return;
          machinePhotoCurrentSrc = data?.photoData || "";
          document.getElementById("machinePhotoEmpty").textContent = "No machine photo yet";
          showMachinePhoto(machinePhotoCurrentSrc, false);
        })
        .catch(() => { document.getElementById("machinePhotoEmpty").textContent = "No machine photo yet"; });
    }
  }
  document.getElementById("machinePhotoButton")?.addEventListener("click", () => document.getElementById("machinePhotoFile").click());
  document.getElementById("machinePhotoUndo")?.addEventListener("click", () => {
    const input = document.getElementById("machinePhotoFile");
    input.value = ""; delete input.dataset.positioned;
    showMachinePhoto(machinePhotoCurrentSrc, false);
  });
  document.getElementById("machinePhotoFile")?.addEventListener("change", async (event) => {
    const input = event.target, file = input.files?.[0];
    if (!file) return;
    if (!window.BELMPhotoPositioner) { showMachinePhoto(URL.createObjectURL(file), true); return; }
    try {
      const dataUrl = await window.BELMPhotoPositioner.open(file);
      input.dataset.positioned = dataUrl;
      showMachinePhoto(dataUrl, true);
    } catch (error) {
      input.value = "";
      if (!input.dataset.positioned) showMachinePhoto(machinePhotoCurrentSrc, false);
      if (!error.cancelled) showAlert(error.message, true);
    }
  });
  document.getElementById("checkupIsServiceDay")?.addEventListener("change", (event) => {
    document.getElementById("checkupServiceFields").classList.toggle("hidden", !event.target.checked);
  });

  document.getElementById("checkupDisplayPhotoFile")?.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressCheckupPhoto(file);
      document.getElementById("checkupDisplayPhotoValue").value = compressed.dataUrl;
      const preview = document.getElementById("checkupDisplayPhotoPreview");
      preview.src = compressed.dataUrl;
      preview.classList.remove("hidden");
    } catch (error) {
      showAlert(error.message, true);
      event.target.value = "";
    }
  });

  document.getElementById("checkupForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = document.getElementById("saveCheckupButton");
    if (button.disabled) return;
    const alertBox = document.getElementById("checkupFormAlert");
    const templateId = document.getElementById("checkupTemplate").value;
    if (!templateId) {
      alertBox.textContent = "Select a checklist template.";
      alertBox.classList.remove("hidden");
      return;
    }
    if (!document.getElementById("checkupDisplayPhotoValue").value) {
      alertBox.textContent = "Take a photo of the machine display (fuel level, codes) before submitting.";
      alertBox.classList.remove("hidden");
      return;
    }
    const answers = Array.from(document.querySelectorAll("[data-checkup-item]")).map((field) => {
      const isPhoto = field.dataset.checkupItemType === "PHOTO";
      const issueNote = document.querySelector(`[data-checkup-issue-note="${field.dataset.checkupItem}"]`);
      const issueNoteVisible = issueNote && !issueNote.closest(".checkup-issue-note")?.classList.contains("hidden");
      return {
        templateItemId: field.dataset.checkupItem,
        value: isPhoto ? "" : field.value,
        photoUrl: isPhoto ? field.value : undefined,
        note: issueNoteVisible ? issueNote.value.trim() || undefined : undefined,
      };
    });
    const isServiceDay = document.getElementById("checkupIsServiceDay").checked;
    button.disabled = true;
    button.dataset.originalText = button.textContent;
    try {
      await api("/checklist-reports?action=submit", {
        method: "POST",
        body: JSON.stringify({
          machineId: document.getElementById("checkupMachineId").value,
          templateId,
          hourMeterReading: Number(document.getElementById("checkupHourMeter").value),
          answers,
          isServiceDay,
          serviceDate: isServiceDay ? document.getElementById("checkupServiceDate").value : undefined,
          serviceType: isServiceDay ? document.getElementById("checkupServiceType").value : undefined,
          displayPhotoUrl: document.getElementById("checkupDisplayPhotoValue").value || undefined,
          filledBy: document.getElementById("checkupFilledBy").value.trim() || undefined,
        }),
      });
      await showButtonSuccess(button);
      document.getElementById("checkupDialog").close();
      showAlert("Check-up saved successfully.");
      await load();
    } catch (error) {
      alertBox.textContent = error.message;
      alertBox.classList.remove("hidden");
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById("reportsList")?.addEventListener("click", (event) => {
    const checklistButton = event.target.closest("[data-view-report]");
    const jobCardButton = event.target.closest("[data-view-job-card-report]");
    const dailyButton = event.target.closest("[data-view-daily-report]");
    if (checklistButton) viewReport(checklistButton.dataset.viewReport);
    if (jobCardButton) viewJobCardReport(jobCardButton.dataset.viewJobCardReport);
    if (dailyButton) viewDailyReport(dailyButton.dataset.viewDailyReport);
  });

  document.getElementById("machineReportFilterMode")?.addEventListener("change", syncMachineReportFilterFields);
  document.getElementById("machineReportApplyFilter")?.addEventListener("click", renderMachineReportCenter);
  document.getElementById("machineReportDownloadButton")?.addEventListener("click", downloadMachineReportPeriod);

  document.getElementById("logoutButton")?.addEventListener("click", () => {
    localStorage.removeItem("belm_admin_token");
    localStorage.removeItem("belm_admin_user");
    window.location.href = "/login";
  });
  document.getElementById("searchInput").addEventListener("input", renderCustomers);
  document.getElementById("clearCustomerFiltersButton")?.addEventListener("click", () => {
    document.getElementById("searchInput").value = "";
    document.getElementById("statusFilter").value = "";
    renderCustomers();
  });
  document.getElementById("refreshCustomersButton")?.addEventListener("click", async () => {
    const button = document.getElementById("refreshCustomersButton");
    button.disabled = true;
    try {
      await load();
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById("machineryAdminCustomerSelect")?.addEventListener("change", (event) => {
    const customer = customers.find((item) => item.id === event.target.value);
    const info = document.getElementById("machineryAdminCurrentInfo");
    const toggle = document.getElementById("machineryAdminToggle");
    if (!customer) {
      info.textContent = "";
      toggle.checked = false;
      return;
    }
    const providerActive = typeof customer.belmServiceProviderActive === "boolean"
      ? customer.belmServiceProviderActive
      : !Boolean(customer.isMachineryAdmin);
    toggle.checked = providerActive;
    info.textContent = providerActive
      ? "BELM SERVICE PROVIDER ON — machine problems and maintenance route to BELM. Customer Technician access is paused automatically; Fuel, Operators, Workshop, Store, Procurement, Accounts and other customer functions remain active."
      : "BELM SERVICE PROVIDER OFF — customer runs maintenance with its own Technicians. BELM remains available only when support/spares are explicitly requested.";
  });

  document.getElementById("machineryAdminSaveButton")?.addEventListener("click", async () => {
    const customerId = document.getElementById("machineryAdminCustomerSelect").value;
    if (!customerId) {
      showAlert("Select a customer first.", true);
      return;
    }
    const serviceProviderEnabled = document.getElementById("machineryAdminToggle").checked;
    const confirmation = await window.belmConfirmEdit({
      title: serviceProviderEnabled ? "Turn ON BELM Service Provider?" : "Turn OFF BELM Service Provider?",
      message: serviceProviderEnabled
        ? "BELM will take over machine-problem and maintenance workflows. Only the customer's Technician role will be paused automatically. Fuel, Operators, Workshop, Store, Procurement, Accounts and other portal roles remain active."
        : "The customer will resume maintenance with its own Technicians. BELM support and spare requests remain available when explicitly requested.",
    });
    if (!confirmation) return;
    try {
      await api(`/customers/${customerId}/machinery-admin`, {
        method: "PUT",
        body: JSON.stringify({ serviceProviderEnabled, ...confirmation }),
      });
      showAlert(serviceProviderEnabled ? "BELM Service Provider mode is ON." : "BELM Service Provider mode is OFF; customer Technician access is restored.", false);
      await load();
    } catch (error) {
      showAlert(error.message, true);
    }
  });

  document.getElementById("sendCustomerMessageForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const customerId = document.getElementById("sendCustomerMessageCustomerId").value;
    const button = document.getElementById("sendCustomerMessageButton");
    button.disabled = true;
    try {
      const emailRequested = document.getElementById("sendCustomerMessageEmailGroup").checked;
      const result = await api(`/customers/${encodeURIComponent(customerId)}/message`, {
        method: "POST",
        body: JSON.stringify({
          machineId: document.getElementById("sendCustomerMessageMachine").value,
          subject: document.getElementById("sendCustomerMessageSubject").value.trim(),
          message: document.getElementById("sendCustomerMessageBody").value.trim(),
          sendEmail: emailRequested,
        }),
      });
      document.getElementById("sendCustomerMessageDialog").close();
      showAlert(result.message || "Message saved for customer.", emailRequested && !result.emailDelivered);
      await loadCustomerFeeds(customers.filter((item) => item.id === customerId), true);
    } catch (error) {
      showAlert(error.message || "Could not send customer message.", true);
    } finally {
      button.disabled = false;
    }
  });

  document.getElementById("servicePartsInterval").addEventListener("change", () => renderServicePartsEditor());
  document.getElementById("servicePartsUseTemplateButton").addEventListener("click", () => renderServicePartsEditor(true));
  document.getElementById("servicePartsAddButton").addEventListener("click", () => {
    const rows = document.getElementById("servicePartsRows");
    if (rows.querySelector(".empty")) rows.innerHTML = "";
    rows.insertAdjacentHTML("beforeend", servicePartRow({ quantity: 1, unit: "PC" }));
  });
  document.getElementById("servicePartsRows").addEventListener("click", (event) => {
    const remove = event.target.closest("[data-remove-service-part]");
    if (remove) remove.closest("[data-service-part-row]")?.remove();
  });
  document.getElementById("servicePartsSaveButton").addEventListener("click", saveServiceParts);

  document.getElementById("statusFilter").addEventListener("change", renderCustomers);
  document.getElementById("customerForm").addEventListener("submit", saveCustomer);
  document.getElementById("machineForm").addEventListener("submit", saveMachine);
  document.querySelectorAll("[data-close]").forEach((button) =>
    button.addEventListener("click", () => document.getElementById(button.dataset.close).close()));
  document.getElementById("reportViewPrintButton")?.addEventListener("click", () => window.print());
  document.getElementById("copyCredentialsButton").addEventListener("click", () => {
    const text = `Email: ${document.getElementById("credentialEmail").value}\nTemporary password: ${document.getElementById("credentialPassword").value}\nRecovery code: ${document.getElementById("credentialRecovery").value}\nPortal link: ${document.getElementById("credentialLink").value}`;
    copyText(text, "Customer login information copied.");
  });
  document.getElementById("copyCredentialLinkButton")?.addEventListener("click", () => {
    copyText(document.getElementById("credentialLink").value, "Customer portal link copied.");
  });
  document.getElementById("copyCredentialPasswordButton")?.addEventListener("click", () => {
    copyText(document.getElementById("credentialPassword").value, "Temporary password copied.");
  });

  function managedCustomerFromDialog() {
    const id = document.getElementById("manageCustomerDialog").dataset.customerId || "";
    return customers.find((customer) => customer.id === id) || null;
  }

  document.getElementById("manageEditCustomerButton").addEventListener("click", () => {
    const customer = managedCustomerFromDialog();
    if (!customer) return;
    document.getElementById("manageCustomerDialog").close();
    confirmThenOpen("Edit customer?", `Confirm you want to edit ${customer.name}.`, () => openCustomer(customer), { allowPassword: true });
  });

  document.getElementById("manageResetCustomerButton").addEventListener("click", async () => {
    const customer = managedCustomerFromDialog();
    if (!customer) return;
    document.getElementById("manageCustomerDialog").close();
    await resetCustomerLogin(customer.id);
  });

  document.getElementById("manageUsersCustomerButton").addEventListener("click", () => {
    const customer = managedCustomerFromDialog();
    if (!customer) return;
    document.getElementById("manageCustomerDialog").close();
    openCustomerUsersControl(customer);
  });

  document.getElementById("customerUsersControlSaveButton").addEventListener("click", async () => {
    const dialog = document.getElementById("customerUsersControlDialog");
    const customerId = dialog.dataset.customerId || "";
    const customer = customers.find((item) => item.id === customerId);
    if (!customer) {
      showAlert("Customer record was not found. Refresh customers and try again.", true);
      return;
    }
    const input = document.getElementById("customerUsersControlInput");
    const requestedLimit = Number(input.value);
    if (!Number.isInteger(requestedLimit) || requestedLimit < 0) {
      showAlert("Enter a valid whole-number user limit.", true);
      return;
    }
    const used = Number.isFinite(Number(customer.portalUserCount)) ? Number(customer.portalUserCount) : (Array.isArray(customer.users) ? customer.users.length : 0);
    if (requestedLimit < used) {
      showAlert(`This customer already has ${used} portal user(s). The limit cannot be lower than users currently in use.`, true);
      return;
    }
    const confirmation = await window.belmConfirmEdit({
      title: "Save user limit?",
      message: `Set ${customer.name} to a maximum of ${requestedLimit} portal user(s)?`,
    });
    if (!confirmation) return;
    const saveButton = document.getElementById("customerUsersControlSaveButton");
    saveButton.disabled = true;
    try {
      await api(`/customers/${customerId}/user-limit`, {
        method: "PUT",
        body: JSON.stringify({ userLimit: requestedLimit, ...confirmation }),
      });
      dialog.close();
      showAlert(`Users Control updated. ${customer.name} can now have up to ${requestedLimit} portal user(s).`, false);
      await load();
    } catch (error) {
      showAlert(error.message, true);
    } finally {
      saveButton.disabled = false;
    }
  });

  document.getElementById("manageDeleteCustomerButton").addEventListener("click", async () => {
    const customer = managedCustomerFromDialog();
    if (!customer) return;
    document.getElementById("manageCustomerDialog").close();
    await removeCustomer(customer.id);
  });

  document.getElementById("manageForgetCustomerButton").addEventListener("click", async () => {
    const customer = managedCustomerFromDialog();
    if (!customer || !isSuperAdmin) return;
    document.getElementById("manageCustomerDialog").close();
    await forgetCustomer(customer.id);
  });
  // V706: the separate Customer Workshop Portal commercial switch was removed from BELM Customer Overview.
  // Customer workshop capability remains a customer-side concern and is not exposed as a BELM portal selector.

  // V283 - compact per-customer BELM <-> Customer maintenance switch.
  // Checked means BELM Service Provider is ON; unchecked hands maintenance
  // back to the customer's own Technician team. The existing API and edit
  // confirmation are reused so permissions/audit behavior remain unchanged.
  document.getElementById("customerGrid").addEventListener("change", async (event) => {
    const toggle = event.target.closest("[data-card-provider-toggle]");
    if (!toggle) return;

    const customerId = toggle.dataset.cardProviderToggle;
    const customer = customers.find((item) => item.id === customerId);
    if (!customer) {
      toggle.checked = !toggle.checked;
      showAlert("Customer record was not found. Refresh customers and try again.", true);
      return;
    }

    const serviceProviderEnabled = toggle.checked;
    toggle.disabled = true;
    try {
      const confirmation = await window.belmConfirmEdit({
        title: serviceProviderEnabled ? "Turn ON BELM Service Provider?" : "Turn OFF BELM Service Provider?",
        message: serviceProviderEnabled
          ? "BELM will take over machine-problem and maintenance workflows. Only the customer's Technician role will be paused automatically; the customer's other portal roles remain active."
          : "Maintenance control will return to the customer's own Technicians. BELM support and spare requests remain available when explicitly requested.",
      });
      if (!confirmation) {
        toggle.checked = !serviceProviderEnabled;
        return;
      }

      const result = await api(`/customers/${customerId}/machinery-admin`, {
        method: "PUT",
        body: JSON.stringify({ serviceProviderEnabled, ...confirmation }),
      });
      customer.belmServiceProviderActive = Boolean(result?.belmServiceProviderActive ?? serviceProviderEnabled);
      customer.isMachineryAdmin = Boolean(result?.isMachineryAdmin ?? !serviceProviderEnabled);
      showAlert(
        serviceProviderEnabled
          ? `${customer.name}: BELM Service Provider is ON.`
          : `${customer.name}: BELM Service Provider is OFF; Customer maintenance team is active.`,
        false,
      );
      await load();
    } catch (error) {
      toggle.checked = !serviceProviderEnabled;
      showAlert(error.message || "Could not change maintenance control.", true);
    } finally {
      toggle.disabled = false;
    }
  });

  // V405 - non-payment portal access now lives directly on each customer card.
  // Checked means the customer's portal login is ON; unchecked blocks the
  // customer and all of that customer's portal users using the existing
  // audited portal-access endpoint.
  document.getElementById("customerGrid").addEventListener("change", async (event) => {
    const toggle = event.target.closest("[data-card-portal-toggle]");
    if (!toggle) return;

    const customerId = toggle.dataset.cardPortalToggle;
    const customer = customers.find((item) => item.id === customerId);
    if (!customer) {
      toggle.checked = !toggle.checked;
      showAlert("Customer record was not found. Refresh customers and try again.", true);
      return;
    }

    const enabled = toggle.checked;
    toggle.disabled = true;
    try {
      const confirmation = await window.belmConfirmEdit({
        title: enabled ? "Restore portal service?" : "Stop portal service for non-payment?",
        message: enabled
          ? `Restore portal login for ${customer.name} and all of this customer's active portal users?`
          : `Stop portal login for ${customer.name} and all of this customer's portal users until this switch is turned back ON?`,
      });
      if (!confirmation) {
        toggle.checked = !enabled;
        return;
      }

      const result = await api(`/customers/${customerId}/portal-access`, {
        method: "PUT",
        body: JSON.stringify({ enabled, ...confirmation }),
      });
      customer.isActive = Boolean(result?.isActive ?? enabled) ? 1 : 0;
      showAlert(
        enabled
          ? `${customer.name}: portal service restored.`
          : `${customer.name}: portal service stopped for non-payment.`,
        false,
      );
      await load();
    } catch (error) {
      toggle.checked = !enabled;
      showAlert(error.message || "Could not change portal service.", true);
    } finally {
      toggle.disabled = false;
    }
  });

  document.getElementById("customerGrid").addEventListener("click", async (event) => {
    const copyCustomerCode = event.target.closest("[data-copy-customer-code]");
    if (copyCustomerCode) {
      const code = copyCustomerCode.dataset.copyCustomerCode || "";
      if (!code) return;
      try {
        await navigator.clipboard.writeText(code);
        showAlert(`Customer Code ${code} copied. Give it only to the Technician assigned to this customer/site.`, false);
      } catch (_) {
        window.prompt("Copy Customer Code", code);
      }
      return;
    }
    if (event.target.closest("[data-clear-customer-filters]")) {
      document.getElementById("searchInput").value = "";
      document.getElementById("statusFilter").value = "";
      renderCustomers();
      return;
    }
    if (event.target.closest("[data-retry-customers]")) {
      await load();
      return;
    }
    const viewCommunication = event.target.closest("[data-view-communication]");
    if (viewCommunication) {
      const customerId = viewCommunication.dataset.customerId;
      const communicationId = viewCommunication.dataset.viewCommunication;
      const customerName = viewCommunication.dataset.customerName || "Customer";
      viewCommunication.disabled = true;
      try {
        await markCustomerCommunicationRead(customerId, communicationId);
        const row = viewCommunication.closest(".customer-feed-row");
        if (row) {
          row.style.transition = "opacity .2s, transform .2s";
          row.style.opacity = "0";
          row.style.transform = "translateY(-4px)";
          setTimeout(() => row.remove(), 220);
        }
        await openCustomerMessages(customerId, customerName);
      } catch (error) {
        viewCommunication.disabled = false;
        showAlert(error.message || "Could not mark this communication as viewed.", true);
      }
      return;
    }
    const resolveMessage = event.target.closest("[data-resolve-message]");
    if (resolveMessage) {
      const row = resolveMessage.closest("[data-message-id]");
      resolveMessage.disabled = true;
      try {
        await resolveCustomerMessage(row.dataset.messageType, row.dataset.messageId);
        if (row.dataset.communicationId) {
          const feed = row.closest("[data-customer-id]");
          if (feed?.dataset.customerId) await markCustomerCommunicationRead(feed.dataset.customerId, row.dataset.communicationId);
        }
        row.style.transition = "opacity .2s";
        row.style.opacity = "0";
        setTimeout(() => row.remove(), 200);
      } catch (error) {
        resolveMessage.disabled = false;
        showAlert(error.message || "Could not resolve this message.", true);
      }
      return;
    }
    const viewMachines = event.target.closest("[data-view-machines]");
    const viewMessages = event.target.closest("[data-view-messages]");
    const manageCustomer = event.target.closest("[data-manage-customer]");
    const editCustomer = event.target.closest("[data-edit-customer]");
    const resetCustomer = event.target.closest("[data-reset-customer]");
    const deleteCustomer = event.target.closest("[data-delete-customer]");
    const forgetCustomerButton = event.target.closest("[data-forget-customer]");
    const quickDeleteMachine = event.target.closest("[data-quick-delete-machine]");
    if (viewMachines) openMachineList(customers.find((customer) => customer.id === viewMachines.dataset.viewMachines));
    if (viewMessages) openCustomerMessages(viewMessages.dataset.viewMessages, viewMessages.dataset.customerName);
    if (manageCustomer) openManageCustomer(customers.find((customer) => customer.id === manageCustomer.dataset.manageCustomer));
    if (editCustomer) {
      const customer = customers.find((item) => item.id === editCustomer.dataset.editCustomer);
      confirmThenOpen("Edit customer?", `Confirm you want to edit ${customer?.name || "this customer"}.`, () => openCustomer(customer), { allowPassword: true });
    }
    if (resetCustomer) resetCustomerLogin(resetCustomer.dataset.resetCustomer);
    if (deleteCustomer) removeCustomer(deleteCustomer.dataset.deleteCustomer);
    if (forgetCustomerButton) forgetCustomer(forgetCustomerButton.dataset.forgetCustomer);
    // V281 - "Edit Machine" shortcut removed entirely (V270/277/278) -
    // editing a machine is already one click away inside View Machines,
    // so keeping a second copy of that button here just made the card
    // taller for no benefit. "Delete Machine" stays as a shortcut since
    // it wasn't asked to be removed.
    if (quickDeleteMachine) {
      const customer = customers.find((item) => item.id === quickDeleteMachine.dataset.quickDeleteMachine);
      const machines = customer?.machines || [];
      if (!machines.length) {
        showAlert("This customer has no machines yet.", true);
      } else if (machines.length === 1) {
        removeMachine(machines[0].id);
      } else {
        openMachineList(customer);
      }
    }
  });

  document.getElementById("machineListAddButton")?.addEventListener("click", (event) => {
    openMachine(customers.find((customer) => customer.id === event.currentTarget.dataset.addMachine));
  });

  function handleMachineAction(event) {
    if (event.target.closest("[data-retry-customers]")) { load(); return; }
    const addMachine = event.target.closest("[data-add-machine]");
    const editMachine = event.target.closest("[data-edit-machine]");
    const deleteMachine = event.target.closest("[data-delete-machine]");
    const forgetMachineButton = event.target.closest("[data-forget-machine]");
    const viewReports = event.target.closest("[data-view-reports]");
    const doCheckup = event.target.closest("[data-checkup]");
    const viewExpenseReceipts = event.target.closest("[data-view-expense-receipts]");
    const serviceParts = event.target.closest("[data-service-parts]");
    if (viewReports) openMachineReports(viewReports.dataset.viewReports, viewReports.dataset.machineName, viewReports.dataset.startReportTab);
    if (doCheckup) openMachineCheckup(doCheckup.dataset.checkup, doCheckup.dataset.machineType, doCheckup.dataset.machineName);
    if (viewExpenseReceipts) openExpenseReceipts(viewExpenseReceipts.dataset.viewExpenseReceipts, viewExpenseReceipts.dataset.machineName);
    if (serviceParts) openServiceParts(serviceParts.dataset.serviceParts, serviceParts.dataset.machineName);
    if (addMachine) openMachine(customers.find((customer) => customer.id === addMachine.dataset.addMachine));
    if (editMachine) {
      const customer = customers.find((item) => item.id === editMachine.dataset.customer);
      const machine = customer?.machines?.find((item) => item.id === editMachine.dataset.editMachine);
      confirmThenOpen("Edit machine?", `Confirm you want to edit ${machine?.model || "this machine"}.`, () => openMachine(customer, machine));
    }
    if (deleteMachine) removeMachine(deleteMachine.dataset.deleteMachine);
    if (forgetMachineButton) forgetMachine(forgetMachineButton.dataset.forgetMachine);
  }

  async function saveMachineActivity(event) {
    const select = event.target.closest("[data-operational-status]");
    if (!select) return;
    const machineId = select.dataset.operationalStatus;
    const label = select.closest(".operational-status-picker");
    const previousClass = label.className;
    const machine = customers.flatMap(customer => customer.machines || []).find(entry => entry.id === machineId);
    const previousStatus = maintenancePage ? activityStatus(machine || {}) : machine?.operationalStatus || "NORMAL";
    const nextStatus = select.value;
    select.disabled = true;
    try {
      await api(`/customers/machines/${machineId}/status`, {
        method: "PUT",
        body: JSON.stringify({ operationalStatus: select.value }),
      });
      if (machine) machine.operationalStatus = nextStatus;
      label.className = `operational-status-picker op-${nextStatus}`;
      const badge = maintenancePanel.querySelector("[data-maintenance-activity]");
      if (badge) badge.textContent = activityOptions[nextStatus];
      showAlert("Machine activity status updated — customer will see this on their portal.");
    } catch (error) {
      label.className = previousClass;
      select.value = previousStatus;
      showAlert(error.message, true);
    } finally {
      select.disabled = false;
    }
  }

  for (const section of [document.getElementById("machineListBody"), maintenancePanel]) {
    section.addEventListener("click", handleMachineAction);
    section.addEventListener("change", saveMachineActivity);
  }
  if (maintenancePage || machineReportPage) {
    document.title = "Machine Maintenance — BELM Portal";
    document.querySelectorAll(".shell > .hero, .shell > .metrics, #machineTypeSyncPanel, .customer-toolbar, #customerGrid")
      .forEach(section => { section.hidden = true; });
    maintenancePanel.hidden = !maintenancePage;
  }

  // V269 - Machine Type <-> Checklist Template sync check.
  async function loadMachineTypeSync() {
    const body = document.getElementById("machineTypeSyncBody");
    const refreshBtn = document.getElementById("machineTypeSyncRefresh");
    const statusLabelEl = document.getElementById("machineTypeSyncToggleStatus");
    if (!body) return;
    refreshBtn.disabled = true;
    body.innerHTML = '<p class="empty">Checking…</p>';
    if (statusLabelEl) statusLabelEl.textContent = "Checking…";
    try {
      const data = await api("/customers?action=machine-type-sync");
      const mismatches = data.mismatches || [];
      if (!mismatches.length) {
        body.innerHTML = `<p class="empty">✓ All ${data.matchedMachineCount} machine(s) match an active Checklist Template exactly. Nothing to sync.</p>`;
        if (statusLabelEl) statusLabelEl.textContent = "✓ All synced";
        return;
      }
      const mismatchedMachineCount = mismatches.reduce((sum, row) => sum + row.machineCount, 0);
      if (statusLabelEl) statusLabelEl.textContent = `⚠ ${mismatchedMachineCount} machine(s) need attention`;
      body.innerHTML = mismatches.map((row) => `
        <div class="machine-type-sync-row">
          <div>
            <strong>${escapeHtml(row.machineType)}</strong>
            <span>${row.machineCount} machine${row.machineCount === 1 ? "" : "s"} — no exact Checklist Template match</span>
          </div>
          ${row.suggestedTemplate
            ? `<button type="button" class="primary" data-sync-from="${escapeHtml(row.machineType)}" data-sync-to="${escapeHtml(row.suggestedTemplate)}">
                 Fix → "${escapeHtml(row.suggestedTemplate)}" (${row.similarity}% match)
               </button>`
            : row.hasAnyTemplate
              ? `<span class="machine-type-sync-none">No close template match found — add a Checklist Template for this type, or fix the spelling by hand in each machine.</span>`
              : `<span class="machine-type-sync-none">No Checklist Templates exist yet.</span>`}
        </div>`).join("");
    } catch (error) {
      body.innerHTML = `<p class="empty">${escapeHtml(error.message)}</p>`;
      if (statusLabelEl) statusLabelEl.textContent = "Check failed";
    } finally {
      refreshBtn.disabled = false;
    }
  }
  document.getElementById("machineTypeSyncRefresh")?.addEventListener("click", loadMachineTypeSync);
  document.getElementById("machineTypeSyncBody")?.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-sync-from]");
    if (!button) return;
    const from = button.dataset.syncFrom;
    const to = button.dataset.syncTo;
    if (!confirm(`Update every machine currently typed "${from}" to "${to}"? This cannot be undone automatically.`)) return;
    button.disabled = true;
    button.textContent = "Applying…";
    try {
      const result = await api("/customers?action=machine-type-sync", { method: "POST", body: JSON.stringify({ from, to }) });
      showAlert(result.message);
      machineTypesCache = null;
      await loadMachineTypeSync();
      await load();
    } catch (error) {
      showAlert(error.message, true);
      button.disabled = false;
      button.textContent = "Retry";
    }
  });
  // V275 - the panel starts collapsed (just a one-line toggle showing a
  // quick status), since this is an occasional maintenance check, not
  // something that needs a large block of screen space on every visit.
  // A background check still runs once so the toggle line shows a real
  // status ("✓ All synced" / "⚠ N machine(s) need attention") without
  // anyone having to open it first.
  document.getElementById("machineTypeSyncToggle")?.addEventListener("click", () => {
    document.getElementById("machineTypeSyncPanel")?.classList.toggle("collapsed");
  });
  loadMachineTypeSync();

  load();
})();
