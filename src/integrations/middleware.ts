import type { LanguageModelV3Middleware } from "@ai-sdk/provider";
import type { ZenRag, RagMiddlewareOptions } from "../rag.ts";

export function createRagMiddleware(
  rag: ZenRag,
  options?: RagMiddlewareOptions
): LanguageModelV3Middleware {
  return rag.toMiddleware(options);
}
