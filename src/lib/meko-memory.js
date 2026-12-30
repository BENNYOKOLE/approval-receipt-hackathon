// Meko memory integration for Approval Receipt (ContextCon entry).
//
// Documented API, checked 29 December 2026 from public Meko docs:
// - Memory add, search and delete live on the MCP server, not the REST
//   Datapack API: https://docs.mekodata.ai/reference/datapack-api/
// - MCP endpoint: https://mcp.mekodata.ai/mcp, one URL for every datapack,
//   datapack_id passed on each tool call.
// - Tools: memory_add {text, agent_id, datapack_id},
//   memory_search {query, agent_id, datapack_id, limit},
//   memory_delete_by_id {memory_id, agent_id, datapack_id}.
//   Source: https://docs.mekodata.ai/reference/mcp-server/
// - Auth: Authorization: Bearer <key> plus a User-Agent header. Keys start
//   with mko_tkn_, created in portal Settings > API Keys, shown once.
//   Source: https://docs.mekodata.ai/integrations/
//
// Configuration comes only from the environment. Never hardcode a key.
//   MEKO_API_KEY      Meko API key
//   MEKO_DATAPACK_ID  datapack that holds approval memories
//   MEKO_MCP_URL      optional endpoint override, defaults to Meko Cloud
//   MEKO_AGENT_ID     optional writer namespace, defaults approval-receipt
//
// When the key or datapack id is missing, calls fall back to a local
// in-memory store so the preview and tests run with no account. Fallback
// results are marked source: "local-fallback" and are never shared memory.
// When credentials exist but Meko errors, calls throw. Approval must fail
// closed rather than silently pretend shared memory was written.


const DEFAULT_ENDPOINT = "https://mcp.mekodata.ai/mcp";
const DEFAULT_AGENT_ID = "approval-receipt";
const USER_AGENT = "approval-receipt/0.1.0";
const PROTOCOL_VERSION = "2025-03-26";

function sanitiseReceipt(receipt) {
  if (!receipt || typeof receipt !== "object") {
    throw new Error("rememberApproval requires a receipt object");
  }
  const copy = Object.assign({}, receipt);
  // Full bank details never enter shared memory. Last 4 digits only.
  const raw = copy.bankDetails || copy.bank_details || "";
  const digits = String(raw).replace(/\D/g, "");
  delete copy.bankDetails;
  delete copy.bank_details;
  if (digits) copy.bankLast4 = digits.slice(-4);
  return copy;
}

function receiptText(receipt) {
  const safe = sanitiseReceipt(receipt);
  return (
    "Approval Receipt record " +
    (safe.id || safe.requestId || "unknown") +
    ": " +
    JSON.stringify(safe)
  );
}

// Parse a streamable HTTP MCP response: plain JSON or SSE data lines.
function parseMcpBody(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch (_) {
    // fall through to SSE parsing
  }
  let last = null;
  for (const line of trimmed.split(/\r?\n/)) {
    if (line.startsWith("data:")) {
      const payload = line.slice(5).trim();
      if (payload && payload !== "[DONE]") {
        try {
          last = JSON.parse(payload);
        } catch (_) {
          // ignore keepalive lines
        }
      }
    }
  }
  return last;
}

function toolResultText(result) {
  if (!result) return null;
  if (result.structuredContent) return result.structuredContent;
  const blocks = Array.isArray(result.content) ? result.content : [];
  const textBlock = blocks.find((b) => b && b.type === "text" && b.text);
  if (!textBlock) return result;
  try {
    return JSON.parse(textBlock.text);
  } catch (_) {
    return textBlock.text;
  }
}

