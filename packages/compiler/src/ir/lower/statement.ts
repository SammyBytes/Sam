import type { StatementNode } from "../../parser/ast";
import type { Stmt } from "../model";
import { nodeFor, type LowerContext } from "./context";
import { lowerExpression } from "./expression";
import { lowerBounded, lowerCollect, lowerForStatement, lowerParallel } from "./loops";

export function lowerBody(statements: StatementNode[], context: LowerContext): Stmt[] {
  return statements.map((statement) => lowerStatement(statement, context));
}

function lowerStatement(statement: StatementNode, context: LowerContext): Stmt {
  const lower = (child: Parameters<typeof lowerExpression>[0]) => lowerExpression(child, context);

  switch (statement.type) {
    case "LetStatement":
      return lowerLet(statement, context);
    case "ExpressionStatement":
      if (statement.expression.type === "LoopExpression") return lowerBounded(undefined, statement.expression, context);
      return { op: "eval", value: lower(statement.expression) };
    case "ReturnStatement":
      return { op: "return", value: statement.value ? lower(statement.value) : undefined, route: context.route };
    case "StopStatement": {
      if (!context.rounds || context.route !== "loop") throw new Error("'stop' outside of a bounded loop is not supported.");
      const reason = lower(statement.reason);
      return { op: "stop", reason, value: statement.value ? lower(statement.value) : undefined, rounds: context.rounds };
    }
    case "YieldStatement":
      if (context.inParallel) return { op: "yieldItem", value: lower(statement.value) };
      if (context.list) return { op: "append", list: context.list, value: lower(statement.value) };
      throw new Error("'yield' outside of a for-expression is not supported.");
    case "IfStatement":
      return {
        op: "if",
        condition: lower(statement.condition),
        then: lowerBody(statement.thenBranch, context),
        else: lowerBody(statement.elseBranch ?? [], context),
        node: nodeFor(context, statement),
      };
    case "ForStatement":
      return statement.parallel === undefined ? lowerForStatement(statement, context) : lowerParallel(statement, undefined, context);
    case "BreakStatement":
      return { op: "break" };
    case "ContinueStatement":
      return context.inParallel ? { op: "nextItem" } : { op: "continue" };
  }
}

/** A `let` of a loop is that loop, keeping its result. */
function lowerLet(statement: Extract<StatementNode, { type: "LetStatement" }>, context: LowerContext): Stmt {
  const name = String(statement.name);
  const { value } = statement;

  if (value.type === "LoopExpression") return lowerBounded(name, value, context);
  if (value.type !== "ForStatement") return { op: "let", name, value: lowerExpression(value, context) };
  return value.parallel === undefined ? lowerCollect(name, value, context) : lowerParallel(value, name, context);
}
