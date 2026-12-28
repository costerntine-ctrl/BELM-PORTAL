(function () {
  "use strict";

  const path = location.pathname;
  const params = new URLSearchParams(location.search);
  const preview = params.get("preview") === "1" || /^(localhost|127\.0\.0\.1)$/i.test(location.hostname);
  const match = path.match(/\/concept-dashboards\/(\d{2}-[^/]+)\//);
  const dashboard = match ? match[1] : "";

  const tokenKeys = ["belm_admin_token", "belm_tech_token", "belm_operator_token", "belm_customer_token"];
  const activeToken = tokenKeys.map(key => localStorage.getItem(key)).find(Boolean) || "";

  function parseJSON(key) {
    try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (_) { return null; }
  }
  function currentUser() {
    return parseJSON("belm_admin_user") || parseJSON("belm_tech_user") || parseJSON("belm_operator_user") || parseJSON("belm_customer_user") || null;
  }
  function parseTokenPayload(token) {
    if (!token) return null;
    try {
      let raw = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      raw += "=".repeat((4 - raw.length % 4) % 4);
      return JSON.parse(decodeURIComponent(Array.from(atob(raw)).map(c => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")).join("")));
    } catch (_) { return null; }
  }
  const technicianPayload = parseTokenPayload(localStorage.getItem("belm_tech_token"));
  const customerPayload = parseTokenPayload(localStorage.getItem("belm_customer_token"));
  const customerTokenRole = String(customerPayload && (customerPayload.roleName || customerPayload.customerRole || customerPayload.role) || "").toLowerCase();
  const customerScopedTechnician = dashboard === "02-technician" && Boolean(
    (technicianPayload && technicianPayload.isCustomerManaged) || customerTokenRole.includes("technician")
  );
  function hasSession() { return Boolean(activeToken); }
  function normalizeText(el) { return String(el && el.textContent || "").replace(/\s+/g, " ").trim().toUpperCase(); }
  function go(target) { if (target) location.href = target; }
  function esc(value) { return String(value == null ? "" : value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c])); }
  function fmtDate(value) {
    if (!value) return "—";
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString("en-GB", { day:"2-digit", month:"short", year:"numeric", hour:"2-digit", minute:"2-digit" });
  }

  if (!preview && !hasSession()) {
    location.replace("/login");
    return;
  }

  const user = currentUser();
  if (user) {
    const name = String(user.name || user.fullName || "").trim();
    const role = String(user.role || user.roleName || user.customerRole || "").trim();
    if (name) document.querySelectorAll(".belm-user__name").forEach(el => { el.textContent = name; });
    if (role) document.querySelectorAll(".belm-user__role").forEach(el => {
      if (/super\s*admin/i.test(role) && dashboard === "01-admin-home") el.textContent = "MAIN DASHBOARD";
      else if (/system\s*coordinator/i.test(role)) el.textContent = "SYSTEM SETTINGS";
      else el.textContent = role.replace(/Engineer|Workshop Manager/ig, "HOD - WORKSHOP");
    });
  }

  async function api(pathname, token) {
    const t = token || activeToken;
    const response = await fetch(pathname.startsWith("/api/") ? pathname : "/api" + pathname, {
      cache: "no-store",
      headers: { Authorization: "Bearer " + t }
    });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) {}
    if (!response.ok) throw new Error(data && data.error || "Request failed (" + response.status + ")");
    return data;
  }

  function roleDashboardFor(account) {
    const role = String(
      account && (account.role || account.roleName || account.customerRole) ||
      localStorage.getItem("belm_active_account_type") || ""
    ).trim().toLowerCase().replace(/[_-]+/g, " ");
    if (localStorage.getItem("belm_customer_token")) {
      if (role.includes("workshop manager") || role.includes("workshop supervisor")) return "/customer-workshop/?actor=customer";
      if (role.includes("technician")) return "/customer-workshop/?actor=customer";
      if (role.includes("procurement")) return "/customer-procurement-dashboard/";
      if (role.includes("store keeper") || role.includes("storekeeper")) return "/customer-store-dashboard/";
      if (role.includes("operator")) return "/customer-operator-dashboard/";
      if (role.includes("finance") || role.includes("accounts") || role.includes("accountant")) return "/customer-finance/";
      return "/customer-admin-dashboard/";
    }
    if (role.includes("workshop manager") || role === "engineer" || role.includes("technical dep")) return "/concept-dashboards/11-workshop-manager/";
    if (role.includes("technician")) return "/concept-dashboards/02-technician/";
    if (role.includes("procurement")) return "/concept-dashboards/03-procurement/";
    if (role.includes("registration") || role.includes("sales")) return "/concept-dashboards/04-customer-registration/";
    if (role.includes("store keeper") || role.includes("storekeeper")) return "/concept-dashboards/06-storekeeper/";
    if (role.includes("operator")) return "/concept-dashboards/07-operator/";
    if (role.includes("finance") || role.includes("accounts") || role.includes("accountant")) return "/concept-dashboards/09-finance-accounts/";
    if (role.includes("system coordinator") || role === "coordinator") return "/settings-manager/";
    if (role.includes("bank controller")) return "/bank-controller/";
    if (role.includes("super admin") || role === "admin" || role.includes("belm admin")) return "/concept-dashboards/01-admin-home/";
    if (localStorage.getItem("belm_customer_token")) return "/portal-v2/#role";
    return "/concept-dashboards/01-admin-home/";
  }

  function makeCardNavigable(card, target) {
    if (!card || !target || card.dataset.belmRouteBound === "1") return;
    card.dataset.belmRouteBound = "1";
    card.setAttribute("role", "link");
    card.setAttribute("tabindex", "0");
    card.style.cursor = "pointer";
    card.addEventListener("click", event => {
      if (event.target.closest("a,button,input,select,textarea")) return;
      go(target);
    });
    card.addEventListener("keydown", event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      go(target);
    });
  }

  const fileRouteMaps = {
    "02-technician": {
      "my-job-cards.php":"/technician-job-cards/",
      "customer-machines.php":"/technician-tasks/",
      "diagnosis-repair.php":"/technician-job-cards/",
      "spare-requests.php":"/spare-parts-manager/?view=requests&source=technician",
      "testing-completion.php":"/technician-job-cards/?view=testing",
      "daily-checklists.php":"/tech-report/",
      "communication.php":"/technician-tasks/",
      "my-reports.php":"/tech-checked-report/",
      "my-profile.php":"/settings-manager/?module=profile"
    },
    "03-procurement": {
      "spare-purchase-requests.php":"/belm-procurement/?view=requests&module=procurement",
      "purchase-records.php":"/belm-procurement/?view=records&module=procurement",
      "pending-proforma.php":"/belm-procurement/?view=proforma&module=procurement",
      "purchase-orders.php":"/belm-procurement/?view=orders&module=procurement",
      "suppliers.php":"/suppliers-manager/",
      "delivery-tracking.php":"/belm-procurement/?view=delivery&module=procurement",
      "purchase-reports.php":"/belm-procurement/?view=reports&module=procurement",
      "department-analysis.php":"/belm-procurement/?view=analysis&module=procurement",
      "my-profile.php":"/settings-manager/?module=profile"
    },
    "05-inspection-repair": {
      "dashboard.php":"/concept-dashboards/11-workshop-manager/",
      "inspection-checklists.php":"/reports-manager/?view=checklists&module=workshop",
      "diagnosis.php":"/concept-dashboards/11-workshop-manager/job-cards.html",
      "repair-jobs.php":"/concept-dashboards/11-workshop-manager/job-cards.html",
      "waiting-for-spares.php":"/spare-parts-manager/?view=requests&module=workshop",
      "testing-completion.php":"/concept-dashboards/11-workshop-manager/job-cards.html",
      "service-reports.php":"/workshop-analysis/?actor=admin&module=workshop",
      "machine-history.php":"/customers-manager/?view=all-machines&module=customer-overview",
      "communication.php":"/customers-manager/?module=customer-overview",
      "department-analysis.php":"/workshop-analysis/?actor=admin&module=workshop",
      "my-profile.php":"/settings-manager/?module=profile"
    },
    "06-storekeeper": {
      "spare-parts-inventory.php":"/spare-parts-manager/?module=inventory",
      "stock-in.php":"/spare-parts-manager/?view=stock-in&module=inventory",
      "stock-out-issues.php":"/spare-parts-manager/?view=stock-out&module=inventory",
      "spare-requests.php":"/spare-parts-manager/?view=requests&module=inventory",
      "low-stock-shortages.php":"/spare-parts-manager/?view=low-stock&module=inventory",
      "tools-register.php":"/belm-workshop/tool-issues/",
      "stock-audit.php":"/spare-parts-manager/?view=audit&module=inventory",
      "inventory-reports.php":"/reports-manager/?view=inventory&module=inventory",
      "department-analysis.php":"/reports-manager/?view=inventory&module=inventory",
      "my-profile.php":"/settings-manager/?module=profile"
    },
    "07-operator": {
      "my-machine.php":"/operator/",
      "daily-checklist.php":"/operator-check/",
      "operation-log.php":"/operator/#operation-log",
      "fuel-consumption.php":"/customer-fuel-usage/",
      "machine-alerts.php":"/operator/#alerts",
      "service-status.php":"/operator/#service",
      "report-issue.php":"/operator/#report",
      "operator-reports.php":"/operator/#reports",
      "my-profile.php":"/operator/#profile"
    }
  };

  if (customerScopedTechnician) {
    fileRouteMaps["02-technician"]["spare-requests.php"] = "/technician-job-cards/";
  }

  const routeMap = fileRouteMaps[dashboard] || {};
  document.querySelectorAll("a[href]").forEach(a => {
    const raw = a.getAttribute("href") || "";
    const base = raw.split("?")[0].split("#")[0];
    if (routeMap[base]) a.href = routeMap[base];
  });

  const actionRoutes = {
    "01-admin-home": {
      "VIEW ALL|WORKSHOP ACTIVITY": "/workshop-analysis/?actor=admin&module=workshop",
      "VIEW ALL|MACHINE & STOCK ALERTS": "/reports-manager/?module=reports",
      "VIEW ALL|ALERTS & ACTIONS": "/reports-manager/?module=reports",
      "VIEW ALL|RECENT ACTIVITY": "/reports-manager/?view=activity&module=reports"
    },
    "02-technician": {
      "OPEN JOB": "/technician-job-cards/",
      "UPDATE DIAGNOSIS": "/technician-job-cards/",
      "REQUEST SPARE": "/spare-parts-manager/?view=requests&source=technician",
      "START TESTING": "/technician-job-cards/?view=testing"
    },
    "03-procurement": {
      "REQUEST QUOTATION": "/belm-procurement/?view=requests&module=procurement",
      "COMPARE PROFORMA": "/belm-procurement/?view=proforma&module=procurement",
      "CREATE PO": "/belm-procurement/?view=orders&module=procurement",
      "REVIEW": "/belm-procurement/?view=proforma&module=procurement",
      "SUBMIT FOR APPROVAL": "/belm-procurement/?view=proforma&module=procurement",
      "VIEW DETAILS": "/belm-procurement/?view=delivery&module=procurement"
    },
    "05-inspection-repair": {
      "NEW INSPECTION": "/concept-dashboards/11-workshop-manager/job-cards.html",
      "REVIEW DIAGNOSIS": "/concept-dashboards/11-workshop-manager/job-cards.html",
      "CHECK SPARE": "/spare-parts-manager/?view=requests&module=workshop",
      "START TESTING": "/concept-dashboards/11-workshop-manager/job-cards.html",
      "VIEW ALL": "/concept-dashboards/11-workshop-manager/job-cards.html",
      "OPEN CHECKLIST": "/reports-manager/?view=checklists&module=workshop",
      "ADD FINDINGS": "/concept-dashboards/11-workshop-manager/job-cards.html",
      "ASSIGN TECHNICIAN": "/concept-dashboards/11-workshop-manager/technicians.html",
      "GENERATE REPORT": "/workshop-analysis/?actor=admin&module=workshop"
    },
    "06-storekeeper": {
      "VIEW": "/spare-parts-manager/?module=inventory",
      "REQUEST PROCUREMENT": "/concept-dashboards/03-procurement/",
      "ADJUST": "/spare-parts-manager/?view=audit&module=inventory",
      "REVIEW": "/spare-parts-manager/?view=requests&module=inventory",
      "ISSUE PART": "/spare-parts-manager/?view=stock-out&module=inventory",
      "SCAN ITEM": "/spare-parts-manager/?module=inventory",
      "PRINT ISSUE NOTE": "#belm-print",
      "START AUDIT": "/spare-parts-manager/?view=audit&module=inventory",
      "EXPORT CSV": "#belm-table-csv"
    },
    "07-operator": { "ADD COMMENT": "/operator/#report" },
    "08-daily-checklist": { "DOWNLOAD PDF": "#belm-print", "EXPORT CSV": "#belm-checklist-csv" }
  };

  if (customerScopedTechnician) {
    actionRoutes["02-technician"]["REQUEST SPARE"] = "/technician-job-cards/";
  }

  function contextTitle(el) {
    const panel = el.closest(".belm-panel, .panel, section");
    if (!panel) return "";
    const title = panel.querySelector(".belm-panel__title, .panel-title, h2, h3");
    return title ? normalizeText(title) : "";
  }

  function exportFirstTableCsv(prefix) {
    const table = document.querySelector("table");
    if (!table) { alert("No table data is available to export."); return; }
    const rows = Array.from(table.querySelectorAll("tr")).map(tr =>
      Array.from(tr.querySelectorAll("th,td")).map(td =>
        '"' + String(td.innerText || td.textContent || "").replace(/\s+/g, " ").trim().replace(/"/g, '""') + '"'
      ).join(",")
    );
    const blob = new Blob([rows.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = (prefix || "BELM-export") + "-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  document.addEventListener("click", event => {
    const a = event.target.closest('a[href="#"]');
    if (!a) return;
    const label = normalizeText(a);
    const map = actionRoutes[dashboard] || {};
    let target = map[label];
    if (!target && label === "VIEW ALL") target = map[label + "|" + contextTitle(a)];
    if (!target) return;
    event.preventDefault();
    if (target === "#belm-print") { window.print(); return; }
    if (target === "#belm-table-csv") { exportFirstTableCsv("BELM-inventory"); return; }
    if (target === "#belm-checklist-csv") {
      if (typeof window.BELMExportChecklistCSV === "function") window.BELMExportChecklistCSV();
      return;
    }
    go(target);
  });

  // V1097: BELM Main Dashboard is fully live. No sample numbers; every figure comes from the database,
  // re-syncs every 30 s, when the page is opened again / brought back, and after the period changes.
  let mainLastOk = 0, mainBusy = false;
  function mainPeriod() {
    const sel = document.querySelector(".belm-panel .belm-select");
    const t = String(sel && sel.value || "This Month").toLowerCase();
    return t.includes("week") ? "week" : t.includes("quarter") ? "quarter" : "month";
  }
  function setSyncState(ok) {
    const now = new Date();
    if (ok) mainLastOk = now.getTime();
    const at = mainLastOk ? new Date(mainLastOk).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "";
    const text = ok ? "Live · updated " + at : mainLastOk ? "Offline · last update " + at : "Could not load live data";
    document.querySelectorAll(".belm-stat-card__delta").forEach(delta => {
      delta.innerHTML = '<span class="belm-sync ' + (ok ? "is-live" : "is-off") + '"><i></i>' + esc(text) + '</span>';
    });
    if (!document.getElementById("belm-sync-style")) {
      const st = document.createElement("style"); st.id = "belm-sync-style";
      st.textContent = ".belm-sync{display:inline-flex;align-items:center;gap:6px}.belm-sync i{width:8px;height:8px;border-radius:50%;background:#0F8F2E;box-shadow:0 0 0 3px rgba(15,143,46,.25)}.belm-sync.is-off i{background:#d97706;box-shadow:0 0 0 3px rgba(217,119,6,.25)}.belm-chart__seg--amber{background:#f2b705}";
      document.head.appendChild(st);
    }
  }
  function jobDate(row) { return new Date(row.completed_at || row.completedAt || row.updated_at || row.updatedAt || row.created_at || row.createdAt || 0); }
  function jobKind(row) {
    const code = String(row.processCode || "").toUpperCase();
    return code === "COMPLETED" ? "COMPLETED" : ["OPENED","DIAGNOSIS_REPORT","TESTING"].includes(code) ? "PROGRESS" : "PENDING";
  }
  function buckets(period) {
    const now = new Date(), out = [];
    if (period === "week") {
      const start = new Date(now); start.setHours(0,0,0,0); start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
      ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].forEach((label, i) => { const a = new Date(start); a.setDate(start.getDate() + i); const b = new Date(a); b.setDate(a.getDate() + 1); out.push({ label, a, b }); });
    } else if (period === "quarter") {
      const q = Math.floor(now.getMonth() / 3) * 3;
      for (let i = 0; i < 3; i++) { const a = new Date(now.getFullYear(), q + i, 1), b = new Date(now.getFullYear(), q + i + 1, 1); out.push({ label: a.toLocaleString("en-GB", { month: "short" }), a, b }); }
    } else {
      const y = now.getFullYear(), m = now.getMonth(), last = new Date(y, m + 1, 1);
      [[1,8],[8,15],[15,22],[22,null]].forEach(([d1, d2], i) => out.push({ label: "W" + (i + 1), a: new Date(y, m, d1), b: d2 ? new Date(y, m, d2) : last }));
    }
    return out;
  }
  function renderChart(rows, period) {
    const plot = document.querySelector(".belm-chart__plot");
    const groups = buckets(period).map(g => {
      const inRange = rows.filter(r => { const d = jobDate(r); return d >= g.a && d < g.b; });
      return { label: g.label, done: inRange.filter(r => jobKind(r) === "COMPLETED").length, prog: inRange.filter(r => jobKind(r) === "PROGRESS").length, pend: inRange.filter(r => jobKind(r) === "PENDING").length };
    });
    const max = Math.max(4, ...groups.map(g => g.done + g.prog + g.pend));
    const step = Math.ceil(max / 5), top = step * 5;
    if (plot) {
      const seg = (n, total, cls) => n ? '<div class="belm-chart__seg--' + cls + '" style="height:' + (n / total * 100).toFixed(1) + '%" title="' + n + '"></div>' : "";
      plot.innerHTML = '<div class="belm-chart__yaxis">' + [0,1,2,3,4,5].map(i => "<span>" + (i * step) + "</span>").join("") + "</div>" + groups.map(g => {
        const total = g.done + g.prog + g.pend, h = Math.round(total / top * 160);
        return '<div class="belm-chart__bar-group" title="' + esc(g.label + ": " + g.done + " completed, " + g.prog + " in progress, " + g.pend + " pending") + '"><div class="belm-chart__stack" style="height:' + h + 'px;">' + seg(g.pend, total, "amber") + seg(g.prog, total, "green") + seg(g.done, total, "blue") + '</div><span class="belm-chart__xlabel">' + esc(g.label) + "</span></div>";
      }).join("");
    }
    const sum = k => groups.reduce((s, g) => s + g[k], 0);
    const legend = document.querySelectorAll(".belm-chart__legend .belm-legend-item");
    [sum("done"), sum("prog"), sum("pend")].forEach((v, i) => { const strong = legend[i] && legend[i].querySelector("strong"); if (strong) strong.textContent = String(v); });
    const amberDot = document.querySelector(".belm-legend-dot--amber"); if (amberDot) amberDot.style.background = "#f2b705";
  }

  async function loadMainDashboard() {
    if (dashboard !== "01-admin-home" || preview || mainBusy) return;
    mainBusy = true;
    try {
      const adminToken = localStorage.getItem("belm_admin_token") || activeToken;
      const period = mainPeriod();
      const results = await Promise.allSettled([
        api("/reports/all-overview?period=" + period, adminToken),
        api("/belm-workshop-home", adminToken),
        api("/engineering?action=job-process", adminToken)
      ]);
      const overview = results[0].status === "fulfilled" ? results[0].value : null;
      const workshop = results[1].status === "fulfilled" ? results[1].value : null;
      const processOk = results[2].status === "fulfilled" && Array.isArray(results[2].value);
      const processRows = processOk ? results[2].value : [];
      if (!overview && !workshop && !processOk) { setSyncState(false); return; }

      const totals = overview && overview.totals || {};
      const machines = workshop && Array.isArray(workshop.machines) ? workshop.machines : [];
      const openJobs = workshop ? machines.reduce((s, m) => s + Number(m.openJobCards || 0), 0)
        : processRows.filter(r => jobKind(r) !== "COMPLETED").length;
      const cardValues = {
        "ACTIVE CUSTOMERS": overview ? Number(totals.customers || 0) : null,
        "REGISTERED MACHINES": overview ? Number(totals.machines || 0) : workshop ? machines.length : null,
        "OPEN JOB CARDS": (workshop || processOk) ? openJobs : null,
        "PENDING APPROVALS": overview ? Number(totals.pendingApplications || 0) : null
      };
      document.querySelectorAll(".belm-stat-card").forEach(card => {
        const label = normalizeText(card.querySelector(".belm-stat-card__label") || card);
        const value = card.querySelector(".belm-stat-card__value");
        if (value && Object.prototype.hasOwnProperty.call(cardValues, label) && cardValues[label] !== null) value.textContent = cardValues[label].toLocaleString("en-TZ");
      });

      if (processOk) renderChart(processRows, period);

      const serviceDue = machines.filter(m => /DUE|OVERDUE|REQUIRED/i.test(String(m.serviceKit || ""))).length;
      const alertValues = {
        "MACHINES DUE FOR SERVICE": workshop ? serviceDue : "—",
        "LOW STOCK ITEMS": overview ? Number(totals.lowStockParts || 0) : "—",
        "FUEL REFILL DUE": "—",
        "EXPIRED DOCUMENTS": "—"
      };
      document.querySelectorAll(".belm-alert-row").forEach(row => {
        const label = normalizeText(row.querySelector(".belm-alert-row__label") || row);
        const count = row.querySelector(".belm-alert-row__count");
        if (count && Object.prototype.hasOwnProperty.call(alertValues, label)) count.textContent = String(alertValues[label]);
      });

      const body = document.querySelector(".belm-grid-bottom .belm-table tbody");
      if (body && overview) {
        const recent = Array.isArray(overview.recentActivities) ? overview.recentActivities.slice(0, 5) : [];
        body.innerHTML = recent.length ? recent.map(row => {
          const action = String(row.action || "Activity").replace(/[_-]+/g, " ");
          const reference = row.entity || "System";
          const who = row.userName || "BELM User";
          return '<tr><td>' + esc(fmtDate(row.createdAt)) + '</td><td>' + esc(action) + '</td><td>' + esc(reference) + '</td><td>' + esc(who) + '</td><td><span class="belm-pill belm-pill--completed">Recorded</span></td></tr>';
        }).join("") : '<tr><td colspan="5">No recent activity recorded.</td></tr>';
      }
      setSyncState(!!(overview || workshop));
    } catch (error) {
      setSyncState(false); throw error;
    } finally { mainBusy = false; }
  }

  if (dashboard === "01-admin-home") {
    const mainCardRoutes = {
      "ACTIVE CUSTOMERS": "/customers-manager/?module=customer-overview",
      "REGISTERED MACHINES": "/customers-manager/?view=all-machines&module=customer-overview",
      "OPEN JOB CARDS": "/concept-dashboards/11-workshop-manager/job-cards.html",
      "PENDING APPROVALS": "/concept-dashboards/04-customer-registration/?view=pending"
    };
    document.querySelectorAll(".belm-stat-card").forEach(card => {
      const label = normalizeText(card.querySelector(".belm-stat-card__label") || card);
      makeCardNavigable(card, mainCardRoutes[label]);
    });
    document.querySelectorAll(".belm-alert-row").forEach(a => {
      const t = normalizeText(a);
      if (t.includes("MACHINES DUE FOR SERVICE") || t.includes("SERVICE")) a.href = "/reports-manager/?view=service&module=reports";
      else if (t.includes("LOW STOCK") || t.includes("SPARE")) a.href = "/concept-dashboards/06-storekeeper/";
      else if (t.includes("FUEL REFILL")) a.href = "/reports-manager/?view=fuel&module=reports";
      else if (t.includes("EXPIRED DOCUMENT")) a.href = "/reports-manager/?view=documents&module=reports";
      else if (t.includes("APPROVAL")) a.href = "/concept-dashboards/04-customer-registration/?view=pending";
      else if (t.includes("INVOICE") || t.includes("PAYMENT")) a.href = "/concept-dashboards/09-finance-accounts/";
    });
    document.querySelectorAll("a,button").forEach(el => {
      if (normalizeText(el) !== "VIEW MY ROLE") return;
      el.addEventListener("click", event => { event.preventDefault(); go(roleDashboardFor(user)); });
    });
    const syncMain = () => loadMainDashboard().catch(error => console.warn("BELM main dashboard live sync:", error));
    syncMain();
    setInterval(() => { if (!document.hidden) syncMain(); }, 30000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) syncMain(); });
    window.addEventListener("pageshow", event => { if (event.persisted) syncMain(); });
    window.addEventListener("online", syncMain);
    const periodSelect = document.querySelector(".belm-panel .belm-select");
    if (periodSelect) periodSelect.addEventListener("change", syncMain);
  }

  if (dashboard === "04-customer-registration") {
    document.addEventListener("click", event => {
      const a = event.target.closest('.belm-action-group a[href="#"]');
      if (!a) return;
      event.preventDefault();
      const row = a.closest("tr");
      const customerId = row && row.dataset ? row.dataset.customerId : "";
      const action = normalizeText(a);
      let target = "/customers-manager/?module=registration";
      if (customerId) target += "&customerId=" + encodeURIComponent(customerId);
      if (action.includes("RESET")) target += "&action=reset-access";
      else if (action.includes("EDIT")) target += "&action=edit";
      else if (action.includes("MANAGE")) target += "&action=manage";
      go(target);
    });
  }
})();