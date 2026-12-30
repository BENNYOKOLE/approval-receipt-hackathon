// Approval Receipt core logic. Runs in the browser and in Node tests.
// Approval layer only: this code never moves money and never holds funds.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ApprovalCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  async function sha256(text) {
    if (typeof require === "function") {
      try {
        return require("node:crypto").createHash("sha256").update(text, "utf8").digest("hex");
      } catch (e) { /* fall through to Web Crypto */ }
    }
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  function normaliseBank(value) {
    return String(value || "").replace(/[\s-]/g, "").toUpperCase();
  }

  function maskBank(value) {
    const clean = normaliseBank(value);
    if (clean.length <= 4) return "••••";
    return "•••• " + clean.slice(-4);
  }

  function canonicalTerms(req) {
    return JSON.stringify({
      actionType: req.actionType,
      amount: Number(req.amount).toFixed(2),
      currency: req.currency,
      recipient: String(req.recipient).trim(),
      bankDetails: normaliseBank(req.bankDetails),
      reason: String(req.reason).trim(),
      expiry: req.expiry,
    });
  }

  async function hashTerms(req) {
    return sha256(canonicalTerms(req));
  }

  function bankMismatch(req, suppliers) {
    const saved = suppliers.find(
      (s) => s.name.trim().toLowerCase() === String(req.recipient).trim().toLowerCase()
    );
    if (!saved) return { saved: null, mismatch: false };
    return { saved, mismatch: normaliseBank(saved.bankDetails) !== normaliseBank(req.bankDetails) };
  }

  function changedFields(before, after) {
    const fields = ["actionType", "amount", "currency", "recipient", "bankDetails", "reason", "expiry"];
    return fields.filter((f) => {
      if (f === "amount") return Number(before[f]).toFixed(2) !== Number(after[f]).toFixed(2);
      if (f === "bankDetails") return normaliseBank(before[f]) !== normaliseBank(after[f]);
      return String(before[f] || "").trim() !== String(after[f] || "").trim();
    });
  }

  async function appendAudit(state, type, requestId, detail, ts) {
    const prev = state.audit.length ? state.audit[state.audit.length - 1].hash : "GENESIS";
    const entry = {
      id: "evt_" + (state.audit.length + 1),
      ts: ts || new Date().toISOString(),
      type,
      requestId: requestId || "",
      detail,
      prevHash: prev,
    };
    entry.hash = await sha256(prev + "|" + entry.ts + "|" + type + "|" + entry.requestId + "|" + detail);
    state.audit.push(entry);
    return entry;
  }

  async function verifyChain(audit) {
    let prev = "GENESIS";
    for (const entry of audit) {
      if (entry.prevHash !== prev) return false;
      const expected = await sha256(
        prev + "|" + entry.ts + "|" + entry.type + "|" + entry.requestId + "|" + entry.detail
      );
      if (expected !== entry.hash) return false;
      prev = entry.hash;
    }
    return true;
  }

  function auditToCsv(audit) {
    const esc = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
    const rows = [["id", "timestamp", "event", "request_id", "detail", "prev_hash", "hash"].join(",")];
    for (const e of audit) {
      rows.push([e.id, e.ts, e.type, e.requestId, e.detail, e.prevHash, e.hash].map(esc).join(","));
    }
    return rows.join("\n");
  }

  function isExpired(req, now) {
    return new Date(req.expiry).getTime() < (now || Date.now());
  }

  function shortHash(hash) {
    const clean = String(hash || "");
    if (clean.length <= 16) return clean;
    return clean.slice(0, 8) + "..." + clean.slice(-6);
  }

  function receiptId(hash) {
    return "rcpt_" + String(hash || "").slice(0, 8);
  }

  function filterRequests(requests, query, status, statusOf) {
    const q = String(query || "").trim().toLowerCase();
    return requests.filter((r) => {
      const s = statusOf ? statusOf(r) : r.status;
      if (status && status !== "all" && s !== status) return false;
      if (!q) return true;
      const haystack = [r.recipient, r.reason, r.actionType, r.id].join(" ").toLowerCase();
      return haystack.includes(q);
    });
  }

  function filterAudit(audit, query) {
    const q = String(query || "").trim().toLowerCase();
    if (!q) return audit.slice();
    return audit.filter((e) =>
      [e.type, e.requestId, e.detail].join(" ").toLowerCase().includes(q)
    );
  }

  return {
    sha256, normaliseBank, maskBank, canonicalTerms, hashTerms,
    bankMismatch, changedFields, appendAudit, verifyChain, auditToCsv, isExpired,
    shortHash, receiptId, filterRequests, filterAudit,
  };
});
