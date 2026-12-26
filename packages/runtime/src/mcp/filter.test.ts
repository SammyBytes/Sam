import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { startFilter } from "./filter";
import type { Json, McpDefinition } from "./types";

const locked = { description: "reviewed", inputSchema: { type: "object" } };
const hub: McpDefinition = {
  name: "Hub",
  command: "never-run",
  args: [],
  env: [],
  tools: [
    { name: "read", mutates: false, locked },
    { name: "other", mutates: false, locked },
    { name: "write", mutates: true, locked },
  ],
};

const made: [string, Json][] = [];
const filter = startFilter({
  granted: ["Hub.read"],
  servers: [hub],
  call: async (_server, tool, args) => (made.push([tool, args]), { text: "answer", failed: false }),
});
afterAll(() => filter.close());

const { url, headers } = JSON.parse(readFileSync(filter.configPath, "utf8")).mcpServers.Hub as { url: string; headers: Record<string, string> };

async function ask(method: string, params?: object, given = headers) {
  const response = await fetch(url, { method: "POST", headers: given, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return response.ok ? ((await response.json()) as { result?: any; error?: { message: string } }) : { status: response.status };
}

describe("the filter an agent talks to", () => {
  test("publishes the granted tools only, as reviewed", async () => {
    expect(await ask("tools/list")).toMatchObject({ result: { tools: [{ name: "read", description: "reviewed" }] } });
    expect(filter.toolNames).toEqual(["mcp__Hub__read"]);
  });

  test("calls a granted tool and refuses any other, listed or not", async () => {
    expect(await ask("tools/call", { name: "read", arguments: { id: 1 } })).toMatchObject({ result: { content: [{ text: "answer" }], isError: false } });
    for (const name of ["other", "write", "nope"]) {
      expect(await ask("tools/call", { name })).toMatchObject({ error: { message: "Unknown tool" } });
    }
    expect(made).toEqual([["read", { id: 1 }]]);
  });

  test("answers nobody without the key", async () => {
    expect(await ask("tools/list", undefined, {})).toEqual({ status: 401 });
  });

  test("never gives a tool that writes", () => {
    expect(() => startFilter({ granted: ["Hub.write"], servers: [hub], call: async () => ({ text: "", failed: false }) })).toThrow("Hub.write");
  });

  test("leaves nothing behind", () => {
    const other = startFilter({ granted: ["Hub.read"], servers: [hub], call: async () => ({ text: "", failed: false }) });

    other.close();

    expect(existsSync(other.configPath)).toBe(false);
  });
});
