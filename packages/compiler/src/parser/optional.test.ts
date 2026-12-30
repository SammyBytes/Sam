import { describe, expect, test } from "bun:test";
import { generateCode } from "../codegen";
import { tokenize } from "../lexer";
import { Parser } from ".";

const HEAD = `schema City { name: string optional }
schema M { id: string, note: string optional, city: City optional, optional: string }
store S { provider: memory, schema: M }
api Get(id: string) { method: "GET", base_url: "https://example.com", path: "/m/{id}", returns: M, timeout: 5s }
agent W { runner: mock, workspace: "." }
`;
const compile = (body: string, params = "m: M") =>
  generateCode(new Parser(tokenize(`${HEAD}flow main(${params}) {\n${body}\n}`)).parse());

describe("optional fields", () => {
  test.each([
    ["from a parameter", "return m.note"],
    ["through a nested record", "return m.city.name"],
    ["from a store", "let r = S.latest()?\nreturn r.note"],
    ["through .value", "let r = S.latest()\nreturn r.value.note"],
    ["from a list", "let rs = S.last(3)?\nlet all = for r in rs { yield r.note }\nreturn all"],
    ["from a loop over yielded records", "let rs = S.last(3)?\nlet same = for r in rs { yield r }\nfor r in same { return r.note }\nreturn 1"],
    ["from a model", "let r = use W<M>(m.id)?\nreturn `${r.note}`"],
    ["from an api", "let r = call Get(m.id)?\nreturn r.note"],
    ["after approve", `let r = approve "ok?" (m)\nreturn r.value.note`],
    ["in a condition", `if (m.note == "x") { return 1 }\nreturn 2`],
    ["on the right of ??", "return m.id ?? m.note"],
  ])("need a default %s", (_, body) => {
    expect(() => compile(body)).toThrow(/optional/);
  });

  test("need a default where the type cannot be told", () => {
    expect(() => compile("let r = main(m)\nreturn r.note")).toThrow(/cannot be told/);
  });

  test("are read with a default, also through absent records", () => {
    const code = compile(`let r = S.latest()?
return \`\${r.note ?? "none"} \${m.city.name ?? r.note ?? "?"} \${r.optional} \${r.id}\``);
    expect(code).toContain('(r?.note ?? "none")');
    expect(code).toContain("m?.city?.name");
    expect(code).toContain("note: z.string().nullish()");
  });

  test("may be left out of append", () => {
    expect(() => compile(`S.append(id: "1", optional: "x")?\nreturn 1`)).not.toThrow();
    expect(() => compile(`S.append(optional: "x")?\nreturn 1`)).toThrow(/missing 'id'/);
  });

  test("do not change programs that have none", () => {
    const source = "schema P { note: string }\nflow main(p: P) { let x = main(p)\nreturn x.note }";
    expect(() => new Parser(tokenize(source)).parse()).not.toThrow();
  });
});
