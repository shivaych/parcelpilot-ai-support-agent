# Architecture Note

ParcelPilot Support is a single Next.js app (App Router, TypeScript) — chat UI, API routes, and all backend logic in one deployable unit. No separate backend service, no external database: everything runs off a local SQLite file, which is plenty for the assessment's dataset (4 accounts, 6 orders, 7 tickets, 6 policy/agreement documents). `npm install && npm run setup && npm run dev` is the whole story.

It supports **both** user contexts the brief allows choosing between — customer-facing and internal staff — through one interface with persona-based identity, since the access-control logic is the same code path either way and demonstrating both exercises more of the spec.

```
Browser (chat UI)
   │  fetch /api/chat  { message, history }
   ▼
app/api/chat/route.ts
   │  reads the signed session cookie (persona identity)
   ▼
lib/agent/gemini.ts  — tool-calling loop against Gemini
   │  model requests a tool call
   ▼
lib/agent/tools.ts  — executes the tool, SERVER-SIDE, scoped to the caller's identity
   │
   ├─ search_policy_documents → lib/embeddings.ts → doc_chunks table (SQLite)
   ├─ query_account_data      → accounts / orders / tickets tables (SQLite)
   └─ propose_escalation      → escalations table (SQLite), status = pending_confirmation
   │
   ▼
result fed back to Gemini → final reply + tool trace + any proposals → JSON response → UI
```

## Agent design

The agent is a server-side Gemini function-calling loop (`lib/agent/gemini.ts`), one per chat turn: the client sends the new message plus a plain-text `{role, content}` history; the server rebuilds a Gemini chat session, lets the model request tool calls, executes them, feeds results back, and repeats (capped at 6 iterations) until the model produces a final text reply. The model never talks to the database or the document store directly — every tool call is intercepted and executed by `lib/agent/tools.ts`, which is also where identity/access-control enforcement lives, not in the model's instructions.

The system prompt (`lib/agent/systemPrompt.ts`) is built per-request from the caller's session, so a customer's prompt and a staff member's prompt differ in what they're told they may see — but this is belt-and-suspenders, not the actual control: even if the model ignored the prompt entirely, the tool layer would still refuse to return another account's data.

Confirmation is intentionally **not** part of the agent loop. The model can only *propose* a state-changing action; the proposal is rendered in the UI as a confirmation card, and only an explicit human click hits a separate endpoint (`/api/actions/confirm`) to actually execute it. The model is never asked to confirm its own action, which avoids the failure mode where a model talks itself (or is prompted) into confirming something it shouldn't.

## Tool design

Exactly three tools, matching the spec, implemented as Gemini function declarations in `lib/agent/tools.ts`:

1. **`search_policy_documents(query, includeDeprecated?, topK?)`** — document search/retrieval. Cosine-similarity search over embedded chunks of all six source documents. Deprecated content is excluded by default and clearly labeled "DEPRECATED — DO NOT USE" on the rare occasion it's explicitly requested for comparison.
2. **`query_account_data(entity, accountId?, id?, status?)`** — structured-data lookup. Parameterized reads over `accounts`/`orders`/`tickets`; this is also where a calculation like a service-credit amount gets its inputs (fee, fault flags, pickup timestamps), with the arithmetic and rule application done by the model reasoning over the returned facts plus the applicable policy/contract text.
3. **`propose_escalation(category, description, proposedResolution?, proposedAmountInr?, ...)`** — the one state-changing action tool. It only ever writes a `pending_confirmation` row; it can't skip confirmation, because the code path that flips a row to `confirmed` is a different, human-triggered endpoint.

Each tool's execution function takes the authenticated session as a parameter and re-derives its own scoping from it — arguments the model supplies (like an `accountId`) are only trusted for staff callers; for a customer persona they're ignored outright and overridden with the session's own account.

## Document and structured-data handling

