(function () {
  const machineId = new URLSearchParams(window.location.search).get("machine") || "";
  let token = localStorage.getItem("belm_operator_token");
  let operatorName = localStorage.getItem("belm_operator_name") || "";
  let machineName = localStorage.getItem("belm_operator_machine_name") || "";

  const alertBox = document.getElementById("alertBox");
  function showAlert(message, isError = true) {
    alertBox.textContent = message;
    alertBox.className = `op-alert${isError ? " error" : ""}`;
  }
  function clearAlert() {
    alertBox.className = "op-alert hidden";
  }

  function showSection(id) {
    ["loginSection", "shiftSection", "signOutSection", "doneSection"].forEach((sectionId) => {
      document.getElementById(sectionId).classList.toggle("hidden", sectionId !== id);
    });
    // "Exit" only makes sense once signed in (shift/sign-out/done
    // screens) — it just returns to the login screen without ending the
    // open shift, in case the device needs to be handed to someone else
    // or the operator wants to come back to it later.
    document.getElementById("exitButton").classList.toggle("hidden", id === "loginSection");
  }

  async function api(path, options = {}) {
    const response = await fetch(`/api/operator${path}`, {
      ...options,
      cache: "no-store",
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) {}
    if (!response.ok) {
      if (response.status === 401) {
        localStorage.removeItem("belm_operator_token");
        if (localStorage.getItem("belm_active_account_type") === "operator") localStorage.removeItem("belm_active_account_type");
        token = null;
      }
      const failure = new Error(data?.error || "Something went wrong.");
      failure.data = data;
      throw failure;
    }
    return data;
  }

  const dashboardRoot = document.getElementById("operatorMachineDashboard");
  let dashboardRefreshTimer = null;

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
    }[char]));
  }

  function conditionMeta(status) {
    const normalized = String(status || "UNKNOWN").toUpperCase();
    const map = {
      GREEN: ["Good condition", "Machine is operational."],
      YELLOW: ["Needs attention", "Inspection or maintenance action is required."],
      RED: ["Critical condition", "Do not operate until the fault is corrected."],
      UNKNOWN: ["Not inspected", "Complete a checklist to confirm the condition."],
    };
    return { status: map[normalized] ? normalized : "UNKNOWN", label: (map[normalized] || map.UNKNOWN)[0], note: (map[normalized] || map.UNKNOWN)[1] };
  }

  function activityLabel(value) {
    return ({
      NORMAL: "Normal",
      SERVICE_IN_PROGRESS: "Service in progress",
      CHECKUP_IN_PROGRESS: "Check-up in progress",
      MAINTENANCE_IN_PROGRESS: "Maintenance in progress",
      GROUNDED: "Grounded",
    })[String(value || "NORMAL").toUpperCase()] || String(value || "Normal").replaceAll("_", " ");
  }

  function tzParts(value, withTime = false) {
    if (!value) return "Not recorded";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Not recorded";
    const options = { timeZone: "Africa/Dar_es_Salaam", day: "2-digit", month: "2-digit", year: "numeric" };
    if (withTime) Object.assign(options, { hour: "2-digit", minute: "2-digit", hour12: false });
    const parts = new Intl.DateTimeFormat("en-GB", options).formatToParts(date);
    const get = (type) => parts.find((part) => part.type === type)?.value || "";
    return withTime
      ? `${get("day")}/${get("month")}/${get("year")} - ${get("hour")}.${get("minute")}`
      : `${get("day")}/${get("month")}/${get("year")}`;
  }

  function tzDateKey(value = Date.now()) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Dar_es_Salaam", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(date);
  }

  function checklistNumber(report) {
    if (!report) return "";
    const dateKey = tzDateKey(report.createdAt).replace(/-/g, "") || "00000000";
    const compactId = String(report.id || "AUTO").replace(/[^a-z0-9]/gi, "").toUpperCase();
    return `CHK-${dateKey}-${compactId.slice(0, 8) || "AUTO"}`;
  }

  function serviceRangeText(status) {
    if (!status) return "Service range: checking…";
    const remaining = Math.round(Number(status.hoursRemaining || 0));
    const overdue = Math.max(0, Math.round(Math.abs(Math.min(0, remaining))));
    const serviceType = status.serviceType || `${status.intervalHours || 250}-Hour Service`;
    const state = String(status.level || "GREEN").toUpperCase() === "RED"
      ? (overdue ? `OVERDUE BY ${overdue} HRS` : "DUE NOW")
      : String(status.level || "GREEN").toUpperCase() === "YELLOW" ? "DUE SOON" : "ON SCHEDULE";
    return `Service range: ${serviceType} · ${state}`;
  }

  function renderOperatorMachineDashboard(payload) {
    if (!dashboardRoot || !payload?.machine) return;
    const machine = payload.machine;
    const buttonStates = { report: "enabled", checkup: "enabled", parts: "disabled", operationCard: "enabled", ...(payload.machineCardButtons || {}) };
    const stateFor = (key) => ["enabled","disabled","hidden"].includes(String(buttonStates[key])) ? String(buttonStates[key]) : "enabled";
    const actionButton = (key, action, className, title, subtitle = "") => {
      const state = stateFor(key);
      if (state === "hidden") return "";
      const disabled = state === "disabled";
      return `<button type="button"${className ? ` class="${className}${disabled ? " is-closed" : ""}"` : ""} data-operator-action="${action}" ${disabled ? 'disabled aria-disabled="true" title="Disabled by Coordinator"' : ""}><b>${title}</b>${subtitle ? `<span>${disabled ? "Disabled" : subtitle}</span>` : (disabled ? '<span>Disabled</span>' : '')}</button>`;
    };
    const cardButton = (key, action, className, title) => {
      const state = stateFor(key);
      if (state === "hidden") return "";
      const disabled = state === "disabled";
      return `<button type="button" class="${className}${disabled ? " is-closed" : ""}" data-operator-action="${action}" ${disabled ? 'disabled aria-disabled="true" title="Disabled by Coordinator"' : ""}>${title}${disabled ? '<span>Disabled</span>' : ''}</button>`;
    };
    const condition = conditionMeta(machine.status);
    const reasons = Array.isArray(machine.alertReasons) ? machine.alertReasons.filter(Boolean) : [];
    const conditionMessage = reasons.length
      ? reasons.join(" · ")
      : condition.status === "RED" ? "Critical machine alert — do not operate until corrected."
      : condition.status === "YELLOW" ? "Machine needs attention — inspection or maintenance is required."
      : condition.status === "GREEN" ? "Machine condition normal."
      : "Machine condition has not been checked yet.";
    const operatorMessage = machine.latestOperatorMessage;
    const operatorMessageText = operatorMessage?.message || "No operator message reported yet.";
    const operatorMessageMeta = operatorMessage
      ? `${operatorMessage.operatorName || "Operator"} · ${tzParts(operatorMessage.createdAt, true)} · ${String(operatorMessage.status || "OPEN").toUpperCase()}`
      : "Waiting for Operator report";
    const latestCheck = machine.latestChecklist;
    const checkedToday = latestCheck?.createdAt && tzDateKey(latestCheck.createdAt) === tzDateKey(Date.now());
    const serviceStatus = machine.serviceStatus || null;
    const serviceLevel = String(serviceStatus?.level || "GREEN").toLowerCase();
    const serviceType = serviceStatus?.serviceType || "Service plan";
    const remaining = Math.round(Number(serviceStatus?.hoursRemaining || 0));
    const overdue = Math.max(0, Math.round(Math.abs(Math.min(0, remaining))));
    const serviceState = !serviceStatus ? "CHECKING"
      : String(serviceStatus.level || "GREEN").toUpperCase() === "RED" ? (overdue ? `OVERDUE BY ${overdue} HRS` : "DUE NOW")
      : String(serviceStatus.level || "GREEN").toUpperCase() === "YELLOW" ? "DUE SOON" : "ON SCHEDULE";
    // V767 safety priority: RED overrides YELLOW, YELLOW overrides GREEN.
    // The machine condition remains displayed in its own field, while the card
    // shell reflects the highest active safety alert across condition/service/activity.
    const safetyRank = { UNKNOWN: 0, GREEN: 1, YELLOW: 2, RED: 3 };
    const normalizeSafety = value => {
      const raw = String(value || "UNKNOWN").toUpperCase();
      if (raw.includes("RED") || raw.includes("CRITICAL") || raw.includes("OVERDUE")) return "RED";
      if (raw.includes("YELLOW") || raw.includes("WARNING") || raw.includes("ATTENTION") || raw.includes("DUE SOON")) return "YELLOW";
      if (raw.includes("GREEN") || raw.includes("NORMAL") || raw.includes("OK") || raw.includes("ON SCHEDULE")) return "GREEN";
      return "UNKNOWN";
    };
    const overallSafety = [
      normalizeSafety(condition.status),
      normalizeSafety(serviceStatus?.level),
      String(machine.operationalStatus || "").toUpperCase() === "GROUNDED" ? "RED" : "UNKNOWN",
    ].reduce((best, level) => safetyRank[level] > safetyRank[best] ? level : best, "UNKNOWN");

    dashboardRoot.innerHTML = `
      <section class="op-dashboard-overview">
        <div class="op-overview-head">
          <div><span>ACTIVE MACHINE</span><h2>${esc(machine.model || machine.brand || "Machine")}</h2><p>${esc(machine.machineType || "Machine")} · Fleet ${esc(machine.fleetNumber || "—")}</p></div>
          <div class="op-overview-status status-${esc(condition.status.toLowerCase())}"><span>Condition</span><strong>${esc(condition.label)}</strong></div>
        </div>
        <div class="op-summary-grid">
          <div class="op-summary-card green"><span>Daily Check</span><strong>${checkedToday ? "Completed" : "Pending"}</strong><small>${checkedToday ? esc(tzParts(latestCheck.createdAt, true)) : "Complete before operation"}</small></div>
          <div class="op-summary-card yellow"><span>Operation Report</span><strong>${operatorMessage ? "Recorded" : "Ready"}</strong><small>${esc(operatorMessageMeta)}</small></div>
          <div class="op-summary-card red"><span>Machine Alert</span><strong>${esc(condition.status)}</strong><small>${esc(conditionMessage)}</small></div>
          <div class="op-summary-card blue"><span>Activity</span><strong>${esc(activityLabel(machine.operationalStatus))}</strong><small>Current operation status</small></div>
          <div class="op-summary-card purple"><span>Service</span><strong>${esc(serviceState)}</strong><small>${esc(serviceType)}</small></div>
        </div>
        <div class="op-quick-actions" aria-label="Operator quick actions">
          ${actionButton("checkup", "checkup", "", "Daily Check / Checklist", "Check machine condition")}
          ${actionButton("report", "report", "", "Operation Report", "Record daily information")}
          ${actionButton("report", "problem", "danger", "Report Problem", "Send machine issue")}
          ${actionButton("operationCard", "operation-card", "job", "Operation Card", "Request action / Job Card")}
        </div>
        <a class="op-emergency" id="opEmergency" href="#" hidden><b>Emergency Contact</b><span>Call for immediate assistance</span></a>
      </section>
      <article class="op-machine-card status-${esc(overallSafety.toLowerCase())}" data-operator-machine-id="${esc(machine.id)}" data-alert-priority="${esc(overallSafety)}">
        <header class="op-machine-head">
          <div><span class="op-dashboard-kicker">MACHINE OPERATOR DASHBOARD</span><h2>${esc(machine.model || machine.brand || "Machine")}</h2></div>
          <span class="op-fleet-badge"><small>Fleet No.</small><b>${esc(machine.fleetNumber || "—")}</b></span>
        </header>
        <div class="op-machine-subhead">${esc(machine.machineType || "Machine")} · ${esc(machine.serialNumber || machine.regNumber || "No serial recorded")}</div>

        <section class="op-machine-health status-${esc(condition.status.toLowerCase())}">
          <div><span>Machine Status</span><strong>${esc(condition.status)}</strong></div>
          <div><span>Condition</span><strong>${esc(condition.label)}</strong><small>${esc(condition.note)}${reasons.length ? ` ${esc(reasons.slice(0,2).join(" · "))}` : ""}</small></div>
        </section>

        ${checkedToday ? `<div class="op-check-stamp"><strong>${esc(latestCheck.filledBy || "Technician")} checked ${esc(tzParts(latestCheck.createdAt, true))}</strong><span>Checklist No. ${esc(checklistNumber(latestCheck))} · Auto reset 00.00</span></div>` : ""}

        <section class="op-message-panel">
          <div class="op-operator-message${String(operatorMessage?.status || "").toUpperCase() === "OPEN" ? " is-open" : ""}">
            <span class="op-message-kicker">Operator Message</span>
            <strong>${esc(operatorMessageText)}</strong>
            <small>${esc(operatorMessageMeta)}</small>
          </div>
          <div class="op-condition-message">
            <span class="op-message-kicker">Machine Alert</span>
            <strong>${esc(conditionMessage)}</strong>
            <span>${esc(serviceRangeText(serviceStatus))}</span>
          </div>
        </section>

        <details class="op-machine-details">
          <summary>Machine details <span>Type, registration, serial & service kit</span></summary>
          <div class="op-machine-data">
            <div><span>Brand</span><b>${esc(machine.brand || "Not recorded")}</b></div>
            <div><span>Machine Type</span><b>${esc(machine.machineType || "Not recorded")}</b></div>
            <div><span>Serial No.</span><b>${esc(machine.serialNumber || "Not recorded")}</b></div>
            <div><span>Registration</span><b>${esc(machine.regNumber || "Not recorded")}</b></div>
            <div><span>Service Kit</span><b>${esc(machine.serviceKit || "OK")}</b></div>
            <div><span>Last Checked</span><b>${esc(tzParts(machine.lastCheckedAt, false))}</b></div>
          </div>
        </details>

        <div class="op-activity-status">
          <div><span>Activity Status</span><small>Synced live to Customer and BELM</small></div>
          <div class="op-activity-value">${esc(activityLabel(machine.operationalStatus))}</div>
        </div>

        ${serviceStatus ? `<section class="op-service-panel status-${esc(serviceLevel)}">
          <div class="op-service-head"><div><span>SERVICE PLAN</span><b>${esc(serviceType)}</b></div><strong>${esc(serviceState)}</strong></div>
          <div class="op-service-grid">
            <div><span>Current Hrs</span><b>${esc(Math.round(Number(serviceStatus.totalHours || 0)))}</b></div>
            <div><span>Next Service At</span><b>${esc(serviceStatus.dueHour || 0)} Hrs</b></div>
            <div><span>${remaining < 0 ? "Overdue By" : remaining === 0 ? "Service Due" : "Remaining"}</span><b>${remaining < 0 ? `${esc(overdue)} Hrs` : remaining === 0 ? "Now" : `${esc(remaining)} Hrs`}</b></div>
          </div>
        </section>` : ""}

        <div class="op-machine-actions" aria-label="Operator machine actions">
          ${cardButton("report", "report", "report", "Report")}
          ${cardButton("checkup", "checkup", "checkup", "Check Up")}
          ${cardButton("parts", "parts", "parts", "Service Parts")}
          ${cardButton("operationCard", "operation-card", "jobcard", "Operation Card")}
        </div>
      </article>`;
  }

  async function refreshOperatorDashboard() {
    if (!token || !dashboardRoot) return;
    try {
      const result = await api("/dashboard");
      renderOperatorMachineDashboard(result);
    } catch (error) {
      dashboardRoot.innerHTML = `<div class="op-dashboard-loading error">${esc(error.message || "Could not load machine dashboard.")}</div>`;
    }
  }

  function scheduleOperatorDashboardRefresh() {
    clearInterval(dashboardRefreshTimer);
    dashboardRefreshTimer = setInterval(() => {
      if (!document.hidden && token) refreshOperatorDashboard();
    }, 30000);
  }

  function askHourMeter(title, text, previous) {
    return new Promise((resolve) => {
      const overlay = document.createElement("div");
      overlay.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(3,9,18,.82);display:grid;place-items:center;padding:16px";
      overlay.innerHTML = `<form style="max-width:420px;width:100%;background:#0e1c30;color:#fff;border:2px solid #ffe400;border-radius:16px;padding:20px;font:15px/1.5 Inter,Arial,sans-serif"><div style="color:#ffe400;font-weight:900;font-size:12px;letter-spacing:.06em">${esc(title).toUpperCase()}</div><h3 style="margin:6px 0 8px;font-size:19px">Hour meter reading</h3><p style="margin:0 0 10px;color:#cfe0f3">${esc(text)}${previous != null ? ` (last recorded: ${esc(previous)} h)` : ""}.</p><input type="number" inputmode="decimal" step="0.1" min="0" required style="width:100%;padding:13px;border-radius:10px;border:1px solid #29415f;background:#0a1728;color:#fff;font-size:20px;font-weight:800" placeholder="e.g. 12486.5"><div style="display:flex;gap:10px;margin-top:14px"><button type="submit" style="flex:1;border:0;border-radius:10px;padding:13px;background:#ffe400;color:#111;font-weight:900;cursor:pointer">Save hours</button><button type="button" data-x style="border:1px solid #29415f;border-radius:10px;padding:13px;background:transparent;color:#fff;font-weight:800;cursor:pointer">Cancel</button></div></form>`;
      document.body.appendChild(overlay);
      const input = overlay.querySelector("input");
      input.focus();
      overlay.querySelector("form").addEventListener("submit", (event) => {
        event.preventDefault();
        const value = Number(input.value);
        if (!Number.isFinite(value) || value < 0) return;
        overlay.remove();
        resolve(value);
      });
      overlay.querySelector("[data-x]").addEventListener("click", () => { overlay.remove(); resolve(null); });
    });
  }

  async function startShift() {
    showSection("shiftSection");
    document.getElementById("shiftMachineName").textContent = machineName || "MACHINE";
    document.getElementById("shiftGreeting").textContent = `Hello, ${operatorName}`;
    await refreshOperatorDashboard();
    scheduleOperatorDashboardRefresh();
    try {
      let result;
      try {
        result = await api("/sign-in", { method: "POST", body: JSON.stringify({}) });
      } catch (error) {
        if (!error.data?.needsHours) throw error;
        // V960: record the machine hour meter when the operator receives the machine.
        let hours = null;
        while (hours === null) {
          hours = await askHourMeter("Machine received" + (error.data.machineLabel ? " · " + error.data.machineLabel : ""), "Enter the hour meter of " + (error.data.machineLabel || "this machine") + " now", error.data.lastEndHours);
          if (hours === null) { location.reload(); return; }
        }
        result = await api("/sign-in", { method: "POST", body: JSON.stringify({ hourMeter: hours }) });
      }
      document.getElementById("containerCount").textContent = result.containerCount;
      document.getElementById("shiftSignedInAt").textContent = result.resumed
        ? "Continuing your open shift."
        : `Shift started at ${new Date().toLocaleTimeString("en-TZ", { hour: "2-digit", minute: "2-digit" })}.`;
    } catch (error) {
      showAlert(error.message);
    }
  }

  document.getElementById("loginForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    clearAlert();
    if (!machineId) {
      showAlert("This link is missing the machine. Ask your Machine Admin for your operator link.");
      return;
    }
    const name = document.getElementById("loginName").value.trim();
    const pin = document.getElementById("loginPin").value.trim();
    const button = document.getElementById("loginButton");
    button.disabled = true;
    button.textContent = "Signing in…";
    try {
      const result = await api("/login", {
        method: "POST",
        body: JSON.stringify({ machineId, name, pin }),
      });
      token = result.token;
      operatorName = result.operator.name;
      machineName = result.operator.machineName;
      localStorage.setItem("belm_operator_token", token);
      localStorage.setItem("belm_active_account_type", "operator");
      localStorage.setItem("belm_operator_name", operatorName);
      localStorage.setItem("belm_operator_machine_name", machineName);
      await startShift();
    } catch (error) {
      showAlert(error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Sign in";
    }
  });

  document.getElementById("logContainerButton").addEventListener("click", async () => {
    const button = document.getElementById("logContainerButton");
    button.disabled = true;
    try {
      const result = await api("/log-container", { method: "POST" });
      document.getElementById("containerCount").textContent = result.containerCount;
    } catch (error) {
      showAlert(error.message);
    } finally {
      button.disabled = false;
    }
  });

  const operatorCheckupDialog = document.getElementById("operatorCheckupDialog");
  const operatorCheckupForm = document.getElementById("operatorCheckupForm");
  const operatorReportDialog = document.getElementById("operatorReportDialog");
  const operatorReportForm = document.getElementById("operatorReportForm");

  function openOperatorCheckup() {
    clearAlert();
    operatorCheckupForm.reset();
    operatorCheckupDialog.showModal();
  }

  function closeOperatorCheckup() {
    if (operatorCheckupDialog.open) operatorCheckupDialog.close();
  }

  function openOperatorReport() {
    clearAlert();
    operatorReportForm.reset();
    operatorReportDialog.showModal();
    setTimeout(() => document.getElementById("operatorReportComment")?.focus(), 20);
  }

  function closeOperatorReport() {
    if (operatorReportDialog.open) operatorReportDialog.close();
  }

  dashboardRoot?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-operator-action]");
    if (!button) return;
    if (button.dataset.operatorAction === "checkup") openOperatorCheckup();
    if (button.dataset.operatorAction === "report") openOperatorReport();
    if (button.dataset.operatorAction === "problem") {
      openOperatorReport();
      setTimeout(() => {
        const daily = document.querySelector('input[name="operatorReportMode"][value="DAILY"]');
        if (daily) daily.checked = true;
        const comment = document.getElementById("operatorReportComment");
        if (comment) comment.placeholder = "Describe the machine problem or unsafe condition...";
      }, 0);
    }
    if (button.dataset.operatorAction === "operation-card") {
      openOperatorReport();
      setTimeout(() => {
        const job = document.querySelector('input[name="operatorReportMode"][value="BELM_JOB"]');
        if (job) { job.checked = true; job.dispatchEvent(new Event("change", { bubbles: true })); }
      }, 0);
    }
  });

  document.getElementById("closeOperatorCheckupButton").addEventListener("click", closeOperatorCheckup);
  document.getElementById("cancelOperatorCheckupButton").addEventListener("click", closeOperatorCheckup);
  operatorCheckupDialog.addEventListener("click", (event) => {
    if (event.target === operatorCheckupDialog) closeOperatorCheckup();
  });
  document.getElementById("closeOperatorReportButton").addEventListener("click", closeOperatorReport);
  document.getElementById("cancelOperatorReportButton").addEventListener("click", closeOperatorReport);
  operatorReportDialog.addEventListener("click", (event) => {
    if (event.target === operatorReportDialog) closeOperatorReport();
  });
  document.querySelectorAll('input[name="operatorReportMode"]').forEach((radio) => radio.addEventListener("change", () => {
    const mode = document.querySelector('input[name="operatorReportMode"]:checked')?.value || "DAILY";
    const button = document.getElementById("saveOperatorReportButton");
    const hint = document.getElementById("operatorReportHint");
    if (mode === "BELM_JOB") {
      button.textContent = "Send Job Card to BELM";
      hint.textContent = "This creates an official BELM Job Card and sends it to TECHNICAL DEP.";
    } else {
      button.textContent = "Save Daily Report";
      hint.textContent = "Daily Report is recorded on this machine and does not open a Job Card.";
    }
  }));

  operatorCheckupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearAlert();
    const button = document.getElementById("saveOperatorCheckupButton");
    button.disabled = true;
    button.textContent = "Saving…";
    try {
      const result = await api("/check-up", {
        method: "POST",
        body: JSON.stringify({
          engineOilLevel: document.getElementById("operatorEngineOil").value,
          gearboxOilLevel: document.getElementById("operatorGearboxOil").value,
          coolantLevel: document.getElementById("operatorCoolant").value,
          tires: document.getElementById("operatorTires").value,
          brakes: document.getElementById("operatorBrakes").value,
        }),
      });
      closeOperatorCheckup();
      showAlert(result.status === "OPEN"
        ? "Check Up saved in Operator Reports. Attention is required."
        : "Check Up saved in Operator Reports.", false);
      await refreshOperatorDashboard();
    } catch (error) {
      showAlert(error.message || "Could not save Operator Check Up.");
    } finally {
      button.disabled = false;
      button.textContent = "Save Check Up";
    }
  });

  operatorReportForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearAlert();
    const message = document.getElementById("operatorReportComment").value.trim();
    if (!message) {
      showAlert("Write the Operator Report message first.");
      return;
    }
    const button = document.getElementById("saveOperatorReportButton");
    button.disabled = true;
    button.textContent = "Sending…";
    try {
      const result = await api("/report", {
        method: "POST",
        body: JSON.stringify({ message, mode: document.querySelector('input[name="operatorReportMode"]:checked')?.value || "DAILY" }),
      });
      closeOperatorReport();
      if (result.jobCardCreated) {
        showAlert(`BELM Job Card ${result.jobCardNo || ""} created and sent to TECHNICAL DEP.`.trim(), false);
      } else {
        showAlert(result.message || "Daily Report saved to this machine Report Record.", false);
      }
      await refreshOperatorDashboard();
    } catch (error) {
      showAlert(error.message || "Could not save Operator Report.");
    } finally {
      button.disabled = false;
      button.textContent = document.querySelector('input[name="operatorReportMode"]:checked')?.value === "BELM_JOB" ? "Send Job Card to BELM" : "Save Daily Report";
    }
  });

  document.getElementById("signOutButton").addEventListener("click", () => {
    clearAlert();
    document.getElementById("problemDescription").value = "";
    document.getElementById("endHours").value = "";
    document.getElementById("problemLabel").classList.add("hidden");
    document.getElementById("confirmSignOutButton").disabled = true;
    document.getElementById("confirmSignOutButton").dataset.choice = "";
    document.querySelectorAll(".op-toggle").forEach((btn) => btn.classList.remove("active"));
    showSection("signOutSection");
  });
  document.getElementById("cancelSignOutButton").addEventListener("click", () => showSection("shiftSection"));

  document.getElementById("reportOkButton").addEventListener("click", () => {
    document.querySelectorAll(".op-toggle").forEach((btn) => btn.classList.remove("active"));
    document.getElementById("reportOkButton").classList.add("active");
    document.getElementById("problemLabel").classList.add("hidden");
    document.getElementById("confirmSignOutButton").disabled = false;
    document.getElementById("confirmSignOutButton").dataset.choice = "ok";
  });
  document.getElementById("reportProblemButton").addEventListener("click", () => {
    document.querySelectorAll(".op-toggle").forEach((btn) => btn.classList.remove("active"));
    document.getElementById("reportProblemButton").classList.add("active");
    document.getElementById("problemLabel").classList.remove("hidden");
    document.getElementById("confirmSignOutButton").disabled = false;
    document.getElementById("confirmSignOutButton").dataset.choice = "problem";
  });

  document.getElementById("confirmSignOutButton").addEventListener("click", async () => {
    const choice = document.getElementById("confirmSignOutButton").dataset.choice;
    const description = document.getElementById("problemDescription").value.trim();
    if (choice === "problem" && !description) {
      showAlert("Describe the challenge before confirming.");
      return;
    }
    const endHours = document.getElementById("endHours").value.trim();
    if (endHours === "" || !Number.isFinite(Number(endHours)) || Number(endHours) < 0) {
      showAlert("Enter the machine hour meter after finishing work.");
      return;
    }
    const button = document.getElementById("confirmSignOutButton");
    button.disabled = true;
    button.textContent = "Signing out…";
    try {
      const result = await api("/sign-out", {
        method: "POST",
        body: JSON.stringify({ hasProblem: choice === "problem", problemDescription: description, hourMeter: Number(endHours) }),
      });
      let problemStatus = "";
      if (choice === "problem") {
        const delivery = result.whatsappDelivery || {};
        const sent = Number(delivery.sent || 0);
        const pending = Number(delivery.pending || 0);
        problemStatus = sent > 0
          ? `Your challenge report was saved and WhatsApp sent to ${sent} team recipient${sent === 1 ? "" : "s"}.`
          : pending > 0
            ? "Your challenge report was saved. WhatsApp is waiting for the configured provider."
            : "Your challenge report was saved for the BELM and Customer teams.";
      }
      document.getElementById("doneSummary").textContent =
        `${result.hoursWorked != null ? `Hours worked: ${result.hoursWorked} h (${result.startHours} → ${result.endHours}). ` : `Hour meter: ${result.endHours}. `}Containers handled: ${result.containerCount}. ${choice === "problem" ? problemStatus : "No problems reported — great work!"}`;
      showSection("doneSection");
    } catch (error) {
      showAlert(error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Confirm sign out";
    }
  });

  document.getElementById("startNewShiftButton").addEventListener("click", startShift);

  document.getElementById("exitButton").addEventListener("click", () => {
    clearInterval(dashboardRefreshTimer);
    clearAlert();
    // V961: Exit must not ask for a second login; the operator is already signed in. Go back to the portal home.
    if (token) { location.href = "/portal-v2/"; return; }
    document.getElementById("loginForm").reset();
    showSection("loginSection");
  });

  document.getElementById("logoutButton").addEventListener("click", () => {
    clearInterval(dashboardRefreshTimer);
    localStorage.removeItem("belm_operator_token");
    if (localStorage.getItem("belm_active_account_type") === "operator") localStorage.removeItem("belm_active_account_type");
    localStorage.removeItem("belm_operator_name");
    localStorage.removeItem("belm_operator_machine_name");
    token = null;
    document.getElementById("loginForm").reset();
    showSection("loginSection");
  });

  if (token) {
    startShift();
  } else {
    showSection("loginSection");
  }

  // V491: rangi za moja kwa moja (live) kwenye dropdown za Daily Checklist —
  // kama zilivyo kwenye dashibodi (mockup): OK=kijani, tahadhari=gold,
  // hatari/mbaya=nyekundu. Hii ni ya kuonekana tu; thamani (value) inayotumwa
  // kwa API haijabadilika.
  (function checklistFieldColors() {
    const CRITICAL_VALUES = new Set(["CONTAMINATED", "DAMAGED", "CRITICAL"]);
    const WARN_VALUES = new Set(["LOW", "WORN", "NEEDS_ATTENTION"]);
    const fieldIds = ["operatorEngineOil", "operatorGearboxOil", "operatorCoolant", "operatorTires", "operatorBrakes"];
    function applyColor(select) {
      const value = String(select.value || "").toUpperCase();
      select.classList.remove("field-status-ok", "field-status-warn", "field-status-critical");
      if (CRITICAL_VALUES.has(value)) select.classList.add("field-status-critical");
      else if (WARN_VALUES.has(value)) select.classList.add("field-status-warn");
      else if (value === "OK") select.classList.add("field-status-ok");
    }
    fieldIds.forEach((id) => {
      const select = document.getElementById(id);
      if (!select) return;
      applyColor(select);
      select.addEventListener("change", () => applyColor(select));
    });
  })();
})();

/* V957: Emergency Contact set by BELM Admin / customer Admin. */
(function(){
  async function fill(){
    const a=document.getElementById("opEmergency");if(!a||a.dataset.loaded)return;a.dataset.loaded="1";
    try{
      const t=localStorage.getItem("belm_operator_token");if(!t)return;
      const r=await fetch("/api/emergency-contact",{cache:"no-store",headers:{Authorization:"Bearer "+t}});
      const d=await r.json();const c=d&&d.effective;if(!r.ok||!c||!c.phone)return;
      a.href="tel:"+String(c.phone).replace(/[^0-9+]/g,"");a.hidden=false;
      a.querySelector("span").textContent=[c.name,c.phone].filter(Boolean).join(" · ");
    }catch(_){}
  }
  new MutationObserver(fill).observe(document.documentElement,{childList:true,subtree:true});fill();
})();
