import { cosineSimilarity } from "ai";
import type { RetrievedDocument, StoredDocument, VectorStore } from "./types.ts";

export class MemoryStore implements VectorStore {
  private documents: StoredDocument[] = [];

  async add(documents: StoredDocument[]): Promise<void> {
    this.documents.push(...documents);
  }

  async search(queryEmbedding: number[], topK: number): Promise<RetrievedDocument[]> {
    if (this.documents.length === 0) return [];

    const scored = this.documents.map((doc) => ({
      document: doc,
      similarity: cosineSimilarity(queryEmbedding, doc.embedding),
    }));

    scored.sort((a, b) => b.similarity - a.similarity);

    return scored.slice(0, topK).map(({ document, similarity }) => ({
      content: document.content,
      metadata: document.metadata,
      similarity,
    }));
  }

  async clear(): Promise<void> {
    this.documents = [];
  }
}
