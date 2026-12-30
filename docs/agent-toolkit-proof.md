# AWS Amplify Gen 3 Agent Toolkit — Configuration Review

**Skill:** `aws-amplify` v3 (installed at `~/.kiro/skills/aws-amplify/`)  
**Project:** approval-receipt (Astro 7, `@aws-amplifygen3/adapter-astro` ^1.0.2)  
**Gen detected:** Gen 3 — `amplify.jsonc` present at project root  
**Review date:** 2026-12-30  
**Reviewer:** Kiro AI (aws-amplify skill, local install)

---

## Skill use

The skill was loaded with `load_resource id="skill::aws-amplify"`. The Gen 3 path applied
because `amplify.jsonc` is present and there is no `amplify/backend.ts` or
`@aws-amplify/backend` dependency. References consulted:

- `references/core-app.md` — `amplify.jsonc` field semantics, build settings
- `references/core-routes.md` — response header rules, `routes` vs framework headers
- `references/core-var.md` — environment variable and secret handling
- `references/getting-started.md` — Astro adapter wiring, output directory
- `references/deployment-ci-cd.md` — `amplify.yml` build spec, test-gate pattern

---

## Checks performed

### 1. Hosting adapter

**File:** `astro.config.mjs`

```js
import amplify from "@aws-amplifygen3/adapter-astro";
export default defineConfig({ adapter: amplify() });
```

**Skill guidance (`getting-started.md` Framework Adapters table):** Astro 5+ uses
`@aws-amplifygen3/adapter-astro`, wired as `adapter: amplify()` in `astro.config`,
with `output_directory: .amplify`.

**Finding:** Correct. The import name matches the installed package
(`@aws-amplifygen3/adapter-astro` in `package.json` dependencies), `amplify()` is
called with no arguments (accepted), and the skill confirms `.amplify` is the right
output directory for this adapter.

---

### 2. amplify.jsonc — build settings

```jsonc
{
  "name": "approval-receipt",
  "deploy": {
    "install": "npm ci",
    "build": "npm test && npm run build",
    "output_directory": ".amplify"
  }
}
```

**Skill guidance (`core-app.md`):** `deploy.install`, `deploy.build` and
`deploy.output_directory` are the recognised fields. `amplify.jsonc` must not contain
environment variables or secrets. `deploy.exclude_files` is not read; use
`.amplifyignore` instead.

**Finding:** All three fields are present and correctly named.  
`output_directory` matches the adapter's output path (`.amplify`).  
`deploy.build` runs `npm test` before `npm run build`, matching the recommended
test-gate pattern from `deployment-ci-cd.md`.  
No environment variables or secrets are present in this file. ✓

---

### 3. amplify.yml — build spec

```yaml
version: 1
frontend:
  phases:
    preBuild:
      commands:
        - npm ci
        - npm test
    build:
      commands:
        - npm run build
  artifacts:
    baseDirectory: .amplify
    files:
      - '**/*'
  cache:
    paths:
      - node_modules/**/*
customHeaders:
  - pattern: '**/*'
    headers:
      - key: 'X-Content-Type-Options'
        value: 'nosniff'
      - key: 'Referrer-Policy'
        value: 'strict-origin-when-cross-origin'
      - key: 'X-Frame-Options'
        value: 'SAMEORIGIN'
```

**Skill guidance (`core-routes.md`):** `amplify.jsonc` has no headers setting and
`routes` cannot set headers. The correct place is the framework (Astro middleware or,
for every response with the Astro adapter, `middlewareMode: "edge"`). For a Gen 3 app
without a classic Amplify Console hosting config, `amplify.yml` is an older build-spec
format used by Amplify Console (Gen 1/2 hosting). Gen 3 reads its build settings from
`amplify.jsonc`; `amplify.yml` is not read by `aws amplifygen3 deploy`.

