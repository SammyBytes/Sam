import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { applyEdits, invert } from "./edit";
import { addProperty, removeProperty, setProperty, type Block } from "./properties";
import { samAccepts, samAst } from "./testing";

const EXAMPLES = ["studio_tour.sb", "studio_live.sb", "full_pipeline.sb"].map((name) => ({ name, text: readFileSync(join(import.meta.dir, "../../../../../examples", name), "utf8") }));

const blocksOf = (text: string): Block[] => (samAst(text) as { body: Block[] }).body.filter((n) => n.type === "AgentDeclaration" || n.type === "ProviderDeclaration");

// A small seeded generator, so a failure can be repeated.
const random = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

describe.each(EXAMPLES)("on $name", ({ text }) => {
  test("setting a property to what it already is changes nothing", () => {
    for (const block of blocksOf(text)) {
      for (const p of block.properties) {
        const edits = setProperty(text, block, p.name, text.slice(text.indexOf(":", offsetOf(text, p.span.start)) + 1, offsetOf(text, p.span.end)).trim());
        expect(applyEdits(text, edits)).toBe(text);
      }
    }
  });

  test("random changes keep the file valid, touch one line, and undo exactly", () => {
    const next = random(7);
    let current = text;
    const undo: ReturnType<typeof invert>[] = [];
    const before: string[] = [];
    for (let step = 0; step < 6; step++) {
      const blocks = blocksOf(current).filter((b) => b.type === "AgentDeclaration");
      const block = blocks[Math.floor(next() * blocks.length)]!;
      const has = block.properties.some((p) => p.name === "timeout");
      const value = String(10 + Math.floor(next() * 90));
      const edits = has ? (next() < 0.3 ? removeProperty(current, block, "timeout") : setProperty(current, block, "timeout", value)) : addProperty(current, block, "timeout", value);
      const out = applyEdits(current, edits);
      expect(samAccepts(out)).toBe(true);
      expect(linesChanged(current, out)).toBeLessThanOrEqual(2);
      before.push(current);
      undo.push(invert(current, edits));
      current = out;
    }
    for (let i = undo.length - 1; i >= 0; i--) current = applyEdits(current, undo[i]!);
    expect(current).toBe(text);
  });
});

/** How many lines differ once the lines that are the same at the start and at the end are set aside. */
function linesChanged(a: string, b: string): number {
  const [x, y] = [a.split("\n"), b.split("\n")];
  let head = 0;
  while (head < x.length && head < y.length && x[head] === y[head]) head++;
  let tail = 0;
  while (tail < x.length - head && tail < y.length - head && x[x.length - 1 - tail] === y[y.length - 1 - tail]) tail++;
  return Math.max(x.length - head - tail, y.length - head - tail);
}

function offsetOf(text: string, pos: { line: number; column: number }): number {
  return text.split("\n").slice(0, pos.line - 1).reduce((n, l) => n + l.length + 1, 0) + pos.column - 1;
}
