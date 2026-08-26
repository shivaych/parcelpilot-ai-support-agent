import { SchemaType, type FunctionDeclaration } from "@google/generative-ai";
import { randomUUID } from "crypto";
import { getDb } from "../db";
import { searchDocChunks } from "../embeddings";
import type { SessionData } from "../auth/session";

export const toolDeclarations: FunctionDeclaration[] = [
  {
    name: "search_policy_documents",
    description:
      "Search ParcelPilot's support policy, cancellation/service-credit SOP, product operations & known-issues guide, and (if the caller is entitled to it) enterprise customer agreements. Always prefer this over guessing at policy. Returns only CURRENT documents by default.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        query: {
          type: SchemaType.STRING,
          description: "Natural-language search query, e.g. 'P1 first response SLA for Enterprise plan'.",
        },
        includeDeprecated: {
          type: SchemaType.BOOLEAN,
          description:
            "Set true ONLY if the user explicitly asks to compare against old/deprecated policy. Deprecated results will be clearly labeled and must never be used as current guidance.",
        },
        topK: {
          type: SchemaType.NUMBER,
          description: "Number of results to return, default 5.",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "query_account_data",
    description:
      "Query structured ParcelPilot data: accounts, orders, or tickets. Customers are automatically restricted to their own account no matter what you pass. Staff may query across accounts.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        entity: {
          type: SchemaType.STRING,
          format: "enum",
          enum: ["accounts", "orders", "tickets"],
          description: "Which table to query.",
        },
        accountId: {
          type: SchemaType.STRING,
          description: "Account ID to filter by, e.g. ACCT-002. Ignored for customer callers (forced to their own account).",
        },
        id: {
          type: SchemaType.STRING,
          description: "A specific order_id or ticket_id to fetch, if known.",
        },
        status: {
          type: SchemaType.STRING,
          description: "Optional status filter, e.g. BOOKED, PICKED_UP, DELIVERED, open, closed.",
        },
      },
      required: ["entity"],
    },
  },
  {
    name: "propose_escalation",
    description:
      "Propose a state-changing support action (e.g. creating an escalation, a cancellation, or a service credit). This does NOT execute anything yet — it only creates a pending proposal that will be shown to the user for explicit confirmation. Never claim the action has been completed after calling this; it has not.",
    parameters: {
      type: SchemaType.OBJECT,
      properties: {
        accountId: {
          type: SchemaType.STRING,
          description: "Account this proposal is for. Ignored for customer callers (forced to their own account).",
        },
        orderId: { type: SchemaType.STRING, description: "Related order ID, if any." },
        ticketId: { type: SchemaType.STRING, description: "Related ticket ID, if any." },
        category: {
          type: SchemaType.STRING,
          format: "enum",
          enum: ["cancellation", "service_credit", "general_escalation"],
          description: "Type of action being proposed.",
        },
        description: {
          type: SchemaType.STRING,
          description: "Plain-language summary of what is being proposed and why, citing the policy basis.",
        },
        proposedResolution: {
          type: SchemaType.STRING,
          description: "The specific resolution being proposed, e.g. 'Waive INR 250 cancellation fee' or 'Issue INR 300 service credit'.",
        },
        proposedAmountInr: {
          type: SchemaType.NUMBER,
          description: "Rupee amount involved, if any (fee waived or credit issued). Omit if not monetary.",
        },
      },
      required: ["category", "description"],
    },
  },
];

export interface ToolCallResult {
  name: string;
  args: Record<string, unknown>;
  result: unknown;
}

const MANAGER_APPROVAL_THRESHOLD_INR = 1000;

export async function executeTool(
  name: string,
  args: Record<string, unknown>,
  session: SessionData
): Promise<unknown> {
  switch (name) {
    case "search_policy_documents":
      return doSearchPolicyDocuments(args, session);
    case "query_account_data":
      return doQueryAccountData(args, session);
    case "propose_escalation":
      return doProposeEscalation(args, session);
    default:
      return { error: `Unknown tool: ${name}` };
  }
}

function visibleAccountScopesFor(session: SessionData): (string | null)[] {
  if (session.role === "customer") {
    return [session.accountId];
  }
  // staff can see every account-scoped contract
  const db = getDb();
  const rows = db.prepare(`SELECT account_id FROM accounts`).all() as { account_id: string }[];
  return rows.map((r) => r.account_id);
}

