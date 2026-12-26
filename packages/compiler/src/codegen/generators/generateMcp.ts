import type { McpNode } from "../../parser/ast";
import type { McpLockFile } from "../mcpLock";

/** Variable that holds an `mcp` declaration. `$` keeps it apart from any name a program can write. */
export function mcpVariableName(name: string): string {
  return `mcp$${name}`;
}

/** The server as declared, with what the lock file says each tool looked like. The token stays a variable name. */
export function generateMcp(node: McpNode, lock?: McpLockFile): string {
  const { name, command, args, url, token, env } = node;
  const locked = lock?.servers[name]?.tools ?? {};
  const tools = node.tools.map((tool) => ({ name: tool.name, mutates: tool.mutates, ...(locked[tool.name] ? { locked: locked[tool.name] } : {}) }));
  return `const ${mcpVariableName(name)} = defineMcp(${JSON.stringify({ name, command, args, url, token, env, tools })});`;
}
