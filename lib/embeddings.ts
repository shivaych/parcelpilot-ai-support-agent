import { GoogleGenerativeAI } from "@google/generative-ai";
import { getDb } from "./db";

let _genAI: GoogleGenerativeAI | null = null;

function getGenAI(): GoogleGenerativeAI {
  if (_genAI) return _genAI;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not set. Add it to .env.local before running ingestion or chat."
    );
  }
  _genAI = new GoogleGenerativeAI(apiKey);
  return _genAI;
}

const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";

export async function embedText(text: string): Promise<number[]> {
  const model = getGenAI().getGenerativeModel({ model: EMBEDDING_MODEL });
  const result = await model.embedContent(text);
  return result.embedding.values;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export interface DocChunkRow {
  id: number;
  source_file: string;
  doc_title: string;
  doc_status: "current" | "deprecated";
  account_scope: string | null;
  heading: string | null;
  chunk_index: number;
  text: string;
  embedding: string;
}

export interface DocSearchResult {
  id: number;
  sourceFile: string;
  docTitle: string;
  docStatus: "current" | "deprecated";
  accountScope: string | null;
  heading: string | null;
  text: string;
  score: number;
}

export interface DocSearchOptions {
  topK?: number;
  includeDeprecated?: boolean;
  visibleAccountScopes: (string | null)[]; // account_scope values this caller may see, plus null for global docs
}

export async function searchDocChunks(
  query: string,
  opts: DocSearchOptions
): Promise<DocSearchResult[]> {
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM doc_chunks`).all() as DocChunkRow[];

  const visible = rows.filter((r) => {
    if (!opts.includeDeprecated && r.doc_status === "deprecated") return false;
    if (r.account_scope === null) return true;
    return opts.visibleAccountScopes.includes(r.account_scope);
  });

  if (visible.length === 0) return [];

  const queryEmbedding = await embedText(query);

  const scored = visible.map((r) => {
    const embedding = JSON.parse(r.embedding) as number[];
    return {
      id: r.id,
      sourceFile: r.source_file,
      docTitle: r.doc_title,
      docStatus: r.doc_status,
      accountScope: r.account_scope,
      heading: r.heading,
      text: r.text,
      score: cosineSimilarity(queryEmbedding, embedding),
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, opts.topK ?? 5);
}
