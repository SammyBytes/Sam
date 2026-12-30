import type { TypeAnnotation } from "../ast";
import type { ExpressionNode } from "../ast";

export interface LoopContext {
  /** Distinguishes collection loops from bounded `loop` expressions. */
  kind?: "for" | "bounded";
  isExpression: boolean; // true if the loop is a `for` expression, false if it's a `for` statement
  hasYield: boolean; // true if a `yield` statement has been encountered within this loop
  parallel?: ExpressionNode; // Indicates if the for loop is parallel (true) or sequential (false)
  ordered?: boolean; // Indicates if the parallel execution should maintain order (true) or not (false)
  yieldCount?: number; // Count of `yield` statements encountered within this loop
}

export interface ValidationContext {
  flowName: string;
  declaredSymbols: Map<string, string>;
  /** Parameter count of every declared `api`. */
  apiArity: ReadonlyMap<string, number>;
  /** The tools each `mcp` server lists. */
  /** Record fields of each declared `store`. */
  storeFields: ReadonlyMap<string, ReadonlyMap<string, TypeAnnotation>>;
  /** The `optional` fields of each declared `store`, which `append` may leave out. */
  storeOptional: ReadonlyMap<string, ReadonlySet<string>>;
  /** The `sensitive` fields of each declared `store`, which `reads` may name. */
  storePrivate: ReadonlyMap<string, ReadonlySet<string>>;
  mcpTools: ReadonlyMap<string, ReadonlySet<string>>;
  /** Why each `vcs` cannot be published by the flow; an empty text when it can. */
  publishable: ReadonlyMap<string, string>;
  loopStack: LoopContext[]; // Stack to track nested loops and their contexts (support for deeply nested loops)
}
