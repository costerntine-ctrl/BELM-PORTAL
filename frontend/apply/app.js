const form = document.getElementById("applicationForm");
const applicationType = document.getElementById("applicationType");
const customerFields = document.getElementById("customerFields");
const userFields = document.getElementById("userFields");
const errorBox = document.getElementById("formError");
const submitButton = document.getElementById("submitButton");

function setSectionEnabled(section, enabled) {
  section.classList.toggle("hidden", !enabled);
  section.querySelectorAll("input, select, textarea").forEach(field => {
    field.disabled = !enabled;
    if (field.dataset.required !== undefined) field.required = enabled;
  });
}

function updateRegistrationType() {
  const isCustomer = applicationType.value === "CUSTOMER";
  setSectionEnabled(customerFields, isCustomer);
  setSectionEnabled(userFields, !isCustomer);
}

applicationType.addEventListener("change", updateRegistrationType);
updateRegistrationType();

// V1057: logo (small PNG for the card) + faded JPEG copy used as the watermark of PDF reports.
function readLogo(file) {
  return new Promise((resolve, reject) => {
    if (!file || String(file.type || "").indexOf("image/") !== 0) return reject(new Error("Upload your company logo (an image file)."));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the logo."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Could not open the logo image."));
      img.onload = () => {
        const draw = (max, fill, alpha) => {
          const scale = Math.min(1, max / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          const c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(img.naturalWidth * scale)); c.height = Math.max(1, Math.round(img.naturalHeight * scale));
          const g = c.getContext("2d");
          if (fill) { g.fillStyle = "#ffffff"; g.fillRect(0, 0, c.width, c.height); }
          g.globalAlpha = alpha; g.drawImage(img, 0, 0, c.width, c.height);
          return c;
        };
        resolve({
          logoData: draw(320, false, 1).toDataURL("image/png"),
          watermarkData: draw(1000, true, 0.13).toDataURL("image/jpeg", 0.85).replace(/^data:image\/jpeg;base64,/, "")
        });
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}
const logoInput = document.getElementById("companyLogo"), logoPreview = document.getElementById("logoPreview");
logoInput.addEventListener("change", () => {
  const f = logoInput.files[0];
  if (!f) { logoPreview.hidden = true; return; }
  logoPreview.src = URL.createObjectURL(f); logoPreview.hidden = false;
});

function showError(message) {
  errorBox.textContent = message;
  errorBox.classList.remove("hidden");
  errorBox.scrollIntoView({ behavior: "smooth", block: "center" });
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  errorBox.classList.add("hidden");
  if (!form.reportValidity()) return;

  const data = Object.fromEntries(new FormData(form).entries());
  delete data.consent; delete data.companyLogo;
  if (applicationType.value === "CUSTOMER") {
    try { Object.assign(data, await readLogo(document.getElementById("companyLogo").files[0])); }
    catch (error) { return showError(error.message || "Upload your company logo."); }
  }

  submitButton.disabled = true;
  submitButton.textContent = "Submitting registration…";
  try {
    const response = await fetch("/api/applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Could not submit the application.");

    document.getElementById("referenceNo").textContent = result.reference || "SUBMITTED";
    document.getElementById("applicationCard").classList.add("hidden");
    document.getElementById("successCard").classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  } catch (error) {
    showError(error.message || "Could not submit the application. Try again.");
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Submit registration request";
  }
});

// V1059: staff choose their real role; the administrator only accepts (and can add more roles in Roles & Users).
(async function loadStaffRoles() {
  const select = document.getElementById("requestedRole");
  if (!select) return;
  const label = name => name === "Workshop Manager" ? "HOD - WORKSHOP" : name;
  try {
    const response = await fetch("/api/applications?action=staff-roles");
    const result = await response.json();
    if (!response.ok || !Array.isArray(result.roles) || !result.roles.length) throw new Error("none");
    select.innerHTML = '<option value="">Select your role</option>' + result.roles.map(name => `<option value="${name.replace(/"/g, "&quot;")}">${label(name)}</option>`).join("");
  } catch (_) {
    select.innerHTML = '<option value="">Roles could not be loaded - refresh the page</option>';
  }
})();
