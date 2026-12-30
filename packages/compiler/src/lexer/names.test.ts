import { describe, expect, test } from "bun:test";
import { generateCode } from "../codegen";
import { Parser } from "../parser";
import { tokenize } from ".";

const parse = (source: string) => new Parser(tokenize(source)).parse();

describe("names that JavaScript objects already have", () => {
  test("are ordinary names", () => {
    const code = generateCode(
      parse(`schema constructor { toString: string, valueOf: number }
flow main(hasOwnProperty: constructor) { return hasOwnProperty.toString }`),
    );
    expect(code).toContain("valueOf: z.number()");
    expect(code).toContain("constructorSchema");
  });

  test("are not accepted as agent properties", () => {
    expect(() => parse(`agent A { runner: mock, workspace: ".", toString: 1 }`)).toThrow(/Unknown property/);
  });

  test("never include __proto__, which would drop the field", () => {
    expect(() => parse("schema S { __proto__: string }")).toThrow(/cannot be used as a name/);
  });
});