async function doSearchPolicyDocuments(args: Record<string, unknown>, session: SessionData) {
  const query = String(args.query ?? "");
  if (!query.trim()) return { error: "query is required" };
  const includeDeprecated = Boolean(args.includeDeprecated);
  const topK = typeof args.topK === "number" ? args.topK : 5;

  const results = await searchDocChunks(query, {
    topK,
    includeDeprecated,
    visibleAccountScopes: visibleAccountScopesFor(session),
  });

  return {
    results: results.map((r) => ({
      sourceDocument: r.docTitle,
      status: r.docStatus === "deprecated" ? "DEPRECATED - DO NOT USE FOR CURRENT GUIDANCE" : "CURRENT",
      section: r.heading,
      accountSpecific: r.accountScope,
      text: r.text,
      relevance: Number(r.score.toFixed(3)),
    })),
  };
}

function doQueryAccountData(args: Record<string, unknown>, session: SessionData) {
  const db = getDb();
  const entity = String(args.entity ?? "");
  const requestedAccountId = typeof args.accountId === "string" ? args.accountId : undefined;
  const id = typeof args.id === "string" ? args.id : undefined;
  const status = typeof args.status === "string" ? args.status : undefined;

  // Access control: customers are ALWAYS forced to their own account, regardless of args.
  const scopedAccountId = session.role === "customer" ? session.accountId : requestedAccountId;

  if (session.role === "customer" && !session.accountId) {
    return { error: "No account associated with this session." };
  }

  if (entity === "accounts") {
    if (session.role === "customer") {
      const row = db.prepare(`SELECT * FROM accounts WHERE account_id = ?`).get(scopedAccountId);
      return { accounts: row ? [row] : [] };
    }
    if (scopedAccountId) {
      const row = db.prepare(`SELECT * FROM accounts WHERE account_id = ?`).get(scopedAccountId);
      return { accounts: row ? [row] : [] };
    }
    const rows = db.prepare(`SELECT * FROM accounts`).all();
    return { accounts: rows };
  }

  if (entity === "orders") {
    let sql = `SELECT * FROM orders WHERE 1=1`;
    const params: unknown[] = [];
    if (scopedAccountId) {
      sql += ` AND account_id = ?`;
      params.push(scopedAccountId);
    }
    if (id) {
      sql += ` AND order_id = ?`;
      params.push(id);
    }
    if (status) {
      sql += ` AND status = ?`;
      params.push(status);
    }
    const rows = db.prepare(sql).all(...params);
    return { orders: rows };
  }

  if (entity === "tickets") {
    let sql = `SELECT * FROM tickets WHERE 1=1`;
    const params: unknown[] = [];
    if (scopedAccountId) {
      sql += ` AND account_id = ?`;
      params.push(scopedAccountId);
    }
    if (id) {
      sql += ` AND ticket_id = ?`;
      params.push(id);
    }
    if (status) {
      sql += ` AND status = ?`;
      params.push(status);
    }
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    const annotated = rows.map((r) => ({
      ...r,
      historical_resolution_warning: r.historical_resolution
        ? "This is a PAST AGENT'S CLAIM, not verified policy. Re-derive the correct answer from current policy documents; do not repeat this as fact."
        : undefined,
    }));
    return { tickets: annotated };
  }

  return { error: `Unknown entity: ${entity}` };
}

function doProposeEscalation(args: Record<string, unknown>, session: SessionData) {
  const db = getDb();

  const category = String(args.category ?? "general_escalation");
  const description = String(args.description ?? "");
  if (!description.trim()) return { error: "description is required" };

  const accountId = session.role === "customer" ? session.accountId : (args.accountId as string | undefined);
  if (!accountId) {
    return { error: "accountId is required (or caller must be a customer persona with an associated account)." };
  }

  const orderId = typeof args.orderId === "string" ? args.orderId : null;
  const ticketId = typeof args.ticketId === "string" ? args.ticketId : null;
  const proposedResolution = typeof args.proposedResolution === "string" ? args.proposedResolution : null;
  const proposedAmountInr = typeof args.proposedAmountInr === "number" ? args.proposedAmountInr : null;

  const requiresManager = proposedAmountInr !== null && proposedAmountInr > MANAGER_APPROVAL_THRESHOLD_INR;

  const id = `ESC-${randomUUID().slice(0, 8).toUpperCase()}`;

  db.prepare(
    `INSERT INTO escalations
      (id, account_id, order_id, ticket_id, category, description, proposed_resolution, proposed_amount_inr,
       requires_manager, status, created_by_persona)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_confirmation', ?)`
  ).run(
    id,
    accountId,
    orderId,
    ticketId,
    category,
    description,
    proposedResolution,
    proposedAmountInr,
    requiresManager ? 1 : 0,
    session.personaId
  );

  return {
    proposal: {
      id,
      accountId,
      orderId,
      ticketId,
      category,
      description,
      proposedResolution,
      proposedAmountInr,
      requiresManager,
      status: "pending_confirmation",
    },
    note: "This action has NOT been executed. It is pending explicit user confirmation in the UI.",
  };
}
