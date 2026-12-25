import { nodeId } from "@sam-lang/spec";
import type { NameAllocator } from "./names";
import type { Route } from "../model";

/** What is true at one point of a flow while lowering it. */
export interface LowerContext {
  flowNames: ReadonlySet<string>;
  /** Name of the flow, part of every node id. */
  flowName: string;
  /** Give nodes their ids, for `sam run --events`. */
  instrument: boolean;
  temps: NameAllocator;
  /** Signal of the enclosing parallel item. */
  cancel?: string;
  route: Route;
  /** Whether the nearest loop is a parallel one, for `continue` and `yield`. */
  inParallel?: boolean;
  /** List of the nearest loop used as a value. */
  list?: string;
  /** Round counter of the nearest bounded loop, for `stop`. */
  rounds?: string;
}

export function nodeFor(context: LowerContext, node: { span?: { start: { line: number; column: number } } }): string | undefined {
  if (!context.instrument || !node.span) return undefined;
  return nodeId(context.flowName, node.span.start);
}
