// Enquiry form: renders the Wix Forms "Enquiry" form in the site's design and submits it to Wix.
// Fields come from the form's schema, so edits made in the Wix dashboard show up here.
import { createFormStore, FORM_ERROR } from "/js/wix/form-store.js";

const FORM_ID = "18f54f5c-8a4e-4588-a38f-c84921a48f12";

const formEl = document.getElementById("enquiry");
const fieldsEl = document.getElementById("enq-fields");
const noteEl = document.getElementById("form-note");
const btn = document.getElementById("enq-submit");
const btnLabel = document.getElementById("enq-submit-label");

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const INPUT_TYPES = { email: "email", url: "url", phone: "tel", password: "password", number: "number", date: "date", time: "time", datetime: "datetime-local" };
const HALF_WIDTH = new Set(["text", "phone"]);

let builtFor = "";
let pendingLoan = null;

const store = createFormStore({ formId: FORM_ID });

function autocompleteFor(f) {
  if (f.control === "email") return "email";
  if (f.control === "phone") return "tel";
  if (f.identifier === "CONTACTS_FIRST_NAME") return "name";
  return "off";
}

function fieldHtml(f, v) {
  const id = "q-" + f.target;
  const mark = f.required ? ' <span aria-hidden="true">*</span>' : "";
  const label = '<label for="' + esc(id) + '"' + (f.showLabel === false ? ' class="sr-only"' : "") + ">" + esc(f.label) + mark + "</label>";
  const common = 'id="' + esc(id) + '" name="' + esc(f.target) + '"' + (f.required ? " required" : "") + (f.readOnly ? " disabled" : "");
  let control;
  switch (f.control) {
    case "textarea": {
      const max = f.validation && f.validation.maxLength ? ' maxlength="' + f.validation.maxLength + '"' : "";
      control = "<textarea " + common + max + ' placeholder="' + esc(f.placeholder || "") + '">' + esc(v || "") + "</textarea>";
      break;
    }
    case "select":
      control = "<select " + common + ">" + (f.choices || []).map((c) =>
        '<option value="' + esc(c.value) + '"' + (v === c.value ? " selected" : "") + ">" + esc(c.label) + "</option>").join("") + "</select>";
      break;
    case "checkbox":
      control = '<input type="checkbox" ' + common + (v === true ? " checked" : "") + ">";
      break;
    default: {
      const ph = f.placeholder || (f.control === "phone" ? "0400 000 000" : "");
      control = '<input type="' + (INPUT_TYPES[f.control] || "text") + '" ' + common + ' value="' + esc(v || "") + '" placeholder="' + esc(ph) + '" autocomplete="' + autocompleteFor(f) + '">';
    }
  }
  const hint = f.description ? '<p class="hint">' + esc(f.description) + "</p>" : "";
  return '<div class="field' + (HALF_WIDTH.has(f.control) ? "" : " full") + '" data-target="' + esc(f.target) + '">' + label + control + hint + '<p class="field-err" role="alert"></p></div>';
}

function applyLoan(loan) {
  const select = [...fieldsEl.querySelectorAll("select")].find((s) => [...s.options].some((o) => o.value === loan));
  if (!select) return;
  select.value = loan;
  store.setValue(select.name, loan);
}

window.sdfPrefillLoan = (loan) => {
  pendingLoan = loan;
  if (builtFor) applyLoan(loan);
};

function showThanks(outcome) {
  if (outcome.url) {
    if (outcome.newTab) window.open(outcome.url, "_blank", "noopener"); else location.assign(outcome.url);
    return;
  }
  const lines = (outcome.message || "Thanks! We'll reply within one business day.").split("\n").filter(Boolean);
  formEl.innerHTML = '<div class="thanks" role="status"><span class="thanks-icon" aria-hidden="true">✓</span><h3>Enquiry sent</h3>' +
    lines.map((l) => "<p>" + esc(l) + "</p>").join("") + "</div>";
}

function render(s) {
  if (s.outcome) { showThanks(s.outcome); return; }

  if (!s.form) {
    btn.disabled = true;
    noteEl.className = "form-note" + (s.errors[FORM_ERROR] ? " err" : "");
    noteEl.textContent = s.errors[FORM_ERROR]
      ? "The form didn't load. Please call or email us instead."
      : "Loading the form…";
    return;
  }

  if (s.closed) {
    fieldsEl.innerHTML = "";
    btn.hidden = true;
    noteEl.className = "form-note";
    noteEl.textContent = s.form.disabledMessage || "We're not taking enquiries online right now. Please call or email us.";
    return;
  }

  const stepId = s.form.steps && s.form.steps[s.step] ? s.form.steps[s.step].id : null;
  const fields = s.form.fields.filter((f) => !stepId || !f.stepId || f.stepId === stepId);
  const key = fields.map((f) => f.target).join("|");
  if (key !== builtFor) {
    fieldsEl.innerHTML = fields.map((f) => fieldHtml(f, s.values[f.target])).join("");
    builtFor = key;
    // A select shows its first choice; make sure the store holds the same value.
    fieldsEl.querySelectorAll("select").forEach((sel) => { if (!s.values[sel.name]) store.setValue(sel.name, sel.value); });
    if (pendingLoan) applyLoan(pendingLoan);
  }

  fieldsEl.querySelectorAll(".field").forEach((div) => {
    const err = s.errors[div.dataset.target];
    const ctl = div.querySelector("input, select, textarea");
    div.querySelector(".field-err").textContent = err || "";
    if (ctl) { if (err) ctl.setAttribute("aria-invalid", "true"); else ctl.removeAttribute("aria-invalid"); }
  });

  noteEl.className = "form-note" + (s.errors[FORM_ERROR] ? " err" : "");
  noteEl.textContent = s.errors[FORM_ERROR] || "";
  btn.disabled = !!s.loading;
  btn.setAttribute("aria-busy", s.loading ? "true" : "false");
  btnLabel.textContent = s.loading ? "Sending…" : (s.form.submitText || "Send enquiry");
}

// Wix wants phones in international form (+61…). Visitors type local numbers like 0412 345 678,
// so convert those for the store while the field keeps showing what they typed.
function toIntlPhone(v) {
  const d = String(v || "").replace(/[^0-9+]/g, "");
  if (!d || d.startsWith("+")) return d;
  if (d.startsWith("61") && d.length >= 11) return "+" + d;
  if (d.startsWith("0")) return "+61" + d.slice(1);
  return "+61" + d;
}

formEl.addEventListener("input", (e) => {
  const t = e.target;
  if (!t.name) return;
  const v = t.type === "checkbox" ? t.checked : t.type === "tel" ? toIntlPhone(t.value) : t.value;
  store.setValue(t.name, v);
});
formEl.addEventListener("change", (e) => {
  const t = e.target;
  if (t.tagName === "SELECT") store.setValue(t.name, t.value);
});
formEl.addEventListener("focusout", (e) => { if (e.target.name) store.validate(e.target.name); });
formEl.addEventListener("submit", (e) => {
  e.preventDefault();
  const s = store.getState();
  if (s.form && s.form.steps && s.step < s.form.steps.length - 1) store.next(e); else store.submit(e);
});

store.subscribe(render);
render(store.getState());
store.start();