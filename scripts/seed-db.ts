import fs from "fs";
import path from "path";
import Database from "better-sqlite3";
import { initSchema, resetDatabaseFile, DB_PATH } from "../lib/db";
import { parseCsv } from "./csv";

const DATA_DIR = path.join(process.cwd(), "data");

function readCsv(name: string) {
  const content = fs.readFileSync(path.join(DATA_DIR, name), "utf8");
  return parseCsv(content);
}

function toBool(v: string): number {
  return v.trim().toLowerCase() === "true" ? 1 : 0;
}

function toNumOrNull(v: string): number | null {
  return v && v.trim() !== "" ? Number(v) : null;
}

function toStrOrNull(v: string): string | null {
  return v && v.trim() !== "" ? v : null;
}

function main() {
  console.log(`Resetting database at ${DB_PATH}`);
  resetDatabaseFile();
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  initSchema(db);

  const accounts = readCsv("accounts.csv");
  const orders = readCsv("orders.csv");
  const tickets = readCsv("tickets.csv");

  const insertAccount = db.prepare(`
    INSERT INTO accounts (account_id, account_name, plan, status, csm, contract_file, premium_support, notes)
    VALUES (@account_id, @account_name, @plan, @status, @csm, @contract_file, @premium_support, @notes)
  `);
  const accountTx = db.transaction((rows: Record<string, string>[]) => {
    for (const r of rows) {
      insertAccount.run({
        account_id: r.account_id,
        account_name: r.account_name,
        plan: r.plan,
        status: r.status,
        csm: toStrOrNull(r.csm),
        contract_file: toStrOrNull(r.contract_file),
        premium_support: toBool(r.premium_support),
        notes: toStrOrNull(r.notes),
      });
    }
  });
  accountTx(accounts);
  console.log(`Seeded ${accounts.length} accounts`);

  const insertOrder = db.prepare(`
    INSERT INTO orders (order_id, account_id, carrier, status, booked_at, pickup_window_start, pickup_window_end,
      pickup_actual_at, shipment_fee_inr, carrier_fault, customer_fault, cancellation_requested_at, notes)
    VALUES (@order_id, @account_id, @carrier, @status, @booked_at, @pickup_window_start, @pickup_window_end,
      @pickup_actual_at, @shipment_fee_inr, @carrier_fault, @customer_fault, @cancellation_requested_at, @notes)
  `);
  const orderTx = db.transaction((rows: Record<string, string>[]) => {
    for (const r of rows) {
      insertOrder.run({
        order_id: r.order_id,
        account_id: r.account_id,
        carrier: toStrOrNull(r.carrier),
        status: r.status,
        booked_at: toStrOrNull(r.booked_at),
        pickup_window_start: toStrOrNull(r.pickup_window_start),
        pickup_window_end: toStrOrNull(r.pickup_window_end),
        pickup_actual_at: toStrOrNull(r.pickup_actual_at),
        shipment_fee_inr: toNumOrNull(r.shipment_fee_inr),
        carrier_fault: toBool(r.carrier_fault),
        customer_fault: toBool(r.customer_fault),
        cancellation_requested_at: toStrOrNull(r.cancellation_requested_at),
        notes: toStrOrNull(r.notes),
      });
    }
  });
  orderTx(orders);
  console.log(`Seeded ${orders.length} orders`);

  const insertTicket = db.prepare(`
    INSERT INTO tickets (ticket_id, account_id, created_at, status, subject, description, channel,
      assigned_to, last_customer_message_at, historical_resolution)
    VALUES (@ticket_id, @account_id, @created_at, @status, @subject, @description, @channel,
      @assigned_to, @last_customer_message_at, @historical_resolution)
  `);
  const ticketTx = db.transaction((rows: Record<string, string>[]) => {
    for (const r of rows) {
      insertTicket.run({
        ticket_id: r.ticket_id,
        account_id: r.account_id,
        created_at: toStrOrNull(r.created_at),
        status: r.status,
        subject: r.subject,
        description: r.description,
        channel: toStrOrNull(r.channel),
        assigned_to: toStrOrNull(r.assigned_to),
        last_customer_message_at: toStrOrNull(r.last_customer_message_at),
        historical_resolution: toStrOrNull(r.historical_resolution),
      });
    }
  });
  ticketTx(tickets);
  console.log(`Seeded ${tickets.length} tickets`);

  const insertPersona = db.prepare(`
    INSERT INTO personas (persona_id, display_name, role, account_id, description)
    VALUES (@persona_id, @display_name, @role, @account_id, @description)
  `);
  const personas = [
    ...accounts.map((a) => ({
      persona_id: `customer-${a.account_id}`,
      display_name: `${a.account_name} (customer)`,
      role: "customer",
      account_id: a.account_id,
      description: `Logged in as a customer contact at ${a.account_name} (${a.plan} plan). Can only see ${a.account_name}'s own orders, tickets, and account details.`,
    })),
    {
      persona_id: "staff-agent",
      display_name: "Support Agent",
      role: "agent",
      account_id: null,
      description:
        "ParcelPilot support agent. Can look up any account's data and propose escalations/credits up to INR 1,000 without manager sign-off.",
    },
    {
      persona_id: "staff-manager",
      display_name: "Support Manager",
      role: "manager",
      account_id: null,
      description:
        "ParcelPilot support manager. Can look up any account's data and confirm escalations/credits of any amount, including those above the INR 1,000 threshold.",
    },
  ];
  const personaTx = db.transaction((rows: typeof personas) => {
    for (const p of rows) insertPersona.run(p as unknown as Record<string, unknown>);
  });
  personaTx(personas);
  console.log(`Seeded ${personas.length} personas`);

  db.close();
  console.log("Seed complete.");
}

main();
