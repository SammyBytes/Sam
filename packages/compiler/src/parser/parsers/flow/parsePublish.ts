import type { ExpressionNode, PublishExpressionNode } from "../../ast";
import { spanFrom } from "../../span";
import type { IParserContext } from "../../types";
import type { Token } from "../../../lexer/tokens";

/** `publish Copy(title, body)`. Contextual, like `call`: a name must follow on the same line. */
export function isPublish(context: IParserContext, word: Token): boolean {
  const next = context.peek();
  return word.value === "publish" && next.type === "IDENTIFIER" && next.line === word.line;
}

export function parsePublish(context: IParserContext, word: Token, parseValue: () => ExpressionNode): PublishExpressionNode {
  const target = context.advance();
  context.consume("LPAREN", "Expected '(' with the title and the body");
  const title = parseValue();
  context.consume("COMMA", "Expected ',' between the title and the body");
  const body = parseValue();
  const end = context.consume("RPAREN", "Expected ')' after the body");
  return { type: "PublishExpression", vcsName: target.value, title, body, span: spanFrom(word, end) };
}
