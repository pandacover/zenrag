import type { EmbeddingModel } from "ai";

function hashToVector(value: string, dim = 64): number[] {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }

  const vector: number[] = [];
  for (let i = 0; i < dim; i++) {
    vector.push(Math.sin(hash + i * 0.1) * 0.5);
  }

  const norm = Math.sqrt(vector.reduce((sum, valuePart) => sum + valuePart * valuePart, 0));
  return vector.map((valuePart) => valuePart / norm);
}

export function createMockEmbeddingModel(): EmbeddingModel {
  return {
    specificationVersion: "v3",
    provider: "mock",
    modelId: "mock",
    maxEmbeddingsPerCall: Infinity,
    supportsParallelCalls: true,
    doEmbed: async ({ values }) => ({
      embeddings: values.map((value) => hashToVector(value)),
      usage: { tokens: 0 },
      warnings: [],
    }),
  } as EmbeddingModel;
}
