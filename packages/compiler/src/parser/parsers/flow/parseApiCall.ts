import type { ApiCallExpressionNode, ExpressionNode } from "../../ast";
import { spanFrom } from "../../span";
import type { IParserContext } from "../../types";
import type { Token } from "../../../lexer/tokens";

/**
 * `call Name(args)`. `call` is contextual: it only means this when a name
 * follows on the same line, so programs that use it as an identifier still parse.
 */
export function isApiCall(context: IParserContext, word: Token): boolean {
  const next = context.peek();
  return word.value === "call" && next.type === "IDENTIFIER" && next.line === word.line;
}

export function parseApiCall(context: IParserContext, word: Token, parseArgument: () => ExpressionNode): ApiCallExpressionNode {
  const name = context.advance();
  context.consume("LPAREN", `Expected '(' after 'call ${name.value}'`);
  const args: ExpressionNode[] = [];
  if (context.peek().type !== "RPAREN") {
    do args.push(parseArgument());
    while (context.peek().type === "COMMA" && context.advance());
  }
  const end = context.consume("RPAREN", "Expected ')' after the call arguments");
  return { type: "ApiCallExpression", apiName: name.value, arguments: args, span: spanFrom(word, end), apiSpan: spanFrom(name) };
}