- **Structured data**: `scripts/seed-db.ts` loads the provided workbook's CSV export verbatim into SQLite (`accounts`, `orders`, `tickets`), and seeds a `personas` table — one customer persona per account, plus two staff personas (agent, manager) — since the source data has no login/user table of its own.
- **Documents**: `scripts/ingest-docs.ts` splits each of the six documents by `##` heading, embeds each section with Gemini's embedding model, and stores the vector as JSON in a `doc_chunks` table alongside metadata: `doc_status` (`current`/`deprecated`) and `account_scope` (`null` for global policy, or an account ID for the two enterprise agreements). Retrieval is in-process cosine similarity over every chunk the caller is allowed to see — no vector database, since the corpus is ~24 chunks.
- **Escalations**: a new table for the one state-changing tool, with a status lifecycle (`pending_confirmation → pending_manager_review → confirmed`) that mirrors the SOP's manager-approval rule for credits above INR 1,000.

## Source reliability and conflict handling

The source pack plants several specific reliability traps; each is handled by a concrete mechanism, not just a prompt instruction:

| Trap | Mechanism |
|---|---|
| Deprecated v2 policy vs. current v3 | `doc_status` field excludes v2 from default search results; system prompt forbids treating deprecated content as current even in the rare case it's surfaced for comparison |
| Customer agreements override general policy | Retrieval returns the account-scoped contract chunk alongside the general policy chunk; system prompt states the precedence order explicitly (signed agreement > current policy > product docs > historical tickets) |
| Historical ticket resolutions may be wrong | Every ticket tool-result carries a `historical_resolution_warning` field next to the raw value, and the system prompt forbids treating it as authoritative |
| SwiftShip webhook can lag (KI-211) | Surfaced in the KB (so search finds it) and as a standing detector on `/insights`; system prompt tells the model not to assert "pickup failed" from `BOOKED` status alone |
| Accounts without a custom contract | `search_policy_documents` only returns a contract chunk when one actually exists for that account; system prompt requires an explicit standard-policy fallback rather than invented terms |
| Security-incident ticket mixed into the support queue | System prompt routes anything security/credential-flavored to immediate escalation instead of a policy lookup; `/insights` flags it independently as a sanity check |
| LumenWorks' contracted SLA partially matches the default tier | The contract chunk is still preferred over the default even where numbers coincide, so the *weekend-coverage* and *credit* differences that do differ aren't silently dropped |

Two structural decisions do more work than any single prompt rule: (1) every document chunk carries explicit freshness/scope metadata that the model can reason over, rather than freshness being implicit in file order or naming; and (2) uncertainty is a legitimate model output — the system prompt explicitly instructs "escalate rather than guess" for conflicting data, unconfirmed fault, or requests outside the source pack's coverage, and `propose_escalation` exists specifically so "I don't know, but here's what I'm doing about it" is an action, not a dead end.

## Major technical trade-offs

- **SQLite + in-process cosine similarity, not a hosted vector DB.** The dataset is tiny (4 accounts, ~13 structured rows, ~24 document chunks). A hosted Postgres/pgvector setup would look more "production" but adds an external account, a cost, and a credential-management step for no functional benefit at this scale; the code is structured so swapping in a real database later is a `lib/db.ts` change, not a rewrite.
- **Deterministic heuristics for proactive detection, not a 4th LLM tool.** The spec asks for exactly three tools; recurring-issue clustering and SLA-violation detection are better served by plain, auditable code than by asking a model to eyeball a ticket list and hope it notices a pattern.
- **A persona picker instead of real authentication.** The source pack has no user/credential table. A persona picker demonstrates the same access-control enforcement end-to-end and lets a reviewer test every account/role combination in one sitting; building real auth would have added implementation time without adding signal about the actual ask.
- **No streaming.** Single request/response per turn keeps the tool-calling loop simple to reason about and debug; the UI still communicates "what's happening" via a working indicator during the call and a post-hoc list of which tools ran and with what arguments.
