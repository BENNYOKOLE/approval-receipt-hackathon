"use strict";
const Core = window.ApprovalCore;
const KEY = "approvalReceipt.v1";
const WALK_KEY = "approvalReceipt.walkthrough.v1";
let state = null;
let selectedId = null;
let requestQuery = "";
let requestFilter = "all";
let auditQuery = "";

function toast(message, kind) {
  const box = document.querySelector("#toasts");
  if (!box) return;
  const el = document.createElement("div");
  el.className = "toast " + (kind || "ok");
  el.textContent = message;
  box.appendChild(el);
  setTimeout(() => el.classList.add("show"), 10);
  setTimeout(() => { el.classList.remove("show"); setTimeout(() => el.remove(), 300); }, 4200);
}
window.toast = toast;

function trackEvent(name) {
  window.__arEvents = window.__arEvents || [];
  window.__arEvents.push({ name, at: new Date().toISOString() });
  try {
    const key = "approvalReceipt.events.v1";
    const counts = JSON.parse(localStorage.getItem(key) || "{}");
    counts[name] = (counts[name] || 0) + 1;
    localStorage.setItem(key, JSON.stringify(counts));
  } catch (e) { /* local only, never blocks the action */ }
}
window.trackEvent = trackEvent;

function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem("approvalReceipt.theme", theme); } catch (e) {}
  const btn = document.querySelector("#theme-toggle");
  if (btn) btn.textContent = theme === "dark" ? "Light" : "Dark";
}

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));
const money = (r) => r.currency + " " + Number(r.amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function save() { localStorage.setItem(KEY, JSON.stringify(state)); }

async function seed() {
  const inDays = (d) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 16);
  state = {
    suppliers: [
      { name: "Northwind Studio", bankDetails: "GB29NWBK6016133192684821" },
      { name: "Brightline Hosting", bankDetails: "US64SVBKUS6S3300958879034" },
      { name: "Cedar Legal", bankDetails: "GB33BUKB2020155555551102" },
    ],
    requests: [],
    audit: [],
  };
  const mk = async (terms, status) => {
    const req = { id: "req_" + (state.requests.length + 1), ...terms, status, hash: await Core.hashTerms(terms), approvedTerms: null, approvedHash: null, changed: [] };
    state.requests.push(req);
    await Core.appendAudit(state, "created", req.id, "Created " + terms.actionType + " for " + terms.recipient + ", " + money(terms) + ", bank " + Core.maskBank(terms.bankDetails) + ", terms hash " + req.hash.slice(0, 16));
    return req;
  };
  const clean = await mk({ actionType: "Pay supplier invoice", amount: 1250, currency: "USD", recipient: "Northwind Studio", bankDetails: "GB29NWBK6016133192684821", reason: "March design invoice 1042", expiry: inDays(3) }, "pending");
  const fraud = await mk({ actionType: "Pay supplier invoice", amount: 389, currency: "USD", recipient: "Brightline Hosting", bankDetails: "US11SVBKUS6S3300958877710", reason: "Annual hosting renewal, bank updated by email", expiry: inDays(2) }, "pending");
  await Core.appendAudit(state, "bank_change_frozen", fraud.id, "Bank details " + Core.maskBank(fraud.bankDetails) + " differ from saved record " + Core.maskBank("US64SVBKUS6S3300958879034") + ". Approval frozen pending human sign-off.");
  const changed = await mk({ actionType: "Pay contractor", amount: 480, currency: "USD", recipient: "Cedar Legal", bankDetails: "GB33BUKB2020155555551102", reason: "Contract review, fixed fee", expiry: inDays(4) }, "approved");
  changed.approvedTerms = { actionType: changed.actionType, amount: changed.amount, currency: changed.currency, recipient: changed.recipient, bankDetails: changed.bankDetails, reason: changed.reason, expiry: changed.expiry };
  changed.approvedHash = changed.hash;
  await Core.appendAudit(state, "approved", changed.id, "Approved exact terms hash " + changed.hash.slice(0, 16) + " for " + money(changed) + " to Cedar Legal.");
  changed.amount = 640;
  changed.hash = await Core.hashTerms(changed);
  changed.changed = ["amount"];
  changed.status = "void";
  await Core.appendAudit(state, "changed", changed.id, "Amount changed from USD 480.00 to USD 640.00 after approval.");
  await Core.appendAudit(state, "void", changed.id, "Approval void. Approved hash " + changed.approvedHash.slice(0, 16) + " no longer matches current hash " + changed.hash.slice(0, 16) + ". New approval required.");
  selectedId = clean.id;
  save();
}

