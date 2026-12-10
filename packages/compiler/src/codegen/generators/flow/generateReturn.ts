import type { GenerateContext } from "./context";

/** Builds the `return` that leaves a generated helper with a flow value. */
export function generateEarlyReturn(
  resultVar: string,
  context: GenerateContext,
): string {
  if (context.returnMode === "worker") {
    return `return { kind: "return", value: ${resultVar}.value };`;
  }
  if (context.returnMode === "forExpression") {
    return `return { __samReturn: true as const, value: ${resultVar}.value };`;
  }
  if (context.returnMode === "loopExpression") {
    return `return { __samReturn: true as const, value: ${resultVar}.value };`;
  }
  return `return ${resultVar}.value;`;
}
