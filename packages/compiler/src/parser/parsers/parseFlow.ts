import type { FlowNode } from "../ast";
import type { IParserContext } from "../types";
import { spanFrom } from "../span";
import { parseBlock } from "./flow/parseBlock";
import { parseParams } from "./parseParams";

export function parseFlow(context: IParserContext): FlowNode {
  const flowStart = context.peek();
  const isPrivate = flowStart.type === "PRIVATE";
  if (isPrivate) {
    context.advance();
  }
  context.consume("FLOW", "Expected 'FLOW' keyword");

  const nameToken = context.consume("IDENTIFIER", "Expected flow name");

  const params = parseParams(context, "flow");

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
