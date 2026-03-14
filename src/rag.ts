import { embed, embedMany } from "ai";
import type { EmbeddingModel } from "ai";
import { createChunker, type Chunker } from "./chunking/simple-chunker.ts";
import { SqliteStore } from "./stores/sqlite-store.ts";
import type { RetrievedDocument, VectorStore } from "./stores/types.ts";

export interface ZenRagConfig {
  embeddingModel: EmbeddingModel;
  vectorStore?: VectorStore;
  filePath?: string;
  sqliteStoreConfig?: {
    lazyLoad?: boolean;
  };
  chunker?: Chunker;
  topK?: number;
  cacheMaxSize?: number;
  cacheTtlMs?: number;
  embedBatchSize?: number;
}

export interface RagMiddlewareOptions {
  shouldRetrieve?: (query: string) => boolean;
}

const DEFAULT_TOP_K = 5;
const DEFAULT_EMBED_BATCH_SIZE = 50;

export class ZenRag {
  private readonly embeddingModel: EmbeddingModel;
  private readonly store: VectorStore;
  private readonly chunker: Chunker;
  private readonly topK: number;
  private readonly embedBatchSize: number;
  private readonly retrievalCache: Map<
    string,
    { docs: RetrievedDocument[]; expiresAt: number }
  > | null;
  private readonly cacheMaxSize: number;
  private readonly cacheTtlMs: number;

  constructor(config: ZenRagConfig) {
    this.embeddingModel = config.embeddingModel;
    this.store =
      config.vectorStore ??
      (config.filePath != null
        ? new SqliteStore({
            filePath: config.filePath,
            ...config.sqliteStoreConfig,
          })
        : new SqliteStore());
    this.chunker = config.chunker ?? createChunker();
    this.topK = config.topK ?? DEFAULT_TOP_K;
    this.embedBatchSize = config.embedBatchSize ?? DEFAULT_EMBED_BATCH_SIZE;
    this.cacheMaxSize = config.cacheMaxSize ?? 0;
    this.cacheTtlMs = config.cacheTtlMs ?? 0;
    this.retrievalCache =
      this.cacheMaxSize > 0
        ? new Map<string, { docs: RetrievedDocument[]; expiresAt: number }>()
        : null;
  }

  private async embedManyBatched(values: string[]): Promise<number[][]> {
    if (values.length <= this.embedBatchSize) {
      const { embeddings } = await embedMany({
        model: this.embeddingModel,
        values,
      });
      return embeddings;
    }

    const allEmbeddings: number[][] = [];
    for (let i = 0; i < values.length; i += this.embedBatchSize) {
      const batch = values.slice(i, i + this.embedBatchSize);
      const { embeddings } = await embedMany({
        model: this.embeddingModel,
        values: batch,
      });
      allEmbeddings.push(...embeddings);
    }
    return allEmbeddings;
  }

  async addDocuments(documents: string[]): Promise<void> {
    const allChunks: string[] = [];

    for (const document of documents) {
      const chunks = this.chunker(document);
      allChunks.push(...chunks);
    }

    if (allChunks.length === 0) return;

    const embeddings = await this.embedManyBatched(allChunks);
    const stored = allChunks.map((content, index) => ({
      embedding: embeddings[index]!,
      content,
      metadata: {} as Record<string, unknown>,
    }));

    await this.store.add(stored);
    this.invalidateCache();
  }

  async addDocument(document: string, metadata?: Record<string, unknown>): Promise<void> {
    const chunks = this.chunker(document);
    if (chunks.length === 0) return;

    const embeddings = await this.embedManyBatched(chunks);
    const stored = chunks.map((content, index) => ({
      embedding: embeddings[index]!,
      content,
      metadata: metadata ?? {},
    }));

    await this.store.add(stored);
    this.invalidateCache();
  }

  private cacheKey(query: string, topK: number): string {
    return `${query}\0${topK}`;
  }

  private invalidateCache(): void {
    this.retrievalCache?.clear();
  }

