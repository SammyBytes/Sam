import { describe, expect, test } from "bun:test";
import { linesOf, parseDiff, rangesOf } from "./diff";
import { renderReceipt } from "./receipt";
import { parseOptions } from "./run";
import type { Mutant, Outcome, TestRun } from "./types";
import { byWorry, judgeLines, judgePromises, parsePromises, toRead } from "./verdict";

const run = (...outcomes: [string, Outcome][]): TestRun => ({
  results: outcomes.map(([name, outcome]) => ({ file: "a.test.ts", name, fullName: name, outcome })),
  unloaded: [],
});

const mutant = (line: number, status: Mutant["status"], mutator = "ConditionalExpression"): Mutant =>
  ({ file: "src/publish.ts", line, column: 1, mutator, replacement: "x", status });

describe("diff", () => {
  test("reads ranges, added lines and status", () => {
    const files = parseDiff(`diff --git a/a.ts b/a.ts
--- a/a.ts
+++ b/a.ts
@@ -1,0 +2,2 @@ context
+one
+++two
@@ -9 +10,0 @@
-gone
diff --git a/b.ts b/b.ts
deleted file mode 100644
@@ -1 +0,0 @@
-x`);
    expect(files).toEqual([
      { path: "a.ts", status: "modified", ranges: [[2, 3]], added: ["one", "++two"] },
      { path: "b.ts", status: "deleted", ranges: [], added: [] },
    ]);
  });

  test("lines and ranges go back and forth", () => {
    expect(rangesOf(linesOf([[1, 3], [5, 5]]))).toEqual([[1, 3], [5, 5]]);
  });
});

describe("promises", () => {
  const promises = parsePromises("# Promises\n\n- one\n- P2: two\n- three\n- four\n");

  test("are numbered in order", () => {
    expect(promises.map((p) => `${p.id} ${p.text}`)).toEqual(["P1 one", "P2 two", "P3 three", "P4 four"]);
  });

  test("hold only when the base fails by assertion", () => {
    const head = run(["P1: a", "pass"], ["P2: b", "pass"], ["P3: c", "assertion"]);
    const base = run(["P1: a", "assertion"], ["P2: b", "error"], ["P3: c", "assertion"]);
    expect(judgePromises(promises, head, base).map((p) => p.state)).toEqual(["held", "weak", "broken", "untested"]);
  });

  test("say which assertion broke them", () => {
    const head = run(["P1: a", "assertion"]);
    expect(judgePromises(promises, head, run())[0]!.failures).toEqual(["P1: a (a.test.ts): failed"]);
  });

  test("of a refactor only have to pass", () => {
    const both = run(["P1: a", "pass"]);
    expect(judgePromises(promises, both, both, true)[0]!.state).toBe("held");
  });

  test("P1 does not take the tests of P10", () => {
    expect(judgePromises(promises.slice(0, 1), run(["P10: a", "pass"]), run())[0]!.state).toBe("untested");
  });
});

describe("lines", () => {
  const lines = [1, 2, 3, 4].map((line) => ({ file: "src/publish.ts", line, text: "x" }));
  const blind = [mutant(1, "killed"), mutant(2, "survived"), mutant(3, "survived", "StringLiteral")];
  const repo = [mutant(2, "killed"), mutant(3, "survived", "StringLiteral")];
  const judged = judgeLines(lines, blind, repo);

  test("say who caught them", () => {
    expect(judged.map((l) => l.state)).toEqual(["new-tests", "old-tests", "survived", "unchecked"]);
  });

  test("to read are the uncaught, messages last", () => {
    expect(toRead(judged).map((l) => l.line)).toEqual([4, 3]);
  });

  test("a line without a mutant takes the verdict of its statement", () => {
    const spread = [1, 2, 3].map((line) => ({ file: "src/publish.ts", line, text: "x", statement: 1 }));
    expect(judgeLines(spread, [mutant(2, "killed")], []).map((l) => l.state)).toEqual(["new-tests", "new-tests", "new-tests"]);
    expect(judgeLines(spread, [mutant(2, "survived")], []).map((l) => l.state)).toEqual(["survived", "survived", "survived"]);
    expect(judgeLines(spread, [mutant(1, "killed"), mutant(2, "survived")], []).map((l) => l.state)).toEqual(["new-tests", "survived", "new-tests"]);
  });

  test("with no blind tests the repository still counts", () => {
    expect(judgeLines(lines.slice(0, 1), [], [mutant(1, "killed")])[0]!.state).toBe("old-tests");
  });

  test("make a receipt that never approves", () => {
    const text = renderReceipt({ title: "t", promises: [], lines: judged, notChecked: [{ file: "README.md", lines: 3 }], alerts: [], costUsd: 0.2 });
    expect(text).toContain("**Read: 2 of 4 changed code lines (50 %)**");
    expect(text).toContain("`src/publish.ts:3-4`");
    expect(text).not.toMatch(/approved/i);
  });
});

test("the most worrying sources come first", () => {
  expect(byWorry([{ file: "a.ts" }, { file: "b.ts" }, { file: "b.ts" }, { file: "publish/c.ts" }])).toEqual(["publish/c.ts", "b.ts", "a.ts"]);
});

describe("options", () => {
  test("have defaults and reject what they do not know", () => {
    const { values, flags } = parseOptions(["--task", "t.md", "--refactor"]);
    expect([values.get("task"), values.get("base"), flags.has("refactor")]).toEqual(["t.md", "origin/main", true]);
    expect(() => parseOptions(["--nope"])).toThrow(/Unknown/);
    expect(() => parseOptions(["--task"])).toThrow(/incomplete/);
  });
});
