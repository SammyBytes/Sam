import { describe, expect, test } from "bun:test";
import { tokenize } from "../lexer";
import { generateCode } from "../codegen";
import { Parser } from ".";

const parse = (source: string) => new Parser(tokenize(source)).parse();

describe("unique fields", () => {
  test("are marked in either order with sensitive, and may be called unique", () => {
    const code = generateCode(parse(`schema S { a: string unique sensitive, b: number sensitive: string, unique: string, c: "x" | "y" unique }
flow main(distinct: string) { return distinct }`.replace("b: number sensitive: string", "b: number, sensitive: string")));
    expect(code).toContain("a: sensitive(sam$unique(z.string()))");
    expect(code).toContain("unique: z.string()");
    expect(code).toContain('c: sam$unique(z.enum(["x","y"]))');
  });

  test.each([
    ["schema S { a: string[] unique }", /can be unique/],
    ["schema T { b: string } schema S { a: T unique }", /can be unique/],
    ["schema S { a: string unique unique }", /written twice/],
  ])("refuses %s", (source, message) => {
    expect(() => parse(source)).toThrow(message);
  });

  test("make a list of the schema refuse repeated values", () => {
    const code = generateCode(parse(`schema Item { id: string unique } schema Plan { items: Item[] }
flow main(x: string) { return x }`));
    expect(code).toContain("items: sam$distinct(z.array(ItemSchema))");
  });
});
