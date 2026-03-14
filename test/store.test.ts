import { describe, expect, test } from "bun:test";
import { chunkText } from "../src/chunking/simple-chunker.ts";
import { MemoryStore } from "../src/stores/memory-store.ts";
import { SqliteStore } from "../src/stores/sqlite-store.ts";

describe("MemoryStore", () => {
  test("add and search", async () => {
    const store = new MemoryStore();
    await store.add([
      { embedding: [1, 0, 0], content: "doc a" },
      { embedding: [0, 1, 0], content: "doc b" },
      { embedding: [0, 0, 1], content: "doc c" },
    ]);

    const results = await store.search([1, 0, 0], 2);
    expect(results).toHaveLength(2);
    expect(results[0]?.content).toBe("doc a");
    expect(results[0]?.similarity).toBe(1);
  });

  test("clear", async () => {
    const store = new MemoryStore();
    await store.add([{ embedding: [1], content: "x" }]);
    await store.clear();
    const results = await store.search([1], 1);
    expect(results).toHaveLength(0);
  });
});

describe("SqliteStore", () => {
  const testPath = "./.rag-store-test.db";

  test("persists and loads", async () => {
    const store = new SqliteStore({ filePath: testPath });
    await store.add([{ embedding: [1, 0], content: "persisted" }]);

    const store2 = new SqliteStore({ filePath: testPath });
    const results = await store2.search([1, 0], 1);
    expect(results[0]?.content).toBe("persisted");

    await store.clear();
    store.close();
    store2.close();

    const { unlinkSync } = await import("node:fs");
    unlinkSync(testPath);
  });

  test("lazyLoad defers open until first use", async () => {
    const store = new SqliteStore({
      filePath: testPath,
      lazyLoad: true,
    });
    await store.add([{ embedding: [1], content: "lazy" }]);

    const store2 = new SqliteStore({ filePath: testPath, lazyLoad: true });
    const results = await store2.search([1], 1);
    expect(results[0]?.content).toBe("lazy");

    await store.clear();
    store.close();
    store2.close();

    const { unlinkSync } = await import("node:fs");
    unlinkSync(testPath);
  });
});

describe("chunkText", () => {
  test("splits by paragraphs", () => {
    const text = "First para.\n\nSecond para.\n\nThird.";
    const chunks = chunkText(text, { chunkSize: 100 });
    expect(chunks.length).toBeGreaterThanOrEqual(1);
    expect(chunks.join("")).toContain("First para");
    expect(chunks.join("")).toContain("Second para");
  });

  test("returns empty for empty input", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("   \n\n   ")).toEqual([]);
  });
});
