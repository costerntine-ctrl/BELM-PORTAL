(function () {
  const LABELS = { workshop_manager: "Workshop Manager", store_keeper: "Store Keeper", accounts: "Accountant", procurement: "Procurement", operator: "Machine Operator", technician: "Technician" };
  const token = new URLSearchParams(location.search).get("c") || "";
  const form = document.getElementById("staffForm");
  const msg = document.getElementById("msg");
  const bad = document.getElementById("bad");
  function fail(text) { bad.textContent = text; bad.classList.remove("hidden"); }
  async function load() {
    try {
      const r = await fetch("/api/staff-invite?token=" + encodeURIComponent(token), { cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "This invite link is not valid.");
      document.getElementById("title").textContent = "Staff registration — " + d.company;
      document.getElementById("requestedRole").innerHTML = '<option value="">Choose your role…</option>' +
        d.roles.map((x) => `<option value="${x}">${LABELS[x] || x}</option>`).join("");
      form.style.display = "";
    } catch (e) { fail(e.message); }
  }
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    msg.className = "alert hidden";
    const btn = document.getElementById("send");
    btn.disabled = true;
    try {
      const r = await fetch("/api/staff-invite", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token, website: document.getElementById("website").value,
          fullName: document.getElementById("fullName").value.trim(),
          email: document.getElementById("email").value.trim(),
          phone: document.getElementById("phone").value.trim(),
          requestedRole: document.getElementById("requestedRole").value,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Could not send the request.");
      form.style.display = "none";
      const done = document.getElementById("done");
      done.textContent = d.message || "Request sent.";
      done.classList.remove("hidden");
    } catch (e) { msg.textContent = e.message; msg.className = "alert error"; btn.disabled = false; }
  });
  load();
})();
