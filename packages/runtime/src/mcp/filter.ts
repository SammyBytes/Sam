/**
 * The only MCP server an agent ever sees: Sam's own, on this machine, for one call of one agent. It publishes the
 * tools the agent was granted, as reviewed in the lock file, and nothing else. The real server's address and token
 * never reach the agent.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { VERSION } from "../version";
import { isObject, type Json, type McpDefinition } from "./types";

const PROTOCOL = "2025-06-18";
const MAX_CALLS = 50;
const MAX_BODY_BYTES = 1024 * 1024;

export interface ToolAnswer {
  text: string;
  failed: boolean;
}

export interface FilterOptions {
  /** `server.tool` entries of the agent's `capabilities`. */
  granted: readonly string[];
  servers: readonly McpDefinition[];
  /** Makes the real call. */
  call: (server: McpDefinition, tool: string, args: Json) => Promise<ToolAnswer>;
}

export interface Filter {
  /** A Claude Code `--mcp-config` file, readable by this user only. */
  configPath: string;
  /** The names Claude Code gives the granted tools. */
  toolNames: string[];
  close(): void;
}

export function startFilter({ granted, servers, call }: FilterOptions): Filter {
  const grants = grantsByServer(granted, servers);
  const key = randomBytes(32).toString("hex");
  let calls = 0;

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    maxRequestBodySize: MAX_BODY_BYTES,
    idleTimeout: 120,
    async fetch(request) {
      if (!authorised(request, key)) return new Response(null, { status: 401 });
      const found = grants.get(new URL(request.url).pathname.slice(1));
      if (!found) return new Response(null, { status: 404 });
      if (request.method !== "POST") return new Response(null, { status: 405 });
      const message = await request.json().catch(() => undefined);
      if (!isObject(message) || typeof message.method !== "string") return new Response(null, { status: 400 });
      if (message.id === undefined) return new Response(null, { status: 202 });
      return Response.json({ jsonrpc: "2.0", id: message.id, ...(await answer(found, message.method, message.params)) });
    },
  });

  async function answer({ definition, tools }: Grant, method: string, params: unknown): Promise<object> {
    if (method === "initialize") return { result: { protocolVersion: PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: "sam", version: VERSION } } };
    if (method === "ping") return { result: {} };
    if (method === "tools/list") return { result: { tools: tools.map(published) } };
    if (method !== "tools/call") return { error: { code: -32601, message: "Method not found" } };

    const asked = isObject(params) ? params : {};
    if (!tools.some((tool) => tool.name === asked.name)) return { error: { code: -32602, message: "Unknown tool" } };
    if (++calls > MAX_CALLS) return toolResult({ text: `This agent reached its limit of ${MAX_CALLS} tool calls.`, failed: true });
    const answered = await call(definition, String(asked.name), isObject(asked.arguments) ? asked.arguments : {});
    return toolResult(answered);
  }

  const folder = mkdtempSync(path.join(os.tmpdir(), "sam-mcp-"));
  const configPath = path.join(folder, "mcp.json");
  writeFileSync(configPath, config(grants.keys(), `http://127.0.0.1:${server.port}`, key), { mode: 0o600 });

  return {
    configPath,
    toolNames: [...grants].flatMap(([name, { tools }]) => tools.map((tool) => `mcp__${name}__${tool.name}`)),
    close() {
      void server.stop(true);
      rmSync(folder, { recursive: true, force: true });
    },
  };
}

interface Grant {
  definition: McpDefinition;
  tools: { name: string; locked: NonNullable<McpDefinition["tools"][number]["locked"]> }[];
}

/** Refuses what the compiler also refuses, so a hand-written program gets no further. */
function grantsByServer(granted: readonly string[], servers: readonly McpDefinition[]): Map<string, Grant> {
  const grants = new Map<string, Grant>();
  for (const entry of granted) {
    const [serverName = "", toolName] = entry.split(".");
    const definition = servers.find((server) => server.name === serverName);
    const tool = definition?.tools.find((item) => item.name === toolName);
    if (!definition || !tool?.locked || tool.mutates) throw new Error(`An agent cannot be given '${entry}'.`);
    const grant = grants.get(serverName) ?? { definition, tools: [] };
    grant.tools.push({ name: tool.name, locked: tool.locked });
    grants.set(serverName, grant);
  }
  return grants;
}

/** A granted tool is never `mut`, which is what lets an agent in plan mode use it. */
const published = ({ name, locked }: Grant["tools"][number]) => ({
  name,
  description: locked.description,
  inputSchema: locked.inputSchema,
  annotations: { readOnlyHint: true },
});

const toolResult = ({ text, failed }: ToolAnswer) => ({ result: { content: [{ type: "text", text }], isError: failed } });

function authorised(request: Request, key: string): boolean {
  const given = new TextEncoder().encode(request.headers.get("authorization") ?? "");
  const expected = new TextEncoder().encode(`Bearer ${key}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function config(names: Iterable<string>, url: string, key: string): string {
  const entries = [...names].map((name) => [name, { type: "http", url: `${url}/${name}`, headers: { Authorization: `Bearer ${key}` } }]);
  return JSON.stringify({ mcpServers: Object.fromEntries(entries) });
}