function statusOf(req) {
  const { mismatch } = Core.bankMismatch(req, state.suppliers);
  if (req.status === "pending" && mismatch) return "frozen";
  if (req.status === "pending" && Core.isExpired(req)) return "expired";
  return req.status;
}

function render() {
  const counts = { pending: 0, approved: 0, frozen: 0, void: 0 };
  state.requests.forEach((r) => { const s = statusOf(r); if (counts[s] != null) counts[s]++; });
  $("#stats").innerHTML = [
    [state.requests.length, "Approval requests"], [counts.pending, "Waiting for approval"],
    [counts.frozen, "Frozen bank changes"], [state.audit.length, "Audit events, hash-chained"],
  ].map(([n, label]) => `<div class="stat"><b>${n}</b><span>${label}</span></div>`).join("");

  const visible = Core.filterRequests(state.requests, requestQuery, requestFilter, statusOf);
  $("#request-list").innerHTML = visible.length ? visible.map((r) => {
    const s = statusOf(r);
    return `<button type="button" class="request ${r.id === selectedId ? "selected" : ""}" data-select="${r.id}">
      <b>${esc(r.recipient)}, ${esc(money(r))}</b>
      <small>${esc(r.actionType)}. ${esc(r.reason)}</small><br>
      <span class="badge ${s}">${s.toUpperCase()}</span>
    </button>`;
  }).join("") : `<div class="empty"><p>No requests match this search.</p><button type="button" class="btn small" id="clear-request-filter">Clear search and filters</button></div>`;
  const clearBtn = $("#clear-request-filter");
  if (clearBtn) clearBtn.addEventListener("click", () => {
    requestQuery = ""; requestFilter = "all";
    const input = $("#request-search"); if (input) input.value = "";
    document.querySelectorAll("[data-filter]").forEach((c) => c.classList.toggle("active", c.dataset.filter === "all"));
    render();
  });
  document.querySelectorAll("[data-select]").forEach((el) =>
    el.addEventListener("click", () => { selectedId = el.dataset.select; render(); }));

  $("#supplier-list").innerHTML = state.suppliers.map((s) =>
    `<div class="supplier"><span>${esc(s.name)}</span><strong>${esc(Core.maskBank(s.bankDetails))}</strong></div>`).join("");

  renderDetail();
  renderAudit();
}

function field(label, value, changed) {
  return `<p><strong>${label}:</strong> ${changed ? `<span class="changed">${esc(value)}</span>` : esc(value)}</p>`;
}

