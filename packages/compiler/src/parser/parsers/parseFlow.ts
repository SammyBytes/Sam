import { syntaxError } from "@sam-lang/diagnostics";
import type { FlowNode } from "../ast";
import type { IParserContext } from "../types";
import { spanFrom } from "../span";
import { parseBlock } from "./flow/parseBlock";
import { parseTypeAnnotation } from "./flow/parseTypeAnnotation";

export function parseFlow(context: IParserContext): FlowNode {
  const flowStart = context.peek();
  const isPrivate = flowStart.type === "PRIVATE";
  if (isPrivate) {
    context.advance();
  }
  context.consume("FLOW", "Expected 'FLOW' keyword");

  const nameToken = context.consume("IDENTIFIER", "Expected flow name");

  context.consume("LPAREN", "Expected '(' after flow name");

  const params: FlowNode["params"] = [];

  while (!context.isAtEnd() && context.peek().type !== "RPAREN") {
    const paramToken = context.consume("IDENTIFIER", "Expected parameter name");
    context.consume("COLON", "Expected ':' after parameter name");

    const typeAnnotation = parseTypeAnnotation(context);

    params.push({
      name: paramToken.value,
      type: typeAnnotation,
      nameSpan: spanFrom(paramToken),
    });

    if (context.peek().type !== "RPAREN") {
      context.consume("COMMA", "Expected ',' between parameters");

      if (context.peek().type === "RPAREN" || context.peek().type === "COMMA") {
        syntaxError(
          `SyntaxError: Unexpected token '${context.peek().value}' at line ${context.peek().line}, column ${context.peek().column}. Expected a parameter name.`,
        );
      }
    }
  }

  context.consume("RPAREN", "Expected ')' after flow parameters");

  const body = parseBlock(context);
  // `parseBlock` consumes the closing brace; `previous()` is that token.
  const closingBrace = context.previous();

  return {
    type: "FlowDeclaration",
    name: nameToken.value,
    params,
    isPrivate,
    body,
    span: spanFrom(flowStart, closingBrace),
    nameSpan: spanFrom(nameToken),
  };
}
