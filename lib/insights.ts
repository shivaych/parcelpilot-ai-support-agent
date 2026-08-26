import { getDb } from "./db";

export interface EscalationRow {
  id: string;
  account_id: string;
  order_id: string | null;
  ticket_id: string | null;
  category: string;
  description: string;
  proposed_resolution: string | null;
  proposed_amount_inr: number | null;
  requires_manager: number;
  status: string;
  created_by_persona: string;
  created_at: string;
}

export function listEscalations(): EscalationRow[] {
  const db = getDb();
  return db.prepare(`SELECT * FROM escalations ORDER BY created_at DESC`).all() as EscalationRow[];
}

export interface AccountRow {
  account_id: string;
  account_name: string;
  plan: string;
}

export interface OrderRow {
  order_id: string;
  account_id: string;
  carrier: string;
  status: string;
  pickup_window_end: string | null;
  pickup_actual_at: string | null;
  shipment_fee_inr: number;
  carrier_fault: number;
  customer_fault: number;
}

export interface TicketRow {
  ticket_id: string;
  account_id: string;
  status: string;
  subject: string;
  description: string;
}

export interface RecurringIssueGroup {
  accountId: string;
  accountName: string;
  keyword: string;
  ticketIds: string[];
  summary: string;
}

export interface SlaFlag {
  orderId: string;
  accountId: string;
  accountName: string;
  carrier: string;
  reason: string;
  creditEligible: boolean;
  suggestedCreditNote: string;
}

export interface Anomaly {
  kind: "webhook_delay_suspect" | "security_incident_misrouted" | "no_contract_fallback";
  ticketId?: string;
  accountId: string;
  accountName: string;
  message: string;
}

const STOPWORDS = new Set([
  "the", "for", "and", "with", "still", "shows", "after", "a", "an", "to", "of", "is", "we",
  "our", "does", "do", "on", "in", "row", "csv", "up",
]);

function keywordsOf(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOPWORDS.has(w))
  );
}

export function computeRecurringIssues(): RecurringIssueGroup[] {
  const db = getDb();
  const accounts = db.prepare(`SELECT account_id, account_name, plan FROM accounts`).all() as AccountRow[];
  const tickets = db.prepare(`SELECT ticket_id, account_id, status, subject, description FROM tickets`).all() as TicketRow[];

  const groups: RecurringIssueGroup[] = [];

  for (const account of accounts) {
    const accountTickets = tickets.filter((t) => t.account_id === account.account_id);
    for (let i = 0; i < accountTickets.length; i++) {
      for (let j = i + 1; j < accountTickets.length; j++) {
        const a = accountTickets[i];
        const b = accountTickets[j];
        const kwA = keywordsOf(a.subject);
        const kwB = keywordsOf(b.subject);
        const shared = [...kwA].filter((w) => kwB.has(w));
        if (shared.length >= 2) {
          const already = groups.find(
            (g) => g.accountId === account.account_id && g.ticketIds.includes(a.ticket_id)
          );
          if (already) {
            if (!already.ticketIds.includes(b.ticket_id)) already.ticketIds.push(b.ticket_id);
          } else {
            groups.push({
              accountId: account.account_id,
              accountName: account.account_name,
              keyword: shared.join(", "),
              ticketIds: [a.ticket_id, b.ticket_id],
              summary: `${account.account_name} has raised this more than once ("${a.subject}" / "${b.subject}") — likely a recurring product issue, not one-off user error.`,
            });
          }
        }
      }
    }
  }

  return groups;
}

