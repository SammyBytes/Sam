import type { Diagnostic } from "@sam-lang/diagnostics";
import type { ApiCallExpressionNode, ApiNode, ProgramNode } from "../parser/ast";

/**
 * Warns when a path placeholder comes from agent output, so the model picks
 * which record is read or changed.
 *
 * @remarks
 * It follows `let` and `for` inside one flow. A value handed to another flow is
 * not followed.
 */
export function analyzeModelTargets(program: ProgramNode): Diagnostic[] {
  const apis = new Map<string, ApiNode>();
  for (const node of program.body) {
    if (node.type === "ApiDeclaration") apis.set(node.name, node);
  }
  return program.body.flatMap((node) => (node.type === "FlowDeclaration" ? inFlow(node.body, apis) : []));
}

function inFlow(body: unknown, apis: Map<string, ApiNode>): Diagnostic[] {
  const fromModel = new Set<string>();
  const found: Diagnostic[] = [];

  // source order, so a name is known before the calls that follow it
  visit(body, (node) => {
    if (node.type === "LetStatement" && comesFromModel(node.value, fromModel)) {
      for (const name of [node.name].flat()) fromModel.add(name as string);
    }
    if (node.type === "ForStatement" && comesFromModel(node.iterable, fromModel)) {
      fromModel.add(node.iterator as string);
    }
    if (node.type !== "ApiCallExpression") return;

    const call = node as unknown as ApiCallExpressionNode;
    const api = apis.get(call.apiName);
    api?.params.forEach((param, index) => {
      if (!api.path.includes(`{${param.name}}`) || !comesFromModel(call.arguments[index], fromModel)) return;
      found.push({
        code: "lint/model-chosen-target",
        severity: "warning",
        message: `Api '${api.name}' takes '{${param.name}}' from agent output, so the model picks which record is used.`,
        span: call.apiSpan,
        help: "Pass an identifier the program already has, such as a flow parameter.",
      });
    });
  });
  return found;
}

function comesFromModel(expression: unknown, names: Set<string>): boolean {
  let found = false;
  visit(expression, (node) => {
    if (node.type === "UseExpression") found = true;
    if (node.type === "Identifier" && names.has(node.name as string)) found = true;
  });
  return found;
}

function visit(value: unknown, onNode: (node: Record<string, unknown>) => void): void {
  if (value === null || typeof value !== "object") return;
  if (!Array.isArray(value)) onNode(value as Record<string, unknown>);
  for (const [key, child] of Object.entries(value)) {
    if (key !== "span") visit(child, onNode);
  }
}
