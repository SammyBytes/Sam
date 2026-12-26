// What every language adapter must do. A new one runs this with samples of its own language.
import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { uncontained } from "../sandbox";
import type { Adapter } from "./adapter";

export interface Samples {
  source: { path: string; code: string };
  /** A source with comments and declarations, and the lines that carry behavior. */
  noisy: { code: string; codeLines: number[] };
  /** Two tests named P1 and P2: the first passes, the second fails by assertion. */
  tests: { path: string; code: string };
  /** A test file that imports something missing. */
  broken: { path: string; code: string };
  unrelated: { path: string; code: string };
}

export function adapterContract(adapter: Adapter, samples: Samples) {
  async function project<T>(work: (dir: string) => Promise<T>) {
    const dir = await mkdtemp(join(tmpdir(), "sam-gate-adapter-"));
    try {
      for (const file of [samples.source, samples.tests, samples.broken, samples.unrelated]) await Bun.write(join(dir, file.path), file.code);
      return await work(dir);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  describe(`adapter contract: ${adapter.name}`, () => {
    test("tells sources from tests", () => {
      expect(adapter.handles(samples.source.path)).toBe(true);
      expect(adapter.handles(samples.tests.path)).toBe(false);
      expect(adapter.isTest(samples.tests.path)).toBe(true);
      expect(adapter.handles("README.md")).toBe(false);
    });

    test("counts only lines that carry behavior", () => {
      expect([...adapter.codeLines(samples.noisy.code)]).toEqual(samples.noisy.codeLines);
    });

    test("places a blind test beside its source, as a test", () => {
      const path = adapter.blindTestPath(samples.source.path);
      expect(dirname(path)).toBe(dirname(samples.source.path));
      expect(adapter.isTest(path)).toBe(true);
    });

    test("finds the tests that reach a source", async () => {
      await project(async (dir) => {
        const related = await adapter.relatedTests(dir, [samples.source.path]);
        expect(related).toContain(samples.tests.path);
        expect(related).not.toContain(samples.unrelated.path);
      });
    });

    test("tells a failed assertion from a file that does not load", async () => {
      await project(async (dir) => {
        const run = await adapter.runTests(dir, [samples.tests.path, samples.broken.path], uncontained);
        expect(run.results.map((r) => r.outcome)).toEqual(["pass", "assertion"]);
        expect(run.unloaded).toEqual([samples.broken.path]);
      });
    });
  });
}
