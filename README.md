# ParcelPilot AI Support Agent

An AI-assisted support chatbot for ParcelPilot, a fictional logistics company. It answers customer and staff questions from policy documents and live account data, enforces role/account-scoped access control, and proposes state-changing support actions (escalations, cancellations, service credits) that require explicit human confirmation before anything is written.

Built for the CalQuity AI Engineer hiring assessment.

## Stack

- **Next.js 14** (App Router, TypeScript) — single deployable app, UI + API routes.
- **SQLite** (`better-sqlite3`) — structured data (accounts/orders/tickets) and the document-chunk store. No external database.
- **Local vector search** — policy documents are chunked and embedded via the Gemini embeddings API; similarity search is plain cosine similarity computed in-process (the corpus is ~6 documents, no vector DB needed).
- **Google Gemini** — the agent's reasoning/tool-calling model (native function calling).
- **Tailwind CSS** — styling.

No Supabase, no Postgres, no Docker. `npm install && npm run setup && npm run dev` is the whole story.

## Setup

```bash
npm install
cp .env.example .env.local   # then fill in GEMINI_API_KEY
npm run setup                # seeds SQLite from data/*.csv, then embeds knowledge_base/*.md
npm run dev                  # http://localhost:3000
```

`GEMINI_API_KEY` (from https://aistudio.google.com/apikey) is required for `npm run ingest` (embeddings) and for the chat itself. `npm run seed` alone (structured data + personas) works without a key, as does the `/insights` proactive-detection dashboard.

## How it's organized

```
knowledge_base/   Full text of the 6 provided PDFs (policy docs, SOP, ops guide, 2 enterprise agreements)
data/             accounts.csv / orders.csv / tickets.csv, exported from the provided workbook
lib/db.ts         SQLite schema + connection
lib/embeddings.ts Gemini embeddings + cosine-similarity search over doc_chunks
lib/agent/        System prompt, the 3 tool definitions + server-side access-control enforcement, the Gemini tool-calling loop
lib/insights.ts   Deterministic heuristics for the Proactive Detection dashboard
lib/auth/session.ts  Signed-cookie "persona" session (demo auth)
scripts/          seed-db.ts (CSV -> SQLite), ingest-docs.ts (markdown -> embedded chunks)
app/login         Persona picker (acts as login)
app/chat          Chat UI
app/insights      Staff-only proactive-detection dashboard
app/api/chat      The agent loop endpoint
app/api/actions/confirm  Executes a confirmed state-changing proposal (never the LLM directly)
```

## Design notes (short version — see `docs/ARCHITECTURE.md` for the full write-up)

- **Access control is enforced server-side, not trusted from the model.** Every tool execution takes the authenticated session identity and force-scopes the query/write — a customer persona cannot see another account's data no matter what the model is tricked into asking for.
- **Exactly 3 tools**, per the assessment: `search_policy_documents` (RAG), `query_account_data` (structured reads), `propose_escalation` (the only state-changing tool). Proactive detection is intentionally a separate deterministic dashboard, not a 4th chat tool.
- **State-changing actions are two-phase.** The model can only *propose* an escalation/credit/cancellation; the proposal is rendered as a confirmation card in the UI, and only an explicit user click hits a separate REST endpoint to actually write it — the model never gets to "confirm its own action."
- **Trust & reliability is handled explicitly, not hoped for.** The deprecated v2 support policy is excluded from normal search results and labeled loudly if surfaced; `tickets.historical_resolution` is flagged in every tool result as an unverified past claim; the known SwiftShip webhook-delay issue (KI-211) is surfaced whenever order-status conflicts come up; accounts without a custom contract explicitly fall back to standard policy instead of the model inventing terms.

## Demo personas

Login is a persona picker (no real passwords): one customer persona per account (Northstar Logistics, LumenWorks, Beacon Retail, Axis Labs) plus two staff personas (Support Agent, Support Manager). Staff can query across accounts and see `/insights`; customers are locked to their own account everywhere, including inside the chat tools.
