import type { UseExpressionNode } from "../parser/ast";

/**
 * Calls `onNode` on every object of an AST value, parents first, in source
 * order. A generic walk, so a new statement shape cannot be skipped by mistake.
 */
export function visit(value: unknown, onNode: (node: Record<string, unknown>) => void): void {
  if (value === null || typeof value !== "object") return;
  if (!Array.isArray(value)) onNode(value as Record<string, unknown>);
  for (const [key, child] of Object.entries(value)) {
    // spans only hold positions
    if (key !== "span") visit(child, onNode);
  }
}

/** Every `use Agent<Schema>(...)` in a program, in source order. */
export function collectAgentUses(program: unknown): UseExpressionNode[] {
  const uses: UseExpressionNode[] = [];
  visit(program, (node) => {
    if (node.type === "UseExpression") uses.push(node as unknown as UseExpressionNode);
  });
  return uses;
}
