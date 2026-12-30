# ContextCon architecture draft, Approval Receipt

Status: internal preparation only. No Meko account, no HackerEarth registration and no submission exist. Benedict approval is required before any account creation, public repository change or submission.

Entry title: Approval Receipt: Shared Memory for Agent Approvals

Deadline recorded in the entry pack: 17 January 2027, 11:59pm PT. Internal target: 15 January 2027.

## Problem in one screen

Multi-agent systems share context, but approval often lives in one chat thread. One agent prepares a payment, another agent edits the amount, and a supplier email swaps bank details. No agent can prove the exact terms the human approved.

Approval Receipt treats approval as governed shared memory. The human approves one exact set of terms. Every agent reads the same receipt. Any change voids the approval for every agent and records the diff.

## Branch plan

Branch: `hackathon/contextcon-amplify-prep`

Purpose: prepare both hackathon entries without changing the protected preview behaviour on `master`.

Planned commits on this branch:

1. ContextCon architecture, data model and Meko adapter interface with an in-memory test double.
2. Seed demo cases mapped to the ContextCon demo script, with tests for the 1-cent void.
3. AWS Amplify local deployment configuration, proof capture plan and running-cost notes.
4. Entry README draft and Amplify article draft for Benedict approval.
5. Final readiness report with blockers.

Merge rule: nothing merges to a public branch, and the repository stays private, until Benedict approves the public repository decision and licence choice.

## Meko integration design

The adapter boundary lives in `integrations/meko-adapter.js`. The preview app keeps working without Meko. The ContextCon build swaps the in-memory test double for a real Meko MCP client once Benedict approves account creation and access is granted.

Mapping to Meko concepts, from the entry pack:

- Conversations: agent approval requests. Each request thread holds the action type, exact amount, currency, recipient, masked bank details, reason and expiry.
- Memory: supplier records and approval policy. Supplier memory holds the saved bank details fingerprint, last 4 digits for display, and the human who confirmed the record.
- Knowledge: approval rules. Rules state that approval binds to the terms hash, bank changes freeze, and expired approvals cannot execute.
- Artifacts: hash receipts and audit exports. Each approval writes a receipt artifact with the SHA-256 terms hash, decision, timestamp and changed-field diff where relevant.
- Decision tracing: approve, reject, void and freeze events with reasons. The trace answers the auditability question, why did the agent do that, in one screen.

Adapter operations:

- `writeRequest(request)` stores the canonical terms and terms hash, returns a memory reference.
- `readApprovedTerms(requestId)` returns the approved snapshot and hash, or null when no approval stands.
- `writeDecisionTrace(event)` appends an approve, reject, void or freeze event with reason and previous hash.
- `readSupplierMemory(recipient)` returns the saved supplier record used by the bank-change guard.
- `writeSupplierMemory(record)` updates supplier memory only after separate human confirmation.
- `writeArtifact(name, content)` stores the receipt or audit export and returns an artifact reference.

Failure rule: when Meko is unreachable, the app must not approve. The approval card shows a memory unavailable state and the action stays pending. Approval without shared memory would defeat the entry claim.

## Data model

### ApprovalRequest

- `id`: stable request identifier.
- `actionType`: pay supplier invoice, pay contractor, release escrow, change bank details, or other named action.
- `amount`: exact amount, stored and hashed at two decimal places.
- `currency`: ISO currency code.
- `recipient`: recipient name as shown to the human.
- `bankDetails`: full details held only where needed for comparison, displayed masked to last 4 digits, never exported in full.
- `reason`: plain-English reason shown on the approval card.
- `expiry`: ISO timestamp after which approval cannot execute.
- `status`: pending, approved, rejected, void, frozen or expired.
- `termsHash`: SHA-256 hash of the canonical terms.
- `approvedSnapshot`: exact terms at approval time, present only while approval stands or for void comparison.
- `changedFields`: fields that differ from the approved snapshot after a void.
- `createdBy`: agent identifier that prepared the request.
- `createdAt`: ISO timestamp.

### SupplierMemory

- `name`: supplier name used for matching.
- `bankDetailsFingerprint`: hash of normalised bank details for comparison.
- `bankLast4`: display value.
- `confirmedBy`: human identifier who confirmed the record.
- `confirmedAt`: ISO timestamp.
- `source`: invoice, contract, or separate human confirmation. Email alone never updates supplier memory.

### DecisionTrace

- `id`: event identifier.
- `requestId`: linked approval request.
- `type`: created, approved, rejected, changed, void, frozen, bank_confirmed or expired.
- `actor`: human or agent identifier.
- `reason`: plain-English reason.
- `termsHash`: hash of terms at the time of the event.
- `prevHash`: previous trace hash, forming the chain.
- `hash`: hash of this event and the previous hash.
- `ts`: ISO timestamp.

### ReceiptArtifact

- `requestId`: linked approval request.
- `termsHash`: approved terms hash.
- `decision`: approved or rejected.
- `decidedBy`: human identifier.
- `decidedAt`: ISO timestamp.
- `exportFormat`: JSON or CSV for audit exports.

## Seed demo cases

The preview already seeds three cases. The ContextCon script reuses them with one adjustment, the changed amount becomes a 1-cent change for the video hook.

1. Clean approval: Northwind Studio, USD 1,250.00, bank ending 4821, pending. Human approves exact terms and a hash receipt is issued.
2. Changed-amount void: approved terms change by USD 0.01. Approval becomes void, amount is highlighted, every agent reading shared memory sees the void state.
3. Bank-change freeze: Brightline Hosting, USD 389.00, requested bank ending 7710 against saved record ending 9034. Approval freezes until a human confirms the new details through a separate check.

Demo order follows the entry pack script, under 5 minutes, ending on the audit trace screen.

## Judging map

- Use of Meko, 30 percent: conversations, memory, knowledge, artifacts and decision tracing each carry a named part of the approval flow.
- Impact, 25 percent: prevents silent term changes and supplier bank fraud for solo founders and small teams running agents.
- Technical execution, 20 percent: working demo, MCP adapter, tests, setup instructions in the entry README draft.
- Innovation, 15 percent: approval as shared governed memory, enforced by hash binding, not by prompt instruction.
- Presentation, 10 percent: demo video under 5 minutes, this architecture doc, metrics measured during the build with sources.

## Blockers needing Benedict

1. HackerEarth and Meko accounts, or approval of the account creation route, with name, email, company, LinkedIn and GitHub details for registration.
2. Public repository decision and licence choice. The current repository is private.
3. Exact submission text, demo video and presentation approval before anything is submitted or published.
4. Prize payment method confirmation, not stated on the pages checked on 29 December 2026.