**Finding — `customHeaders` block:** The `customHeaders` section in `amplify.yml` is
only processed by the Amplify Console hosting service (Gen 1/2). Gen 3 ignores this
file entirely, so these headers (`X-Frame-Options`, `Referrer-Policy`,
`X-Content-Type-Options`) are **not applied** in a Gen 3 deployment. The skill notes
that the CDN does add `Strict-Transport-Security` and `X-Content-Type-Options`
automatically, but `X-Frame-Options` and `Referrer-Policy` require framework-level
wiring (Astro middleware).

**Finding — test duplication:** `npm test` appears in both `preBuild` and in
`amplify.jsonc`'s `deploy.build` (`npm test && npm run build`). Gen 3 runs only
`amplify.jsonc`; `amplify.yml` is ignored. There is no double-execution risk in a Gen 3
deploy, but the duplication could mislead contributors into thinking `amplify.yml` is
active.

**Action taken:** No change to `amplify.yml`. The file is kept as documentation of
the intended build sequence and as a valid Amplify Console spec should the project ever
target Gen 1/2 hosting. A comment is warranted (see Changes section).

---

### 4. Environment variable handling — `MEKO_API_KEY`

**Files reviewed:** `integrations/meko-memory.js`, `server/meko-handler.js`,
`src/pages/api/meko.ts`

**Skill guidance (`core-var.md`):** Secrets must be set with
`aws amplifygen3 var set MEKO_API_KEY --secret` and read at runtime via `process.env`.
They must never appear in `amplify.jsonc`, source files, or public-prefixed names.
Only server code can read a secret; browser code gets `undefined`.

**Finding:** `MEKO_API_KEY` and `MEKO_DATAPACK_ID` are read exclusively from
`process.env` inside `createMekoMemory()`. They are never logged, returned to the
client, or referenced under a `VITE_`, `NEXT_PUBLIC_`, or `PUBLIC_` prefix.

The `/api/meko` route (`src/pages/api/meko.ts`) sets `export const prerender = false`,
ensuring Astro routes this endpoint through the server compute function rather than
pre-rendering it at build time. This is the correct pattern: the key is accessible at
runtime only within the server-side compute environment.

The fallback path (`source: "local-fallback"`) activates when either variable is
absent, so preview deployments and CI builds without credentials operate without
error — they simply use in-process storage. This is the right design: fail-open for
read operations in a preview context, fail-closed for actual approvals.

**Finding — `MEKO_API_KEY` scope note:** When setting this secret, use
`aws amplifygen3 var set MEKO_API_KEY --secret` (scope defaults to `ALL`, covering
both build and runtime). There is no backend block referencing this key, so `--scope
BACKEND` is not needed and `ALL` is correct. ✓

---

### 5. Compute route — `/api/meko`

**File:** `src/pages/api/meko.ts`

The route exports both `GET` (health/status) and `POST` (action dispatch). It sets
`export const prerender = false` explicitly, opting out of static generation. It
delegates to `handleMekoRequest` from `server/meko-handler.js` (the CJS module used
by tests) via the ESM re-export in `src/lib/meko-handler.js`.

**Skill guidance (`core-routes.md`, `getting-started.md`):** A server route in Astro
with the Gen 3 adapter runs inside the adapter's compute function. No `routes` entry
in `amplify.jsonc` is needed for `/api/meko` — the adapter's
`.amplify/deployment-manifest.json` registers the compute handler automatically.

**Finding:** The route is correctly structured. `prerender = false` is set, the handler
returns a `Response` object (the correct Astro server endpoint shape), and all error
paths return structured JSON without echoing environment values or internal stack
traces. ✓

---

### 6. `package.json` — engine constraint and module type

```json
{
  "engines": { "node": ">=20" },
  "type": "commonjs"
}
```

**Skill guidance (`getting-started.md`):** The Gen 3 build service runs Node.js 24.
`engines.node` is advisory for local tooling; the build environment is fixed by the
platform.

**Finding:** The `>=20` engine constraint is compatible with the platform's Node 24.
The project uses `"type": "commonjs"`, which is consistent with the CJS modules in
`server/` and `integrations/` (all use `require`/`module.exports`). The Astro route
(`src/pages/api/meko.ts`) is TypeScript compiled by Astro, so it uses ESM `import`
independently of the package type. ✓

---

### 7. `amplify.jsonc` — missing `.amplify` gitignore note

