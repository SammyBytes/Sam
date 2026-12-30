import { describe, expect, test } from "bun:test";
import { tokenize } from "../lexer";
import { Parser } from ".";

const parse = (source: string) => new Parser(tokenize(source)).parse();
const FLOWS = `schema O { id: string, note: string optional }
schema R { id: string, note: string }
schema P { id: string }
store S { provider: memory, schema: O }
private flow show(x: R) { return x.note }
`;

describe("a record passed to another flow", () => {
  test.each([
    ["of a schema where the field is optional", "let o = S.latest()?\nreturn show(o)"],
    ["of a type that cannot be told", "let o = main()\nreturn show(o)"],
  ])("is refused when %s", (_, body) => {
    expect(() => parse(`${FLOWS}flow main() {\n${body}\n}`)).toThrow(/optional elsewhere/);
  });

  test("is accepted when it is the parameter's schema", () => {
    expect(() => parse(`${FLOWS}flow main(r: R) { return show(r) }`)).not.toThrow();
  });
});

describe("two stores", () => {
  const two = (a: string, b: string) =>
    `schema P { id: string }\nstore A { provider: sqlite, schema: P, keep: 1${a} }\nstore B { provider: sqlite, schema: P, keep: 1${b} }\nflow main() { return 1 }`;

  test.each([
    [', path: "data/x.db"', ', path: "data/./X.db"'],
    ["", ', path: ".sam/store/A.db"'],
  ])("cannot share a file (%s, %s)", (a, b) => {
    expect(() => parse(two(a, b))).toThrow(/same file/);
  });
});
