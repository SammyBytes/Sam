import { describe, expect, test } from "bun:test";
import { tokenize } from "../lexer";
import { Parser } from "../parser";
import { generateCode } from "./index";

const parse = (source: string) => new Parser(tokenize(source)).parse();

const SERVER = 'mcp Hub { command: "server", tools: [read] }';
const AGENT = 'agent A { runner: claude, workspace: ".", capabilities: [Hub.read] }';

describe("generating code with mcp", () => {
  test("declares the server and makes no call", () => {
    const code = generateCode(parse(SERVER));

    expect(code).toContain('const mcp$Hub = defineMcp({"name":"Hub","command":"server"');
    expect(code).not.toContain("sam.mcp(");
  });

  test("is refused for an agent with a tool", () => {
    expect(() => generateCode(parse(`${SERVER}\n${AGENT}`))).toThrow("Agents cannot use MCP tools yet");
  });

  // a second parsed source stands in for an import
  test("is refused for an agent added from another source", () => {
    const program = parse("flow main(a: string) { return a }");
    program.body.push(...parse(`${SERVER}\n${AGENT}`).body);

    expect(() => generateCode(program)).toThrow("Agents cannot use MCP tools yet");
  });
});
