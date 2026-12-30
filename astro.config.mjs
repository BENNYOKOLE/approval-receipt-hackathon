import { defineConfig } from "astro/config";
import amplify from "@aws-amplifygen3/adapter-astro";

// Static pages prerender. The /api/meko endpoint opts out of prerendering
// and runs server side so MEKO_API_KEY never reaches the browser.
export default defineConfig({
  adapter: amplify({ middlewareMode: "edge" }),
});
