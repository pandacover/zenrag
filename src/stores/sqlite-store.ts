import { Database } from "bun:sqlite";
import { mkdirSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { cosineSimilarity } from "ai";
import type { RetrievedDocument, StoredDocument, VectorStore } from "./types.ts";

const TABLE = "documents";
const DEFAULT_FILE = "./.rag-store.db";

export interface SqliteStoreConfig {
  filePath: string;
  lazyLoad?: boolean;
}

export class SqliteStore implements VectorStore {
  private db: Database | null = null;
  private readonly filePath: string;
  private readonly lazyLoad: boolean;

  constructor(config: SqliteStoreConfig = { filePath: DEFAULT_FILE }) {
    const filePath = config.filePath ?? DEFAULT_FILE;
    this.filePath = filePath === ":memory:" ? filePath : resolve(filePath);
    this.lazyLoad = config.lazyLoad ?? false;
    if (!this.lazyLoad) {
      this.ensureOpen();
    }
  }

  private ensureOpen(): Database {
    if (this.db == null) {
      const dir = dirname(this.filePath);
      if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true });
      }
      this.db = new Database(this.filePath);
      this.db.run(`
        CREATE TABLE IF NOT EXISTS ${TABLE} (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          embedding TEXT NOT NULL,
          content TEXT NOT NULL,
          metadata TEXT DEFAULT '{}'
        )
      `);
    }

    return this.db;
  }

  async add(documents: StoredDocument[]): Promise<void> {
    const database = this.ensureOpen();
    const stmt = database.prepare(
      `INSERT INTO ${TABLE} (embedding, content, metadata) VALUES (?, ?, ?)`
    );

    const insertMany = database.transaction((docs: StoredDocument[]) => {
      for (const doc of docs) {
        stmt.run(
          JSON.stringify(doc.embedding),
          doc.content,
          JSON.stringify(doc.metadata ?? {})
        );
      }
    });

    insertMany(documents);
  }

  async search(
    queryEmbedding: number[],
    topK: number
  ): Promise<RetrievedDocument[]> {
    const database = this.ensureOpen();
    const rows = database
      .query<{ embedding: string; content: string; metadata: string }>(
        `SELECT embedding, content, metadata FROM ${TABLE}`
      )
      .all();

    if (rows.length === 0) return [];

    const scored = rows.map((row) => {
      const embedding = JSON.parse(row.embedding) as number[];
      const metadata = JSON.parse(row.metadata || "{}") as Record<string, unknown>;
      const similarity = cosineSimilarity(queryEmbedding, embedding);
      return {
        document: { content: row.content, metadata },
        similarity,
      };
    });

    scored.sort((a, b) => b.similarity - a.similarity);

    return scored.slice(0, topK).map(({ document, similarity }) => ({
      content: document.content,
      metadata: document.metadata,
      similarity,
    }));
  }

  async clear(): Promise<void> {
    const database = this.ensureOpen();
    database.run(`DELETE FROM ${TABLE}`);
  }

  close(): void {
    if (this.db != null) {
      this.db.close();
      this.db = null;
    }
  }
}
