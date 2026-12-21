import { describe, expect, test } from "bun:test";
import { applyEdits, invert } from "./edit";
import { addInto, addStep, type NewStep } from "./insert";
import { samAccepts, samAst } from "./testing";

const SRC = `agent A { runner: mock, workspace: "." }
check C { run: "echo", cwd: ".", timeout: 30s }

flow F(x: string) {
  let a = use unsafe A(x)
  if (a.ok) {
    let b = use unsafe A(x)
  }
  return a
}
`;

function add(source: string, after: string | null, step: NewStep, where: "after" | "before" = "after") {
  const edits = addStep(source, samAst(source) as never, "F", after, step, where);
  const out = applyEdits(source, edits);
  expect(samAccepts(out)).toBe(true);
  expect(applyEdits(out, invert(source, edits))).toBe(source);
  return out;
}

describe("adding a step", () => {
  test("an agent call after a step uses its name and the flow's input", () => {
    const out = add(SRC, "F:5:3", { kind: "agent", agent: "A" });
    expect(out).toContain("  let a = use unsafe A(x)\n  let a2 = use unsafe A(a)\n  if (a.ok)");
  });
  test("inside a block the new step keeps the block's indentation", () => {
    const out = add(SRC, "F:7:5", { kind: "agent", agent: "A" });
    expect(out).toContain("    let b = use unsafe A(x)\n    let a2 = use unsafe A(b)\n  }");
  });
  test("after a decision it goes after the whole block", () => {
    const out = add(SRC, "F:6:3", { kind: "check", check: "C" });
    expect(out).toContain("  }\n  let c = check C\n  return a");
  });
  test("with no card, it goes before the final return", () => {
    const out = add(SRC, null, { kind: "agent", agent: "A" });
    expect(out).toContain("  }\n  let a2 = use unsafe A(x)\n  return a");
  });
  test("a decision, a for-each and a loop are accepted by sam", () => {
    for (const step of [{ kind: "branch" }, { kind: "for" }, { kind: "loop" }] as NewStep[]) add(SRC, "F:5:3", step);
  });
  test("a decision before any call has something true to ask", () => {
    add(SRC.replace("  let a = use unsafe A(x)\n", ""), null, { kind: "branch" });
  });
  test("before a card, it goes on the path into it and takes what came before as input", () => {
    const out = add(SRC, "F:6:3", { kind: "agent", agent: "A" }, "before");
    expect(out).toContain("  let a = use unsafe A(x)\n  let a2 = use unsafe A(a)\n  if (a.ok)");
  });
  test("before the first card of a block it goes inside the block", () => {
    const out = add(SRC, "F:7:15", { kind: "check", check: "C" }, "before");
    expect(out).toContain("  if (a.ok) {\n    let c = check C\n    let b = use unsafe A(x)");
  });
  test("before the very first step uses the flow's input", () => {
    const out = add(SRC, "F:5:11", { kind: "agent", agent: "A" }, "before");
    expect(out).toContain("flow F(x: string) {\n  let a2 = use unsafe A(x)\n  let a = use unsafe A(x)");
  });
  test("CRLF files keep their line endings", () => {
    const out = add(SRC.replace(/\n/g, "\r\n"), "F:5:3", { kind: "agent", agent: "A" });
    expect(out.replace(/\r\n/g, "")).not.toContain("\n");
  });
  test("a step that shares its line is refused", () => {
    const src = SRC.replace("let b = use unsafe A(x)\n  }", "let b = use unsafe A(x) }");
    expect(() => addStep(src, samAst(src) as never, "F", "F:7:5", { kind: "agent", agent: "A" })).toThrow("shares its line");
  });
  test("names are not repeated", () => {
    const once = add(SRC, "F:5:3", { kind: "agent", agent: "A" });
    const twice = add(once, "F:5:3", { kind: "agent", agent: "A" });
    expect(twice).toContain("let a3 =");
  });
});

describe("adding into a block", () => {
  const FILE = `agent A { runner: mock, workspace: "." }

flow F(x: string) {
  let a = use unsafe A(x)
  if (a.ok) {
    // Steps for when this is true
  }
  let items = ["p", "q"]
  for item in items {
  }
  let r = loop with { max_rounds: 3 } {
  }
  return a
}
`;
  const into = (source: string, slot: string, step: NewStep) => {
    const edits = addInto(source, samAst(source) as never, "F", slot, step);
    const out = applyEdits(source, edits);
    expect(samAccepts(out)).toBe(true);
    expect(applyEdits(out, invert(source, edits))).toBe(source);
    return out;
  };
  test("an empty then block (with a comment) gets the step, fed what came before", () => {
    expect(into(FILE, "F:5:3#then", { kind: "agent", agent: "A" })).toContain("    // Steps for when this is true\n    let a2 = use unsafe A(a)\n  }");
  });
  test("a missing else is created", () => {
    expect(into(FILE, "F:5:3#else", { kind: "agent", agent: "A" })).toContain("  } else {\n    let a2 = use unsafe A(a)\n  }");
  });
  test("a for-each body is fed its item", () => {
    expect(into(FILE, "F:9:3#body", { kind: "agent", agent: "A" })).toContain("  for item in items {\n    let a2 = use unsafe A(item)\n  }");
  });
  test("a loop body with options finds its own block", () => {
    expect(into(FILE, "F:11:11#body", { kind: "branch" })).toContain("loop with { max_rounds: 3 } {\n    if (true) {");
  });
  test("a block written as {} on one line is opened up", () => {
    const one = FILE.replace("for item in items {\n  }", "for item in items {}");
    expect(into(one, "F:9:3#body", { kind: "agent", agent: "A" })).toContain("for item in items {\n    let a2 = use unsafe A(item)\n  }");
  });
});