  async retrieve(query: string, topK?: number): Promise<RetrievedDocument[]> {
    const k = topK ?? this.topK;

    if (this.retrievalCache) {
      const key = this.cacheKey(query, k);
      const entry = this.retrievalCache.get(key);
      if (entry) {
        const valid = this.cacheTtlMs <= 0 || Date.now() < entry.expiresAt;
        if (valid) return entry.docs;
        this.retrievalCache.delete(key);
      }

      if (this.retrievalCache.size >= this.cacheMaxSize) {
        const firstKey = this.retrievalCache.keys().next().value;
        if (firstKey != null) this.retrievalCache.delete(firstKey);
      }
    }

    const { embedding } = await embed({
      model: this.embeddingModel,
      value: query,
    });

    const results = await this.store.search(embedding, k);

    if (this.retrievalCache) {
      const key = this.cacheKey(query, k);
      const expiresAt = this.cacheTtlMs > 0 ? Date.now() + this.cacheTtlMs : 0;
      this.retrievalCache.set(key, { docs: results, expiresAt });
    }

    return results;
  }

  async searchByEmbedding(
    queryEmbedding: number[],
    topK?: number
  ): Promise<RetrievedDocument[]> {
    const k = topK ?? this.topK;
    return this.store.search(queryEmbedding, k);
  }

  close(): void {
    if ("close" in this.store && typeof this.store.close === "function") {
      this.store.close();
    }
  }

  toRetriever(): (query: string) => Promise<string> {
    return async (query: string) => {
      const docs = await this.retrieve(query);
      return docs.map((doc) => doc.content).join("\n\n");
    };
  }

  toMiddleware(
    options?: RagMiddlewareOptions
  ): import("@ai-sdk/provider").LanguageModelV3Middleware {
    return this.createRagMiddleware(options);
  }

  private createRagMiddleware(
    options?: RagMiddlewareOptions
  ): import("@ai-sdk/provider").LanguageModelV3Middleware {
    const shouldRetrieve = options?.shouldRetrieve;

    return {
      specificationVersion: "v3",
      transformParams: async ({ params }) => {
        const lastUserText = getLastUserMessageText(params.prompt);
        if (lastUserText == null) return params;
        if (shouldRetrieve && !shouldRetrieve(lastUserText)) return params;

        const docs = await this.retrieve(lastUserText);
        if (docs.length === 0) return params;

        const instruction =
          "Use the following information to answer the question:\n\n" +
          docs.map((doc) => doc.content).join("\n\n");

        return addToLastUserMessage(params, instruction);
      },
    };
  }
}

function getLastUserMessageText(
  prompt: Array<{ role: string; content: unknown }>
): string | null {
  for (let i = prompt.length - 1; i >= 0; i--) {
    const message = prompt[i];
    if (message?.role !== "user") continue;

    const content = message.content;
    if (typeof content === "string") return content;

    if (Array.isArray(content)) {
      const parts = content.filter(
        (part): part is { type: string; text: string } =>
          part != null &&
          typeof part === "object" &&
          "type" in part &&
          (part as { type: string }).type === "text"
      );
      const text = parts.map((part) => part.text).join(" ");
      return text || null;
    }

    return null;
  }

  return null;
}

function addToLastUserMessage(
  params: { prompt: Array<{ role: string; content: unknown }> },
  text: string
): typeof params {
  const prompt = [...params.prompt];

  for (let i = prompt.length - 1; i >= 0; i--) {
    const message = prompt[i];
    if (message?.role !== "user") continue;

    const content = message.content;
    const instruction = { type: "text" as const, text };

    if (typeof content === "string") {
      prompt[i] = {
        ...message,
        content: [
          {
            type: "text" as const,
            text: `${instruction.text}\n\n${content}`,
          },
        ],
      };
    } else if (Array.isArray(content)) {
      prompt[i] = {
        ...message,
        content: [instruction, ...content],
      };
    } else {
      prompt[i] = {
        ...message,
        content: [instruction],
      };
    }

    return { ...params, prompt };
  }

  return params;
}
