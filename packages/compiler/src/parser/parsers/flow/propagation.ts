/** `?`: end the flow with a failed result, otherwise go on with its value. */

import { syntaxError } from "@sam-lang/diagnostics";
import type { ExpressionNode, StatementNode } from "../../ast";
import type { Token } from "../../../lexer/tokens";
import type { IParserContext } from "../../types";

/** The expressions whose value is a result with `ok`. */
const RESULTS: ReadonlySet<ExpressionNode["type"]> = new Set([
  "UseExpression",
  "ApiCallExpression",
  "McpCallExpression",
  "CheckExpression",
  "PublishExpression",
  "StoreCallExpression",
]);

export function parsePropagation(context: IParserContext, expression: ExpressionNode): { propagate?: true } {
  if (context.peek().type !== "QUESTION") return {};
  const mark = context.peek();
  if (!RESULTS.has(expression.type)) {
    syntaxError(`SyntaxError: '?' only follows 'use', 'call', 'check', 'publish' or a store operation, at line ${mark.line}, column ${mark.column}.`);
  }
  context.advance();
  return { propagate: true };
}

/** A parallel item cannot end the flow for the others, so `?` is not allowed there. */
export function refusePropagation(body: StatementNode[], loop: Token): void {
  if (!body.some(propagates)) return;
  syntaxError(`SyntaxError: '?' cannot be used inside the parallel 'for' at line ${loop.line}. Check 'ok' there instead.`);
}

function propagates(statement: StatementNode): boolean {
  if ((statement.type === "LetStatement" || statement.type === "ExpressionStatement") && statement.propagate) return true;
  return bodiesOf(statement).some((body) => body.some(propagates));
}

/** The statements nested in one statement. */
function bodiesOf(statement: StatementNode): StatementNode[][] {
  if (statement.type === "IfStatement") return [statement.thenBranch, statement.elseBranch ?? []];
  if (statement.type === "ForStatement") return [statement.body];
  if (statement.type === "LetStatement") return bodyOf(statement.value);
  if (statement.type === "ExpressionStatement") return bodyOf(statement.expression);
  return [];
}

function bodyOf(expression: ExpressionNode): StatementNode[][] {
  return expression.type === "ForStatement" || expression.type === "LoopExpression" ? [expression.body] : [];
}
