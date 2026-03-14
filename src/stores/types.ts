export interface StoredDocument {
  embedding: number[];
  content: string;
  metadata?: Record<string, unknown>;
}

export interface RetrievedDocument {
  content: string;
  metadata?: Record<string, unknown>;
  similarity?: number;
}

export interface VectorStore {
  add(documents: StoredDocument[]): Promise<void>;
  search(queryEmbedding: number[], topK: number): Promise<RetrievedDocument[]>;
  clear(): Promise<void>;
}
