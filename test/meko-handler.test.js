const test = require("node:test");
const assert = require("node:assert/strict");
const { handleMekoRequest } = require("../server/meko-handler.js");
const { createMekoMemory } = require("../integrations/meko-memory.js");

test("handler remember recall forget round trip with local fallback label", async () => {
  const memory = createMekoMemory({ env: {} });
  const remembered = await handleMekoRequest(
    {
      action: "remember",
      receipt: {
        id: "req_test",
        recipient: "Northwind Studio",
        amount: 1250,
        currency: "USD",
        bankDetails: "GB29NWBK6016133192684821",
        status: "approved",
      },
    },
    { memory }
  );
  assert.equal(remembered.status, 200);
  assert.equal(remembered.json.source, "local-fallback");
  assert.ok(remembered.json.id);

  const recalled = await handleMekoRequest(
    { action: "recall", query: "Northwind" },
    { memory }
  );
  assert.equal(recalled.json.results.length, 1);
  assert.match(recalled.json.results[0].text, /4821/);
  assert.doesNotMatch(recalled.json.results[0].text, /6016133192684821/);

  const forgotten = await handleMekoRequest(
    { action: "forget", id: remembered.json.id },
    { memory }
  );
  assert.equal(forgotten.json.deleted, true);
});

test("handler rejects bad actions and missing ids without leaking env", async () => {
  const memory = createMekoMemory({ env: {} });
  const bad = await handleMekoRequest({ action: "nope" }, { memory });
  assert.equal(bad.status, 400);
  const noId = await handleMekoRequest({ action: "forget" }, { memory });
  assert.equal(noId.status, 400);
  const status = await handleMekoRequest({ action: "status" }, { memory });
  assert.deepEqual(status.json, { source: "local-fallback", configured: false });
});
