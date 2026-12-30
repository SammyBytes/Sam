import { describe, expect, test } from "bun:test";
import { tokenize } from "../lexer";
import { Parser } from ".";

const HEAD = `schema S { a: string }
check Tests { run: "true", cwd: ".", timeout: 10s }
`;
const parse = (body: string, params = "s: string") => new Parser(tokenize(`${HEAD}flow main(${params}) {\n${body}\n}
private flow other(x: string) { return x }`)).parse();

describe("a flow names only what it declares", () => {
  test.each([
    ["the environment", "return `${process}`", /'process' is not declared/],
    ["a host object", "return Bun", /'Bun' is not declared/],
    ["eval", 'return eval("1")', /can be called/],
    ["fetch", 'return fetch("https://example.com")', /can be called/],
    ["a method, which leads to the Function constructor", 'return s.constructor.constructor("return 1")()', /Expected property name|can be called/],
    ["a variable as a function", "let other = s.constructor\nreturn other(s)", /Expected property name|can be called/],
    ["a result of a call", 'return other("a")("b")', /can be called/],
    ["a name before it is declared", "let a = b\nlet b = s\nreturn a", /'b' is not declared/],
    ["a name from inside a block", "if (s == \"a\") { let b = s }\nreturn b", /'b' is not declared/],
    ["a variable named as Sam's runtime", "let sam = s\nreturn sam", /used by Sam itself/],
    ["a variable named as a schema constant", "let SSchema = s\nreturn SSchema", /used by Sam itself/],
  ])("refuses %s", (_, body, message) => {
    expect(() => parse(body)).toThrow(message);
  });

  test("keeps what flows do", () => {
    expect(() =>
      parse('let parts = for p in chunk(file("a.txt"), 10) { yield other(p) }\nlet checkTests = check Tests\nreturn `${s.length} ${parts}`'),
    ).not.toThrow();
  });

  test.each([".env", "config/.env.local"])("refuses file(%p)", (path) => {
    expect(() => parse(`return file("${path}")`)).toThrow(/environment variables/);
  });
});