function createMekoMemory(options) {
  const opts = options || {};
  const env = opts.env || process.env;
  const apiKey = opts.apiKey !== undefined ? opts.apiKey : env.MEKO_API_KEY;
  const datapackId =
    opts.datapackId !== undefined ? opts.datapackId : env.MEKO_DATAPACK_ID;
  const endpoint = opts.endpoint || env.MEKO_MCP_URL || DEFAULT_ENDPOINT;
  const agentId = opts.agentId || env.MEKO_AGENT_ID || DEFAULT_AGENT_ID;
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const configured = Boolean(apiKey && datapackId);

  // Local fallback store, used only when credentials are missing.
  const local = new Map();
  let localSeq = 0;
  let sessionId = null;
  let nextId = 1;
  let initialised = false;
  let conversationId = opts.conversationId || env.MEKO_CONVERSATION_ID || null;

  async function rpc(method, params, isNotification) {
    if (typeof fetchImpl !== "function") {
      throw new Error("No fetch implementation available for Meko MCP call");
    }
    const body = { jsonrpc: "2.0", method, params: params || {} };
    if (!isNotification) body.id = nextId++;
    const headers = {
      Authorization: "Bearer " + apiKey,
      "User-Agent": USER_AGENT,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": PROTOCOL_VERSION,
    };
    if (sessionId) headers["Mcp-Session-Id"] = sessionId;
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    const sid =
      res.headers && typeof res.headers.get === "function"
        ? res.headers.get("mcp-session-id")
        : null;
    if (sid) sessionId = sid;
    const text = typeof res.text === "function" ? await res.text() : "";
    if (!res.ok) {
      throw new Error(
        "Meko MCP " + method + " failed with HTTP " + res.status +
          (text ? ": " + text.slice(0, 200) : "")
      );
    }
    if (isNotification) return null;
    const parsed = parseMcpBody(text);
    if (!parsed) throw new Error("Meko MCP " + method + " returned no body");
    if (parsed.error) {
      throw new Error(
        "Meko MCP " + method + " error: " +
          (parsed.error.message || JSON.stringify(parsed.error))
      );
    }
    return parsed.result;
  }

  async function ensureInitialised() {
    if (initialised) return;
    await rpc("initialize", {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "approval-receipt", version: "0.1.0" },
    });
    await rpc("notifications/initialized", {}, true);
    initialised = true;
  }

  async function callTool(name, args) {
    await ensureInitialised();
    const result = await rpc("tools/call", { name, arguments: args });
    if (result && result.isError) {
      const detail = toolResultText(result);
      throw new Error(
        "Meko tool " + name + " failed: " +
          (typeof detail === "string" ? detail : JSON.stringify(detail))
      );
    }
    return toolResultText(result);
  }

  async function ensureConversation() {
    if (conversationId) return conversationId;
    const result = await callTool("conversation_create", {
      agent_id: agentId,
      session_id: "approval-receipt-shared-memory",
      datapack_id: datapackId,
      title: "Approval Receipt shared memory",
    });
    conversationId =
      (result && (result.conversation_id || result.id)) ||
      (result && result.conversation && result.conversation.id) ||
      null;
    if (!conversationId) {
      throw new Error("Meko conversation_create returned no conversation id");
    }
    return conversationId;
  }

  async function rememberApproval(receipt) {
    const safe = sanitiseReceipt(receipt);
    const text = receiptText(safe);
    if (!configured) {
      const id = "local-" + ++localSeq;
      local.set(id, { id, text, receipt: safe });
      return { id, source: "local-fallback", text };
    }
    const result = await callTool("memory_add", {
      text,
      conversation_id: await ensureConversation(),
      agent_id: agentId,
      datapack_id: datapackId,
    });
    const first =
      result && Array.isArray(result.results) ? result.results[0] :
      result && Array.isArray(result.memories) ? result.memories[0] : null;
    const id =
      (result && (result.memory_id || result.id)) ||
      (result && result.memory && result.memory.id) ||
      (first && (first.memory_id || first.id)) ||
      null;
    return { id, source: "meko", raw: result };
  }

  async function recallApprovals(query, limit) {
    const q = String(query || "");
    if (!configured) {
      const needle = q.toLowerCase();
      const hits = [...local.values()].filter(
        (entry) => !needle || entry.text.toLowerCase().includes(needle)
      );
      return {
        source: "local-fallback",
        results: hits.slice(0, limit || 10),
      };
    }
    const result = await callTool("memory_search", {
      query: q,
      conversation_id: await ensureConversation(),
      agent_id: agentId,
      datapack_id: datapackId,
      limit: limit || 10,
    });
    const results =
      (result && (result.results || result.memories)) ||
      (Array.isArray(result) ? result : []);
    return { source: "meko", results, raw: result };
  }

  async function forgetApproval(id) {
    if (!id) throw new Error("forgetApproval requires a memory id");
    if (!configured) {
      return { id, source: "local-fallback", deleted: local.delete(id) };
    }
    const result = await callTool("memory_delete_by_id", {
      memory_id: id,
      conversation_id: await ensureConversation(),
      agent_id: agentId,
      datapack_id: datapackId,
    });
    return { id, source: "meko", deleted: true, raw: result };
  }

  return {
    configured,
    endpoint,
    agentId,
    rememberApproval,
    recallApprovals,
    forgetApproval,
  };
}

// Default instance reads the environment at call time, so setting
// MEKO_API_KEY and MEKO_DATAPACK_ID needs no code change.
let defaultClient = null;
let defaultKey = "";
function defaults() {
  const key =
    (process.env.MEKO_API_KEY || "") + "|" +
    (process.env.MEKO_DATAPACK_ID || "");
  if (!defaultClient || key !== defaultKey) {
    defaultClient = createMekoMemory();
    defaultKey = key;
  }
  return defaultClient;
}

export {
  createMekoMemory,
  sanitiseReceipt,
  receiptText,
  parseMcpBody,
};
export const rememberApproval = (receipt) => defaults().rememberApproval(receipt);
export const recallApprovals = (query, limit) => defaults().recallApprovals(query, limit);
export const forgetApproval = (id) => defaults().forgetApproval(id);
