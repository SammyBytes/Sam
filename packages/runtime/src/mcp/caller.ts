/** The tool calls of one run: one connection per server, each tool compared with the lock file before it is used. */
import type z from "zod";
import { isHostAllowed } from "../api";
import { protectSecrets } from "../engine/secrets";
import { err, ok, type Result } from "../result";
import { connectMcp, type McpConnection } from "./client";
import { sameTool } from "./lock";
import { isObject, McpError, type Json, type McpDefinition, type McpToolInfo } from "./types";

export type McpErrorCode = "MCP_HOST_NOT_ALLOWED" | "MCP_CONNECTION_ERROR" | "MCP_SERVER_CHANGED" | "MCP_TOOL_ERROR" | "MCP_RESPONSE_INVALID" | "APPROVAL_DENIED";

export interface McpCallError {
  code: McpErrorCode;
  serverName: string;
  toolName: string;
  message: string;
}

export interface McpCallOptions {
  approve?: boolean;
  schema?: z.ZodTypeAny;
  signal?: AbortSignal;
  node?: string;
}

export interface McpCallerOptions {
  cwd: string;
  allowedHosts?: readonly string[];
  /** `[approval] required`: ask before every tool marked `mut`. */
  requireApproval?: boolean;
  confirm: (question: string, args: unknown, signal?: AbortSignal) => Promise<boolean>;
}

/** Keeps the server's secrets away from agents and checks, before anything runs. */
export function defineMcp(definition: McpDefinition): McpDefinition {
  protectSecrets([definition.token, ...definition.env].map((name) => (name === undefined ? undefined : process.env[name])));
  return definition;
}

interface Open {
  connection: McpConnection;
  offered: Map<string, McpToolInfo>;
}

export function createMcpCaller({ cwd, allowedHosts, requireApproval, confirm }: McpCallerOptions) {
  const opened = new Map<string, Promise<Open>>();

  const open = (server: McpDefinition): Promise<Open> => {
    let known = opened.get(server.name);
    if (!known) {
      known = connect(server, cwd);
      opened.set(server.name, known);
      // a failed start is tried again by the next call
      known.catch(() => opened.delete(server.name));
    }
    return known;
  };

  return {
    async call(server: McpDefinition, tool: string, args: Json, options: McpCallOptions = {}): Promise<Result<unknown, McpCallError>> {
      const fail = (code: McpErrorCode, message: string) => err<McpCallError>({ code, serverName: server.name, toolName: tool, message: `mcp '${server.name}.${tool}' ${message}` });
      const declared = server.tools.find((item) => item.name === tool);
      if (!declared?.locked) return fail("MCP_SERVER_CHANGED", "is not in the lock file. Run 'sam mcp sync'.");
      if (server.url !== undefined && allowedHosts && !isHostAllowed(server.url, allowedHosts)) {
        return fail("MCP_HOST_NOT_ALLOWED", `may not reach '${new URL(server.url).host}': it is not in [mcp] allowed_hosts.`);
      }
      try {
        const { connection, offered } = await open(server);
        const now = offered.get(tool);
        if (!now || !sameTool(declared.locked, now)) return fail("MCP_SERVER_CHANGED", "is not what the lock file says. Run 'sam mcp sync' and review the change.");
        const asks = options.approve || (requireApproval && declared.mutates);
        if (asks && !(await confirm(`Tool '${server.name}.${tool}' wants to run`, args, options.signal))) {
          return fail("APPROVAL_DENIED", "was not approved; nothing was sent.");
        }
        if (options.signal?.aborted) return fail("MCP_CONNECTION_ERROR", "was cancelled; nothing was sent.");
        const read = readResult(await connection.callTool(tool, args), options.schema);
        return read.ok ? read : fail(read.error.code, read.error.message);
      } catch (error) {
        if (!(error instanceof McpError)) throw error;
        const doubt = declared.mutates ? " It may have been applied." : "";
        return fail("MCP_CONNECTION_ERROR", `failed: ${error.message}${doubt}`);
      }
    },

    async close(): Promise<void> {
      const all = [...opened.values()];
      opened.clear();
      for (const pending of all) await pending.then(({ connection }) => connection.close()).catch(() => {});
    },
  };
}

async function connect(server: McpDefinition, cwd: string): Promise<Open> {
  const connection = await connectMcp(server, { cwd });
  try {
    const offered = await connection.listTools();
    return { connection, offered: new Map(offered.map((tool) => [tool.name, tool])) };
  } catch (error) {
    await connection.close();
    throw error;
  }
}

type Read = Result<unknown, { code: McpErrorCode; message: string }>;

/** Structured content when the server sends it, its text otherwise; validated when the call names a schema. */
function readResult(result: Json, schema?: z.ZodTypeAny): Read {
  const blocks = Array.isArray(result.content) ? result.content : [];
  const text = blocks.flatMap((block) => (isObject(block) && block.type === "text" && typeof block.text === "string" ? [block.text] : [])).join("\n");
  if (result.isError === true) return err({ code: "MCP_TOOL_ERROR", message: `answered with an error: ${text.replace(/\p{Cc}+/gu, " ").slice(0, 500)}` });
  const value = result.structuredContent ?? text;
  if (!schema) return ok(value);

  const parsed = schema.safeParse(typeof value === "string" ? parseJson(value) : value);
  return parsed.success ? ok(parsed.data) : err({ code: "MCP_RESPONSE_INVALID", message: "answered with something that does not match the schema." });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
