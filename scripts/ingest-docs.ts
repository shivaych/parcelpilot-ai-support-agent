import fs from "fs";
import path from "path";
import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());

import Database from "better-sqlite3";
import { DB_PATH, initSchema } from "../lib/db";
import { embedText } from "../lib/embeddings";

const KB_DIR = path.join(process.cwd(), "knowledge_base");

interface DocManifestEntry {
  file: string;
  title: string;
  status: "current" | "deprecated";
  accountScope: string | null;
}

const MANIFEST: DocManifestEntry[] = [
  {
    file: "01_support_policy_v3_current.md",
    title: "Support Policy v3 (Current)",
    status: "current",
    accountScope: null,
  },
  {
    file: "02_support_policy_v2_deprecated.md",
    title: "Support Policy v2 (Deprecated)",
    status: "deprecated",
    accountScope: null,
  },
  {
    file: "03_cancellation_and_service_credit_sop_v4.md",
    title: "Cancellation & Service Credit SOP v4",
    status: "current",
    accountScope: null,
  },
  {
    file: "04_product_operations_guide_and_known_issues.md",
    title: "Product Operations Guide & Known Issues",
    status: "current",
    accountScope: null,
  },
  {
    file: "05_northstar_logistics_enterprise_agreement.md",
    title: "Northstar Logistics Enterprise Agreement",
    status: "current",
    accountScope: "ACCT-001",
  },
  {
    file: "06_lumenworks_service_agreement.md",
    title: "LumenWorks Service Agreement",
    status: "current",
    accountScope: "ACCT-002",
  },
];

interface Section {
  heading: string | null;
  text: string;
}

function chunkMarkdown(content: string): Section[] {
  const lines = content.split(/\r?\n/);
  const sections: Section[] = [];
  let currentHeading: string | null = null;
  let buffer: string[] = [];

  const flush = () => {
    const text = buffer.join("\n").trim();
    if (text.length > 0) {
      sections.push({ heading: currentHeading, text });
    }
    buffer = [];
  };

  for (const line of lines) {
    const h2 = line.match(/^##\s+(.*)$/);
    if (h2) {
      flush();
      currentHeading = h2[1].trim();
      continue;
    }
    buffer.push(line);
  }
  flush();

  // Always keep a "document header" chunk (title/status/effective date, before first ##)
  // so freshness metadata is retrievable on its own.
  return sections;
}

async function main() {
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  initSchema(db);

  db.exec(`DELETE FROM doc_chunks;`);

  const insert = db.prepare(`
    INSERT INTO doc_chunks (source_file, doc_title, doc_status, account_scope, heading, chunk_index, text, embedding)
    VALUES (@source_file, @doc_title, @doc_status, @account_scope, @heading, @chunk_index, @text, @embedding)
  `);

  let total = 0;
  for (const entry of MANIFEST) {
    const filePath = path.join(KB_DIR, entry.file);
    const content = fs.readFileSync(filePath, "utf8");
    const sections = chunkMarkdown(content);

    console.log(`Chunking ${entry.file}: ${sections.length} sections`);

    let chunkIndex = 0;
    for (const section of sections) {
      // Prefix each chunk with doc-level metadata so the embedding captures freshness/status context.
      const embeddingInput = `Document: ${entry.title}\nStatus: ${entry.status.toUpperCase()}\n${
        section.heading ? `Section: ${section.heading}\n` : ""
      }${section.text}`;

      const embedding = await embedText(embeddingInput);

      insert.run({
        source_file: entry.file,
        doc_title: entry.title,
        doc_status: entry.status,
        account_scope: entry.accountScope,
        heading: section.heading,
        chunk_index: chunkIndex,
        text: section.text,
        embedding: JSON.stringify(embedding),
      });
      chunkIndex++;
      total++;
    }
  }

  db.close();
  console.log(`Ingested ${total} chunks from ${MANIFEST.length} documents.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
