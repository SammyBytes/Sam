import type { UseExpressionNode } from "../parser/ast";

/**
 * Collects every `use Agent<Schema>(...)` node in a program.
 *
 * @remarks
 * Uses can appear inside `let`, `if`, `for` and `loop` bodies, so a generic
 * walk is safer than enumerating statement shapes. `span` fields are skipped
 * because they only hold positions.
 *
 * @param value - AST node, statement or expression to walk.
 * @returns Use expressions in source order.
 */
export function collectAgentUses(value: unknown): UseExpressionNode[] {
  const uses: UseExpressionNode[] = [];
  walk(value, uses);
  return uses;
}

function walk(value: unknown, uses: UseExpressionNode[]): void {
  if (Array.isArray(value)) {
    for (const item of value) walk(item, uses);
    return;
  }

  if (value === null || typeof value !== "object") return;

  const node = value as Record<string, unknown>;
  if (node.type === "UseExpression") {
    uses.push(node as unknown as UseExpressionNode);
  }

  for (const [key, child] of Object.entries(node)) {
    if (key === "span") continue;
    walk(child, uses);
  }
}
