(function () {
  const token = localStorage.getItem("belm_customer_token");
  const userList = document.getElementById("userList");
  const alertBox = document.getElementById("alertBox");
  const dialog = document.getElementById("userDialog");
  const form = document.getElementById("userForm");
  let users = [];
  let technicians = [];

  function tokenPayload() {
    if (!token) return null;
    try {
      const encoded = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      return JSON.parse(decodeURIComponent(Array.from(atob(encoded))
        .map((char) => `%${char.charCodeAt(0).toString(16).padStart(2, "0")}`)
        .join("")));
    } catch {
      return null;
    }
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
    })[char]);
  }

  function showAlert(message, error) {
    alertBox.textContent = message;
    alertBox.className = `alert${error ? " error" : ""}`;
  }

  function clearAlert() {
    alertBox.className = "alert hidden";
    alertBox.textContent = "";
  }

  async function api(path, options = {}) {
    const response = await fetch(`/api/customer-portal${path}`, {
      ...options,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token || ""}`,
        ...(options.headers || {}),
      },
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    if (!response.ok) {
      const error = new Error(data?.error || "Request failed.");
      error.status = response.status;
      throw error;
    }
    return data;
  }

  const roleLabels = {
    workshop_manager: "Workshop Manager",
    store_keeper: "Store Keeper",
    accounts: "Muhasibu / Accountant",
    procurement: "Procurement",
    operator: "Operator",
    technician: "Fundi / Technician",
    admin: "Legacy Company Admin",
    assistant: "Legacy Assistant",
  };

  // V444: Procurement (machine-expenses) and Service Parts / Job Card
  // (service-request) removed from the Operator ceiling — matches
  // backend's operatorCardPermissions in helpers.php. Keep both lists
  // in sync if this ever changes again.
  const OPERATOR_CARD_PERMISSIONS = ["fuel-usage", "operator-reports", "report-problem", "check-up", "workflow"];

  const ROLE_ACCESS_PRESETS = {
    workshop_manager: ["machine-expenses", "fuel-usage", "operator-reports", "service-request", "report-problem", "check-up", "store", "workflow"],
    store_keeper: ["machine-expenses", "store", "workflow"],
    accounts: ["machine-expenses", "fuel-usage", "email", "workflow"],
    procurement: ["machine-expenses", "store", "service-request", "workflow"],
    operator: ["fuel-usage", "operator-reports", "report-problem", "check-up"],
    technician: ["operator-reports", "report-problem", "check-up", "workflow"],
    admin: "all",
    assistant: ["machine-expenses", "fuel-usage", "operator-reports", "service-request", "report-problem", "check-up", "store"],
  };

  function render() {
    const technicianActive = technicians.filter((tech) => Boolean(tech.is_active ?? tech.isActive)).length;
    document.getElementById("totalCount").textContent = users.length + technicians.length;
    document.getElementById("activeCount").textContent = users.filter((user) => user.isActive).length + technicianActive;
    if (users.length === 0) {
      userList.innerHTML = '<div class="empty">No portal users yet. Use “+ USER” to create the first login.</div>';
    } else {
      userList.innerHTML = users.map((user) => `
        <article class="user-card">
          <div class="identity"><strong>${escapeHtml(user.name)}</strong><span>${escapeHtml(user.phone || "No phone number")}</span></div>
          <div class="email">${escapeHtml(user.email)}</div>
          <span class="badge ${escapeHtml(user.role)}">${escapeHtml(roleLabels[user.role] || user.role)}</span>
          <span class="badge ${user.isActive ? "operator" : "inactive"}">${user.isActive ? "Active" : "Inactive"}</span>
          <div class="actions">
            <button class="edit" type="button" data-edit="${escapeHtml(user.id)}">Edit</button>
            <button class="reset-password" type="button" data-reset-password="${escapeHtml(user.id)}">Reset Password</button>
            <button class="delete" type="button" data-delete="${escapeHtml(user.id)}">Delete</button>
          </div>
        </article>
      `).join("");
    }
    renderRoleCards();
  }

  function renderRoleCards() {
    const container = document.getElementById("roleCards");
    const roles = ["technician", "operator", "workshop_manager", "store_keeper", "procurement", "accounts"];
    container.classList.add("compact-role-summary");
    container.setAttribute("aria-label", "Team roles and members");
    container.innerHTML = roles.map((roleKey) => {
      const members = roleKey === "technician"
        ? technicians.map((tech) => ({ ...tech, isActive: Boolean(tech.is_active ?? tech.isActive) }))
        : users.filter((user) => user.role === roleKey);
      const label = roleKey === "operator" ? "Machine Operator" : roleLabels[roleKey];
      return `<article class="role-summary-row">
        <div class="role-summary-label"><strong>${escapeHtml(label)}</strong>${members.length
          ? `<span class="role-summary-members">${members.map((user) => `${escapeHtml(user.name)}${user.isActive ? "" : " (inactive)"}`).join(", ")}</span>`
          : ""}</div>
        <b class="role-summary-count" aria-label="${members.length} members">${members.length}</b>
      </article>`;
    }).join("");
  }

  async function loadTeamAnalysis() {
    const container = document.getElementById("analysisRows");
    try {
      const data = await api("/users/analysis");
      container.innerHTML = data.departments.map((dept) => `
        <div class="analysis-row">
          <span>${escapeHtml(dept.label)}</span>
          <b>${dept.active} active${dept.total !== dept.active ? ` <small>(${dept.total} total)</small>` : ""}</b>
        </div>`).join("")
        + `<div class="analysis-row"><span>Machine Operators (roster, no login)</span><b>${data.machineOperatorRosterCount}</b></div>`;
    } catch (error) {
      container.innerHTML = `<p class="empty-role">${escapeHtml(error.message || "Could not load team analysis.")}</p>`;
    }
  }

  async function loadActivityLog() {
    const container = document.getElementById("activityLogRows");
    try {
      const logs = await api("/activity-logs");
      container.innerHTML = logs.length
        ? logs.map((log) => `
            <div class="activity-log-row">
              <span>${escapeHtml(log.action)}</span>
              <small>${escapeHtml(log.actorName)} · ${new Date(log.createdAt).toLocaleString([], { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</small>
            </div>`).join("")
        : '<p class="empty-role">No activity recorded yet.</p>';
    } catch (error) {
      container.innerHTML = `<p class="empty-role">${escapeHtml(error.message || "Could not load activity log.")}</p>`;
    }
  }

  let rosterMachines = [];
  let rosterEntries = [];

  async function loadRosterMachines() {
    const select = document.getElementById("rosterMachineSelect");
    try {
      const dashboard = await api("/dashboard");
      rosterMachines = dashboard.machines || [];
      select.innerHTML = '<option value="">Select a machine…</option>'
        + rosterMachines.map((machine) =>
          `<option value="${escapeHtml(machine.id)}">${escapeHtml([machine.brand, machine.model].filter(Boolean).join(" ") || machine.machineType)}</option>`
        ).join("");
    } catch (_) {
      select.innerHTML = '<option value="">Could not load machines</option>';
    }
  }

  async function loadRoster(machineId) {
    const list = document.getElementById("rosterList");
    if (!machineId) {
      list.innerHTML = "";
      return;
    }
    list.innerHTML = '<div class="loading">Loading operators…</div>';
    try {
      rosterEntries = await api(`/machine-operators/${encodeURIComponent(machineId)}`);
      list.innerHTML = rosterEntries.length
        ? rosterEntries.map((entry) => `
            <div class="roster-item">
              <span><strong>${escapeHtml(entry.name)}</strong> · ${escapeHtml(entry.contact)}
                ${entry.hasPin ? '<em class="roster-pin-set">PIN set</em>' : '<em class="roster-pin-missing">No PIN — cannot sign in yet</em>'}
              </span>
              <div class="roster-item-actions">
                <button type="button" data-set-pin="${escapeHtml(entry.id)}">${entry.hasPin ? "Reset PIN" : "Set PIN"}</button>
                <button type="button" class="delete" data-remove-operator="${escapeHtml(entry.id)}">Remove</button>
              </div>
            </div>`).join("")
        : '<p class="empty-role">No operators added for this machine yet.</p>';
    } catch (error) {
      list.innerHTML = `<p class="empty-role">${escapeHtml(error.message || "Could not load the operator roster.")}</p>`;
    }
  }

  async function loadUsers() {
    clearAlert();
    userList.innerHTML = '<div class="loading">Loading users…</div>';
    if (!token) {
      userList.innerHTML = '<div class="locked"><strong>Customer login required</strong>Please log in using the main customer account.<br><a href="/login">Go to portal login</a></div>';
      return;
    }
    try {
      users = await api("/users");
      render();
      loadUserLimitInfo();
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        userList.innerHTML = `<div class="locked"><strong>Owner access required</strong>${escapeHtml(error.message)}<br><a href="/login">Log in as main customer</a></div>`;
        document.getElementById("addButton").disabled = true;
      } else {
        userList.innerHTML = '<div class="empty">Could not load portal user accounts.</div>';
        showAlert(error.message, true);
      }
    }
  }

  async function loadUserLimitInfo() {
    const info = document.getElementById("userLimitInfo");
    if (!info) return;
    try {
      const data = await api("/users/limit");
      const used = data.used ?? 0;
      const limit = data.limit ?? 0;
      info.textContent = `${used} of ${limit} portal user(s) used.`;
      info.classList.toggle("at-limit", used >= limit);
      const addButton = document.getElementById("addButton");
      if (addButton) addButton.disabled = used >= limit;
      if (used >= limit) {
        info.textContent += " Contact BELM Operations Portal to request additional users.";
      }
    } catch (_) {
      info.textContent = "";
    }
  }

  async function loadPortalLink() {
    try {
      const dashboard = await api("/dashboard");
      if (dashboard?.customer?.portalUrl) {
        document.getElementById("customerPortalUrl").textContent = dashboard.customer.portalUrl;
        document.getElementById("copyLinkButton").dataset.portalUrl = dashboard.customer.portalUrl;
      }
      const customerTechEnabled = Boolean(dashboard?.customer?.isMachineryAdmin);
      document.body.classList.toggle("customer-technician-locked", !customerTechEnabled);
      document.getElementById("technicianSection").classList.toggle("hidden", !customerTechEnabled);
      document.getElementById("belmProviderNotice")?.classList.toggle("hidden", customerTechEnabled);
      const technicianOption = document.getElementById("role").querySelector('option[value="technician"]');
      if (technicianOption) {
        technicianOption.disabled = !customerTechEnabled;
        technicianOption.textContent = customerTechEnabled
          ? "Fundi / Technician — Technician Workspace + optional Customer Dashboard"
          : "Fundi / Technician — LOCKED WHILE BELM SERVICE IS ON";
      }
      if (customerTechEnabled) {
        loadTechnicians();
      } else {
        technicians = [];
        render();
        const list = document.getElementById("technicianList");
        if (list) list.innerHTML = '';
      }
    } catch {
      // The user list already shows the actionable authentication error.
    }
  }

  async function loadTechnicians() {
    const list = document.getElementById("technicianList");
    list.innerHTML = '<div class="loading">Loading your Technicians…</div>';
    try {
      technicians = await api("/technicians");
      render();
      list.innerHTML = technicians.length
        ? technicians.map((tech) => `
            <div class="roster-item">
              <span><strong>${escapeHtml(tech.name)}</strong> · ${escapeHtml(tech.email)}${tech.phone ? ` · ${escapeHtml(tech.phone)}` : ""}
                ${(tech.isActive ?? tech.is_active) ? '<em class="roster-pin-set">Active</em>' : '<em class="roster-pin-missing">Inactive</em>'}
                <em class="${tech.permissions === null ? 'roster-pin-set' : 'roster-pin-missing'}">${tech.permissions === null ? 'Full Customer Control' : `${Array.isArray(tech.permissions) ? tech.permissions.length : 0} dashboard access`}</em>
              </span>
              <div class="actions technician-actions">
                <button type="button" class="edit" data-edit-technician="${escapeHtml(tech.id)}">Edit</button>
                <button type="button" class="reset-password" data-reset-technician="${escapeHtml(tech.id)}">Reset Password</button>
                <button type="button" class="delete" data-delete-technician="${escapeHtml(tech.id)}">Delete</button>
              </div>
            </div>`).join("")
        : '<p class="empty-role">No Technicians added yet.</p>';
    } catch (error) {
      list.innerHTML = `<p class="empty-role">${escapeHtml(error.message || "Could not load your Technicians.")}</p>`;
    }
  }

  function setAccessDetailsVisible(visible) {
    document.getElementById("accessOptions")?.classList.toggle("hidden", !visible);
    document.querySelector(".secondary-access")?.classList.toggle("hidden", !visible);
  }

  function setAccessUI(permissions) {
    const accessAll = document.getElementById("accessAll");
    const items = document.querySelectorAll(".access-item");
    if (permissions === null || permissions === undefined || permissions === "all") {
      accessAll.checked = true;
      setAccessDetailsVisible(false);
      items.forEach((item) => { item.checked = false; });
    } else {
      accessAll.checked = false;
      setAccessDetailsVisible(true);
      const list = Array.isArray(permissions) ? permissions : [];
      items.forEach((item) => { item.checked = list.includes(item.value); });
    }
  }

  function readAccessPayload() {
    const role = document.getElementById("role").value;
    if (role === "operator") {
      if (document.getElementById("accessAll").checked) return [...OPERATOR_CARD_PERMISSIONS];
      return [...document.querySelectorAll(".access-item:checked")]
        .map((item) => item.value)
        .filter((value) => OPERATOR_CARD_PERMISSIONS.includes(value));
    }
    if (document.getElementById("accessAll").checked) return "all";
    return [...document.querySelectorAll(".access-item:checked")].map((item) => item.value);
  }

  function applyRoleAccessVisibility() {
    const role = document.getElementById("role").value;
    const operatorOnly = role === "operator";
    document.getElementById("operatorCardOnlyNote")?.classList.toggle("hidden", !operatorOnly);
    document.querySelectorAll(".access-item").forEach((item) => {
      const label = item.closest("label");
      if (!label) return;
      const allowed = !operatorOnly || OPERATOR_CARD_PERMISSIONS.includes(item.value);
      label.classList.toggle("hidden", !allowed);
      if (!allowed) item.checked = false;
    });
    const accessAllText = document.getElementById("accessAllLabelText");
    if (accessAllText) {
      accessAllText.textContent = operatorOnly
        ? "All Machine Card Functions"
        : role === "technician"
          ? "Full Customer Control"
          : "Access All Dashboard Functions";
    }
  }

  function applyRolePreset(role) {
    const preset = ROLE_ACCESS_PRESETS[role];
    if (preset === "all") setAccessUI("all");
    else setAccessUI(Array.isArray(preset) ? preset : []);
  }

  function ensureLegacyRoleOption(role) {
    if (!role || document.querySelector(`#role option[value="${role}"]`)) return;
    if (!["admin", "assistant"].includes(role)) return;
    const option = document.createElement("option");
    option.value = role;
    option.textContent = roleLabels[role] || role;
    option.dataset.legacy = "1";
    document.getElementById("role").appendChild(option);
  }

  function toggleFieldsForRole() {
    const isTechnician = document.getElementById("role").value === "technician";
    const isEdit = Boolean(document.getElementById("userId").value);
    applyRoleAccessVisibility();
    // Customer Admin sets the initial password only when creating an account.
    // After creation, password recovery belongs to the user through Forgot Password + email OTP.
    document.getElementById("passwordWrap")?.classList.toggle("hidden", isEdit);
    document.getElementById("confirmPasswordWrap")?.classList.toggle("hidden", isEdit);
    document.getElementById("accessRoleWrap")?.classList.remove("hidden");
    document.getElementById("technicianAccessNote")?.classList.toggle("hidden", !isTechnician);
    document.getElementById("password").required = !isEdit;
    document.getElementById("confirmPassword").required = !isEdit;
  }
  document.getElementById("role").addEventListener("change", (event) => {
    if (!document.getElementById("userId").value) applyRolePreset(event.target.value);
    toggleFieldsForRole();
  });

  function openCreate() {
    form.reset();
    document.getElementById("userId").value = "";
    document.getElementById("accountKind").value = "new";
    document.getElementById("role").disabled = false;
    document.getElementById("dialogTitle").textContent = "Add user";
    document.getElementById("password").required = true;
    document.getElementById("confirmPassword").required = true;
    document.getElementById("passwordHint").textContent = "Required · at least 8 characters. Give this first password to the user securely.";
    document.getElementById("statusWrap").classList.add("hidden");
    document.getElementById("formError").className = "alert error hidden";
    document.querySelectorAll("#role option[data-legacy='1']").forEach((option) => option.remove());
    delete form.dataset.staffRequestId;
    document.getElementById("role").value = "workshop_manager";
    applyRolePreset("workshop_manager");
    toggleFieldsForRole();
    dialog.showModal();
  }

  function openEdit(id) {
    const user = users.find((item) => item.id === id);
    if (!user) return;
    form.reset();
    document.getElementById("userId").value = user.id;
    document.getElementById("accountKind").value = "customer";
    document.getElementById("role").disabled = false;
    document.getElementById("name").value = user.name || "";
    document.getElementById("email").value = user.email || "";
    document.getElementById("phone").value = user.phone || "";
    ensureLegacyRoleOption(user.role);
    document.getElementById("role").value = user.role || "operator";
    document.getElementById("isActive").checked = Boolean(user.isActive);
    document.getElementById("dialogTitle").textContent = "Edit user";
    document.getElementById("password").required = false;
    document.getElementById("confirmPassword").required = false;
    document.getElementById("password").value = "";
    document.getElementById("confirmPassword").value = "";
    document.getElementById("statusWrap").classList.remove("hidden");
    document.getElementById("formError").className = "alert error hidden";
    setAccessUI(user.permissions ?? null);
    toggleFieldsForRole();
    dialog.showModal();
  }

  function openEditTechnician(id) {
    const tech = technicians.find((item) => item.id === id);
    if (!tech) return;
    form.reset();
    document.getElementById("userId").value = tech.id;
    document.getElementById("accountKind").value = "technician";
    document.getElementById("name").value = tech.name || "";
    document.getElementById("email").value = tech.email || "";
    document.getElementById("phone").value = tech.phone || "";
    document.getElementById("role").value = "technician";
    document.getElementById("role").disabled = true;
    document.getElementById("isActive").checked = Boolean(tech.isActive ?? tech.is_active);
    document.getElementById("dialogTitle").textContent = "Edit Fundi / Technician";
    document.getElementById("password").required = false;
    document.getElementById("confirmPassword").required = false;
    document.getElementById("password").value = "";
    document.getElementById("confirmPassword").value = "";
    document.getElementById("statusWrap").classList.remove("hidden");
    document.getElementById("formError").className = "alert error hidden";
    setAccessUI(tech.permissions);
    toggleFieldsForRole();
    dialog.showModal();
  }

  document.getElementById("accessAll").addEventListener("change", (event) => {
    setAccessDetailsVisible(!event.target.checked);
  });

  async function saveUser(event) {
    event.preventDefault();
    const id = document.getElementById("userId").value;
    const role = document.getElementById("role").value;
    const errorBox = document.getElementById("formError");

    const password = document.getElementById("password").value;
    const confirmation = document.getElementById("confirmPassword").value;
    if (!id && password !== confirmation) {
      errorBox.textContent = "Passwords do not match.";
      errorBox.className = "alert error";
      return;
    }

    // Technician uses the dedicated field workspace, but V207 also allows
    // Administration to grant selected customer-dashboard functions or Full Control.
    const accountKind = document.getElementById("accountKind").value;
    if (role === "technician" || accountKind === "technician") {
      if (accountKind === "customer" && id) {
        errorBox.textContent = "An existing customer user can't be converted into a Technician. Create a Technician account instead.";
        errorBox.className = "alert error";
        return;
      }
      if (accountKind === "technician" && role !== "technician") {
        errorBox.textContent = "A Technician account must remain Technician. Create another portal user if a different role is required.";
        errorBox.className = "alert error";
        return;
      }
      const techPayload = {
        name: document.getElementById("name").value.trim(),
        email: document.getElementById("email").value.trim(),
        phone: document.getElementById("phone").value.trim(),
        permissions: readAccessPayload(),
      };
      if (id) techPayload.isActive = document.getElementById("isActive").checked;
      else techPayload.password = document.getElementById("password").value;

      const saveButton = document.getElementById("saveButton");
      saveButton.disabled = true;
      saveButton.textContent = "Saving…";
      try {
        const result = await api(id ? `/technicians/${id}` : "/technicians", {
          method: id ? "PUT" : "POST",
          body: JSON.stringify(techPayload),
        });
        dialog.close();
        await loadUsers();
        await loadTechnicians();
        if (!id) {
          alert(`Technician added. Share the email and initial password securely.

Technician workspace: ${result.loginUrl || "/login"}
Customer Dashboard access follows Role Manager permissions.`);
        }
        showAlert(id ? "Technician profile and dashboard access updated." : "Technician added successfully.", false);
      } catch (error) {
        errorBox.textContent = error.message;
        errorBox.className = "alert error";
      } finally {
        saveButton.disabled = false;
        saveButton.textContent = "Save user";
        document.getElementById("role").disabled = false;
      }
      return;
    }

    const payload = {
      name: document.getElementById("name").value.trim(),
      email: document.getElementById("email").value.trim(),
      phone: document.getElementById("phone").value.trim(),
      role,
      permissions: readAccessPayload(),
    };
    if (id) {
      payload.isActive = document.getElementById("isActive").checked;
    } else {
      payload.password = password;
    }

    const saveButton = document.getElementById("saveButton");
    saveButton.disabled = true;
    saveButton.textContent = "Saving…";
    try {
      const result = await api(id ? `/users/${id}` : "/users", {
        method: id ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      dialog.close();
      await loadUsers();
      if (!id && form.dataset.staffRequestId) {
        try { await api(`/staff-requests/${encodeURIComponent(form.dataset.staffRequestId)}`, { method: "PUT", body: JSON.stringify({ status: "APPROVED" }) }); } catch (_) {}
        delete form.dataset.staffRequestId;
        loadStaffInvite();
      }
      showAlert(
        id
          ? "User account updated. The user can recover their password on the login page using Forgot Password + email OTP."
          : "User created. Give the user the email and initial password you entered; future password recovery uses Forgot Password + email OTP.",
        false
      );
    } catch (error) {
      errorBox.textContent = error.message;
      errorBox.className = "alert error";
    } finally {
      saveButton.disabled = false;
      saveButton.textContent = "Save user";
    }
  }

  function showResetCredentials(accountName, result) {
    const resetDialog = document.getElementById("passwordResetDialog");
    const tempPassword = result?.temporaryPassword || "";
    const recoveryCode = result?.recoveryCode || "";
    document.getElementById("resetAccountName").textContent = accountName || "Portal user";
    document.getElementById("resetTemporaryPassword").value = tempPassword;
    document.getElementById("resetRecoveryCode").value = recoveryCode;
    document.getElementById("resetLoginUrl").value = result?.loginUrl || `${window.location.origin}/login`;
    resetDialog.showModal();
  }

  async function resetUserPassword(id) {
    const user = users.find((item) => item.id === id);
    if (!user || !confirm(`Reset password for ${user.name}? Their current password will stop working immediately.`)) return;
    try {
      const result = await api(`/users/${encodeURIComponent(id)}/reset-password`, { method: "PUT", body: "{}" });
      showResetCredentials(user.name, result);
      showAlert("Password reset successfully. Share the temporary credentials securely.", false);
      loadActivityLog();
    } catch (error) {
      showAlert(error.message, true);
    }
  }

  async function resetTechnicianPassword(id) {
    const tech = technicians.find((item) => item.id === id);
    if (!tech || !confirm(`Reset password for ${tech.name}? Their current password will stop working immediately.`)) return;
    try {
      const result = await api(`/technicians/${encodeURIComponent(id)}/reset-password`, { method: "PUT", body: "{}" });
      showResetCredentials(tech.name, result);
      showAlert("Technician password reset successfully. Share the temporary credentials securely.", false);
      loadActivityLog();
    } catch (error) {
      showAlert(error.message, true);
    }
  }

  async function deleteTechnician(id) {
    const tech = technicians.find((item) => item.id === id);
    if (!tech || !confirm(`Delete Technician ${tech.name}? Their login will stop working immediately.`)) return;
    try {
      await api(`/technicians/${encodeURIComponent(id)}`, { method: "DELETE" });
      await loadTechnicians();
      await loadUsers();
      loadTeamAnalysis();
      loadActivityLog();
      showAlert("Technician deleted successfully.", false);
    } catch (error) {
      showAlert(error.message, true);
    }
  }

  async function deleteUser(id) {
    const user = users.find((item) => item.id === id);
    if (!user || !confirm(`Delete user ${user.name}? Their login will stop working immediately.`)) return;
    try {
      await api(`/users/${id}`, { method: "DELETE" });
      await loadUsers();
      showAlert("User deleted successfully.", false);
    } catch (error) {
      showAlert(error.message, true);
    }
  }

  document.getElementById("addButton")?.addEventListener("click", openCreate);
  document.getElementById("addOperatorButton")?.addEventListener("click",()=>{openCreate();const role=document.getElementById("role");role.value="operator";role.dispatchEvent(new Event("change",{bubbles:true}));});
  document.getElementById("refreshButton")?.addEventListener("click", loadUsers);
  document.getElementById("closeDialogButton")?.addEventListener("click", () => dialog.close());
  document.getElementById("cancelButton")?.addEventListener("click", () => dialog.close());
  // V835: the page header no longer has its own Logout button (the shared shell
  // provides it). The unguarded lookup threw here and stopped every binding
  // below - Edit buttons and the Save handler - so login details could not be
  // edited. Optional chaining keeps the rest of the page wired.
  document.getElementById("logoutButton")?.addEventListener("click", () => {
    localStorage.removeItem("belm_customer_token");
    window.location.href = "/login";
  });
  const payload = tokenPayload();
  const customerPortalUrl = payload?.portalLink
    ? `${window.location.origin}/login`
    : `${window.location.origin}/login`;
  document.getElementById("customerPortalUrl").textContent = customerPortalUrl;
  document.getElementById("copyLinkButton").dataset.portalUrl = customerPortalUrl;
  document.getElementById("copyLinkButton").addEventListener("click", async () => {
    await navigator.clipboard.writeText(document.getElementById("copyLinkButton").dataset.portalUrl);
    showAlert("Customer portal link copied.", false);
  });
  userList.addEventListener("click", (event) => {
    const edit = event.target.closest("[data-edit]");
    const reset = event.target.closest("[data-reset-password]");
    const remove = event.target.closest("[data-delete]");
    if (edit) openEdit(edit.dataset.edit);
    if (reset) resetUserPassword(reset.dataset.resetPassword);
    if (remove) deleteUser(remove.dataset.delete);
  });

  document.getElementById("technicianList")?.addEventListener("click", (event) => {
    const edit = event.target.closest("[data-edit-technician]");
    const reset = event.target.closest("[data-reset-technician]");
    const remove = event.target.closest("[data-delete-technician]");
    if (edit) openEditTechnician(edit.dataset.editTechnician);
    if (reset) resetTechnicianPassword(reset.dataset.resetTechnician);
    if (remove) deleteTechnician(remove.dataset.deleteTechnician);
  });
  document.getElementById("closePasswordResetDialog")?.addEventListener("click", () => document.getElementById("passwordResetDialog").close());
  document.getElementById("donePasswordResetDialog")?.addEventListener("click", () => document.getElementById("passwordResetDialog").close());
  document.getElementById("copyResetCredentials")?.addEventListener("click", async () => {
    const name = document.getElementById("resetAccountName").textContent;
    const password = document.getElementById("resetTemporaryPassword").value;
    const recovery = document.getElementById("resetRecoveryCode").value;
    const login = document.getElementById("resetLoginUrl").value;
    const text = `${name}\nLogin: ${login}\nTemporary password: ${password}\nRecovery code: ${recovery}`;
    try {
      await navigator.clipboard.writeText(text);
      showAlert("Temporary login credentials copied.", false);
    } catch (_) {
      document.getElementById("resetTemporaryPassword").select();
      showAlert("Could not copy automatically. Temporary password is selected.", true);
    }
  });

  // V1060: staff invite link + staff requests waiting for this company's Admin.
  const STAFF_ROLE_LABELS = { workshop_manager: "Workshop Manager", store_keeper: "Store Keeper", accounts: "Accountant", procurement: "Procurement", operator: "Machine Operator", technician: "Technician" };
  function staffLink(tok) { return `${location.origin}/apply/staff/?c=${tok}`; }
  async function loadStaffInvite() {
    const section = document.getElementById("staffInviteSection");
    if (!section) return;
    try {
      const t = await api("/staff-invite");
      document.getElementById("staffInviteUrl").textContent = staffLink(t.token);
      const r = await api("/staff-requests");
      const box = document.getElementById("staffRequests");
      box.innerHTML = (r.requests || []).length ? r.requests.map((q) => `<div class="user-card"><div><b>${escapeHtml(q.fullName)}</b><small>${escapeHtml(STAFF_ROLE_LABELS[q.requestedRole] || q.requestedRole)} · ${escapeHtml(q.email)} · ${escapeHtml(q.phone)}</small></div><div class="actions"><button class="primary" type="button" data-staff-ok="${escapeHtml(q.id)}">Approve &amp; create login</button><button class="secondary" type="button" data-staff-no="${escapeHtml(q.id)}">Cancel</button></div></div>`).join("") : '<p class="muted">No staff requests waiting.</p>';
      box._reqs = r.requests || [];
    } catch (e) { section.classList.add("hidden"); }
  }
  document.getElementById("copyStaffLink")?.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(document.getElementById("staffInviteUrl").textContent); showAlert("Staff registration link copied. Share it with your people.", false); }
    catch (_) { showAlert("Could not copy automatically — select the link and copy it.", true); }
  });
  document.getElementById("resetStaffLink")?.addEventListener("click", async () => {
    if (!confirm("Create a new staff link? The old link will stop working.")) return;
    try { const t = await api("/staff-invite/reset", { method: "PUT", body: "{}" }); document.getElementById("staffInviteUrl").textContent = staffLink(t.token); showAlert("New staff link created.", false); }
    catch (e) { showAlert(e.message, true); }
  });
  document.getElementById("staffRequests")?.addEventListener("click", async (ev) => {
    const ok = ev.target.closest("[data-staff-ok]"), no = ev.target.closest("[data-staff-no]");
    const box = document.getElementById("staffRequests");
    try {
      if (no) {
        await api(`/staff-requests/${encodeURIComponent(no.dataset.staffNo)}`, { method: "PUT", body: JSON.stringify({ status: "CANCELLED" }) });
        await loadStaffInvite();
      } else if (ok) {
        const q = (box._reqs || []).find((x) => x.id === ok.dataset.staffOk);
        if (!q) return;
        // Approving opens the normal Add user form, pre-filled, so the Admin sets password, access and extra roles there.
        openCreate();
        document.getElementById("name").value = q.fullName;
        document.getElementById("email").value = q.email;
        document.getElementById("phone").value = q.phone;
        const roleSel = document.getElementById("role");
        if ([...roleSel.options].some((o) => o.value === q.requestedRole && !o.disabled)) { roleSel.value = q.requestedRole; applyRolePreset(q.requestedRole); toggleFieldsForRole(); }
        form.dataset.staffRequestId = q.id;
      }
    } catch (e) { showAlert(e.message, true); }
  });
  form.addEventListener("submit", saveUser);
  loadStaffInvite();
  document.getElementById("rosterMachineSelect").addEventListener("change", (event) => {
    const machineId = event.target.value;
    document.getElementById("rosterAddRow").classList.toggle("hidden", !machineId);
    document.getElementById("rosterOperatorLinkRow").hidden = true;
    if (machineId) {
      document.getElementById("rosterOperatorLink").value = `${window.location.origin}/operator/?machine=${machineId}`;
    }
    loadRoster(machineId);
  });

  document.getElementById("copyOperatorLinkButton")?.addEventListener("click", async () => {
    const input = document.getElementById("rosterOperatorLink");
    try {
      await navigator.clipboard.writeText(input.value);
      showAlert("Operator link copied — share it with your operators for this machine.", false);
    } catch (_) {
      input.select();
      showAlert("Could not copy automatically — the link is selected, copy it manually.", true);
    }
  });

  document.getElementById("rosterAddButton").addEventListener("click", async () => {
    const machineId = document.getElementById("rosterMachineSelect").value;
    const name = document.getElementById("rosterName").value.trim();
    const contact = document.getElementById("rosterContact").value.trim();
    const pin = document.getElementById("rosterPin").value.trim();
    if (!machineId) return;
    if (!name || !contact) {
      showAlert("Enter both the operator's name and contact number.", true);
      return;
    }
    if (pin && !/^\d{4,6}$/.test(pin)) {
      showAlert("PIN must be 4–6 digits.", true);
      return;
    }
    try {
      await api(`/machine-operators/${encodeURIComponent(machineId)}`, {
        method: "POST",
        body: JSON.stringify({ name, contact, pin: pin || undefined }),
      });
      document.getElementById("rosterName").value = "";
      document.getElementById("rosterContact").value = "";
      document.getElementById("rosterPin").value = "";
      loadRoster(machineId);
      loadTeamAnalysis();
      loadActivityLog();
      showAlert("Operator added to the roster.", false);
    } catch (error) {
      showAlert(error.message, true);
    }
  });

  document.getElementById("rosterList").addEventListener("click", async (event) => {
    const removeButton = event.target.closest("[data-remove-operator]");
    const pinButton = event.target.closest("[data-set-pin]");
    const machineId = document.getElementById("rosterMachineSelect").value;
    if (pinButton) {
      const newPin = prompt("Enter a 4–6 digit PIN for this operator:");
      if (newPin === null) return;
      if (!/^\d{4,6}$/.test(newPin.trim())) {
        showAlert("PIN must be 4–6 digits.", true);
        return;
      }
      try {
        await api(`/machine-operators/${encodeURIComponent(machineId)}/${pinButton.dataset.setPin}`, {
          method: "PUT",
          body: JSON.stringify({ pin: newPin.trim() }),
        });
        showAlert("Operator PIN saved.", false);
        loadRoster(machineId);
      } catch (error) {
        showAlert(error.message, true);
      }
      return;
    }
    if (!removeButton) return;
    try {
      await api(`/machine-operators/${encodeURIComponent(machineId)}/${removeButton.dataset.removeOperator}`, {
        method: "DELETE",
      });
      loadRoster(machineId);
      loadTeamAnalysis();
      loadActivityLog();
    } catch (error) {
      showAlert(error.message, true);
    }
  });

  loadUsers();
  loadPortalLink();
  loadTeamAnalysis();
  loadRosterMachines();
  loadActivityLog();
})();
