/** Calls `onNode` on every object of an AST value, parents first, in source order. */
export function visit(value: unknown, onNode: (node: Record<string, unknown>) => void): void {
  if (value === null || typeof value !== "object") return;
  if (!Array.isArray(value)) onNode(value as Record<string, unknown>);
  for (const [key, child] of Object.entries(value)) {
    if (key !== "span") visit(child, onNode);
  }
}
