import { describe, expect, test } from "bun:test";
import { copyStep, pasteStep } from "./duplicate";
import { applyEdits, invert } from "./edit";
import { samAccepts, samAst } from "./testing";

const SRC = `agent A { runner: mock, workspace: "." }

flow F(x: string) {
  let a = use unsafe A(x)
  if (a.ok) {
    let b = use unsafe A(a)
    let c = use unsafe A(b.value)
  }
  return a
}
`;
const ast = (s = SRC) => samAst(s) as never;

function paste(id: string, after: string | null, source = SRC) {
  const edits = pasteStep(source, ast(source), "F", after, copyStep(source, ast(source), "F", id));
  const out = applyEdits(source, edits);
  expect(samAccepts(out)).toBe(true);
  expect(applyEdits(out, invert(source, edits))).toBe(source);
  return out;
}

describe("duplicating a step", () => {
  test("the copy follows it, with its own name, fed the same way", () => {
    expect(paste("F:4:11", "F:4:11")).toContain("let a = use unsafe A(x)\n  let a2 = use unsafe A(x)\n");
  });
  test("a decision is copied whole, and the names inside the copy stay linked to each other", () => {
    const out = paste("F:5:3", "F:5:3");
    expect(out).toContain("if (a.ok) {\n    let b2 = use unsafe A(a)\n    let c2 = use unsafe A(b2.value)\n  }");
  });
  test("files with Windows line ends work", () => {
    const source = SRC.replaceAll("\n", "\r\n");
    expect(paste("F:5:3", "F:5:3", source)).toContain("let c2 = use unsafe A(b2.value)\r\n");
  });
  test("is refused where what it uses does not exist", () => {
    // `c` reads `b`, which only exists inside the decision.
    expect(() => paste("F:7:13", "F:4:11")).toThrow("It uses b");
    expect(paste("F:4:11", "F:7:13")).toContain("    let a2 = use unsafe A(x)\n  }");
  });
});
