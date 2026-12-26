/** What the client needs from an `mcp` declaration, and what a server answers. */

export interface McpServerConfig {
  name: string;
  command?: string;
  args: string[];
  url?: string;
  /** Name of the variable holding the bearer token. */
  token?: string;
  /** Names of the variables a local server gets, besides `PATH`. */
  env: string[];
  tools: readonly { name: string }[];
}

/** A server as the generated program declares it. */
export interface McpDefinition extends McpServerConfig {
  tools: readonly { name: string; mutates: boolean; locked?: Omit<McpToolInfo, "name"> }[];
}

/** A tool as the server describes it. All of it is data from another system. */
export interface McpToolInfo {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
}

export class McpError extends Error {
  constructor(
    message: string,
    /** HTTP status, when the server answered with one. */
    readonly status?: number,
  ) {
    super(message);
    this.name = "McpError";
  }
}

export type Json = Record<string, unknown>;

export interface Message {
  jsonrpc: "2.0";
  id?: number | string;
  method?: string;
  params?: Json;
  result?: unknown;
  error?: { code?: number; message?: string };
}

/** How messages reach one server. `headers` only mean something over HTTP. */
export interface Transport {
  request(message: Message, headers: Record<string, string>, timeoutMs: number): Promise<Message>;
  notify(message: Message, headers: Record<string, string>): Promise<void>;
  close(): Promise<void>;
}

export const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
