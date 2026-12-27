import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listMcpTools } from "./tools";

let dir: string;
let server: ReturnType<typeof Bun.serve>;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "sam-mcp-tools-"));
  server = Bun.serve({
    port: 0,
    async fetch(request) {
      const { id, method } = (await request.json()) as { id?: number; method: string };
      const tools = [{ name: "read_note", description: "Reads a note", inputSchema: { type: "object" } }, { name: "add_note", inputSchema: { type: "object" } }];
      return Response.json({ jsonrpc: "2.0", id, result: method === "tools/list" ? { tools } : { supportedVersions: ["2026-07-28"] } });
    },
  });
});

afterAll(async () => {
  await server.stop(true);
  await rm(dir, { recursive: true, force: true });
});

test("prints what a server offers, whatever the program declares, and writes no lock file", async () => {
  const file = join(dir, "probe.sb");
  await Bun.write(file, `mcp Notes { url: "http://localhost:${server.port}/mcp", tools: [anything] }`);
  const printed: string[] = [];

  await listMcpTools(file, (json) => printed.push(json));

  expect(JSON.parse(printed[0]!)).toEqual({ Notes: [{ name: "read_note", description: "Reads a note" }, { name: "add_note" }] });
  expect(existsSync(join(dir, "probe.mcp.lock.json"))).toBe(false);
});
