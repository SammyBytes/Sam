import { describe, expect, test } from "bun:test";
import { generateCode } from "../codegen";
import { tokenize } from "../lexer";
import { Parser } from "./index";

const parse = (source: string) => new Parser(tokenize(source)).parse();

describe("approve", () => {
  test("asks a fixed question about a value", () => {
    const code = generateCode(parse('flow main(a: string) { let ok = approve "Send?" (a)  return ok }'));

    expect(code).toContain('await sam.approve("Send?", a)');
  });

  test("stays usable as a name", () => {
    expect(() => parse("flow main(approve: string) { let x = approve  return x }")).not.toThrow();
  });

  test("needs the data it is about", () => {
    expect(() => parse('flow main() { let ok = approve "Send?"  return ok }')).toThrow("data to approve");
  });
});

test("compiled output keeps the project's policy", () => {
  const code = generateCode(parse("flow main() { return 1 } agent A { runner: mock, workspace: \".\" }"), {
    apiAllowedHosts: ["crm.example.com"],
    requireApproval: true,
  });

  expect(code).toContain('{ apiAllowedHosts: ["crm.example.com"], requireApproval: true }');
});
