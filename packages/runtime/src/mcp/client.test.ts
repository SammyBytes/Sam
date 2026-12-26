import { afterAll, describe, expect, test } from "bun:test";
import path from "node:path";
import { connectMcp } from "./client";
import { lockedTools, writeLock } from "./lock";
import type { McpServerConfig } from "./types";

const FIXTURE = path.resolve(import.meta.dir, "../../../../tests/fixtures/mcp-server.ts");
const options = { cwd: import.meta.dir, probeMs: 2_000, timeoutMs: 5_000 };

const local = (mode: string, env: string[] = []): McpServerConfig => ({
  name: "Hub",
  command: "bun",
  args: [FIXTURE, mode],
  env,
  tools: [{ name: "read" }],
});

async function tools(server: McpServerConfig, env?: Record<string, string | undefined>) {
  const connection = await connectMcp(server, { ...options, env });
  try {
    return await connection.listTools();
  } finally {
    await connection.close();
  }
}

/** Answers like a server of the earlier revisions: it wants the handshake and its session, and streams events. */
const seen: { method: string; authorization: string | null }[] = [];
const http = Bun.serve({
  port: 0,
  async fetch(request) {
    const message = (await request.json()) as { id?: number; method: string };
    seen.push({ method: message.method, authorization: request.headers.get("authorization") });
    if (request.headers.get("authorization") !== "Bearer secret-token") return new Response(null, { status: 401 });
    if (new URL(request.url).pathname === "/moved") return Response.redirect("http://localhost:1/", 307);
    const answer = (result: object, headers = {}) =>
      new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: message.id, result })}\n\n`, {
        headers: { "content-type": "text/event-stream", ...headers },
      });
    if (message.method === "initialize") return answer({ protocolVersion: "2025-11-25" }, { "mcp-session-id": "s1" });
    if (message.method === "server/discover" || request.headers.get("mcp-session-id") !== "s1") return new Response(null, { status: 400 });
    if (message.id === undefined) return new Response(null, { status: 202 });
    return answer({ tools: [{ name: "read", inputSchema: { type: "object" } }] });
  },
});
afterAll(() => http.stop(true));

const remote = (route = "/mcp"): McpServerConfig => ({
  name: "Hub",
  url: `http://localhost:${http.port}${route}`,
  token: "HUB_TOKEN",
  args: [],
  env: [],
  tools: [{ name: "read" }],
});

describe("connectMcp over stdio", () => {
  test.each(["stateless", "handshake"])("lists every page of a %s server", async (mode) => {
    expect((await tools(local(mode))).map((tool) => tool.name)).toEqual(["read", "write"]);
  });

  test("gives the server the variables it names and PATH, nothing else", async () => {
    const [first] = await tools(local("stateless", ["HUB_KEY"]), { PATH: process.env.PATH, HUB_KEY: "k", OTHER_SECRET: "s" });

    expect(first?.description).toContain("HUB_KEY");
    expect(first?.description).not.toContain("OTHER_SECRET");
  });

  test.each([
    ["unknown-version", "protocol version"],
    ["silent", "did not answer"],
  ])("fails on a %s server", async (mode, reason) => {
    await expect(connectMcp(local(mode), { ...options, probeMs: 500, timeoutMs: 500 })).rejects.toThrow(reason);
  });

  test("does not start without a variable it needs", async () => {
    await expect(connectMcp(local("stateless", ["HUB_KEY"]), { ...options, env: {} })).rejects.toThrow("HUB_KEY");
  });

  test("says when the command cannot be started", async () => {
    await expect(connectMcp({ ...local("stateless"), command: "no-such-server-anywhere" }, options)).rejects.toThrow("no-such-server-anywhere");
  });
});

describe("connectMcp over http", () => {
  test("falls back to the handshake and keeps the session", async () => {
    expect((await tools(remote(), { HUB_TOKEN: "secret-token" })).map((tool) => tool.name)).toEqual(["read"]);
  });

  test("stops at a refused token, without trying the handshake", async () => {
    seen.length = 0;

    await expect(connectMcp(remote(), { ...options, env: { HUB_TOKEN: "wrong" } })).rejects.toThrow("401");
    expect(seen.map((request) => request.method)).toEqual(["server/discover"]);
  });

  test("does not follow a redirect", async () => {
    await expect(connectMcp(remote("/moved"), { ...options, env: { HUB_TOKEN: "secret-token" } })).rejects.toThrow("307");
  });
});

describe("the lock", () => {
  const offered = [
    { name: "write", inputSchema: { type: "object" } },
    { name: "read", inputSchema: { type: "object", properties: { b: {}, a: {} } }, description: "Reads" },
  ];

  test("keeps only the declared tools, written the same way whatever order they came in", () => {
    const text = writeLock({ Hub: lockedTools("Hub", [{ name: "read" }], offered) });

    expect(text).not.toContain("write");
    expect(text.indexOf('"a"')).toBeLessThan(text.indexOf('"b"'));
    expect(writeLock({ Hub: lockedTools("Hub", [{ name: "read" }], [...offered].reverse()) })).toBe(text);
  });

  test("fails when the server lacks a declared tool", () => {
    expect(() => lockedTools("Hub", [{ name: "delete" }], offered)).toThrow("delete");
  });
});
