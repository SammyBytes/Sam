import { afterAll, describe, expect, test } from "bun:test";
import { generateCode, Parser, tokenize } from "../../../../packages/compiler/src";
import { emptyFlow } from "../core/presets";
import { keysNeeded, toSb } from "../core/sb";
import { setLanguage } from "../menu/i18n";
import { workshop } from "./api-fixtures.test";
import { addAgent, agent, agentBlocks, capabilityLines, hub, local, standIn, withServers } from "./mcp-fixtures.test";

setLanguage("en");

const shop = workshop();
afterAll(shop.remove);

const granted = () => agent({ writes: "src", mcp: ["Hub.read"], ...standIn("claude", "haiku") });

describe("an address server", () => {
  const flow = withServers(emptyFlow(), hub());

  test("is written with its address, the token from the environment and the chosen tools", () => {
    const sb = toSb(flow);
    expect(sb).toMatch(/^mcp Hub \{/m);
    expect(sb).toContain('url: "https://hub.example.com/mcp"');
    expect(sb).toContain('token: env("STUDIO_MCP_HUB_EXAMPLE_COM")');
    expect(sb).toMatch(/tools: \[read, write\]/);
    expect(sb).not.toMatch(/token: "/);
  });

  test("asks for its key by name", () => {
    expect(keysNeeded(flow)).toContainEqual({ variable: "STUDIO_MCP_HUB_EXAMPLE_COM", base: "STUDIO_MCP_HUB_EXAMPLE_COM" });
  });

  test("without a token writes none and asks for no key", () => {
    const open = withServers(emptyFlow(), hub({ token: false }));
    expect(toSb(open)).not.toContain("token:");
    expect(keysNeeded(open)).toEqual([]);
  });

  test("comes after the edition line", () => {
    const sb = toSb({ ...flow, edition: "2027" });
    expect(sb.startsWith('edition "2027"')).toBe(true);
    expect(sb.indexOf("mcp Hub")).toBeLessThan(sb.indexOf("\nflow "));
  });
});

describe("a command server", () => {
  const flow = withServers(emptyFlow(), local());

  test("is written with command, args and tools, and no token", () => {
    const sb = toSb(flow);
    expect(sb).toContain('command: "npx"');
    expect(sb).toMatch(/args: \["-y",\s*"files-server"\]/);
    expect(sb).toMatch(/tools: \[list\]/);
    expect(sb).not.toContain("token");
    expect(keysNeeded(flow)).toEqual([]);
  });
});

describe("grants", () => {
  test("a Claude writer and its Claude stand-in list the tool and Worktree in one line", () => {
    const blocks = agentBlocks(toSb(granted().flow));
    expect(blocks).toHaveLength(2);
    for (const { body } of blocks) expect(capabilityLines(body)).toEqual(["capabilities: [Worktree, Hub.read],"]);
  });

  test("an agent that changes nothing lists only its tools, once each", () => {
    const [block] = agentBlocks(toSb(agent({ mcp: ["Hub.read", "Hub.read"] }).flow));
    expect(capabilityLines(block!.body)).toEqual(["capabilities: [Hub.read],"]);
  });

  test("an ungranted agent gets none", () => {
    const first = agent({ mcp: ["Hub.read"] });
    const then = addAgent(first.flow, {}, first.id);
    const lines = agentBlocks(toSb(then.flow)).map((b) => capabilityLines(b.body));
    expect(lines.filter((l) => l.length === 0)).toHaveLength(1);
  });

  test("a non-Claude stand-in gets none while its Claude agent keeps them", () => {
    const blocks = agentBlocks(toSb(agent({ mcp: ["Hub.read"], ...standIn("openai", "gpt-5") }).flow));
    const lines = (backup: boolean) => capabilityLines(blocks.find((b) => b.name.endsWith("_backup") === backup)!.body);
    expect(lines(false)).toEqual(["capabilities: [Hub.read],"]);
    expect(lines(true)).toEqual([]);
  });
});

describe("the written file", () => {
  const lock = { servers: { Hub: { tools: { read: { inputSchema: { type: "object" } } } } } };

  test("with a server and a grant is accepted by the parser and the compiler", () => {
    const program = new Parser(tokenize(toSb(granted().flow))).parse();
    const code = generateCode(program, { sourceDir: import.meta.dir, mcpLock: lock });
    expect(code).toContain("mcp$Hub");
  });

  test("in its mock version has no MCP block or capability, and runs", async () => {
    const sb = toSb(granted().flow, { mock: true });
    expect(sb).not.toMatch(/^mcp /m);
    expect(sb).not.toContain("Hub.read");
    const ran = await shop.sam(sb, (path) => ["run", path, "hola"]);
    expect({ code: ran.code, out: ran.code ? ran.out : "" }).toEqual({ code: 0, out: "" });
  }, 30_000);
});

describe("a flow saved without MCP fields", () => {
  test("writes no mcp block and the same capabilities as before", () => {
    const { flow } = addAgent(emptyFlow(), { writes: "src" });
    const sb = toSb(flow);
    expect(sb).not.toMatch(/^mcp /m);
    expect(capabilityLines(agentBlocks(sb)[0]!.body)).toEqual(["capabilities: [Worktree],"]);
    expect(toSb(withServers(flow))).toBe(sb);
  });

  test("gives a reading agent no capabilities line", () => {
    const [block] = agentBlocks(toSb(addAgent(emptyFlow()).flow));
    expect(capabilityLines(block!.body)).toEqual([]);
  });
});
