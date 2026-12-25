import type { ApproveExpressionNode, ExpressionNode } from "../../ast";
import { spanFrom } from "../../span";
import type { IParserContext } from "../../types";
import type { Token } from "../../../lexer/tokens";

/** `approve "question" (value)`. Contextual, like `call`: a string must follow on the same line. */
export function isApprove(context: IParserContext, word: Token): boolean {
  const next = context.peek();
  return word.value === "approve" && next.type === "STRING" && next.line === word.line;
}

/** The question is a literal on purpose: a model must not be able to word it. */
export function parseApprove(context: IParserContext, word: Token, parseValue: () => ExpressionNode): ApproveExpressionNode {
  const message = context.advance();
  context.consume("LPAREN", "Expected '(' with the data to approve");
  const value = parseValue();
  const end = context.consume("RPAREN", "Expected ')' after the data to approve");
  return { type: "ApproveExpression", message: message.value, value, span: spanFrom(word, end) };
}
