import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { applyEdits, invert } from "./edit";
import { findStatement, MOST_ROUNDS, optionValue, positionOf, setCondition, setLoopRounds, setOptions } from "./statements";
import { samAccepts, samAst } from "./testing";

const TOUR = readFileSync(join(import.meta.dir, "../../../../../examples/studio_tour.sb"), "utf8");
const at = (ast: unknown, id: string) => {
  const p = positionOf(id)!;
  return findStatement(ast, p.line, p.column);
};
const check = (source: string, edits: ReturnType<typeof setCondition>) => {
  const out = applyEdits(source, edits);
  expect(samAccepts(out)).toBe(true);
  expect(applyEdits(out, invert(source, edits))).toBe(source);
  return out;
};

describe("conditions", () => {
  const ast = samAst(TOUR);
  test("replaces what is between the parentheses and nothing else", () => {
    const out = check(TOUR, setCondition(TOUR, at(ast, "Tour:103:3"), "triage.value.needs_review"));
    expect(out).toBe(TOUR.replace("if (!triage.ok) {", "if (triage.value.needs_review) {"));
  });
  test("a nested condition, and one that already holds a comparison", () => {
    const out = check(TOUR, setCondition(TOUR, at(ast, "Tour:110:5"), "review.ok"));
    expect(out).toContain("if (review.ok) {");
    expect(check(TOUR, setCondition(TOUR, at(ast, "Tour:103:3"), 'triage.value.kind == "bug"'))).toContain('if (triage.value.kind == "bug") {');
  });
  test("an empty or multi-line condition is refused", () => {
    expect(() => setCondition(TOUR, at(ast, "Tour:103:3"), "  ")).toThrow("one line");
    expect(() => setCondition(TOUR, at(ast, "Tour:103:3"), "a\nb")).toThrow("one line");
  });
  test("an id that is not a statement is refused", () => {
    expect(() => at(ast, "Tour:101:16")).toThrow("any more");
  });
});

describe("loop rounds and for options", () => {
  const ast = samAst(TOUR);
  test("loop rounds", () => {
    const out = check(TOUR, setLoopRounds(TOUR, at(ast, "Tour:126:16"), 5));
    expect(out).toContain("loop with { max_rounds: 5 } {");
    expect(() => setLoopRounds(TOUR, at(ast, "Tour:126:16"), 0)).toThrow("at least once");
  });
  test("for options keep the other options and the style", () => {
    const node = at(ast, "Tour:118:15");
    expect(optionValue(TOUR, node, "parallel")).toBe("3");
    expect(check(TOUR, setOptions(TOUR, node, { parallel: "6" }))).toContain("with { parallel: 6, ordered: true }");
    expect(check(TOUR, setOptions(TOUR, node, { ordered: null }))).toContain("with { parallel: 3 } {");
  });
  test("a for without options gets them before its body, and loses the clause when none are left", () => {
    const node = at(ast, "Tour:134:5");
    const withOpts = check(TOUR, setOptions(TOUR, node, { parallel: "2" }));
    expect(withOpts).toContain("for hunk in hunks with { parallel: 2 } {");
    const again = samAst(withOpts);
    const back = check(withOpts, setOptions(withOpts, at(again, "Tour:134:5"), { parallel: null }));
    expect(back).toBe(TOUR);
  });
  test("a with inside the body is not taken for the loop's own", () => {
    const node = at(ast, "Tour:126:16");
    // The loop has its own options, so this only checks that a for inside it is found separately.
    expect(optionValue(TOUR, at(ast, "Tour:134:5"), "parallel")).toBeUndefined();
    expect(optionValue(TOUR, node, "max_rounds")).toBe("3");
  });
});

describe("limits", () => {
  test("a loop cannot be set above the most rounds", () => {
    const src = `agent A { runner: mock, workspace: "." }\nflow F(x: string) {\n  let r = loop with { max_rounds: 3 } {\n    stop "done", x\n  }\n  return r\n}\n`;
    const statement = findStatement(samAst(src), 3, 11);
    expect(() => setLoopRounds(src, statement, MOST_ROUNDS + 1)).toThrow("at most");
    expect(setLoopRounds(src, statement, MOST_ROUNDS)).toHaveLength(1);
  });
});
