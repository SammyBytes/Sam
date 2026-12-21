// Replays the blind cases in scripts/blind/cases/studio-rewrite.json against the real rewriter. No model is
// called. Regenerate with generate-rewrite.ts only when rewrite/SPEC.md changes (it costs money).
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { applyEdits, invert } from "../../../apps/studio/src/domain/rewrite/edit";
import { addProperty, findBlock, removeProperty, setProperty, type Block } from "../../../apps/studio/src/domain/rewrite/properties";
import { samAst } from "../../../apps/studio/src/domain/rewrite/testing";
import type { RewriteCase } from "./rewrite-cases";

const FILE = join(import.meta.dir, "../cases/studio-rewrite.json");
const cases: RewriteCase[] = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, "utf8")) as RewriteCase[]) : [];

describe("rewriter blind cases", () => {
  if (cases.length === 0) test.skip("no saved cases", () => {});
  for (const c of cases) {
    test(c.name, () => {
      const run = () => {
        const block = findBlock(samAst(c.source) as { body: Block[] }, c.kind, c.block);
        const edits = c.op === "set" ? setProperty(c.source, block, c.property, c.value ?? "") : c.op === "add" ? addProperty(c.source, block, c.property, c.value ?? "") : removeProperty(c.source, block, c.property);
        return { edits, out: applyEdits(c.source, edits) };
      };
      if ("refused" in c.expect) return expect(run).toThrow();
      const { edits, out } = run();
      expect(out).toBe(c.expect.output);
      expect(applyEdits(out, invert(c.source, edits))).toBe(c.source);
    });
  }
});
