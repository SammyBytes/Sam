/**
 * A minimal MCP client. It speaks the stateless revision (2026-07-28) and falls back to the handshake of the earlier
 * ones, which many servers still require.
 */
import { VERSION } from "../version";
import { headerParams, headerValue, paramHeaders, type HeaderParam } from "./headers";
import { httpTransport } from "./http";
import { stdioTransport } from "./stdio";
import { isObject, McpError, type Json, type McpServerConfig, type McpToolInfo, type Message, type Transport } from "./types";

const STATELESS = "2026-07-28";
const HANDSHAKE = ["2025-11-25", "2025-06-18", "2025-03-26"];
const CLIENT = { name: "sam", version: VERSION };
const MAX_PAGES = 50;

export interface McpConnectOptions {
  /** Where a local server runs. */
  cwd: string;
  env?: Record<string, string | undefined>;
  /** How long to wait for one answer. */
  timeoutMs?: number;
  /** How long a server may take to say it is stateless before the handshake is tried. */
  probeMs?: number;
}

export interface McpConnection {
  listTools(): Promise<McpToolInfo[]>;
  /** The result as the server sent it. */
  callTool(name: string, args: Json): Promise<Json>;
  close(): Promise<void>;
}

export async function connectMcp(server: McpServerConfig, options: McpConnectOptions): Promise<McpConnection> {
  const env = options.env ?? process.env;
  const token = server.token === undefined ? undefined : required(env, server.token);
  const transport = open(server, options.cwd, env, token);
  const session = sessionOver(transport, options.timeoutMs ?? 30_000, token);

  try {
    await session.negotiate(options.probeMs ?? 10_000);
  } catch (error) {
    await transport.close();
    throw error;
  }
  // learned from the list, and needed to call a tool that asks for headers
  const params = new Map<string, HeaderParam[]>();
  return {
    listTools: async () => usable(await listTools(session.call), params),
    callTool: (name, args) => session.call("tools/call", { name, arguments: args }, paramHeaders(params.get(name) ?? [], args)),
    close: () => transport.close(),
  };
}

function open(server: McpServerConfig, cwd: string, env: Record<string, string | undefined>, token?: string): Transport {
  if (server.url !== undefined) return httpTransport(server.url, token);
  const given = Object.fromEntries(server.env.map((name) => [name, required(env, name)]));
  const command = [...(server.command ?? "").trim().split(/\s+/), ...server.args];
  return stdioTransport({ command, cwd, env: { PATH: env.PATH ?? "", ...given } });
}

function required(env: Record<string, string | undefined>, name: string): string {
  const value = env[name];
  if (!value) throw new McpError(`The variable '${name}' is not set.`);
  return value;
}

/** A tool whose header annotations are invalid is left out, as the protocol asks. */
function usable(tools: McpToolInfo[], params: Map<string, HeaderParam[]>): McpToolInfo[] {
  return tools.filter((tool) => {
    const found = headerParams(tool.inputSchema);
    if (found) params.set(tool.name, found);
    return found !== undefined;
  });
}

type Call = (method: string, params?: Json, extra?: Record<string, string>) => Promise<Json>;

function sessionOver(transport: Transport, timeoutMs: number, token?: string) {
  let version = STATELESS;
  let nextId = 0;

  const meta = () => ({
    "io.modelcontextprotocol/protocolVersion": STATELESS,
    "io.modelcontextprotocol/clientInfo": CLIENT,
    "io.modelcontextprotocol/clientCapabilities": {},
  });
  const headers = (method: string, params: Json = {}): Record<string, string> =>
    version !== STATELESS
      ? { "mcp-protocol-version": version }
      : { "mcp-protocol-version": STATELESS, "mcp-method": method, ...(method === "tools/call" ? { "mcp-name": headerValue(String(params.name)) } : {}) };

  const send = async (method: string, params: Json, own: Record<string, string>, wait = timeoutMs): Promise<Json> => {
    const message: Message = { jsonrpc: "2.0", id: ++nextId, method, params };
    const { result, error } = await transport.request(message, own, wait);
    if (error) throw new McpError(`The server refused '${method}': ${clean(error.message, token)}`);
    if (!isObject(result)) throw new McpError(`The server gave no result for '${method}'.`);
    return result;
  };

  const handshake = async () => {
    const params = { protocolVersion: HANDSHAKE[0], capabilities: {}, clientInfo: CLIENT };
    const result = await send("initialize", params, {});
    const agreed = String(result.protocolVersion);
    if (!HANDSHAKE.includes(agreed)) throw new McpError(`The server speaks a protocol version Sam does not: '${clean(agreed, token)}'.`);
    version = agreed;
    await transport.notify({ jsonrpc: "2.0", method: "notifications/initialized" }, headers("notifications/initialized"));
  };

  return {
    async negotiate(probeMs: number): Promise<void> {
      try {
        const found = await send("server/discover", { _meta: meta() }, headers("server/discover"), probeMs);
        if (Array.isArray(found.supportedVersions) && found.supportedVersions.includes(STATELESS)) return;
      } catch (error) {
        // a refused credential is not a sign of an older server
        if (error instanceof McpError && (error.status === 401 || error.status === 403)) throw error;
      }
      await handshake();
    },
    call: ((method, params = {}, extra = {}) =>
      send(
        method,
        version === STATELESS ? { ...params, _meta: meta() } : params,
        // repeating arguments in headers belongs to the stateless revision
        { ...headers(method, params), ...(version === STATELESS ? extra : {}) },
      )) satisfies Call,
  };
}

async function listTools(call: Call): Promise<McpToolInfo[]> {
  const tools: McpToolInfo[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await call("tools/list", cursor === undefined ? {} : { cursor });
    if (!Array.isArray(result.tools)) throw new McpError("The server's tool list is not a list.");
    tools.push(...result.tools.flatMap(toolInfo));
    if (typeof result.nextCursor !== "string") return tools;
    cursor = result.nextCursor;
  }
  throw new McpError(`The server's tool list does not end after ${MAX_PAGES} pages.`);
}

function toolInfo(tool: unknown): McpToolInfo[] {
  if (!isObject(tool) || typeof tool.name !== "string" || !isObject(tool.inputSchema)) return [];
  return [
    {
      name: tool.name,
      ...(typeof tool.description === "string" ? { description: tool.description } : {}),
      inputSchema: tool.inputSchema,
      ...(isObject(tool.outputSchema) ? { outputSchema: tool.outputSchema } : {}),
    },
  ];
}

/** A server's own words, made safe to print: short, on one line and without the token. */
function clean(text: unknown, token?: string): string {
  const line = String(text ?? "").replace(/\p{Cc}+/gu, " ");
  return (token ? line.replaceAll(token, "***") : line).slice(0, 200);
}
