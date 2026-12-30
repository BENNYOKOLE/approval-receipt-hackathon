// Server-side Meko route logic. Runs only on the server.
// Reads MEKO_API_KEY and MEKO_DATAPACK_ID from the environment through
// integrations/meko-memory.js. The key is never returned to the browser.
"use strict";

const { createMekoMemory, sanitiseReceipt } = require("../integrations/meko-memory.js");

let sharedMemory = null;
let sharedKey = "";
function defaultMemory(env) {
  const key = (env.MEKO_API_KEY || "") + "|" + (env.MEKO_DATAPACK_ID || "");
  if (!sharedMemory || key !== sharedKey) {
    sharedMemory = createMekoMemory({ env });
    sharedKey = key;
  }
  return sharedMemory;
}

async function handleMekoRequest(body, options) {
  const opts = options || {};
  const memory = opts.memory || defaultMemory(opts.env || process.env);
  const action = body && body.action;

  if (action === "remember") {
    if (!body.receipt || typeof body.receipt !== "object") {
      return { status: 400, json: { error: "remember requires a receipt object" } };
    }
    // Mask before storage, belt and braces with sanitiseReceipt inside.
    const safe = sanitiseReceipt(body.receipt);
    const result = await memory.rememberApproval(safe);
    return { status: 200, json: { id: result.id, source: result.source } };
  }

  if (action === "recall") {
    const limit = Math.min(Math.max(Number(body.limit) || 10, 1), 25);
    const result = await memory.recallApprovals(String(body.query || ""), limit);
    return { status: 200, json: { source: result.source, results: result.results } };
  }

  if (action === "forget") {
    const id = String(body.id || "").trim();
    if (!id) return { status: 400, json: { error: "forget requires a memory id" } };
    const result = await memory.forgetApproval(id);
    return { status: 200, json: { id: result.id, source: result.source, deleted: Boolean(result.deleted) } };
  }

  if (action === "status") {
    return {
      status: 200,
      json: {
        source: memory.configured ? "meko" : "local-fallback",
        configured: Boolean(memory.configured),
      },
    };
  }

  return { status: 400, json: { error: "action must be remember, recall, forget or status" } };
}

module.exports = { handleMekoRequest };
