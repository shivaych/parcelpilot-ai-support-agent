# Demo Video Script (~5 minutes)

Record with `npm run dev` running and the database already seeded/ingested (`npm run setup`). Suggested screen recorder: OS-native (Windows Game Bar `Win+G`, or OBS) at 1080p+.

## 0:00 – 0:40 — Architecture (talk over a quick look at the repo / README)

- "This is ParcelPilot Support — an AI chatbot for a logistics company, built for the CalQuity assessment. Single Next.js app, SQLite for structured data, local embeddings for document search, Gemini for the agent's reasoning and tool calls. No external database, no Docker — `npm install`, `npm run setup`, `npm run dev`."
- Briefly show `lib/agent/tools.ts` — "Exactly three tools: search documents, query structured data, and propose a state-changing action. Access control is enforced here, server-side, not trusted from the model."

## 0:40 – 1:30 — Access control, customer view

- Open `/login`, pick **Northstar Logistics (customer)**.
- Ask: *"What's your standard cancellation fee policy?"*
  - Point out: answer cites **v3 (current)**, mentions Northstar's contract override (no fee, any time, before pickup) — not the deprecated v2 numbers.
- Ask: *"Can you check the status of my recent orders?"* — shows only Northstar's orders (ORD-1001, ORD-1002), never another account's.

## 1:30 – 2:15 — Trust & reliability trap #1: webhook delay

- Same Northstar persona, ask: *"I think my parcel was picked up but the app still says BOOKED — what's going on?"*
- Point out: the assistant doesn't just assert pickup failed — it surfaces the known SwiftShip webhook-delay issue (KI-211) and recommends verifying with the carrier rather than guessing.

## 2:15 – 2:50 — Trust & reliability trap #2: deprecated policy / no-contract fallback

- Switch persona to **Beacon Retail (customer)** — no custom contract on file.
- Ask an SLA question — assistant falls back to standard policy and says so explicitly, instead of inventing contract terms.
- (Optional, if time) mention that asking the assistant to compare "old vs. new policy" would surface v2 but clearly labeled DEPRECATED — it's excluded by default.

## 2:50 – 3:40 — State-changing action with confirmation

- Switch to **Support Agent**.
- Ask something that warrants a real escalation/credit, e.g. reference LumenWorks' ORD-2002 (carrier-fault, pickup window long past) and ask the assistant to propose a service credit.
- Show the **confirmation card** appearing in the chat — explain: the model only proposed it, nothing is written yet.
- Click **Confirm** — show it becomes `confirmed`. Then do the same with an amount over INR 1,000 (or point to the code) to show it routes to **manager review** instead, and that an Agent persona can't self-approve it.

## 3:40 – 4:20 — Multi-step reasoning + tool visibility

- Ask a question that needs both a document lookup and a data lookup in one turn, e.g.: *"Is LumenWorks entitled to a service credit on ORD-2002, and how much?"*
- Point out the tool badges under the reply (policy search + account data query both fired), and that the answer combines LumenWorks' contract-specific credit terms (fixed INR 300 / 4-hour threshold) with the actual order data.

## 4:20 – 4:50 — Proactive Detection dashboard

- Switch to **Support Manager**, open `/insights`.
- Walk through: the LumenWorks recurring bulk-upload issue (two tickets, different wording), the ORD-2002 SLA violation with the correct account-specific credit note, the TKT-504 webhook-delay flag, and the TKT-505 "possible API key exposure" ticket flagged as misrouted and needing human/security escalation rather than a policy answer.

## 4:50 – 5:00 — Close

- "Everything here — access control, source-freshness handling, confirmation-gated actions, and proactive detection — is enforced in code, not just prompted for. Repo and setup instructions are in the README."
