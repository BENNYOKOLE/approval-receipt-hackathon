const test = require("node:test");
const assert = require("node:assert/strict");
const Core = require("../public/core.js");

const requests = [
  { id: "req_1", recipient: "Northwind Studio", reason: "Design invoice", actionType: "Pay supplier invoice", status: "pending" },
  { id: "req_2", recipient: "Brightline Hosting", reason: "Hosting renewal", actionType: "Pay supplier invoice", status: "pending" },
  { id: "req_3", recipient: "Cedar Legal", reason: "Contract review", actionType: "Pay contractor", status: "void" },
];
const statusOf = (r) => (r.id === "req_2" ? "frozen" : r.status);

test("search matches recipient and reason, case insensitive", () => {
  assert.deepEqual(Core.filterRequests(requests, "northwind", "all", statusOf).map((r) => r.id), ["req_1"]);
  assert.deepEqual(Core.filterRequests(requests, "HOSTING", "all", statusOf).map((r) => r.id), ["req_2"]);
  assert.equal(Core.filterRequests(requests, "missing", "all", statusOf).length, 0);
});

test("status filter chips narrow by derived status", () => {
  assert.deepEqual(Core.filterRequests(requests, "", "frozen", statusOf).map((r) => r.id), ["req_2"]);
  assert.deepEqual(Core.filterRequests(requests, "", "void", statusOf).map((r) => r.id), ["req_3"]);
  assert.equal(Core.filterRequests(requests, "", "all", statusOf).length, 3);
  assert.equal(Core.filterRequests(requests, "studio", "void", statusOf).length, 0);
});

test("hash display shortens with receipt id", () => {
  const hash = "997d919078482f93054b974d5d3a16ede7721661936388c7ea41f11b5bd34617";
  assert.equal(Core.shortHash(hash), "997d9190...d34617");
  assert.equal(Core.receiptId(hash), "rcpt_997d9190");
  assert.equal(Core.shortHash("abc"), "abc");
});

test("audit filter matches event and detail", () => {
  const audit = [
    { type: "approved", requestId: "req_1", detail: "Approved Northwind" },
    { type: "void", requestId: "req_3", detail: "Amount changed" },
  ];
  assert.equal(Core.filterAudit(audit, "void").length, 1);
  assert.equal(Core.filterAudit(audit, "").length, 2);
  assert.equal(Core.filterAudit(audit, "nothing").length, 0);
});
