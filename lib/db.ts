import Database from "better-sqlite3";
import path from "path";
import fs from "fs";
import os from "os";

const LOCAL_DB_PATH = path.join(process.cwd(), "data", "parcelpilot.db");

// On Vercel the deployed function's filesystem is read-only, but SQLite needs
// write access (WAL journal + escalation writes). The DB is seeded during the
// build (see vercel.json), bundled with the function, and copied to /tmp on
// cold start. During `vercel build` itself the workspace IS writable, so the
// seed/ingest scripts keep targeting data/ — the writability probe below is
// what distinguishes the two contexts.
function resolveDbPath(): string {
  if (!process.env.VERCEL) return LOCAL_DB_PATH;
  try {
    fs.accessSync(path.dirname(LOCAL_DB_PATH), fs.constants.W_OK);
    return LOCAL_DB_PATH;
  } catch {
    const tmpPath = path.join(os.tmpdir(), "parcelpilot.db");
    if (!fs.existsSync(tmpPath) && fs.existsSync(LOCAL_DB_PATH)) {
      fs.copyFileSync(LOCAL_DB_PATH, tmpPath);
    }
    return tmpPath;
  }
}

const DB_PATH = resolveDbPath();

let _db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (_db) return _db;

  const isNew = !fs.existsSync(DB_PATH);
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  if (isNew) {
    initSchema(db);
  }

  _db = db;
  return db;
}

export function initSchema(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      account_id TEXT PRIMARY KEY,
      account_name TEXT NOT NULL,
      plan TEXT NOT NULL,
      status TEXT NOT NULL,
      csm TEXT,
      contract_file TEXT,
      premium_support INTEGER,
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS orders (
      order_id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(account_id),
      carrier TEXT,
      status TEXT NOT NULL,
      booked_at TEXT,
      pickup_window_start TEXT,
      pickup_window_end TEXT,
      pickup_actual_at TEXT,
      shipment_fee_inr REAL,
      carrier_fault INTEGER,
      customer_fault INTEGER,
      cancellation_requested_at TEXT,
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS tickets (
      ticket_id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(account_id),
      created_at TEXT,
      status TEXT,
      subject TEXT,
      description TEXT,
      channel TEXT,
      assigned_to TEXT,
      last_customer_message_at TEXT,
      historical_resolution TEXT
    );

    CREATE TABLE IF NOT EXISTS personas (
      persona_id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('customer', 'agent', 'manager')),
      account_id TEXT REFERENCES accounts(account_id),
      description TEXT
    );

    CREATE TABLE IF NOT EXISTS doc_chunks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_file TEXT NOT NULL,
      doc_title TEXT NOT NULL,
      doc_status TEXT NOT NULL CHECK (doc_status IN ('current', 'deprecated')),
      account_scope TEXT,
      heading TEXT,
      chunk_index INTEGER NOT NULL,
      text TEXT NOT NULL,
      embedding TEXT
    );

    CREATE TABLE IF NOT EXISTS escalations (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(account_id),
      order_id TEXT REFERENCES orders(order_id),
      ticket_id TEXT REFERENCES tickets(ticket_id),
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      proposed_resolution TEXT,
      proposed_amount_inr REAL,
      requires_manager INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending_confirmation'
        CHECK (status IN ('pending_confirmation', 'pending_manager_review', 'confirmed', 'rejected')),
      created_by_persona TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      confirmed_by_persona TEXT,
      confirmed_at TEXT
    );
  `);
}

export function resetDatabaseFile() {
  _db?.close();
  _db = null;
  if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
  const walPath = DB_PATH + "-wal";
  const shmPath = DB_PATH + "-shm";
  if (fs.existsSync(walPath)) fs.unlinkSync(walPath);
  if (fs.existsSync(shmPath)) fs.unlinkSync(shmPath);
}

export { DB_PATH };
