import { describe, expect, test } from "bun:test";
import { applyEdits, invert } from "./edit";
import { addAgent, renameAgent } from "./declarations";
import { wrapSteps, type Wrapper } from "./wrap";
import { samAccepts, samAst } from "./testing";

const SRC = `agent A { runner: mock, workspace: "." }

flow F(x: string) {
  let a = use unsafe A(x)
  let b = use unsafe A(a)
  if (b.ok) {
    let c = use unsafe A(b)
    let d = use unsafe A(c)
  }
  return b
}
`;

function wrap(ids: string[], wrapper: Wrapper, source = SRC) {
  const edits = wrapSteps(source, samAst(source) as never, "F", ids, wrapper);
  const out = applyEdits(source, edits);
  expect(samAccepts(out)).toBe(true);
  expect(applyEdits(out, invert(source, edits))).toBe(source);
  return out;
}

describe("wrapping steps", () => {
  test("two neighbours go inside a for-each, indented", () => {
    const out = wrap(["F:4:11", "F:5:11"], "for");
    expect(out).toContain('  for item in ["first", "second"] {\n    let a = use unsafe A(x)\n    let b = use unsafe A(a)\n  }\n  if (b.ok)');
  });
  test("one step inside a nested block keeps its level", () => {
    const out = wrap(["F:8:11"], "loop");
    expect(out).toContain("    let d = use unsafe A(c)".replace("    let d", "      let d"));
    expect(out).toContain("let rounds = loop with { max_rounds: 3 } {");
  });
  test("a decision wraps a whole if as one step", () => {
    wrap(["F:6:3"], "branch");
  });
  test("steps that are not neighbours are refused", () => {
    expect(() => wrapSteps(SRC, samAst(SRC) as never, "F", ["F:4:11", "F:6:3"], "for")).toThrow("next to each other");
  });
  test("a card inside a decision stands for the whole decision", () => {
    const out = wrap(["F:5:11", "F:7:15"], "loop");
    expect(out).toContain("    let b = use unsafe A(a)\n    if (b.ok) {\n      let c");
  });
  test("CRLF files keep their line endings", () => {
    const out = wrap(["F:4:11"], "for", SRC.replace(/\n/g, "\r\n"));
    expect(out.replace(/\r\n/g, "")).not.toContain("\n");
  });
});

describe("agent declarations", () => {
  test("a new agent is declared after the last one and sam accepts it", () => {
    const edits = addAgent(SRC, samAst(SRC) as never, "Writer");
    const out = applyEdits(SRC, edits);
    expect(out).toContain('agent Writer {\n  runner: claude,\n  workspace: ".",\n  timeout: 300,\n  max_turns: 8,\n  max_budget_usd: 0.5\n}');
    expect(samAccepts(out)).toBe(true);
    expect(applyEdits(out, invert(SRC, edits))).toBe(SRC);
  });
  test("names that are taken or not identifiers are refused", () => {
    expect(() => addAgent(SRC, samAst(SRC) as never, "A")).toThrow("already used");
    expect(() => addAgent(SRC, samAst(SRC) as never, "Escritor ñ")).toThrow("letters");
  });
  test("renaming changes the declaration and every use", () => {
    const edits = renameAgent(SRC, samAst(SRC) as never, "A", "Writer");
    const out = applyEdits(SRC, edits);
    expect(out.match(/Writer/g)?.length).toBe(5);
    expect(out).not.toMatch(/\bA\b/);
    expect(samAccepts(out)).toBe(true);
    expect(applyEdits(out, invert(SRC, edits))).toBe(SRC);
  });
});
