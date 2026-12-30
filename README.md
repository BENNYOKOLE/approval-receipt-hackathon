# Approval Receipt for AI Agents

Approve the exact terms. Nothing else can ride on your yes.

Approval Receipt is an approval layer for AI agent actions. An agent prepares an action. A human approves a plain English card showing exact terms, bound to a SHA-256 hash. Any change after approval voids the approval. Supplier bank-detail mismatches freeze for human sign-off. Every event enters a hash-chained audit log.

Live demo: https://approval-receipt.amplify.app/

## Honest preview limits

This repository holds a hackathon demo and preview, not a customer-ready product. Payments run in test mode. No live payments and no money movement. The app never moves money, never holds funds and never stores bank credentials. Workspace data lives in browser local storage. Account server, database, email sending, live payment provider, affiliate program and support bot are missing by design until validation proves demand.

## Setup

Requirements: Node.js 20 or newer.

```bash
npm ci
npm test
npm run build
npm start
```

Local preview runs at http://localhost:4173 by default. Set PORT to change it.

## Environment variables

Names only. Values belong in your hosting environment, never in the repository.

- `MEKO_DATAPACK_ID`: dedicated Meko datapack id.
- `MEKO_API_KEY`: Meko API key, secret, server routes only. In Amplify Gen 3 use scope All with Secret ticked so app server routes can read it. Never use a public prefix.
- `MEKO_CONVERSATION_ID`: optional existing Meko conversation id.
- `MEKO_AGENT_ID`: optional agent id, default approval-receipt.
- `MEKO_MCP_URL`: optional MCP endpoint override.

Without the datapack id and API key, shared memory calls fall back to a local in-memory store and the UI labels the source as local fallback. With credentials present and Meko erroring, calls fail closed.

## Architecture

- Astro with the Amplify adapter. The page prerenders. The `/api/meko` route opts out of prerendering and runs in compute.
- `src/templates/index.html`: page template.
- `public/core.js`: shared logic for hashing, canonical terms, bank masking, mismatch checks, changed-field detection, audit chain, search, filters and receipt ids. Runs in browser and Node tests.
- `public/app.js`: workspace UI, toasts, shortcuts, theme, local analytics hooks.
- `public/meko-ui.js`: shared memory panel calling only `/api/meko`.
- `src/lib/meko-handler.js` and `src/lib/meko-memory.js`: server handler and Meko MCP client bundled into compute.
- `integrations/meko-memory.js`: CommonJS copy for tests and the local server. Keep both copies in sync.
- `amplify.jsonc` and `amplify.yml`: install with npm ci, test, build, deploy the .amplify output with security headers.

## Meko usage

Actions on `/api/meko`: remember, recall, forget, status. Remember strips full bank details and stores bankLast4 only. Memory calls carry a conversation id, created once through conversation_create and cached. Recall returns matching receipts with scores. Forget deletes by memory id. A live smoke test passed 30 December 2026: remember, recall with bankLast4 only, forget deleted true, recall again zero.

## Demo cases

Seeded on first load, resettable from the workspace:

1. Clean payment: USD 1,250 to Northwind Studio, bank ending 4821, pending.
2. Bank-change attempt: USD 389 to Brightline Hosting, requested bank ending 7710 against saved record ending 9034, frozen.
3. Changed-amount attempt: Cedar Legal approved at USD 480, changed to USD 640, approval void with the change highlighted.

## Tests

```bash
npm test
```

29 tests cover hashing, masking, mismatch, changed fields including a 1-cent void, audit chain verification and tamper detection, CSV export, Meko adapter and client contracts, server handler, search, filters, receipt ids, design tokens, contrast, theme, shortcuts and local analytics.

## Pricing tests

Solo $19 per month. Team $49 per month. Validation gate: 10 conversations, 5 testers, 3 pilot commitments at $19 per month, no payment taken during validation.
