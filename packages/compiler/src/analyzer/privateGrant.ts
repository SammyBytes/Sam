import type { Diagnostic } from "@sam-lang/diagnostics";
import type { ProgramNode, UseExpressionNode } from "../parser/ast";
import { visit } from "./visit";

/** Says, at each `reads`, that the values leave for the model of that step. */
export function analyzePrivateGrants(program: ProgramNode): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  for (const node of program.body) {
    if (node.type !== "FlowDeclaration") continue;
    visit(node.body, (found) => {
      if (found.type !== "UseExpression") return;
      const use = found as unknown as UseExpressionNode;
      if (!use.reads) return;
      const fields = use.reads.map(({ store, field }) => `${store}.${field}`).join(", ");
      diagnostics.push({
        code: "lint/private-grant",
        severity: "warning",
        message: `Agent '${use.agentName}' receives the real values of ${fields}: they go to its model provider.`,
        ...(use.span ? { span: use.span } : {}),
      });
    });
  }
  return diagnostics;
}
