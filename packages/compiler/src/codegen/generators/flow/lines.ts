/** Small helpers for writing indented TypeScript. */
export const pad = (level: number): string => "  ".repeat(level);

/** One `sam.mark(...)` line, or none when the node is not traced. */
export function mark(node: string | undefined, phase: "enter" | "exit" | "iteration" | "then" | "else", indent: string): string[] {
  return node ? [`${indent}sam.mark(${JSON.stringify(node)}, "${phase}");`] : [];
}
