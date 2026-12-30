import { sortDiagnostics, type Diagnostic } from "@sam-lang/diagnostics";
import type { ProgramNode } from "../parser/ast";
import { analyzeAgent } from "./agent";
import { analyzeApi } from "./api";
import { analyzePrivateGrants } from "./privateGrant";
import { analyzeStoreKeyReach } from "./storeKey";
import { analyzeMcp } from "./mcp";
import { analyzeModelTargets } from "./modelTarget";
import { analyzeRuleOfTwo } from "./ruleOfTwo";
import { analyzeProvider } from "./provider";
import { analyzeSchemaEnforcement } from "./schema";

export { isCertainlyReadOnly } from "./agentReach";
export * from "./codes";
export * from "./suppressions";
export { ABSURD_TIMEOUT_MS } from "./limits";

/**
 * Runs the offline lint rules over a parsed program.
 *
 * @remarks
 * The analyzer never calls a model or the network. It returns diagnostics
 * ordered by position, so the CLI can print them deterministically. Warnings
 * become errors only in the host (`sam check --strict`), not here.
 *
 * @param program - Parsed `.sb` program.
 * @returns Every diagnostic produced by the lint rules.
 */
export function analyze(program: ProgramNode): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const node of program.body) {
    if (node.type === "ProviderDeclaration") {
      diagnostics.push(...analyzeProvider(node));
    } else if (node.type === "ApiDeclaration") {
      diagnostics.push(...analyzeApi(node));
    } else if (node.type === "McpDeclaration") {
      diagnostics.push(...analyzeMcp(node));
    } else if (node.type === "AgentDeclaration") {
      diagnostics.push(...analyzeAgent(node));
    }
  }

  diagnostics.push(...analyzeSchemaEnforcement(program));
  diagnostics.push(...analyzeModelTargets(program));
  diagnostics.push(...analyzeRuleOfTwo(program));
  diagnostics.push(...analyzePrivateGrants(program));
  diagnostics.push(...analyzeStoreKeyReach(program));

  return sortDiagnostics(diagnostics);
}
