const test = require("node:test");
const assert = require("node:assert/strict");
const Core = require("../public/core.js");

const terms = {
  actionType: "Pay supplier invoice", amount: 1250, currency: "USD",
  recipient: "Northwind Studio", bankDetails: "GB29 NWBK 6016 1331 9268 4821",
  reason: "March design invoice 1042", expiry: "2027-01-05T10:00",
};

test("sha256 matches the known vector", async () => {
  assert.equal(await Core.sha256("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("terms hash is stable and changes with amount", async () => {
  const a = await Core.hashTerms(terms);
  const b = await Core.hashTerms({ ...terms, bankDetails: "GB29NWBK6016133192684821" });
  const c = await Core.hashTerms({ ...terms, amount: 1251 });
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test("bank masking shows last 4 only", () => {
  assert.equal(Core.maskBank(terms.bankDetails), "•••• 4821");
});

test("bank mismatch freezes against saved supplier", () => {
  const suppliers = [{ name: "Northwind Studio", bankDetails: "GB29NWBK6016133192684821" }];
  assert.equal(Core.bankMismatch(terms, suppliers).mismatch, false);
  assert.equal(Core.bankMismatch({ ...terms, bankDetails: "GB00XXXX00000000007710" }, suppliers).mismatch, true);
  assert.equal(Core.bankMismatch({ ...terms, recipient: "New Supplier" }, suppliers).mismatch, false);
});

test("changed fields detects amount and bank changes", () => {
  assert.deepEqual(Core.changedFields(terms, { ...terms, amount: 640 }), ["amount"]);
  assert.deepEqual(Core.changedFields(terms, { ...terms, bankDetails: "GB00XXXX00000000007710" }), ["bankDetails"]);
  assert.deepEqual(Core.changedFields(terms, terms), []);
});

test("audit chain verifies and detects tampering", async () => {
  const state = { audit: [] };
  await Core.appendAudit(state, "created", "req_1", "Created request", "2026-12-29T10:00:00.000Z");
  await Core.appendAudit(state, "approved", "req_1", "Approved exact terms", "2026-12-29T10:01:00.000Z");
  await Core.appendAudit(state, "void", "req_1", "Approval void after change", "2026-12-29T10:02:00.000Z");
  assert.equal(await Core.verifyChain(state.audit), true);
  state.audit[1].detail = "Approved different terms";
  assert.equal(await Core.verifyChain(state.audit), false);
});

test("csv export escapes quotes and carries hashes", async () => {
  const state = { audit: [] };
  await Core.appendAudit(state, "created", "req_1", 'Created "urgent" request', "2026-12-29T10:00:00.000Z");
  const csv = Core.auditToCsv(state.audit);
  assert.match(csv, /"Created ""urgent"" request"/);
  assert.match(csv, new RegExp(state.audit[0].hash));
});