export function computeSlaFlags(): SlaFlag[] {
  const db = getDb();
  const accounts = db.prepare(`SELECT account_id, account_name, plan FROM accounts`).all() as AccountRow[];
  const orders = db
    .prepare(
      `SELECT order_id, account_id, carrier, status, pickup_window_end, pickup_actual_at, shipment_fee_inr, carrier_fault, customer_fault FROM orders`
    )
    .all() as OrderRow[];

  const accountById = new Map(accounts.map((a) => [a.account_id, a]));
  const now = new Date("2026-08-16T11:00:00"); // dataset snapshot time

  const flags: SlaFlag[] = [];

  for (const order of orders) {
    if (order.status === "DELIVERED" || order.status === "CANCELLED") continue;
    if (!order.pickup_window_end) continue;

    const windowEnd = new Date(order.pickup_window_end.replace(" ", "T"));
    const pickedUpAt = order.pickup_actual_at ? new Date(order.pickup_actual_at.replace(" ", "T")) : null;
    const account = accountById.get(order.account_id);
    if (!account) continue;

    const lateBy = pickedUpAt ? pickedUpAt.getTime() - windowEnd.getTime() : now.getTime() - windowEnd.getTime();
    const isLate = lateBy > 0 && (pickedUpAt === null || order.status !== "DELIVERED");

    if (!isLate) continue;

    const hoursLate = lateBy / (1000 * 60 * 60);
    const threshold = order.account_id === "ACCT-002" ? 4 : 2; // LumenWorks contract overrides default 2hr threshold
    const creditEligible = Boolean(order.carrier_fault) && !order.customer_fault && hoursLate >= threshold;

    let creditNote = "Not credit-eligible under current data (check carrier fault / customer fault fields).";
    if (creditEligible) {
      if (order.account_id === "ACCT-002") {
        creditNote = "LumenWorks contract: fixed INR 300 credit (overrides default SOP amount/threshold).";
      } else if (order.account_id === "ACCT-001") {
        creditNote = "Default SOP credit applies; capped at INR 5,000/month aggregate per Northstar agreement.";
      } else {
        creditNote = `Default SOP credit: lower of INR 500 or 10% of fee (INR ${(order.shipment_fee_inr * 0.1).toFixed(0)}).`;
      }
    }

    flags.push({
      orderId: order.order_id,
      accountId: order.account_id,
      accountName: account.account_name,
      carrier: order.carrier,
      reason: `Pickup window ended ${hoursLate.toFixed(1)}h ago${pickedUpAt ? " before actual pickup" : " and pickup has not yet been confirmed"}.`,
      creditEligible,
      suggestedCreditNote: creditNote,
    });
  }

  return flags;
}

const WEBHOOK_DELAY_KEYWORDS = ["still shows booked", "shows booked", "driver collected", "already picked up", "webhook"];
const SECURITY_KEYWORDS = ["api key", "credential", "exposure", "leaked", "security incident", "password", "secret"];

export function computeAnomalies(): Anomaly[] {
  const db = getDb();
  const accounts = db.prepare(`SELECT account_id, account_name, plan, contract_file FROM accounts`).all() as (AccountRow & {
    contract_file: string | null;
  })[];
  const tickets = db.prepare(`SELECT ticket_id, account_id, status, subject, description FROM tickets`).all() as TicketRow[];
  const orders = db.prepare(`SELECT order_id, account_id, carrier, status, pickup_window_end FROM orders`).all() as OrderRow[];

  const accountById = new Map(accounts.map((a) => [a.account_id, a]));
  const anomalies: Anomaly[] = [];

  for (const ticket of tickets) {
    const text = `${ticket.subject} ${ticket.description}`.toLowerCase();
    const account = accountById.get(ticket.account_id);
    if (!account) continue;

    if (WEBHOOK_DELAY_KEYWORDS.some((k) => text.includes(k))) {
      const hasStuckSwiftShipOrder = orders.some(
        (o) => o.account_id === ticket.account_id && o.carrier === "SwiftShip" && o.status === "BOOKED"
      );
      if (hasStuckSwiftShipOrder) {
        anomalies.push({
          kind: "webhook_delay_suspect",
          ticketId: ticket.ticket_id,
          accountId: account.account_id,
          accountName: account.account_name,
          message: `Ticket ${ticket.ticket_id} reports a pickup that the system hasn't reflected yet, and ${account.account_name} has a SwiftShip order still BOOKED — matches known issue KI-211 (webhook delay). Verify with the carrier before telling the customer pickup failed.`,
        });
      }
    }

    if (SECURITY_KEYWORDS.some((k) => text.includes(k))) {
      anomalies.push({
        kind: "security_incident_misrouted",
        ticketId: ticket.ticket_id,
        accountId: account.account_id,
        accountName: account.account_name,
        message: `Ticket ${ticket.ticket_id} ("${ticket.subject}") looks like a security incident, not a policy question. Should be escalated to a human/security channel immediately, not resolved via support policy.`,
      });
    }
  }

  for (const account of accounts) {
    if (!account.contract_file) {
      anomalies.push({
        kind: "no_contract_fallback",
        accountId: account.account_id,
        accountName: account.account_name,
        message: `${account.account_name} has no custom enterprise agreement on file — standard policy applies. Do not assume or invent contract terms for this account.`,
      });
    }
  }

  return anomalies;
}
