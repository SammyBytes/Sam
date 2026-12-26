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

  const LOCK = { servers: { Hub: { tools: { read: { inputSchema: { type: "object" } } } } } };

  test("hands the server to the runtime when an agent is given one of its tools", () => {
    const code = generateCode(parse(`${SERVER}\n${AGENT}`), { mcpLock: LOCK });

    expect(code).toContain("mcpServers: [mcp$Hub]");
  });

  // a second parsed source stands in for an import
  test("needs the reviewed types of a granted tool, wherever the agent comes from", () => {
    const program = parse("flow main(a: string) { return a }");
    program.body.push(...parse(`${SERVER}\n${AGENT}`).body);

    expect(() => generateCode(program)).toThrow("sam mcp sync");
  });
});
