import type { ZenRag } from "../rag.ts";

export function createRetriever(rag: ZenRag): (query: string) => Promise<string> {
  return rag.toRetriever();
}
