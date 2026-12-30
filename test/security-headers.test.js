const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("security headers module sets the three headers", async () => {
  const mod = await import("../src/lib/security-headers.mjs");
  const response = new Response("ok");
  mod.applySecurityHeaders(response);
  assert.equal(response.headers.get("x-frame-options"), "SAMEORIGIN");
  assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});

test("middleware and edge mode are wired", () => {
  const root = path.join(__dirname, "..");
  const middleware = fs.readFileSync(path.join(root, "src/middleware.ts"), "utf8");
  const config = fs.readFileSync(path.join(root, "astro.config.mjs"), "utf8");
  assert.ok(middleware.includes("applySecurityHeaders"));
  assert.ok(config.includes('middlewareMode: "edge"'));
});
