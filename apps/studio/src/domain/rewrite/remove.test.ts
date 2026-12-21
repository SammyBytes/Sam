import { describe, expect, test } from "bun:test";
import { applyEdits, invert } from "./edit";
import { describeRemoval, removeStep, removeSteps } from "./remove";
import { samAccepts, samAst } from "./testing";

const SRC = `agent A { runner: mock, workspace: "." }

flow F(x: string) {
  let a = use unsafe A(x)
  let b = use unsafe A(a)
  if (b.ok) {
    let c = use unsafe A(b)
    let d = use unsafe A(c)
  }
  for item in ["p", "q"] {
  }
  return b
}
`;
const ast = (s = SRC) => samAst(s) as never;

function remove(id: string, mode: "all" | "keep" = "all", source = SRC) {
  const edits = removeStep(source, ast(source), "F", id, mode);
  const out = applyEdits(source, edits);
  expect(samAccepts(out)).toBe(true);
  expect(applyEdits(out, invert(source, edits))).toBe(source);
  return out;
}

describe("removing a step", () => {
  test("a call goes, with its line", () => {
    expect(remove("F:5:11")).not.toContain("let b =");
  });
  test("a step inside a block goes and the block stays", () => {
    const out = remove("F:8:15");
    expect(out).not.toContain("let d");
    expect(out).toContain("if (b.ok) {\n    let c");
  });
  test("a decision goes with everything inside it", () => {
    const out = remove("F:6:3");
    expect(out).not.toContain("if (b.ok)");
    expect(out).not.toContain("let c");
  });
  test("a decision can go while its steps stay, one level out", () => {
    const out = remove("F:6:3", "keep");
    expect(out).toContain("  let b = use unsafe A(a)\n  let c = use unsafe A(b)\n  let d = use unsafe A(c)\n  for item");
    expect(out).not.toContain("if (b.ok)");
  });
  test("CRLF files keep their line endings", () => {
    const out = remove("F:6:3", "keep", SRC.replace(/\n/g, "\r\n"));
    expect(out.replace(/\r\n/g, "")).not.toContain("\n");
  });
  test("a step on a line shared with other code is refused", () => {
    const src = SRC.replace("let c = use unsafe A(b)\n    let d = use unsafe A(c)\n  }", "let c = use unsafe A(b) }");
    expect(() => removeStep(src, ast(src), "F", "F:7:15")).toThrow("shares its line");
  });
});

describe("what a removal would lose", () => {
  test("a call whose result is used later says how often", () => {
    expect(describeRemoval(SRC, ast(), "F", "F:4:11")).toMatchObject({ name: "a", inside: 0, uses: 1, canKeep: false });
    expect(describeRemoval(SRC, ast(), "F", "F:8:15")).toMatchObject({ name: "d", uses: 0 });
  });
  test("a decision counts the steps inside and can keep them", () => {
    expect(describeRemoval(SRC, ast(), "F", "F:6:3")).toMatchObject({ inside: 2, canKeep: true });
  });
  test("an empty for-each loses nothing", () => {
    expect(describeRemoval(SRC, ast(), "F", "F:10:3")).toMatchObject({ inside: 0, uses: 0 });
  });
});

describe("removing several steps", () => {
  test("they go in one change, a step inside a removed decision only once, and undo brings all back", () => {
    const edits = removeSteps(SRC, ast(), "F", ["F:6:3", "F:8:15", "F:10:3"]);
    const out = applyEdits(SRC, edits);
    expect(samAccepts(out)).toBe(true);
    expect(out).not.toContain("if (b.ok)");
    expect(out).not.toContain("for item");
    expect(applyEdits(out, invert(SRC, edits))).toBe(SRC);
  });
  test("every step of a flow can be removed: only Run is left", () => {
    const source = `agent A { runner: mock, workspace: "." }\n\nflow F(x: string) {\n  let a = use unsafe A(x)\n  let b = use unsafe A(a)\n}\n`;
    const out = applyEdits(source, removeSteps(source, ast(source), "F", ["F:4:11", "F:5:11"]));
    expect(samAccepts(out)).toBe(true);
    expect(out).not.toContain("use unsafe");
  });
});
