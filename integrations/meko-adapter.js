// Meko adapter boundary for the ContextCon entry.
// Internal preparation only: no Meko account exists yet and no network call
// is made here. The in-memory implementation is a test double with the same
// contract the real Meko MCP client will implement after Benedict approves
// account creation. Approval must fail closed when shared memory is absent.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MekoAdapter = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var REQUIRED_METHODS = [
    "writeRequest",
    "readApprovedTerms",
    "writeDecisionTrace",
    "readSupplierMemory",
    "writeSupplierMemory",
    "writeArtifact",
  ];

  function assertAdapter(adapter) {
    var missing = REQUIRED_METHODS.filter(function (name) {
      return !adapter || typeof adapter[name] !== "function";
    });
    if (missing.length) {
      throw new Error("Meko adapter missing methods: " + missing.join(", "));
    }
    return adapter;
  }

  // Test double. Stores everything in memory, mirrors the data model in
  // docs/contextcon-architecture.md, and never exposes full bank details
  // through read paths used for display.
  function createInMemoryMeko() {
    var requests = new Map();
    var approved = new Map();
    var suppliers = new Map();
    var traces = [];
    var artifacts = new Map();

    function supplierKey(name) {
      return String(name || "").trim().toLowerCase();
    }

    return {
      writeRequest: async function (request) {
        requests.set(request.id, Object.assign({}, request));
        return { ref: "meko://conversations/" + request.id, termsHash: request.termsHash };
      },
      readApprovedTerms: async function (requestId) {
        var snapshot = approved.get(requestId);
        return snapshot ? Object.assign({}, snapshot) : null;
      },
      writeDecisionTrace: async function (event) {
        traces.push(Object.assign({}, event));
        if (event.type === "approved" && event.snapshot) {
          approved.set(event.requestId, Object.assign({}, event.snapshot));
        }
        if (event.type === "void" || event.type === "rejected") {
          approved.delete(event.requestId);
        }
        return { ref: "meko://traces/" + event.id, hash: event.hash };
      },
      readSupplierMemory: async function (recipient) {
        var record = suppliers.get(supplierKey(recipient));
        if (!record) return null;
        return {
          name: record.name,
          bankLast4: record.bankLast4,
          bankDetailsFingerprint: record.bankDetailsFingerprint,
          confirmedBy: record.confirmedBy,
          confirmedAt: record.confirmedAt,
          source: record.source,
        };
      },
      writeSupplierMemory: async function (record) {
        if (!record.confirmedBy) {
          throw new Error("Supplier memory updates require human confirmation");
        }
        suppliers.set(supplierKey(record.name), Object.assign({}, record));
        return { ref: "meko://memory/suppliers/" + supplierKey(record.name) };
      },
      writeArtifact: async function (name, content) {
        artifacts.set(name, content);
        return { ref: "meko://artifacts/" + name };
      },
      // Test-only introspection, not part of the adapter contract.
      _state: function () {
        return { requests: requests, traces: traces, artifacts: artifacts };
      },
    };
  }

  return { REQUIRED_METHODS: REQUIRED_METHODS, assertAdapter: assertAdapter, createInMemoryMeko: createInMemoryMeko };
});
