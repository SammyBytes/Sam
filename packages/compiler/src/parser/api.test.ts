import { describe, expect, test } from "bun:test";
import { analyze } from "../analyzer";
import { generateCode } from "../codegen";
import { tokenize } from "../lexer";
import { Parser } from "./index";

const parse = (source: string) => new Parser(tokenize(source)).parse();

const API = (lines: string, params = "claimId: string") => `
schema Receipt { id: string }
api Call(${params}) {
  ${lines}
}`;

const GET = 'method: "GET", base_url: env("CRM_URL"), path: "/claims/{claimId}"';

describe("api", () => {
  test("parses a declaration with its defaults and a call", () => {
    const program = parse(`${API(`${GET}, token: env("CRM_TOKEN"), returns: Receipt`)}
      flow main(id: string) { let r = call Call(id)  return r }`);
    const api = program.body.find((node) => node.type === "ApiDeclaration");

    expect(api).toMatchObject({ method: "GET", returns: "Receipt", timeoutMs: 30_000, retries: 0, maxCalls: 100 });
    expect(JSON.stringify(program.body.at(-1))).toContain('"ApiCallExpression","apiName":"Call"');
  });

  test("`api` and `call` stay usable as names", () => {
    expect(() => parse(`flow main(api: string, call: string) { let x = call  return x }`)).not.toThrow();
  });

  test.each([
    ['base_url: "http://example.com"', "https"],
    ['base_url: "https://user:pass@example.com"', "https"],
    ['base_url: "https://example.com?key=1"', "https"],
    ['path: "//evil.example/x"', "single '/'"],
    ['path: "/a/{other}"', "no parameter"],
    ['path: "/a"', "never sends"],
    ['path: "/{claimId}/{suffix"', "unmatched"],
    ['body: claimId', "with GET"],
    ['token_header: "X-Key"', "without 'token'"],
    ['retries: 6', "from 0 to 5"],
    ['max_calls: 0', "from 1"],
    ['returns: Nothing', "undeclared schema"],
    ['method: "TRACE"', "must be one of"],
  ])("refuses %s", (line, reason) => {
    const property = line.split(":")[0];
    const base = GET.split(", ").filter((item) => !item.startsWith(`${property}:`));
    expect(() => parse(API([...base, line].join(", ")))).toThrow(reason);
  });

  test("accepts http only on this machine", () => {
    for (const host of ["localhost:3000", "127.0.0.1"]) {
      expect(() => parse(API(GET.replace('env("CRM_URL")', `"http://${host}"`)))).not.toThrow();
    }
  });

  test("a call must name a declared api and pass every argument", () => {
    expect(() => parse(`flow main() { let r = call Missing("1")  return r }`)).toThrow("undeclared api");
    expect(() => parse(`${API(GET)} flow main() { let r = call Call()  return r }`)).toThrow("it takes 1");
  });

  test("a token written in the source is an error", () => {
    const codes = analyze(parse(API(`${GET}, token: "sk-123"`))).map((d) => d.code);
    expect(codes).toContain("lint/literal-secret");
  });

  test("warns when a model picks the record", () => {
    const flow = (argument: string) => parse(`${API(GET)} agent A { runner: mock, workspace: "." }
      flow main(id: string) { let found = use A<Receipt>(id)  let pick = found.value.id  let r = call Call(${argument})  return r }`);

    expect(analyze(flow("pick")).map((d) => d.code)).toContain("lint/model-chosen-target");
    expect(analyze(flow("id")).map((d) => d.code)).not.toContain("lint/model-chosen-target");
  });

  test("generates a call that reads the token from the environment only", () => {
    const code = generateCode(parse(`${API(`${GET}, token: env("CRM_TOKEN"), returns: Receipt`)}
      flow main(id: string) { let r = call Call(id)  return r }`));

    expect(code).toContain('const api$Call = defineApi({ name: "Call"');
    expect(code).toContain('token: Bun.env.CRM_TOKEN ?? ""');
    expect(code).toContain("await sam.call(api$Call, [id])");
  });
});
