import { mcpVariableName } from "./generators/generateMcp";
import { grantedTools } from "./mcpLock";
import type { ProgramNode } from "../parser/ast";
import { emitDeclarations, type Parts } from "./declarations";
import { generateImports } from "./imports";
import type { CodegenOptions } from "./options";
import { generateRuntimeCall } from "./runtimeCall";

export type { CodegenOptions } from "./options";

export const generateCode = (program: ProgramNode, options?: CodegenOptions): string => {
  const parts = emitDeclarations(program, options);
  const usesSensitive = program.body.some(
    (node) => node.type === "SchemaDeclaration" && node.fields.some((field) => field.sensitive),
  );
  const marks = ["sam$unique", "sam$distinct"].filter((name) => parts.schemas.some((code) => code.includes(`${name}(`)));
  const needsRuntime = usesSensitive || marks.length > 0 || Object.entries(parts).some(([group, code]) => group !== "schemas" && code.length > 0);
  if (!needsRuntime && parts.schemas.length === 0) return "";

  const symbols = needsRuntime ? [...runtimeSymbols(parts, usesSensitive), ...marks] : [];
  return [
    generateImports(parts.schemas.length > 0, symbols, options).join("\n"),
    parts.schemas.join("\n\n"),
    parts.checks.join("\n"),
    parts.apis.join("\n"),
    parts.servers.join("\n"),
    parts.stores.join("\n"),
    constantList("providers", parts.providers),
    constantList("capabilities", parts.capabilities),
    needsRuntime ? generateRuntimeCall(parts, options, grantedServers(program)) : "",
    parts.flows.join("\n\n"),
  ]
    .filter((section) => section !== "")
    .join("\n\n");
};

/** The variables of the servers whose tools some agent is given. */
function grantedServers(program: ProgramNode): string[] {
  return [...new Set(grantedTools(program).map((entry) => mcpVariableName(entry.split(".")[0] ?? "")))];
}

function runtimeSymbols({ checks, apis, servers, stores }: Parts, usesSensitive: boolean): string[] {
  return [
    "createRuntime",
    "chunk",
    ...(checks.length > 0 ? ["runCheck"] : []),
    ...(apis.length > 0 ? ["defineApi"] : []),
    ...(servers.length > 0 ? ["defineMcp"] : []),
    ...(stores.length > 0 ? ["defineStore"] : []),
    ...(usesSensitive ? ["sensitive"] : []),
  ];
}

function constantList(name: string, entries: readonly string[]): string {
  return entries.length === 0 ? "" : `const ${name} = [\n  ${entries.join(",\n  ")}\n];`;
}
export { checkMcpCalls, usesMcpTools, type McpLockFile } from "./mcpLock";
