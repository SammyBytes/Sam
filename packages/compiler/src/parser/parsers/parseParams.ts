import { syntaxError } from "@sam-lang/diagnostics";
import type { FlowNode } from "../ast";
import type { IParserContext } from "../types";
import { spanFrom } from "../span";
import { parseTypeAnnotation } from "./flow/parseTypeAnnotation";

/** `(name: type, ...)`, shared by `flow` and `api`. */
export function parseParams(context: IParserContext, owner: string): FlowNode["params"] {
  context.consume("LPAREN", `Expected '(' after ${owner} name`);
  const params: FlowNode["params"] = [];

  while (!context.isAtEnd() && context.peek().type !== "RPAREN") {
    const name = context.consume("IDENTIFIER", "Expected parameter name");
    context.consume("COLON", "Expected ':' after parameter name");
    params.push({ name: name.value, type: parseTypeAnnotation(context), nameSpan: spanFrom(name) });

    if (context.peek().type === "RPAREN") break;
    context.consume("COMMA", "Expected ',' between parameters");
    const next = context.peek();
    if (next.type === "RPAREN" || next.type === "COMMA") {
      syntaxError(`SyntaxError: Unexpected token '${next.value}' at line ${next.line}, column ${next.column}. Expected a parameter name.`);
    }
  }

  context.consume("RPAREN", `Expected ')' after ${owner} parameters`);
  return params;
}
