# zenrag

A minimal RAG (Retrieval Augmented Generation) library for the [Vercel AI SDK](https://sdk.vercel.ai/). Semantic search over documents with SQLite or in-memory storage.

## Features

- **Chunking** — Configurable text chunking with overlap
- **Vector stores** — SQLite (persistent) or in-memory
- **Embeddings** — Uses AI SDK `embed` / `embedMany` with any compatible model
- **Retrieval** — Semantic search with optional caching
- **AI SDK integration** — `createRetriever` and `createRagMiddleware` for use with `generateText` / `streamText`

## Installation

```bash
bun add zenrag
```

## Usage

```typescript
import { embed } from "ai";
import { createEmbeddingModel } from "@openrouter/ai-sdk-provider";
import { ZenRag } from "zenrag";

const embeddingModel = createEmbeddingModel({
  provider: "openrouter",
  model: "openai/text-embedding-3-small",
});

const rag = new ZenRag({
  embeddingModel,
  filePath: "./knowledge.db",
  topK: 5,
});

await rag.addDocuments([
  { id: "1", content: "Your document content here..." },
]);

const docs = await rag.retrieve("search query");
```

## API

- `ZenRag` — Main RAG class
- `SqliteStore` / `MemoryStore` — Vector store implementations
- `createRetriever(rag)` — Returns a retriever function for AI SDK
- `createRagMiddleware(rag, options)` — Middleware for RAG in AI pipelines
- `chunkText`, `createChunker` — Chunking utilities

## License

MIT
