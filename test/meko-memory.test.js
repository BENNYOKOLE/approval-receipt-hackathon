const test = require("node:test");
const assert = require("node:assert/strict");
const MekoMemory = require("../integrations/meko-memory.js");

const receipt = {
  id: "req_northwind",
  actionType: "Pay supplier invoice",
  amount: 1250,
  currency: "USD",
  recipient: "Northwind Studio",
  bankDetails: "GB29 NWBK 6016 1331 9268 4821",
  decision: "approved",
  termsHash: "abc123",
};

// Mocked MCP server over fetch. Records every request, answers initialize
// with a session id, then tools/call with JSON or SSE bodies.
function mockFetch(toolResponder, options) {
  const opts = options || {};
  const calls = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, headers: init.headers, body });
    const respond = (payload, extraHeaders) => ({
      ok: true,
      status: 200,
      headers: {
        get: (name) =>
          (extraHeaders || {})[name.toLowerCase()] || null,
      },
      text: async () =>
        opts.sse
          ? "event: message\ndata: " + JSON.stringify(payload) + "\n\n"
          : JSON.stringify(payload),
    });
    if (body.method === "initialize") {
      return respond(
        { jsonrpc: "2.0", id: body.id, result: { protocolVersion: "2025-03-26" } },
        { "mcp-session-id": "sess-test-1" }
      );
    }
    if (body.method === "notifications/initialized") {
      return { ok: true, status: 202, headers: { get: () => null }, text: async () => "" };
    }
    if (body.method === "tools/call") {
      const result = toolResponder(body.params.name, body.params.arguments);
      return respond({ jsonrpc: "2.0", id: body.id, result });
    }
    throw new Error("unexpected method " + body.method);
  };
  return { fetchImpl, calls };
}

function toolText(payload) {
  return { content: [{ type: "text", text: JSON.stringify(payload) }] };
}

test("fallback when key missing: remember, recall, forget locally", async () => {
  const client = MekoMemory.createMekoMemory({ env: {} });
  assert.equal(client.configured, false);
  const saved = await client.rememberApproval(receipt);
  assert.equal(saved.source, "local-fallback");
  assert.ok(saved.id);
  const found = await client.recallApprovals("Northwind");
  assert.equal(found.source, "local-fallback");
  assert.equal(found.results.length, 1);
  const removed = await client.forgetApproval(saved.id);
  assert.equal(removed.deleted, true);
  const empty = await client.recallApprovals("Northwind");
  assert.equal(empty.results.length, 0);
});

test("fallback when datapack id missing even with a key", async () => {
  const client = MekoMemory.createMekoMemory({
    env: { MEKO_API_KEY: "mko_tkn_test_only" },
  });
  assert.equal(client.configured, false);
  const saved = await client.rememberApproval(receipt);
  assert.equal(saved.source, "local-fallback");
});

test("full bank details never enter memory text", async () => {
  const client = MekoMemory.createMekoMemory({ env: {} });
  const saved = await client.rememberApproval(receipt);
  assert.ok(!saved.text.includes("6016"));
  assert.ok(!saved.text.includes("GB29"));
  assert.ok(saved.text.includes("4821"));
});

test("rememberApproval calls memory_add with bearer auth and datapack", async () => {
  const { fetchImpl, calls } = mockFetch((name, args) => {
    if (name === "conversation_create") return toolText({ conversation_id: "conv_test" });
    assert.equal(name, "memory_add");
    assert.equal(args.conversation_id, "conv_test");
    return toolText({ memory_id: "mem_123" });
  });
  const client = MekoMemory.createMekoMemory({
    apiKey: "mko_tkn_test_only",
    datapackId: "dp-test",
    fetchImpl,
  });
  const saved = await client.rememberApproval(receipt);
  assert.equal(saved.source, "meko");
  assert.equal(saved.id, "mem_123");
  const toolCall = calls.filter((c) => c.body.method === "tools/call").pop();
  assert.equal(toolCall.url, "https://mcp.mekodata.ai/mcp");
  assert.equal(toolCall.headers.Authorization, "Bearer mko_tkn_test_only");
  assert.ok(toolCall.headers["User-Agent"]);
  assert.equal(toolCall.headers["Mcp-Session-Id"], "sess-test-1");
  assert.equal(toolCall.body.params.arguments.datapack_id, "dp-test");
  assert.equal(toolCall.body.params.arguments.agent_id, "approval-receipt");
  assert.ok(!toolCall.body.params.arguments.text.includes("6016"));
});

test("recallApprovals calls memory_search and parses SSE replies", async () => {
  const { fetchImpl, calls } = mockFetch(
    (name, args) => {
      if (name === "conversation_create") return toolText({ conversation_id: "conv_test" });
      assert.equal(name, "memory_search");
      assert.equal(args.conversation_id, "conv_test");
      assert.equal(args.query, "Northwind approved");
      return toolText({ results: [{ id: "mem_123", score: 0.9 }] });
    },
    { sse: true }
  );
  const client = MekoMemory.createMekoMemory({
    apiKey: "mko_tkn_test_only",
    datapackId: "dp-test",
    fetchImpl,
  });
  const found = await client.recallApprovals("Northwind approved");
  assert.equal(found.source, "meko");
  assert.equal(found.results.length, 1);
  assert.equal(calls[0].body.method, "initialize");
});

test("forgetApproval calls memory_delete_by_id", async () => {
  const { fetchImpl, calls } = mockFetch((name, args) => {
    if (name === "conversation_create") return toolText({ conversation_id: "conv_test" });
    assert.equal(name, "memory_delete_by_id");
    assert.equal(args.conversation_id, "conv_test");
    assert.equal(args.memory_id, "mem_123");
    return toolText({ deleted: true });
  });
  const client = MekoMemory.createMekoMemory({
    apiKey: "mko_tkn_test_only",
    datapackId: "dp-test",
    fetchImpl,
  });
  const removed = await client.forgetApproval("mem_123");
  assert.equal(removed.deleted, true);
  assert.ok(calls.some((c) => c.body.method === "tools/call"));
});

test("Meko errors throw instead of faking shared memory", async () => {
  const fetchImpl = async () => ({
    ok: false,
    status: 401,
    headers: { get: () => null },
    text: async () => "unauthorized",
  });
  const client = MekoMemory.createMekoMemory({
    apiKey: "mko_tkn_test_only",
    datapackId: "dp-test",
    fetchImpl,
  });
  await assert.rejects(client.rememberApproval(receipt), /HTTP 401/);
});