function renderDetail() {
  const req = state.requests.find((r) => r.id === selectedId) || state.requests[0];
  if (!req) { $("#detail").innerHTML = "<p>No requests yet.</p>"; return; }
  selectedId = req.id;
  const s = statusOf(req);
  const { saved, mismatch } = Core.bankMismatch(req, state.suppliers);
  const changed = req.changed || [];
  let alert = "";
  if (s === "frozen") alert = `<div class="alert frozen">Frozen. Bank details ${esc(Core.maskBank(req.bankDetails))} differ from the saved record for ${esc(req.recipient)} (${esc(Core.maskBank(saved.bankDetails))}). Approval stays blocked until a human confirms the change through a separate channel.</div>`;
  if (s === "void") alert = `<div class="alert void">Approval void. Terms changed after approval, highlighted below. The approved hash no longer matches. A new approval is required.</div>`;
  if (s === "approved") alert = `<div class="alert ok">Approved. This approval covers the exact terms and hash below, and nothing else.</div>`;
  if (s === "expired") alert = `<div class="alert frozen">Expired. Create a fresh request with a new expiry time.</div>`;

  $("#detail").innerHTML = `
    <p><span class="badge ${s}">${s.toUpperCase()}</span></p>
    ${alert}
    <div class="terms">
      <p>You are approving exactly this:</p>
      ${field("Action", req.actionType, changed.includes("actionType"))}
      ${field("Amount", money(req), changed.includes("amount"))}
      ${field("Recipient", req.recipient, changed.includes("recipient"))}
      ${field("Bank or wallet", Core.maskBank(req.bankDetails), changed.includes("bankDetails"))}
      ${field("Reason", req.reason, changed.includes("reason"))}
      ${field("Expiry", new Date(req.expiry).toLocaleString(), changed.includes("expiry"))}
    </div>
    <div class="receipt-id">
      <div><strong>Receipt</strong> ${esc(Core.receiptId(req.hash))} <span class="hash-short">${esc(Core.shortHash(req.hash))}</span></div>
      <button class="btn small ghost" id="copy-hash" type="button">Copy hash</button>
    </div>
    <details class="verify">
      <summary>Verify details</summary>
      <p><strong>Full SHA-256 terms hash</strong></p>
      <p class="hash">${esc(req.hash)}</p>
      ${req.approvedHash ? `<p><strong>Approved hash</strong></p><p class="hash">${esc(req.approvedHash)}</p>` : ""}
      <p>Terms bound: ${esc(req.actionType)}, ${esc(money(req))}, ${esc(req.recipient)}, bank ${esc(Core.maskBank(req.bankDetails))}.</p>
      <p>Audit chain position: ${state.audit.filter((e) => e.requestId === req.id).length} event(s) for this request, ${state.audit.length} total.</p>
    </details>
    <div class="actions">
      <button class="btn primary" id="approve" type="button" ${s !== "pending" && s !== "void" ? "disabled" : ""}>Approve exact terms</button>
      <button class="btn danger" id="reject" type="button" ${s === "rejected" ? "disabled" : ""}>Reject</button>
      ${s === "frozen" ? `<button class="btn" id="confirm-bank" type="button">Confirm bank change after separate check</button>` : ""}
    </div>
    <form id="change-form" class="stack spaced">
      <h4>Change terms after creation</h4>
      <div class="row">
        <label>New amount <input name="amount" type="number" min="0.01" step="0.01" value="${esc(req.amount)}"></label>
        <label>New bank or wallet details <input name="bankDetails" placeholder="Leave blank to keep ${esc(Core.maskBank(req.bankDetails))}"></label>
      </div>
      <button class="btn small" type="submit">Apply change</button>
    </form>`;

  const copyBtn = $("#copy-hash");
  if (copyBtn) copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(req.hash);
      copyBtn.textContent = "Copied";
      toast("Receipt hash copied.");
      setTimeout(() => { copyBtn.textContent = "Copy hash"; }, 2000);
    } catch (e) {
      toast("Copy failed. Open Verify details to copy the full hash.", "error");
    }
  });
  $("#approve").addEventListener("click", async (event) => {
    if (mismatch) return;
    const btn = event.currentTarget;
    btn.disabled = true; btn.textContent = "Approving...";
    req.status = "approved";
    req.approvedTerms = { actionType: req.actionType, amount: req.amount, currency: req.currency, recipient: req.recipient, bankDetails: req.bankDetails, reason: req.reason, expiry: req.expiry };
    req.approvedHash = req.hash;
    req.changed = [];
    await Core.appendAudit(state, "approved", req.id, "Approved exact terms hash " + req.hash.slice(0, 16) + " for " + money(req) + " to " + req.recipient + ", bank " + Core.maskBank(req.bankDetails) + ".");
    save(); render();
    trackEvent("approve"); toast("Approved exact terms for " + req.recipient + ".");
  });
  $("#reject").addEventListener("click", async (event) => {
    const btn = event.currentTarget;
    btn.disabled = true; btn.textContent = "Rejecting...";
    req.status = "rejected";
    await Core.appendAudit(state, "rejected", req.id, "Rejected " + money(req) + " to " + req.recipient + ".");
    save(); render();
    toast("Rejected request for " + req.recipient + ".", "error");
  });
  const confirmBtn = $("#confirm-bank");
  if (confirmBtn) confirmBtn.addEventListener("click", async () => {
    saved.bankDetails = req.bankDetails;
    await Core.appendAudit(state, "bank_change_confirmed", req.id, "Human confirmed new bank details " + Core.maskBank(req.bankDetails) + " for " + req.recipient + " after a separate check. Saved record updated, freeze lifted.");
    save(); render();
    toast("Bank change confirmed. Freeze lifted for " + req.recipient + ".");
  });
  $("#change-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(event.target);
    const before = { ...req };
    req.amount = Number(data.get("amount"));
    const newBank = String(data.get("bankDetails")).trim();
    if (newBank) req.bankDetails = newBank;
    const diffs = Core.changedFields(before, req);
    if (!diffs.length) { alert("No term changed."); return; }
    req.hash = await Core.hashTerms(req);
    await Core.appendAudit(state, "changed", req.id, "Changed " + diffs.join(", ") + ". Amount now " + money(req) + ", bank " + Core.maskBank(req.bankDetails) + ".");
    if (before.status === "approved" || before.approvedHash) {
      req.changed = Core.changedFields(req.approvedTerms || before, req);
      req.status = "void";
      await Core.appendAudit(state, "void", req.id, "Approval void after change to " + diffs.join(", ") + ". New approval required.");
    } else {
      req.changed = diffs;
      if (req.status === "void") req.changed = Core.changedFields(req.approvedTerms || before, req);
    }
    const check = Core.bankMismatch(req, state.suppliers);
    if (check.mismatch && req.status !== "void") {
      await Core.appendAudit(state, "bank_change_frozen", req.id, "Bank details " + Core.maskBank(req.bankDetails) + " differ from saved record " + Core.maskBank(check.saved.bankDetails) + ". Approval frozen.");
    }
    save(); render();
    if (req.status === "void") { trackEvent("void"); toast("Approval void. Terms changed after approval.", "error");
    } else if (check.mismatch) { trackEvent("freeze"); toast("Frozen. Bank details differ from the saved record.", "error");
    } else toast("Terms updated for " + req.recipient + ".");
  });
}

