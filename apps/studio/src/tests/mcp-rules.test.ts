import { describe, expect, test } from "bun:test";
import { grantProblem, serverProblem, tokenKey, validServers } from "../core/mcp/problems";
import { emptyFlow } from "../core/presets";
import { problems } from "../core/rules";
import { cardsByBlock, toSb } from "../core/sb";
import type { McpServer } from "../core/types";
import { setLanguage } from "../menu/i18n";
import { agent, agentBlocks, hub, local, standIn, withServers } from "./mcp-fixtures.test";

setLanguage("en");

const written = (sb: string) => [...sb.matchAll(/^mcp (.+) \{/gm)].map((m) => m[1]!);

const BAD_SERVERS: [string, McpServer[]][] = [
  ["a name with a space", [hub({ name: "my hub" })]],
  ["a name starting with a digit", [hub({ name: "1hub" })]],
  ["a name too long for its key", [hub({ name: "a".repeat(65) })]],
  ["a reserved word as name", [hub({ name: "return" })]],
  ["the name of the copy of the project", [hub({ name: "Worktree" })]],
  ["a repeated name", [hub(), hub()]],
  ["names differing only in case", [hub(), hub({ name: "hub" })]],
  ["both address and command", [hub({ command: "npx" })]],
  ["neither address nor command", [hub({ url: undefined, token: false })]],
  ["args on an address", [hub({ args: ["-y"] })]],
  ["plain http to another host", [hub({ url: "http://hub.example.com/mcp" })]],
  ["an address that does not parse", [hub({ url: "not an address" })]],
  ["a user in the address", [hub({ url: "https://ana@hub.example.com/mcp" })]],
  ["a password in the address", [hub({ url: "https://ana:secret@hub.example.com/mcp" })]],
  ["no tools", [hub({ tools: [] })]],
  ["an invalid tool name", [hub({ tools: ["read all"] })]],
  ["every tool at once", [hub({ tools: ["*"] })]],
  ["a repeated tool", [hub({ tools: ["read", "read"] })]],
  ["a token on a command", [local({ token: true })]],
];

describe("a server with a problem", () => {
  test.each(BAD_SERVERS)("%s is reported and not written", (_, servers) => {
    const flow = withServers(emptyFlow(), ...servers);
    expect(serverProblem(flow, servers.at(-1)!)).toBeTruthy();
    expect(problems(flow).length).toBeGreaterThan(0);
    expect(validServers(flow)).not.toContain(servers.at(-1)!);
    expect(written(toSb(flow))).not.toContain(servers.at(-1)!.name);
  });

  test("the name of a block already in the file is reported", () => {
    const { flow } = agent();
    const server = hub({ name: Object.keys(cardsByBlock(flow))[0]! });
    const clashing = withServers(flow, server);
    expect(serverProblem(clashing, server)).toBeTruthy();
    expect(written(toSb(clashing))).toEqual([]);
  });

  test("asks for no key", () => {
    const flow = withServers(emptyFlow(), hub({ tools: [] }));
    expect(toSb(flow)).not.toContain("STUDIO_MCP_");
  });
});

describe("a sound server", () => {
  test.each([hub(), local(), hub({ url: "http://localhost:3000/mcp" })])("has no problem: %o", (server) => {
    const flow = withServers(emptyFlow(), server);
    expect(serverProblem(flow, server)).toBeUndefined();
    expect(validServers(flow)).toEqual([server]);
  });

  test("names its key after the address, in capitals", () => {
    expect(tokenKey({ name: "My_hub2" })).toBe("STUDIO_MCP_MY_HUB2");
    expect(tokenKey(hub())).toBe("STUDIO_MCP_HUB_EXAMPLE_COM");
  });
});

describe("a grant with a problem", () => {
  const cases: [string, Parameters<typeof agent>[0]][] = [
    ["a tool the server does not declare", { mcp: ["Hub.delete"] }],
    ["a server that does not exist", { mcp: ["Other.read"] }],
    ["an agent that is not Claude", { provider: "openai", model: "gpt-5", mcp: ["Hub.read"] }],
    ["a stand-in that is not Claude", { mcp: ["Hub.read"], ...standIn("openai", "gpt-5") }],
  ];

  test.each(cases)("%s is reported on the card", (_, change) => {
    const { flow, id } = agent(change);
    expect(grantProblem(flow, flow.steps[id]!)).toBeTruthy();
    expect(problems(flow).map((p) => p.id)).toContain(id);
  });

  test.each(cases.slice(0, 3))("%s is not written", (_, change) => {
    const sb = toSb(agent(change).flow);
    for (const { body } of agentBlocks(sb)) expect(body).not.toContain("capabilities:");
  });

  test("on a server with a problem is reported and not written", () => {
    const { flow, id } = agent({ mcp: ["Hub.read"] }, hub({ url: "http://hub.example.com" }));
    expect(grantProblem(flow, flow.steps[id]!)).toBeTruthy();
    expect(toSb(flow)).not.toContain("Hub.read");
  });

  test("is absent for a declared tool on a Claude agent", () => {
    const { flow, id } = agent({ mcp: ["Hub.read"] });
    expect(grantProblem(flow, flow.steps[id]!)).toBeUndefined();
    expect(problems(flow)).toEqual([]);
  });
});
