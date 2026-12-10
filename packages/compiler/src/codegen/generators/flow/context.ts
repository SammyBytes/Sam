import type { TypeAnnotation } from "../../../parser/ast";

/** Maps `.sb` comparison operators to strict TypeScript operators. */
export const MAPPING_BINARY_OPERATOR: Record<string, string> = {
  "==": "===",
  "!=": "!==",
  "<": "<",
  ">": ">",
};

/** Whether the nearest loop runs sequentially or through the parallel pool. */
export type LoopKind = "sequential" | "parallel";

/**
 * How a `return` statement must leave the generated code:
 * - `flow`: return from the flow function.
 * - `worker`: return a `WorkerOutcome` consumed by `sam.mapParallel`.
 * - `forExpression`: return the `__samReturn` envelope consumed by the
 *   enclosing for-expression IIFE, which in turn applies its own mode.
 * - `loopExpression`: return the `__samReturn` envelope consumed by the
 *   enclosing bounded-loop IIFE, which in turn applies its own mode.
 */
export type ReturnMode = "flow" | "worker" | "forExpression" | "loopExpression";

/** Allocates deterministic helper names. */
export interface NameAllocator {
  take(preferred: string): string;
}

/** State shared while generating one flow. */
export interface GenerateContext {
  flowNames: Set<string>;
  temps: NameAllocator;
  /** Name of the `AbortSignal` of the current parallel worker, if any. */
  signalName?: string;
  returnMode: ReturnMode;
  /** Nearest enclosing loop, used to route `continue` and `yield`. */
  loopKind?: LoopKind;
  /** Accumulator of the nearest enclosing for-expression, used by `yield`. */
  accumulatorName?: string;
  /** Rounds variable of the nearest enclosing bounded `loop`, used by `stop`. */
  boundedLoopRoundsName?: string;
}

/** Emits the TypeScript type for a `.sb` type annotation. */
export function emitTsType(type: TypeAnnotation): string {
  if (type.kind === "ArrayType") {
    return `${emitTsType(type.elementType)}[]`;
  }

  if (type.kind === "EnumType") {
    return type.values.map((value) => JSON.stringify(value)).join(" | ");
  }

  return type.name;
}

/** Escapes text so it can be embedded in a template literal. */
export function escapeTemplateChunk(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/`/g, "\\`")
    .replace(/\$\{/g, "\\${");
}