function renderAudit() {
  const rows = Core.filterAudit(state.audit, auditQuery).slice().reverse();
  if (!rows.length) {
    $("#audit-table").innerHTML = `<tr><td><div class="empty"><p>No audit events match this search.</p><button type="button" class="btn small" id="clear-audit-filter">Clear audit search</button></div></td></tr>`;
    const btn = $("#clear-audit-filter");
    if (btn) btn.addEventListener("click", () => {
      auditQuery = "";
      const input = $("#audit-search"); if (input) input.value = "";
      renderAudit();
    });
    return;
  }
  $("#audit-table").innerHTML = "<tr><th>Time</th><th>Event</th><th>Detail</th><th>Hash</th></tr>" +
    rows.map((e) =>
      `<tr><td>${esc(new Date(e.ts).toLocaleString())}</td><td><strong>${esc(e.type)}</strong><br>${esc(e.requestId)}</td><td>${esc(e.detail)}</td><td class="hash-cell">${esc(Core.shortHash(e.hash))}</td></tr>`).join("");
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

async function init() {
  const raw = localStorage.getItem(KEY);
  if (raw) {
    try { state = JSON.parse(raw); selectedId = state.requests[0] && state.requests[0].id; }
    catch (e) { await seed(); }
  } else await seed();
  const expiryInput = document.querySelector('#create-form [name="expiry"]');
  expiryInput.value = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 16);
  render();
  trackEvent("demo_start");
  applyTheme(currentTheme());
  const themeBtn = $("#theme-toggle");
  if (themeBtn) themeBtn.addEventListener("click", () => applyTheme(currentTheme() === "dark" ? "light" : "dark"));
  document.addEventListener("keydown", (event) => {
    const tag = (event.target && event.target.tagName) || "";
    const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || event.target.isContentEditable;
    if (event.key === "Escape") {
      const dialog = document.querySelector("#shortcut-help");
      if (dialog && dialog.open) dialog.close();
      const nav = document.querySelector("#site-nav");
      if (nav) nav.classList.remove("open");
      return;
    }
    if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "/") {
      event.preventDefault();
      const input = $("#request-search");
      if (input) { input.scrollIntoView({ behavior: "smooth", block: "center" }); input.focus(); }
    } else if (event.key === "?") {
      const dialog = document.querySelector("#shortcut-help");
      if (dialog && !dialog.open) dialog.showModal();
    } else if (event.key.toLowerCase() === "a") {
      const btn = $("#approve");
      if (btn && !btn.disabled) btn.click();
      else toast("Selected request cannot be approved. Frozen, expired and rejected requests stay blocked.", "error");
    }
  });
  const closeBtn = $("#shortcut-close");
  if (closeBtn) closeBtn.addEventListener("click", () => document.querySelector("#shortcut-help").close());
  const searchInput = $("#request-search");
  if (searchInput) searchInput.addEventListener("input", () => { requestQuery = searchInput.value; render(); });
  document.querySelectorAll("[data-filter]").forEach((chip) =>
    chip.addEventListener("click", () => {
      requestFilter = chip.dataset.filter;
      document.querySelectorAll("[data-filter]").forEach((c) => c.classList.toggle("active", c === chip));
      render();
    }));
  const auditInput = $("#audit-search");
  if (auditInput) auditInput.addEventListener("input", () => { auditQuery = auditInput.value; renderAudit(); });
  const railLinks = document.querySelectorAll("[data-rail]");
  if (railLinks.length && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          railLinks.forEach((link) => link.classList.toggle("active", link.dataset.rail === entry.target.id));
        }
      });
    }, { rootMargin: "-30% 0px -55% 0px" });
    ["workspace", "audit", "memory", "pricing"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
  }
}

