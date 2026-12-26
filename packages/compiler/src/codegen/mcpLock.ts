/** What `sam mcp sync` wrote, and the checks a program's calls must pass against it. */
import { semanticError } from "@sam-lang/diagnostics";
import type { McpCallExpressionNode, ProgramNode } from "../parser/ast";

export interface McpLockFile {
  servers: Record<string, { tools: Record<string, { description?: string; inputSchema: Record<string, unknown>; outputSchema?: Record<string, unknown> }> }>;
}

/** Every call names a locked tool, with the arguments that tool takes. */
export function checkMcpCalls(program: ProgramNode, lock?: McpLockFile): void {
  for (const entry of grantedTools(program)) {
    const [server = "", tool = ""] = entry.split(".");
    if (!lock?.servers[server]?.tools[tool]) semanticError(`SemanticError: '${entry}' has no types yet. Run 'sam mcp sync' on this program and commit the lock file.`);
  }
  for (const call of mcpCalls(program.body)) {
    const where = `'${call.server}.${call.tool}'`;
    const schema = lock?.servers[call.server]?.tools[call.tool]?.inputSchema;
    if (!schema) semanticError(`SemanticError: ${where} has no types yet. Run 'sam mcp sync' on this program and commit the lock file.`);
    checkArguments(call, schema, where);
  }
}

function checkArguments(call: McpCallExpressionNode, schema: Record<string, unknown>, where: string): void {
  const known = new Set(Object.keys((schema.properties ?? {}) as object));
  const given = new Set(call.arguments.map((argument) => argument.name));
  if (schema.additionalProperties === false || known.size > 0) {
    for (const name of given) {
      if (!known.has(name)) semanticError(`SemanticError: ${where} takes no argument '${name}'. It takes: ${[...known].join(", ")}.`);
    }
  }
  const required = Array.isArray(schema.required) ? (schema.required as string[]) : [];
  for (const name of required) {
    if (!given.has(name)) semanticError(`SemanticError: ${where} needs the argument '${name}'.`);
  }
}

/** Every `server.tool` an agent is given. */
export function grantedTools(program: ProgramNode): string[] {
  return program.body.flatMap((node) => {
    if (node.type !== "AgentDeclaration") return [];
    const value = node.properties.find((property) => property.name === "capabilities")?.value;
    return value?.type === "CapabilityList" ? value.value.filter((name) => name.includes(".")) : [];
  });
}

/** The tool calls anywhere in the flows. */
function mcpCalls(value: unknown): McpCallExpressionNode[] {
  if (Array.isArray(value)) return value.flatMap(mcpCalls);
  if (typeof value !== "object" || value === null) return [];
  const own = (value as { type?: unknown }).type === "McpCallExpression" ? [value as McpCallExpressionNode] : [];
  return [...own, ...Object.values(value).flatMap(mcpCalls)];
}
