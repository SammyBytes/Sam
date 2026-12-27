// Builders shared by the MCP tests; it holds no tests of its own.
import { insert } from "../core/compose";
import { patch } from "../core/graph";
import { emptyFlow } from "../core/presets";
import type { Flow, McpServer, Step } from "../core/types";

export const hub = (change: Partial<McpServer> = {}): McpServer => ({ name: "Hub", url: "https://hub.example.com/mcp", token: true, tools: ["read", "write"], ...change });

export const local = (change: Partial<McpServer> = {}): McpServer => ({ name: "Files", command: "npx", args: ["-y", "files-server"], tools: ["list"], ...change });

export const withServers = (flow: Flow, ...servers: McpServer[]): Flow => ({ ...flow, servers });

/** Adds a Claude agent after `from`, with a task already written. */
export function addAgent(flow: Flow, change: Partial<Step> = {}, from = "start"): { flow: Flow; id: string } {
  const made = insert(flow, "ai-claude", { x: 200, y: 0 }, { id: from, out: "next" });
  return { flow: patch(made.flow, made.id, { prompt: "Do it", ...change }), id: made.id };
}

export const agent = (change: Partial<Step> = {}, ...servers: McpServer[]) => addAgent(withServers(emptyFlow(), ...(servers.length ? servers : [hub()])), change);

export const standIn = (provider: "claude" | "openai", model: string): Partial<Step> => ({ tokenLimit: 1000, standIn: { provider, model, limit: 1000 } });

/** The body of each `agent` block of a file. */
export const agentBlocks = (sb: string) => [...sb.matchAll(/^agent (\w+) \{\n([\s\S]*?)^\}/gm)].map((m) => ({ name: m[1]!, body: m[2]! }));

export const capabilityLines = (body: string) => body.split("\n").filter((l) => l.includes("capabilities:")).map((l) => l.trim());