$("#create-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = new FormData(event.target);
  const terms = {
    actionType: String(data.get("actionType")), amount: Number(data.get("amount")),
    currency: String(data.get("currency")), recipient: String(data.get("recipient")).trim(),
    bankDetails: String(data.get("bankDetails")).trim(), reason: String(data.get("reason")).trim(),
    expiry: String(data.get("expiry")),
  };
  const req = { id: "req_" + Date.now(), ...terms, status: "pending", hash: await Core.hashTerms(terms), approvedTerms: null, approvedHash: null, changed: [] };
  state.requests.unshift(req);
  await Core.appendAudit(state, "created", req.id, "Created " + terms.actionType + " for " + terms.recipient + ", " + money(terms) + ", bank " + Core.maskBank(terms.bankDetails) + ", terms hash " + req.hash.slice(0, 16));
  const check = Core.bankMismatch(req, state.suppliers);
  if (check.mismatch) await Core.appendAudit(state, "bank_change_frozen", req.id, "Bank details " + Core.maskBank(terms.bankDetails) + " differ from saved record " + Core.maskBank(check.saved.bankDetails) + ". Approval frozen pending human sign-off.");
  selectedId = req.id;
  save(); render();
  document.querySelector("#detail-panel").scrollIntoView({ behavior: "smooth" });
});

$("#supplier-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = new FormData(event.target);
  const name = String(data.get("name")).trim();
  const bankDetails = String(data.get("bankDetails")).trim();
  const existing = state.suppliers.find((s) => s.name.toLowerCase() === name.toLowerCase());
  if (existing) existing.bankDetails = bankDetails;
  else state.suppliers.push({ name, bankDetails });
  await Core.appendAudit(state, "supplier_saved", "", "Saved supplier record for " + name + ", bank " + Core.maskBank(bankDetails) + ".");
  save(); render();
});

$("#reset-demo").addEventListener("click", async () => {
  localStorage.removeItem(KEY);
  document.querySelectorAll("form").forEach((f) => f.reset());
  await seed();
  document.querySelector('#create-form [name="expiry"]').value = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 16);
  render();
});
$("#verify-chain").addEventListener("click", async () => {
  const ok = await Core.verifyChain(state.audit);
  $("#chain-result").textContent = ok ? "Chain verified. Every hash links to the event before it." : "Chain broken. History was edited.";
});
$("#export-csv").addEventListener("click", () => download("approval-receipt-audit.csv", Core.auditToCsv(state.audit), "text/csv"));
$("#export-json").addEventListener("click", () => download("approval-receipt-audit.json", JSON.stringify(state.audit, null, 2), "application/json"));

document.querySelectorAll("[data-plan]").forEach((el) =>
  el.addEventListener("click", () => { $("#plan-field").value = el.dataset.plan; }));

function showStep(n) {
  const panels = ["#signup-form", "#onboarding-form", "#checkout-form", "#confirmation"];
  panels.forEach((s, i) => $(s).classList.toggle("hidden", i !== n));
  document.querySelectorAll("#steps li").forEach((li, i) => li.classList.toggle("active", i === n));
}
$("#signup-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const data = new FormData(event.target);
  localStorage.setItem(WALK_KEY, JSON.stringify({ name: data.get("name"), email: data.get("email") }));
  showStep(1);
});
$("#onboarding-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const data = new FormData(event.target);
  const walk = JSON.parse(localStorage.getItem(WALK_KEY) || "{}");
  walk.workspace = data.get("workspace"); walk.agent = data.get("agent"); walk.plan = data.get("plan");
  localStorage.setItem(WALK_KEY, JSON.stringify(walk));
  showStep(2);
});
$("#checkout-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = new FormData(event.target);
  const card = String(data.get("card")).replace(/\s/g, "");
  if (card !== "4242424242424242") { alert("Use the test card 4242 4242 4242 4242. Live cards are not accepted in this preview."); return; }
  const walk = JSON.parse(localStorage.getItem(WALK_KEY) || "{}");
  const receipt = (await Core.sha256(JSON.stringify(walk) + Date.now())).slice(0, 16);
  $("#confirmation-text").textContent = "Workspace " + (walk.workspace || "your workspace") + " is on the " + (walk.plan || "Solo") + " plan. Receipt " + receipt + ". Demo checkout only, no charge was made.";
  await Core.appendAudit(state, "test_checkout", "", "Test-mode checkout completed for " + (walk.workspace || "workspace") + ", plan " + (walk.plan || "Solo") + ", test receipt " + receipt + ". No live payment.");
  save(); render();
  showStep(3);
});

init();
