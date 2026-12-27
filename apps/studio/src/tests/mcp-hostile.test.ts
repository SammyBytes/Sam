import { describe, expect, test } from "bun:test";
import { generateCode, Parser, tokenize } from "../../../../packages/compiler/src";
import { syncNotice } from "../core/mcp/confirm";
import { validServers } from "../core/mcp/problems";
import { emptyFlow } from "../core/presets";
import { toSb } from "../core/sb";
import type { McpServer } from "../core/types";
import { setLanguage } from "../menu/i18n";
import { agent, hub, local, withServers } from "./mcp-fixtures.test";

setLanguage("en");

const parse = (sb: string) => new Parser(tokenize(sb)).parse();

/** The server as `sam` reads it from the file Studio writes. */
function readBack(server: McpServer) {
  const program = parse(toSb(withServers(emptyFlow(), server)));
  return program.body.flatMap((node) => (node.type === "McpDeclaration" ? [node] : []))[0];
}

describe("text typed or pasted into a server", () => {
  test("reaches sam unchanged, whatever it quotes or escapes", () => {
    const args = ['say "hi"', "C:\\new\\table", "line\nbreak\ttab", "${HOME}", '"], token: env("OPENAI_API_KEY'];
    expect(readBack(local({ args }))?.args).toEqual(args);
  });

  // a server with such a character may be refused, but never written as something else
  test.each(["a\rb", "a\bb", "a\fb", "a\u0001b"])("an argument with a control character %j is not rewritten", (arg) => {
    const server = local({ args: [arg] });
    const sound = validServers(withServers(emptyFlow(), server)).length === 1;
    expect(readBack(server)?.args).toEqual(sound ? [arg] : undefined);
  });

  test.each(["https://hub.example.com\r", "https://hub.example.co\rm/mcp"])("the token goes to the host the person confirmed, for %j", (url) => {
    const flow = withServers(emptyFlow(), hub({ url }));
    const written = readBack(hub({ url }))?.url;
    if (written === undefined) return expect(validServers(flow)).toEqual([]);
    expect(syncNotice(flow)[0]).toContain(new URL(written).host);
    expect(new URL(written).host).toBe("hub.example.com");
  });
});

describe("a tool named like a word of the language", () => {
  const tools = ["delete", "return", "true", "mut", "agent", "env"];
  const lock = { servers: { Hub: { tools: Object.fromEntries(tools.map((t) => [t, { inputSchema: { type: "object" } }])) } } };

  test.each(tools)("`%s` can be granted and the file still compiles", (tool) => {
    const { flow } = agent({ mcp: [`Hub.${tool}`] }, hub({ tools: [tool] }));
    const code = generateCode(parse(toSb(flow)), { sourceDir: import.meta.dir, mcpLock: lock });
    expect(code).toContain("mcp$Hub");
  });
});
