const test = require("node:test");
const assert = require("node:assert/strict");
const Core = require("../public/core.js");
const Meko = require("../integrations/meko-adapter.js");

const clean = {
  id: "req_northwind",
  actionType: "Pay supplier invoice",
  amount: 1250,
  currency: "USD",
  recipient: "Northwind Studio",
  bankDetails: "GB29 NWBK 6016 1331 9268 4821",
  reason: "March design invoice 1042",
  expiry: "2027-01-01T10:11:00.000Z",
};

test("adapter contract lists every required method", () => {
  const adapter = Meko.createInMemoryMeko();
  assert.equal(Meko.assertAdapter(adapter), adapter);
  assert.throws(() => Meko.assertAdapter({}), /missing methods/);
});

test("1-cent change voids approval in shared memory", async () => {
  const adapter = Meko.createInMemoryMeko();
  const termsHash = await Core.hashTerms(clean);
  await adapter.writeRequest({ ...clean, termsHash });
  await adapter.writeDecisionTrace({
    id: "evt_approve",
    requestId: clean.id,
    type: "approved",
    actor: "benedict",
    reason: "Exact terms approved",
    termsHash,
    hash: "hash_approve",
    ts: "2026-12-29T11:00:00.000Z",
    snapshot: { ...clean, termsHash },
  });
  const approved = await adapter.readApprovedTerms(clean.id);
  assert.equal(approved.termsHash, termsHash);

  const changed = { ...clean, amount: 1250.01 };
  const changedHash = await Core.hashTerms(changed);
  assert.notEqual(changedHash, termsHash);
  assert.deepEqual(Core.changedFields(clean, changed), ["amount"]);

  await adapter.writeDecisionTrace({
    id: "evt_void",
    requestId: clean.id,
    type: "void",
    actor: "agent_b",
    reason: "Amount changed by 1 cent after approval",
    termsHash: changedHash,
    hash: "hash_void",
    ts: "2026-12-29T11:01:00.000Z",
  });
  assert.equal(await adapter.readApprovedTerms(clean.id), null);
});

test("supplier memory requires human confirmation and hides full details", async () => {
  const adapter = Meko.createInMemoryMeko();
  await assert.rejects(
    adapter.writeSupplierMemory({ name: "Brightline Hosting", bankLast4: "9034" }),
    /human confirmation/
  );
  await adapter.writeSupplierMemory({
    name: "Brightline Hosting",
    bankLast4: "9034",
    bankDetailsFingerprint: await Core.sha256(Core.normaliseBank("GB00 TEST 9034")),
    confirmedBy: "benedict",
    confirmedAt: "2026-12-29T11:00:00.000Z",
    source: "contract",
  });
  const record = await adapter.readSupplierMemory("brightline hosting");
  assert.equal(record.bankLast4, "9034");
  assert.equal(record.bankDetails, undefined);
});

test("receipt artifact round trips through the adapter", async () => {
  const adapter = Meko.createInMemoryMeko();
  const result = await adapter.writeArtifact("receipt-req_northwind.json", "{\"decision\":\"approved\"}");
  assert.equal(result.ref, "meko://artifacts/receipt-req_northwind.json");
});
