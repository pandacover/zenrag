export interface ChunkerConfig {
  chunkSize?: number;
  overlap?: number;
  separator?: string | RegExp;
}

const DEFAULT_CHUNK_SIZE = 512;
const DEFAULT_OVERLAP = 64;
const DEFAULT_SEPARATOR = /\n\n+/;

function splitBySentences(text: string): string[] {
  const parts = text.split(/(?<=[.!?])\s+/);
  return parts.length > 1 ? parts : text.split(/\s+/);
}

export function chunkText(
  text: string,
  config: ChunkerConfig = {}
): string[] {
  const {
    chunkSize = DEFAULT_CHUNK_SIZE,
    overlap = DEFAULT_OVERLAP,
    separator = DEFAULT_SEPARATOR,
  } = config;

  const trimmed = text.trim();
  if (!trimmed) return [];

  const segments = trimmed.split(separator).map((segment) => segment.trim()).filter(Boolean);

  if (segments.length === 0) return [trimmed.slice(0, chunkSize)];

  const chunks: string[] = [];
  let current = "";

  for (const segment of segments) {
    if (current.length + segment.length + 1 <= chunkSize) {
      current = current ? `${current}\n\n${segment}` : segment;
    } else {
      if (current) chunks.push(current);

      if (segment.length > chunkSize) {
        const parts = splitBySentences(segment);
        current = "";
        for (const part of parts) {
          if (current.length + part.length + 1 <= chunkSize) {
            current = current ? `${current} ${part}` : part;
          } else {
            if (current) chunks.push(current);
            if (part.length > chunkSize) {
              for (let i = 0; i < part.length; i += chunkSize - overlap) {
                const slice = part.slice(i, i + chunkSize);
                if (slice) chunks.push(slice);
              }
              current = "";
            } else {
              current = part;
            }
          }
        }
      } else {
        current = segment;
      }
    }
  }

  if (current) chunks.push(current);

  return chunks;
}

export type Chunker = (text: string) => string[];

export function createChunker(config: ChunkerConfig = {}): Chunker {
  return (text: string) => chunkText(text, config);
}
