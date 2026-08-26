# AI Tool Usage Disclosure

## Building this project

This project was built with **Claude Code** (Anthropic's agentic coding CLI, model: Claude Sonnet 5) as a pair-programming/implementation partner throughout — reading and extracting the six source PDFs and the structured-data workbook, designing the architecture, writing essentially all application code (Next.js app, SQLite schema, embedding/ingestion scripts, the agent tool-calling loop, and the UI), and verifying it end-to-end in a live browser session (persona login, access-control checks, the proactive-detection dashboard) before this note was written.

Concretely, across the session:
- Two Claude Code subagents were used to extract the full text of the six provided PDFs into `knowledge_base/*.md` and to export/analyze the provided Excel workbook into `data/*.csv`, including surfacing the data-quality issues (deprecated-policy conflict, unverified historical ticket resolutions, the SwiftShip webhook-lag known issue, the security-incident ticket, accounts with no custom contract) that later shaped the trust-and-reliability design.
- Architecture and stack decisions (Next.js + SQLite + local vector search + Gemini function calling, rejecting a paid Supabase project in favor of a free self-contained setup) were made collaboratively — Claude proposed options and trade-offs, a human made the final calls on LLM provider, data backend, and deployment approach.
- All source code in this repository was authored by Claude Code under human direction and was reviewed, run, and manually tested (build, type-check, seed script, and a live browser walkthrough of login/access-control/insights) during the session rather than accepted unseen.

## Running the deployed application

The **deployed chatbot itself** runs on **Google Gemini** (`gemini-2.5-flash` for reasoning/tool-calling, `text-embedding-004` for document embeddings) via the Gemini API — this is a separate, runtime use of an AI model as the product's core reasoning engine, distinct from Claude Code being used as the development tool that built the surrounding application.

## What was not AI-generated

The source materials themselves (the six policy/contract PDFs and the structured-data workbook) were provided by CalQuity as part of the assessment and were not authored or altered by any AI tool — they were only extracted/transcribed into a machine-readable knowledge base.
