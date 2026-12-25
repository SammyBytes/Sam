/**
 * The loop forms. Helper names are taken in source order, outer before inner,
 * so the same program always gets the same names.
 */
import type { ForStatementNode, LoopExpressionNode } from "../../parser/ast";
import type { BoundedLoop, CollectLoop, ParallelLoop, Stmt } from "../model";
import { nodeFor, type LowerContext } from "./context";
import { lowerExpression } from "./expression";
import { lowerBody } from "./statement";

export function lowerForStatement(loop: ForStatementNode, context: LowerContext): Stmt {
  return {
    op: "forEach",
    item: loop.iterator,
    iterable: lowerExpression(loop.iterable, context),
    body: lowerBody(loop.body, { ...context, inParallel: false }),
    node: nodeFor(context, loop),
  };
}

export function lowerParallel(loop: ForStatementNode, bind: string | undefined, context: LowerContext): ParallelLoop {
  const iterable = lowerExpression(loop.iterable, context);
  const result = context.temps.take(bind === undefined ? "_res" : `_res_${bind}`);
  const limit = lowerExpression(loop.parallel!, context);
  const node = nodeFor(context, loop);
  const itemCancel = context.temps.take("signal");
  const body = lowerBody(loop.body, { ...context, cancel: itemCancel, route: "worker", inParallel: true, list: undefined });

  return { op: "parallel", item: loop.iterator, iterable, result, limit, ordered: loop.ordered ?? true, node, cancel: context.cancel, itemCancel, body, exit: context.route, bind };
}

export function lowerCollect(bind: string, loop: ForStatementNode, context: LowerContext): CollectLoop {
  const iterable = lowerExpression(loop.iterable, context);
  const outcome = context.temps.take(`_loop_${bind}`);
  const list = context.temps.take("_acc");
  const body = lowerBody(loop.body, { ...context, route: "loop", inParallel: false, list });

  return { op: "collect", item: loop.iterator, iterable, outcome, list, bind, body, node: nodeFor(context, loop), exit: context.route };
}

export function lowerBounded(bind: string | undefined, loop: LoopExpressionNode, context: LowerContext): BoundedLoop {
  const maxRounds = lowerExpression(loop.maxRounds, context);
  const label = bind ?? "result";
  const outcome = context.temps.take(`_loop_${label}`);
  const rounds = context.temps.take(`_rounds_${label}`);
  const index = context.temps.take(`_i_${label}`);
  const max = context.temps.take(`_max_${label}`);
  const body = lowerBody(loop.body, { ...context, route: "loop", inParallel: false, list: undefined, rounds });

  return { op: "bounded", maxRounds, outcome, rounds, index, max, body, node: nodeFor(context, loop), exit: context.route, bind };
}
