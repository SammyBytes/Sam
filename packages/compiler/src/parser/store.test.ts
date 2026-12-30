import { describe, expect, test } from "bun:test";
import { tokenize } from "../lexer";
import { analyze } from "../analyzer";
import { generateCode } from "../codegen";
import { Parser } from "./index";

const parse = (source: string) => new Parser(tokenize(source)).parse();

const program = (body: string, store = "provider: sqlite, schema: Result, keep: 5", field = "branch: string") => `
schema Result { ${field}, passed: boolean, tags: string[] }
store History { ${store} }
flow main(branch: string) {
  ${body}
  return branch
}
`;

describe("store", () => {
  test("declares and generates the four operations", () => {
    const code = generateCode(
      parse(
        program(`History.append(branch: branch, passed: true, tags: [])?
  let newest = History.latest(branch: branch)?
  History.append(newest)
  let some = History.last(3, passed: false)
  let total = History.count()`),
      ),
    );
    expect(code).toContain('defineStore({ name: "History", provider: "sqlite", schema: ResultSchema, keep: 5 })');
    expect(code).toContain('sam.store(store$History, "latest", { where: { "branch": branch } })');
    expect(code).toContain('sam.store(store$History, "append", { record: newest })');
    expect(code).toContain('sam.store(store$History, "last", { limit: 3, where: { "passed": false } })');
    expect(code).toContain('sam.store(store$History, "count")');
  });

  test("leaves 'store' usable as a name", () => {
    expect(() => parse(`flow main(store: string) { return store }`)).not.toThrow();
  });

  test.each([
    ["provider: sqlite, schema: Result", /'keep' is required/],
    ["provider: redis, schema: Result", /must be one of memory, sqlite/],
    ["provider: memory, schema: Missing", /undeclared schema/],
    ["provider: memory", /'schema' is required/],
    ['provider: sqlite, schema: Result, keep: 1, path: "../x.db"', /inside the project/],
    ["provider: memory, schema: Result, unique: tags", /only string, number and boolean/],
    ["provider: memory, schema: Result, unique: nope", /does not have/],
  ])("refuses the declaration %s", (store, message) => {
    expect(() => parse(program("", store))).toThrow(message);
  });

  test("names the variable of the key, never the key", () => {
    const store = 'provider: sqlite, schema: Result, keep: 5, encryption_key: env("STORE_KEY")';
    expect(generateCode(parse(program("", store, "branch: string sensitive")))).toContain('keyEnv: "STORE_KEY"');
    expect(() => parse(program("", 'provider: memory, schema: Result, encryption_key: "secret"'))).toThrow(/must be env/);
  });

  test.each([
    ["History.append(branch: branch)", /missing 'passed', 'tags'/],
    ["History.count(nope: 1)", /do not have/],
    ["History.count(tags: [])", /cannot filter/],
    ["History.last(branch: branch)", /a number written out/],
    ["History.last(0)", /from 1 to 1000/],
    ["History.remove()", /Unknown store operation/],
  ])("refuses the call %s", (call, message) => {
    expect(() => parse(program(call))).toThrow(message);
  });

  test("grants a private field to one step, with a warning", () => {
    const source = (reads: string) => `
schema Member { id: string, email: string sensitive }
store Members { provider: memory, schema: Member }
agent Writer { runner: mock, workspace: "." }
flow main(id: string) {
  let draft = use unsafe Writer(id)${reads}
  return draft
}`;
    const granted = parse(source(" reads [Members.email]"));
    expect(generateCode(granted)).toContain('reads: ["Members.email"]');
    expect(analyze(granted).map((item) => item.code)).toContain("lint/private-grant");
    expect(analyze(parse(source(""))).map((item) => item.code)).not.toContain("lint/private-grant");
    expect(() => parse(source(" reads [Members.id]"))).toThrow(/is not one/);
    expect(() => parse(source(" reads [Nobody.email]"))).toThrow(/is not one/);
  });
});
