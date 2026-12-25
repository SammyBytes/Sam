import { describe, expect, test } from "bun:test";
import { generateCode } from "../codegen";
import { tokenize } from "../lexer";
import { Parser } from "./index";

const parse = (source: string) => new Parser(tokenize(source)).parse();

describe("sensitive fields", () => {
  test("marks string fields and generates the mark with its import", () => {
    const code = generateCode(parse("schema C { id: string, account: string sensitive, notes: string[] sensitive }"));

    expect(code).toContain("account: sensitive(z.string())");
    expect(code).toContain("notes: sensitive(z.array(z.string()))");
    expect(code).toMatch(/import \{[^}]*sensitive[^}]*\}/);
  });

  test("`sensitive` stays usable as a field name", () => {
    const [schema] = parse("schema C { a: string sensitive: boolean }").body;

    expect(schema).toMatchObject({ fields: [{ name: "a" }, { name: "sensitive" }] });
  });

  test("is refused where a placeholder cannot stand for the value", () => {
    expect(() => parse("schema C { age: number sensitive }")).toThrow("Only 'string'");
  });
});
