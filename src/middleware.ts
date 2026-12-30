import { defineMiddleware } from "astro:middleware";
import { applySecurityHeaders } from "./lib/security-headers.mjs";

// Edge middleware runs ahead of prerendered pages, so headers apply to
// the static page and the /api/meko compute route alike.
export const onRequest = defineMiddleware(async (_context, next) => {
  const response = await next();
  return applySecurityHeaders(response);
});
