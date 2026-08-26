# Product Note

## Which additional client problem I chose, and how

I addressed **both** — the time cost of doing so was small because they share almost all their underlying infrastructure with the core requirements, and skipping either would have left an obviously incomplete answer to "what does ParcelPilot need beyond the minimum."

**Problem 1, Proactive Detection**, is a staff-only `/insights` dashboard (`lib/insights.ts`) built from deterministic SQL/JS heuristics rather than another LLM call: recurring-issue clustering (tickets from the same account whose subjects share significant keywords — catches LumenWorks' two independent bulk-upload complaints), SLA/pickup-window violations cross-referenced against each account's actual contract terms, and an "unusual patterns" detector that flags a likely instance of the known SwiftShip webhook-delay bug instead of a real failure, plus a security-flavored ticket that was clearly misrouted into the support queue. I chose deterministic code over a 4th agent tool deliberately: pattern detection over a fixed, auditable rule set is something you can trust and unit-test; asking a model to "notice things" in a ticket list is not.

**Problem 2, Trust and Reliability**, is addressed structurally rather than as a bolt-on: every document chunk carries explicit freshness/scope metadata (current vs. deprecated, which account it applies to) that the retrieval layer and system prompt both reason over; ticket data carries an explicit "this is an unverified past claim" flag next to historical resolutions; and the system prompt treats uncertainty as a legitimate, first-class output — "escalate rather than guess" for conflicting data, unconfirmed fault, or anything outside the source pack's coverage. See `docs/ARCHITECTURE.md`'s conflict-handling table for the concrete mechanism behind each specific trap in the source pack.

## Anything else I'd build for ParcelPilot, prioritized

1. **Real authentication and an audit log.** The persona picker is fine for a demo; a production version needs real customer/staff identity (SSO for staff, API keys or session auth for customers) and — just as important — a durable, queryable log of every tool call and every confirmed action, who triggered it, and what data it touched. This is the single highest-priority gap: it's both a security requirement and the foundation the next two items depend on.
2. **A feedback and correction loop.** Right now a wrong or unhelpful answer just... happens. Staff should be able to flag an assistant response as wrong directly in the transcript, and that flag should route back to whoever owns the source document, not disappear. Over time this is what actually keeps the knowledge base trustworthy as policies change — better than hoping someone remembers to re-ingest documents.
3. **Push notifications for what `/insights` finds, and for manager-review escalations.** A dashboard only helps if someone opens it. P1-equivalent findings (an SLA breach, a spike in the same complaint across accounts, an escalation sitting in manager review) should page or Slack the right person, not wait to be noticed.
4. **A real retrieval pipeline as the document corpus grows.** Cosine similarity over ~24 in-memory chunks works today; it won't at real scale, and more importantly, static markdown snapshots re-introduce the exact "deprecated doc nobody removed" problem this assessment tests for. The real fix is live sync from wherever ParcelPilot's actual policies live (Confluence/Google Docs/a CMS) with explicit supersession links between document versions, not a status field maintained by hand.
5. **Streaming responses**, once (1)–(4) are in place and usage justifies the added complexity — multi-tool turns can take 10–20 seconds today, which is fine for a demo and would start to matter at real volume.

## What I intentionally left out

- **Automated tests.** Everything here was verified by manual end-to-end runs (build, type-check, and live browser walkthroughs of every persona/role combination, the confirmation flow, and the manager-approval path) rather than a test suite — a reasonable trade for the assessment's time box, not a stance that tests don't matter.
- **Real authentication, CI/CD, rate limiting, and cost controls** on the Gemini calls — all appropriate before this touches real customers, all premature for a scoped assessment.
- **A hosted vector database.** Explained in the architecture note; not worth the external dependency at this corpus size.
- **Multi-language support, mobile-specific layout tuning, and dark mode.**

## One metric I'd use to judge usefulness

**The share of chatbot-handled conversations that do *not* generate a human follow-up within 48 hours.** A raw "resolved without escalation" rate is gameable by a confidently wrong answer that looks resolved; requiring no follow-up afterward catches that case too, because a wrong or unhelpful answer tends to produce exactly the kind of follow-up ticket this metric would count against the system. It's also cheap to compute from existing ticket data (no new instrumentation needed) and directly reflects the thing the product note's "trust" theme is actually about: not just whether the bot answered, but whether the answer was good enough that a human didn't have to redo the work.
