/**
 * The lock file: what each declared tool looked like when a person last reviewed it. It is committed with the program,
 * so it holds no secret and is written the same way every time.
 */
import { isObject, McpError, type McpToolInfo } from "./types";

export const LOCK_VERSION = 1;

export interface McpLock {
  lockVersion: number;
  servers: Record<string, { tools: Record<string, Omit<McpToolInfo, "name">> }>;
}

/** Keeps only the tools the program names, and fails when the server lacks one. */
export function lockedTools(server: string, declared: readonly { name: string }[], offered: readonly McpToolInfo[]): McpLock["servers"][string] {
  const byName = new Map(offered.map((tool) => [tool.name, tool]));
  const tools = declared.map(({ name }) => {
    const found = byName.get(name);
    if (!found) throw new McpError(`mcp '${server}' does not offer the tool '${name}'.`);
    const { name: _, ...rest } = found;
    return [name, rest] as const;
  });
  return { tools: Object.fromEntries(tools) };
}

/** Whether a tool is still what was reviewed. Its description counts: the author and a model read it. */
export function sameTool(locked: Omit<McpToolInfo, "name">, offered: McpToolInfo): boolean {
  const { name: _, ...now } = offered;
  return JSON.stringify(sorted(locked)) === JSON.stringify(sorted(now));
}

export function writeLock(servers: McpLock["servers"]): string {
  return `${JSON.stringify(sorted({ lockVersion: LOCK_VERSION, servers }), null, 2)}\n`;
}

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (!isObject(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]));
}
