import { nodeId } from "@sam-lang/spec";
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
  /** Name of the flow being generated, part of every node id. */
  flowName: string;
  /** Emit node ids and `sam.mark` calls for `sam run --events`. */
  instrument: boolean;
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

/** Node id for an instrumented node, or `undefined` when not instrumenting. */
export function nodeIdFor(
  context: GenerateContext,
  node: { span?: { start: { line: number; column: number } } },
): string | undefined {
  if (!context.instrument || !node.span) return undefined;
  return nodeId(context.flowName, node.span.start);
}

/**
 * Emits the trailing options argument of a runtime call.
 *
 * @returns `, { signal, node }` with only the parts that apply, or `""`.
 */
export function callOptions(
  context: GenerateContext,
  node: { span?: { start: { line: number; column: number } } },
): string {
  const parts: string[] = [];
  if (context.signalName) parts.push(`signal: ${context.signalName}`);
  const id = nodeIdFor(context, node);
  if (id) parts.push(`node: ${JSON.stringify(id)}`);
  return parts.length === 0 ? "" : `, { ${parts.join(", ")} }`;
}

/** One `sam.mark(...)` line, or `[]` when the node is not instrumented. */
export function markLines(
  context: GenerateContext,
  node: { span?: { start: { line: number; column: number } } },
  phase: "enter" | "exit" | "iteration" | "then" | "else",
  indent: string,
): string[] {
  const id = nodeIdFor(context, node);
  return id ? [`${indent}sam.mark(${JSON.stringify(id)}, "${phase}");`] : [];
}
