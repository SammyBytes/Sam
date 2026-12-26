import { describe, expect, test } from "bun:test";
import { tokenize } from "../lexer";
import { Parser } from "../parser";
import { generateCode } from "./index";

const parse = (source: string) => new Parser(tokenize(source)).parse();

const SERVER = 'mcp Hub { command: "server", tools: [read] }';
const REFUSAL = "MCP is not implemented yet: 'Hub' cannot be compiled or run.";

describe("generating code with mcp", () => {
  test("is refused for an unused declaration", () => {
    expect(() => generateCode(parse(SERVER))).toThrow(REFUSAL);
  });

  // a second parsed source stands in for an import
  test("is refused for a declaration added from another source", () => {
    const program = parse("flow main(a: string) { return a }");
    program.body.push(...parse(SERVER).body);

    expect(() => generateCode(program)).toThrow(REFUSAL);
  });
});