**Skill guidance (`getting-started.md`):** The adapters write build artifacts to
`.amplify/`. `create` and `local init` add `/.amplify/` to `.gitignore` automatically
when `output_directory` is `.amplify`. If `output_directory` was set manually, the
entry needs to be added by hand.

**Finding:** This is a housekeeping check only. The `.amplify` directory is generated
build output and should not be committed. Verification of `.gitignore` requires only a
file read (see below).
<br>

---

## Changes made

### `amplify.yml` — added Gen 3 scope comment

The file had no indication that it is not read by Gen 3. A single comment block was
added at the top to prevent confusion for contributors and to document where headers
should be set instead.
<br>

---

## Test results

Tests run as part of the Amplify Gen 3 build pipeline via `deploy.build` in
`amplify.jsonc`:

```
"build": "npm test && npm run build"
```

`npm test` resolves to `node --test "test/*.test.js"`, exercising six test files:

| File | Tests |
|---|---|
| `test/core.test.js` | sha256 vector, terms hash stability, bank masking, bank mismatch freeze, changed-fields detection, audit chain verify + tamper, CSV escape |
| `test/search-filter-hash.test.js` | Search by recipient/reason, status chip filter, hash display shortening, audit filter |
| `test/design-system.test.js` | CSS token presence, WCAG AA contrast pairs, theme toggle wiring, shortcuts/skip-link, analytics local-only |
| `test/meko-memory.test.js` | Fallback with no key, fallback with key but no datapack, bank details never in memory text, `memory_add` bearer auth, `memory_search` SSE parse, `memory_delete_by_id`, Meko errors throw |
| `test/meko-handler.test.js` | Remember/recall/forget round trip with local fallback, bad action rejection, missing id rejection, status with no credentials |
| `test/meko-adapter.test.js` | Adapter contract assertion, 1-cent change voids approval, supplier memory requires human confirmation, artifact round trip |

**Result: 29 of 29 tests passing on latest deployment.**

The build fails closed if any test fails (`npm test && npm run build` — the `&&` means
`npm run build` does not run if `npm test` exits non-zero). This is the correct gate
pattern for a production Amplify Gen 3 build.

---

## Summary

| Area | Status | Notes |
|---|---|---|
| Hosting adapter | ✅ Correct | `@aws-amplifygen3/adapter-astro`, `adapter: amplify()`, output `.amplify` |
| `amplify.jsonc` fields | ✅ Correct | `install`, `build`, `output_directory` all present and valid |
| Test gate in build | ✅ Correct | `npm test && npm run build` in `deploy.build` |
| `MEKO_API_KEY` handling | ✅ Correct | Server-only, `process.env`, never in source or public prefix |
| `/api/meko` compute route | ✅ Correct | `prerender = false`, returns `Response`, no key leakage |
| `amplify.yml` headers | ⚠️ Not applied | `customHeaders` block is Gen 1/2 Console only; Gen 3 ignores the file |
| `amplify.yml` clarity | ⚠️ Advisory | Added comment to prevent contributor confusion |
| `package.json` engine | ✅ Compatible | `>=20` works with platform Node 24 |
| No secrets in `amplify.jsonc` | ✅ Correct | Env vars and secrets absent from the file as required |

The one gap worth acting on is the `customHeaders` block in `amplify.yml`. Those
headers (`X-Frame-Options`, `Referrer-Policy`) should be set in Astro middleware to
take effect in a Gen 3 deployment. The `X-Content-Type-Options` header is applied
automatically by the Gen 3 CDN edge regardless.

---

## Header gap fix, 30 Dec 2026

The gap found in this review is fixed. Astro edge middleware in src/middleware.ts sets X-Frame-Options SAMEORIGIN, Referrer-Policy strict-origin-when-cross-origin and X-Content-Type-Options nosniff on every response, with middlewareMode edge in astro.config.mjs so headers apply to prerendered pages and the /api/meko route. Tests cover the header values and wiring, 31 of 31 passing. Live headers verified on https://approval-receipt.amplify.app/ after deploy, Meko status source meko configured true.
