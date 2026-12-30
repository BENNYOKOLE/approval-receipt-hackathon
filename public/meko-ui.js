"use strict";
// Shared memory UI. Calls the server route only. No key exists in browser code.
(function () {
  var statusEl = document.querySelector("#meko-status");
  var sourceEl = document.querySelector("#meko-source");
  var resultsEl = document.querySelector("#meko-results");
  if (!statusEl) return;

  var menuBtn = document.querySelector(".menu-btn");
  var siteNav = document.querySelector("#site-nav");
  if (menuBtn && siteNav) {
    menuBtn.addEventListener("click", function () {
      var open = siteNav.classList.toggle("open");
      menuBtn.setAttribute("aria-expanded", String(open));
      menuBtn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    });
    siteNav.addEventListener("click", function (event) {
      if (event.target.tagName === "A") {
        siteNav.classList.remove("open");
        menuBtn.setAttribute("aria-expanded", "false");
      }
    });
  }

  fetch("/api/meko")
    .then(function (res) { return res.json(); })
    .then(function (data) {
      sourceEl.textContent = labelSource(data.source);
    })
    .catch(function () {
      sourceEl.textContent = "shared memory status unavailable";
    });

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function labelSource(source) {
    if (source === "meko") return "Meko shared memory";
    if (source === "local-fallback") return "local fallback, Meko not configured on server";
    return source || "unknown";
  }

  function notify(message, kind) {
    if (window.toast) window.toast(message, kind);
  }

  async function callMeko(payload, button, busyLabel) {
    statusEl.textContent = "Working...";
    var original = button ? button.textContent : "";
    if (button) { button.disabled = true; button.textContent = busyLabel || "Working..."; }
    try {
      return await callMekoInner(payload);
    } finally {
      if (button) { button.disabled = false; button.textContent = original; }
    }
  }

  async function callMekoInner(payload) {
    var res = await fetch("/api/meko", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error(data.error || "Memory route failed with HTTP " + res.status);
    sourceEl.textContent = labelSource(data.source);
    return data;
  }

  function approvedReceipt() {
    try {
      var state = JSON.parse(localStorage.getItem("approvalReceipt.v1") || "{}");
      var req = (state.requests || []).find(function (r) { return r.status === "approved"; }) ||
        (state.requests || [])[0];
      if (!req) return null;
      return {
        id: req.id,
        actionType: req.actionType,
        amount: req.amount,
        currency: req.currency,
        recipient: req.recipient,
        bankDetails: req.bankDetails,
        reason: req.reason,
        expiry: req.expiry,
        status: req.status,
        termsHash: req.approvedHash || req.hash,
      };
    } catch (e) {
      return null;
    }
  }

  document.querySelector("#meko-remember").addEventListener("click", async function () {
    var receipt = approvedReceipt();
    if (!receipt) { statusEl.textContent = "Approve a request first, then remember it."; return; }
    try {
      var data = await callMeko({ action: "remember", receipt: receipt }, this, "Remembering...");
      statusEl.textContent = "Remembered. Memory id: " + (data.id || "not returned");
      if (window.trackEvent) window.trackEvent("remember"); notify("Receipt remembered in " + labelSource(data.source) + ".");
      var forgetInput = document.querySelector('#meko-forget-form [name="memoryId"]');
      if (data.id && forgetInput) forgetInput.value = data.id;
    } catch (e) {
      statusEl.textContent = e.message;
      notify(e.message, "error");
    }
  });

  document.querySelector("#meko-recall-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    var query = new FormData(event.target).get("query");
    try {
      var data = await callMeko({ action: "recall", query: String(query || ""), limit: 10 }, event.target.querySelector("button"), "Recalling...");
      var results = data.results || [];
      statusEl.textContent = "Recalled " + results.length + " result(s) from " + labelSource(data.source) + ".";
      resultsEl.innerHTML = results.length
        ? "<ul>" + results.map(function (r) {
            var text = typeof r === "string" ? r : (r.text || r.memory || JSON.stringify(r));
            var id = r && (r.id || r.memory_id) ? " [" + esc(r.id || r.memory_id) + "]" : "";
            return "<li>" + esc(String(text).slice(0, 300)) + id + "</li>";
          }).join("") + "</ul>"
        : '<div class="empty"><p>No matching approvals in shared memory.</p><button type="button" class="btn small" id="meko-recall-all">Recall all approvals</button></div>';
      var allBtn = document.querySelector("#meko-recall-all");
      if (allBtn) allBtn.addEventListener("click", function () {
        document.querySelector('#meko-recall-form [name="query"]').value = "Approval Receipt";
        document.querySelector("#meko-recall-form").requestSubmit();
      });
      if (window.trackEvent) window.trackEvent("recall"); notify(results.length ? "Recalled " + results.length + " approval(s)." : "No matching approvals recalled.", results.length ? "ok" : "error");
    } catch (e) {
      statusEl.textContent = e.message;
      notify(e.message, "error");
    }
  });

  document.querySelector("#meko-forget-form").addEventListener("submit", async function (event) {
    event.preventDefault();
    var memoryId = String(new FormData(event.target).get("memoryId") || "").trim();
    if (!memoryId) return;
    try {
      var data = await callMeko({ action: "forget", id: memoryId }, event.target.querySelector("button"), "Forgetting...");
      statusEl.textContent = data.deleted
        ? "Forgotten memory id " + memoryId + " from " + labelSource(data.source) + "."
        : "Delete returned no confirmation for " + memoryId + ".";
      if (window.trackEvent) window.trackEvent("forget"); notify(data.deleted ? "Memory forgotten." : "Delete returned no confirmation.", data.deleted ? "ok" : "error");
    } catch (e) {
      statusEl.textContent = e.message;
      notify(e.message, "error");
    }
  });
})();
