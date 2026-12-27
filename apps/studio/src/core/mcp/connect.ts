// Connecting a server: ask what it offers, then lock it so that a run refuses anything that changed since.
import { disk } from "../../state/disk";
import type { Flow, McpServer } from "../types";
import { serverProblem, tokenKey } from "./problems";
import { onlyReads } from "./verbs";
import { mcpBlocks } from "./write";

export type Offered = { server: McpServer; about: Record<string, string>; skipped: number };

const keysOf = (servers: McpServer[]) => servers.filter((s) => s.token).map(tokenKey);
const file = (flow: Flow, servers: McpServer[]) => mcpBlocks({ ...flow, servers }).join("\n");

/** Throws what the person has to read: a problem with the server, or what it answered. */
export async function connect(flow: Flow, folder: string, name: string, draft: Omit<McpServer, "tools">): Promise<Offered> {
  const project = disk()!;
  const asked: McpServer = { ...draft, tools: ["any"] };
  const others = (flow.servers ?? []).filter((s) => s.name !== draft.name);
  const problem = serverProblem({ ...flow, servers: [...others, asked] }, asked);
  if (problem) throw new Error(problem);
  const found = JSON.parse(await project.mcp(folder, name, "tools", file(flow, [asked]), keysOf([asked]))) as Record<string, { name: string; description?: string }[]>;
  const listed = found[draft.name] ?? [];
  // Sam can only write names made of letters, numbers and _
  const tools = listed.filter((t) => /^[A-Za-z_]\w*$/.test(t.name));
  const server: McpServer = { ...draft, tools: tools.map((t) => t.name), mut: tools.filter((t) => !onlyReads(t.name)).map((t) => t.name) };
  const all = [...others, server];
  await project.mcp(folder, name, "sync", file(flow, all), keysOf(all));
  return { server, about: Object.fromEntries(tools.map((t) => [t.name, t.description ?? ""])), skipped: listed.length - tools.length };
}
