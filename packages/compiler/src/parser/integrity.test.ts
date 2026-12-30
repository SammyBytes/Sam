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

describe("what a flow receives under another type", () => {
  test.each([
    ["a string", "private flow other(m: string) { return m.note }"],
    ["another schema", "private flow other(x: P) { return x.note }"],
  ])("needs a default when the parameter is %s", (_, other) => {
    expect(() => parse(`${FLOWS}${other}\nflow main() {\nlet o = S.latest()?\nreturn other(o)\n}`)).toThrow(/optional/);
  });
});

describe("names and files a flow cannot use", () => {
  test.each(["this", "arguments", "new"])("refuses a parameter named %s", (name) => {
    expect(() => parse(`flow main(${name}: string) { return 1 }`)).toThrow();
  });

  test.each([".envrc", "prod.env", "a/.env.local"])("refuses file(\"%s\")", (path) => {
    expect(() => parse(`flow main() { return file("${path}") }`)).toThrow();
  });

  test.each(["example.env", ".env.example", "environment.md"])("reads file(\"%s\")", (path) => {
    expect(() => parse(`flow main() { return file("${path}") }`)).not.toThrow();
  });
});

test.each(["JSON", "sam", "createRuntime", "this", "OSchema"])("a flow cannot be named %s", (name) => {
  expect(() => parse(`schema O { id: string }\nflow ${name}() { return 1 }`)).toThrow(/used by Sam itself/);
});

test.each(["z", "providers", "capabilities"])("a variable can be named %s", (name) => {
  expect(() => parse(`flow main() {\nlet ${name} = "a"\nreturn ${name}\n}`)).not.toThrow();
});

test.each([".env.local.example", ".env.production.template"])("reads the committed %s", (path) => {
  expect(() => parse(`flow main() { return file("${path}") }`)).not.toThrow();
});
