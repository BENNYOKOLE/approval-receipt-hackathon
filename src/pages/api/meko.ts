import { handleMekoRequest } from "../../lib/meko-handler.js";

export const prerender = false;

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

export async function POST({ request }: { request: Request }) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "Request body must be JSON" });
  }
  try {
    const result = await handleMekoRequest(body);
    return json(result.status, result.json);
  } catch (error) {
    // Fail closed with a plain message. Never echo environment values.
    const message = error instanceof Error ? error.message : "Memory route failed";
    return json(502, { error: message });
  }
}

export async function GET() {
  try {
    const result = await handleMekoRequest({ action: "status" });
    return json(result.status, result.json);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Memory route failed";
    return json(502, { error: message });
  }
}
