import { describe, expect, test } from "bun:test";
import { FormatterInvariantError, sameAst } from "./verify";

describe("sameAst", () => {
  test("ignores source spans", () => {
    const left = { type: "Program", body: [], span: { start: 1 } };
    const right = { type: "Program", body: [], span: { start: 9 } };
    expect(sameAst(left, right)).toBe(true);
  });

  test("detects structural changes", () => {
    const left = { type: "Program", body: [{ type: "Agent" }] };
    const right = { type: "Program", body: [{ type: "Provider" }] };
    expect(sameAst(left, right)).toBe(false);
  });

  test("detects arrays with different lengths", () => {
    expect(sameAst({ body: [1] }, { body: [1, 2] })).toBe(false);
  });
});

describe("FormatterInvariantError", () => {
  test("keeps its name and cause", () => {
    const cause = new Error("parser rejected output");
    const error = new FormatterInvariantError("bad output", { cause });
    expect(error.name).toBe("FormatterInvariantError");
    expect(error.cause).toBe(cause);
  });
});
