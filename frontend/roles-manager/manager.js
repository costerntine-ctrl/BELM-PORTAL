(function () {
  const token = localStorage.getItem("belm_admin_token");
  const currentUser = (() => {
    try { return JSON.parse(localStorage.getItem("belm_admin_user") || "{}"); } catch (_) { return {}; }
  })();
  let users = [];
  let roles = [];
  let customers = [];

  // V1064: grouped, explained pages. Keys are unchanged (backend + menus use them).
  const pageGroups = [
    ["Work", [
      ["customers", "Customers & machines", "Customer records, machines and their cards."],
      ["job-cards", "Job Cards", "Job cards, workshop schedule, service & maintenance."],
      ["spare-parts", "Spare parts (Store)", "Inventory, stock in/out, tools register, spare requests."],
      ["suppliers", "Suppliers & Procurement", "Supplier list, purchase records, proforma, purchase orders, delivery tracking."],
    ]],
    ["Money", [
      ["billing", "Billing & Finance", "Proforma, invoices, payments, receipts, expenses."],
      ["bank-manager", "Bank management", "Bank withdrawals and bank audit."],
    ]],
    ["Reports", [
      ["reports", "My Reports & comparisons", "Opens My Reports (only this role's own reports) and the reports & comparisons pages."],
      ["overview", "All Overview", "Company-wide overview across all departments."],
      ["activity-log", "Activity log", "Who did what in the system."],
    ]],
    ["Administration", [
      ["roles", "Roles & system users", "Add users, change roles. Keep for admin only."],
      ["settings", "System settings", "System and notification settings. Keep for admin only."],
      ["checklist-templates", "Checklist templates", "Edit the inspection checklist templates (not the operator's daily check)."],
    ]],
  ];
  const pageOptions = pageGroups.flatMap(([, items]) => items.map(([key, label]) => [key, label]));
  const sensitivePages = ["roles", "settings", "billing", "bank-manager", "overview", "activity-log", "reports", "suppliers"];
  const rolePresets = [
    ["HOD - Workshop", ["customers", "job-cards", "spare-parts", "reports", "checklist-templates"]],
    ["Technician", ["customers", "job-cards", "spare-parts", "checklist-templates"]],
    ["Store Keeper", ["spare-parts"]],
    ["Procurement", ["job-cards", "suppliers", "spare-parts"]],
    ["Finance", ["billing", "reports"]],
    ["Registration", ["customers"]],
    ["Machine Operator", []],
  ];

  // Dark/light mode is handled centrally by admin-sidebar.js (per-admin
  // localStorage preference) — this page no longer sets its own theme or
  // reads/writes a shared company-wide setting.

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
  })[character]);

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
    if (!response.ok) {
      const error = new Error(data?.error || `Request failed (${response.status}).`);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function showAlert(message, error = false) {
    const box = document.getElementById("pageAlert");
    box.textContent = message;
    box.className = `alert${error ? " error" : ""}`;
    box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function formError(id, message) {
    const box = document.getElementById(id);
    box.textContent = message;
    box.className = "alert error";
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

  function roleName(roleId) {
    return roles.find((role) => role.id === roleId)?.name || "";
  }

  function displayRoleName(name) {
    return name === "Engineer" ? "Workshop Manager" : (name || "");
  }

  function isTechnicianRole(roleId) {
    return roleName(roleId) === "Technician";
  }

  function renderRoleOptions(selected = "") {
    return `<option value="">Select role…</option>${roles.map((role) =>
      `<option value="${escapeHtml(role.id)}" ${role.id === selected ? "selected" : ""}>${escapeHtml(displayRoleName(role.name))}</option>`
    ).join("")}`;
  }

  function renderUserRoleCheckboxes(selectedIds = []) {
    document.getElementById("userRoles").innerHTML = roles.map((role) =>
      `<label class="check-option"><input type="checkbox" value="${escapeHtml(role.id)}" ${selectedIds.includes(role.id) ? "checked" : ""}> ${escapeHtml(displayRoleName(role.name))}</label>`
    ).join("");
  }

  function selectedUserRoleIds() {
    return [...document.querySelectorAll("#userRoles input:checked")].map((input) => input.value);
  }

  function renderCustomerOptions(selected = "") {
    // V1063: only customers where BELM is the Service Provider (plus the one already assigned).
    const eligible = customers.filter((customer) => customer.id === selected || (Number(customer.is_active ?? 1) !== 0 && !customer.isMachineryAdmin));
    return `<option value="">Select customer (BELM is Service Provider)…</option>${eligible.map((customer) =>
      `<option value="${escapeHtml(customer.id)}" ${customer.id === selected ? "selected" : ""}>${escapeHtml(customer.name)}</option>`
    ).join("")}`;
  }

  function updateMetrics() {
    document.getElementById("roleCount").textContent = roles.length.toLocaleString();
    document.getElementById("userCount").textContent = users.length.toLocaleString();
    document.getElementById("technicianCount").textContent = users.filter((user) => (user.roleNames || [user.role?.name]).includes("Technician")).length.toLocaleString();
    document.getElementById("activeCount").textContent = users.filter((user) => Number(user.isActive) === 1).length.toLocaleString();
  }

  function renderRoles() {
    const panel = document.getElementById("rolesPanel");
    if (!roles.length) {
      panel.innerHTML = '<div class="empty">No roles found.</div>';
      return;
    }
    panel.innerHTML = roles.map((role) => {
      const builtIn = ["Super Admin", "Technician"].includes(role.name);
      const pageList = role.name === "Super Admin"
        ? ["Full dashboard access"]
        : (role.allowedPages || []).length
          ? (role.allowedPages || []).map((page) => {
            const normalized = page === "service-requests" ? "job-cards" : page;
            return pageOptions.find(([key]) => key === normalized)?.[1] || normalized;
          }).filter((value, index, list) => list.indexOf(value) === index)
          : ["Technician app only / no admin dashboard pages"];
      const shown = pageList.slice(0, 6);
      const more = pageList.length - shown.length;
      const chips = shown.map((label) => `<li>${escapeHtml(label)}</li>`).join("") + (more > 0 ? `<li class="more">+${more} more</li>` : "");
      const displayName = displayRoleName(role.name);
      const initials = displayName.replace(/[^A-Za-z ]/g, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "R";
      return `<article class="role-card${builtIn ? " built-in" : ""}">
        <header class="role-card-head"><span class="role-avatar" aria-hidden="true">${escapeHtml(initials)}</span>
          <div><h3>${escapeHtml(displayName)}</h3><small>${role.name === "Super Admin" ? "All pages" : `${(role.allowedPages || []).length} page${(role.allowedPages || []).length === 1 ? "" : "s"}`}</small></div></header>
        <ul class="role-chips">${chips}</ul>
        ${builtIn
          ? '<span class="badge">Built-in role</span>'
          : `<button class="ghost" data-edit-role="${escapeHtml(role.id)}" type="button">Edit role access</button>`}
      </article>`;
    }).join("");
  }

  function renderUsers() {
    const query = document.getElementById("searchInput").value.trim().toLowerCase();
    const filtered = users.filter((user) => {
      const rawRoles = user.roleNames || [user.role?.name];
      const roleAliases = rawRoles.flatMap((name) => name === "Engineer"
        ? ["Engineer", "Workshop Manager"]
        : (name === "Workshop Manager" ? ["Workshop Manager", "Engineer"] : [name]));
      return [user.name, user.email, ...rawRoles, ...roleAliases, user.assignedCustomer?.name]
        .some((value) => String(value || "").toLowerCase().includes(query));
    });
    const panel = document.getElementById("usersPanel");
    if (!filtered.length) {
      panel.className = "empty";
      panel.textContent = query ? "No system users match this search." : "No system users found.";
      return;
    }
    panel.className = "table-wrap";
    panel.innerHTML = `<table>
      <thead><tr><th>Name</th><th>Email / phone</th><th>Role(s)</th><th>Assigned customer</th><th>Status</th><th></th></tr></thead>
      <tbody>${filtered.map((user) => {
        const isSelf = user.id === currentUser.id;
        const roleLabel = (user.roleNames && user.roleNames.length ? user.roleNames : [user.role?.name || "—"]).map(displayRoleName).join(", ");
        return `<tr>
          <td><div class="user-cell"><span class="user-avatar" aria-hidden="true">${escapeHtml(String(user.name || "?").trim().charAt(0).toUpperCase())}</span><strong>${escapeHtml(user.name)}</strong>${isSelf ? ' <span class="badge">You</span>' : ""}</div></td>
          <td><div>${escapeHtml(user.email)}</div><div class="muted">${escapeHtml(user.phone || "—")}</div></td>
          <td><span class="role-pills">${roleLabel.split(", ").map((r) => `<span class="role-pill">${escapeHtml(r)}</span>`).join("")}</span></td>
          <td>${escapeHtml(user.assignedCustomer?.name || ((user.roleNames || [user.role?.name]).includes("Technician") ? "Not assigned" : "BELM staff"))}</td>
          <td><span class="badge ${Number(user.isActive) === 1 ? "" : "off"}">${Number(user.isActive) === 1 ? "Active" : "Inactive"}</span></td>
          <td><div class="row-actions">
            <button data-edit-user="${escapeHtml(user.id)}">Edit login / role</button>
            <button data-reset-password="${escapeHtml(user.id)}">Reset password</button>
            ${isSelf ? "" : `<button class="delete" data-delete-user="${escapeHtml(user.id)}">Delete</button>`}
          </div></td>
        </tr>`;
      }).join("")}</tbody>
    </table>`;
  }

  async function load() {
    if (!token) {
      window.location.href = "/admin/login";
      return;
    }
    try {
      [users, roles, customers] = await Promise.all([
        api("/users"),
        api("/users/roles"),
        api("/customers"),
      ]);
      updateMetrics();
      const pageParams = new URLSearchParams(window.location.search);
      const roleParam = pageParams.get("role");
      const technicianFocus = pageParams.get("technical") === "1" && roleParam === "Technician";
      if (!technicianFocus) renderRoles();
      if (roleParam) {
        document.getElementById("searchInput").value = roleParam;
        const heading = document.querySelector("h1, .page-title h1, header h1");
        if (heading && roleParam === "Technician") heading.textContent = "TECHNICAL DEP — Technicians";
        if (heading && roleParam === "Engineer") heading.textContent = "TECHNICAL DEP — Workshop Managers";
      }
      renderUsers();
      const openParam = new URLSearchParams(window.location.search).get("open");
      if (openParam === "addRole") openRole();
      if (openParam === "addUser") openUser();
    } catch (error) {
      document.getElementById("usersPanel").className = "empty";
      document.getElementById("usersPanel").innerHTML = `${escapeHtml(error.message)}<br><a href="/admin/login">Go to admin login</a>`;
      showAlert(error.message, true);
    }
  }

  function updateCustomerField() {
    const technician = selectedUserRoleIds().some(isTechnicianRole);
    document.getElementById("customerField").classList.toggle("hidden", !technician);
    document.getElementById("assignedCustomer").required = technician;
    if (!technician) document.getElementById("assignedCustomer").value = "";
  }

  function openUser(user = null) {
    document.getElementById("userForm").reset();
    document.getElementById("userId").value = user?.id || "";
    document.getElementById("userDialogTitle").textContent = user ? `Edit login & role — ${user.name}` : "Add system user";
    document.getElementById("userName").value = user?.name || "";
    document.getElementById("userPhone").value = user?.phone || "";
    document.getElementById("userEmail").value = user?.email || "";
    document.getElementById("userRoles").innerHTML = "";
    renderUserRoleCheckboxes(user?.roleIds || (user?.role?.id ? [user.role.id] : []));
    document.getElementById("assignedCustomer").innerHTML = renderCustomerOptions(user?.assignedCustomer?.id || "");
    document.getElementById("userActive").checked = user ? Number(user.isActive) === 1 : true;
    document.getElementById("emailField").classList.remove("hidden");
    document.getElementById("passwordField").classList.toggle("hidden", Boolean(user));
    document.getElementById("userEmail").required = true;
    document.getElementById("userPassword").required = !user;
    document.getElementById("userFormAlert").className = "alert error hidden";
    updateCustomerField();
    if (!user) generatePassword();
    document.getElementById("userDialog").showModal();
  }

  function generatePassword() {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
    const values = crypto.getRandomValues(new Uint32Array(12));
    document.getElementById("userPassword").value = Array.from(values, (value) => alphabet[value % alphabet.length]).join("");
  }

  function showUserCredentials(user, credentials) {
    const loginUrl = credentials.loginUrl || `${window.location.origin}/login`;
    document.getElementById("credentialsTitle").textContent = `Copy login — ${user.name}`;
    document.getElementById("systemCredentialEmail").value = user.email;
    document.getElementById("systemCredentialPassword").value = credentials.temporaryPassword || credentials.newPassword || "";
    document.getElementById("systemCredentialRecovery").value = credentials.recoveryCode || "";
    document.getElementById("systemCredentialLink").value = loginUrl;
    document.getElementById("openSystemLogin").href = loginUrl;
    document.getElementById("userCredentialsDialog").showModal();
  }

  async function saveUser(event) {
    event.preventDefault();
    const id = document.getElementById("userId").value;
    const payload = {
      name: document.getElementById("userName").value.trim(),
      email: document.getElementById("userEmail").value.trim(),
      phone: document.getElementById("userPhone").value.trim(),
      roleIds: selectedUserRoleIds(),
      assignedCustomerId: document.getElementById("assignedCustomer").value || null,
      isActive: document.getElementById("userActive").checked,
    };
    if (payload.roleIds.length === 0) {
      formError("userFormAlert", "Select at least one role.");
      return;
    }
    if (!id) {
      payload.password = document.getElementById("userPassword").value;
    } else {
      const confirmation = await window.belmConfirmEdit({
        title: "Save user changes?",
        message: `Confirm login, role and access changes for ${payload.name} with the Edit PIN or your current admin password.`,
        allowPassword: true,
      });
      if (!confirmation) return;
      Object.assign(payload, confirmation);
    }
    const button = document.getElementById("saveUserButton");
    button.disabled = true;
    button.textContent = "Saving…";
    try {
      const result = await api(id ? `/users/${id}` : "/users", {
        method: id ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      document.getElementById("userDialog").close();
      await load();
      if (id) {
        showAlert("User login, role and access changed successfully.");
      } else {
        showUserCredentials(
          { name: payload.name, email: payload.email },
          {
            ...result,
            temporaryPassword: result.temporaryPassword || payload.password,
          }
        );
        showAlert("System user added with role-limited access.");
      }
    } catch (error) {
      formError("userFormAlert", error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Save user";
    }
  }

  function renderAllowedPages(selected = []) {
    const has = (key) => selected.includes(key) || (key === "job-cards" && selected.includes("service-requests"));
    const presets = `<div style="grid-column:1/-1;display:flex;flex-wrap:wrap;gap:6px;align-items:center"><small>Quick setup:</small>${rolePresets.map(([label], index) =>
      `<button type="button" class="ghost" data-role-preset="${index}" style="padding:4px 10px;font-size:12px;min-height:0">${escapeHtml(label)}</button>`).join("")}</div>`;
    const groups = pageGroups.map(([title, items]) =>
      `<div style="grid-column:1/-1;margin-top:8px"><b>${escapeHtml(title)}</b></div>` + items.map(([key, label, hint]) =>
        `<label class="check-option" title="${escapeHtml(hint)}"><input type="checkbox" value="${escapeHtml(key)}" ${has(key) ? "checked" : ""}> <span>${escapeHtml(label)}<small style="display:block;opacity:.7;font-weight:400">${escapeHtml(hint)}</small></span></label>`).join("")
    ).join("");
    document.getElementById("allowedPages").innerHTML = presets + groups + '<p id="roleAccessWarning" class="alert error hidden" style="grid-column:1/-1"></p>';
    updateRoleWarning();
  }

  function updateRoleWarning() {
    const box = document.getElementById("roleAccessWarning");
    if (!box) return;
    const name = document.getElementById("roleName").value.toLowerCase();
    const checked = [...document.querySelectorAll("#allowedPages input:checked")].map((input) => input.value);
    const risky = checked.filter((key) => sensitivePages.includes(key));
    const operatorLike = /operator|driver/.test(name);
    const lines = [];
    if (operatorLike && risky.length) lines.push("A Machine Operator normally needs no admin pages: his work is in the Operator dashboard (daily checklist, fuel, reports, machine). Remove: " + risky.map((key) => pageOptions.find(([k]) => k === key)?.[1] || key).join(", ") + ".");
    if (checked.some((key) => ["roles", "settings"].includes(key)) && !/admin|coordinator|system/.test(name)) lines.push("Roles & system users / System settings let this role change other users and system settings.");
    box.textContent = lines.join(" ");
    box.classList.toggle("hidden", lines.length === 0);
  }

  function openRole(role = null) {
    document.getElementById("roleForm").reset();
    document.getElementById("roleId").value = role?.id || "";
    document.getElementById("roleDialogTitle").textContent = role ? `Edit role — ${role.name}` : "Add role";
    document.getElementById("roleName").value = role?.name || "";
    document.getElementById("roleFormAlert").className = "alert error hidden";
    renderAllowedPages(role?.allowedPages || []);
    document.getElementById("roleDialog").showModal();
  }

  async function saveRole(event) {
    event.preventDefault();
    const id = document.getElementById("roleId").value;
    const payload = {
      name: document.getElementById("roleName").value.trim(),
      allowedPages: [...document.querySelectorAll("#allowedPages input:checked")].map((input) => input.value),
      permissions: {},
    };
    if (id) {
      const confirmation = await window.belmConfirmEdit({
        title: "Save role changes?",
        message: `Confirm changes to the "${payload.name}" role's access.`,
      });
      if (!confirmation) return;
      Object.assign(payload, confirmation);
    }
    const button = document.getElementById("saveRoleButton");
    button.disabled = true;
    button.textContent = "Saving…";
    try {
      await api(id ? `/users/roles/${id}` : "/users/roles", {
        method: id ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      document.getElementById("roleDialog").close();
      await load();
      showAlert(id ? "Role access updated successfully." : "New role added successfully.");
    } catch (error) {
      formError("roleFormAlert", error.message);
    } finally {
      button.disabled = false;
      button.textContent = "Save role";
    }
  }

  async function resetPassword(id) {
    const user = users.find((item) => item.id === id);
    if (!user) return;
    const confirmation = await window.belmConfirmEdit({
      title: "Reset password?",
      message: `Choose a generated or custom password for ${user.name}. The old password will stop working.`,
      passwordChoice: true,
      allowPassword: true,
    });
    if (!confirmation) return;
    try {
      const result = await api(`/users/${id}/reset-password`, { method: "PUT", body: JSON.stringify(confirmation) });
      showUserCredentials(user, result);
      showAlert("New login credentials generated. Copy them before closing the window.");
    } catch (error) {
      showAlert(error.message, true);
    }
  }

  async function deleteUser(id) {
    const user = users.find((item) => item.id === id);
    if (!user) return;
    const confirmation = await window.belmConfirmDelete({
      title: "Delete system user?",
      message: `Delete system user ${user.name}? The record will move to the Recycle Bin.`,
    });
    if (!confirmation) return;
    try {
      await api(`/users/${id}`, { method: "DELETE", body: JSON.stringify(confirmation) });
      await load();
      showAlert("System user moved to the Recycle Bin.");
    } catch (error) {
      showAlert(error.message, true);
    }
  }

  document.getElementById("addUserButton").addEventListener("click", () => openUser());
  document.getElementById("allowedPages").addEventListener("click", (event) => {
    const preset = event.target.closest("[data-role-preset]");
    if (!preset) return;
    const keys = rolePresets[Number(preset.dataset.rolePreset)][1];
    document.querySelectorAll("#allowedPages input[type=checkbox]").forEach((input) => { input.checked = keys.includes(input.value); });
    updateRoleWarning();
  });
  document.getElementById("allowedPages").addEventListener("change", updateRoleWarning);
  document.getElementById("roleName").addEventListener("input", updateRoleWarning);
  document.getElementById("addRoleButton").addEventListener("click", () => openRole());
  document.getElementById("refreshButton").addEventListener("click", load);
  document.getElementById("searchInput").addEventListener("input", renderUsers);
  document.getElementById("userRoles").addEventListener("change", updateCustomerField);
  document.getElementById("generatePassword").addEventListener("click", generatePassword);
  document.getElementById("copySystemCredentials").addEventListener("click", () => {
    copyText(
      `Email: ${document.getElementById("systemCredentialEmail").value}\nTemporary password: ${document.getElementById("systemCredentialPassword").value}\nRecovery code: ${document.getElementById("systemCredentialRecovery").value}\nLogin: ${document.getElementById("systemCredentialLink").value}`,
      "System-user login credentials copied."
    );
  });
  document.getElementById("copySystemPassword").addEventListener("click", () => {
    copyText(document.getElementById("systemCredentialPassword").value, "Temporary password copied.");
  });
  document.getElementById("userForm").addEventListener("submit", saveUser);
  document.getElementById("roleForm").addEventListener("submit", saveRole);
  document.querySelectorAll("[data-close]").forEach((button) =>
    button.addEventListener("click", () => document.getElementById(button.dataset.close).close()));
  document.getElementById("rolesPanel").addEventListener("click", (event) => {
    const edit = event.target.closest("[data-edit-role]");
    if (edit) openRole(roles.find((role) => role.id === edit.dataset.editRole));
  });
  document.getElementById("usersPanel").addEventListener("click", (event) => {
    const edit = event.target.closest("[data-edit-user]");
    const reset = event.target.closest("[data-reset-password]");
    const remove = event.target.closest("[data-delete-user]");
    if (edit) openUser(users.find((user) => user.id === edit.dataset.editUser));
    if (reset) resetPassword(reset.dataset.resetPassword);
    if (remove) deleteUser(remove.dataset.deleteUser);
  });

  load();
})();
