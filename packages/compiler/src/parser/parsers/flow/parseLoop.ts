import { syntaxError } from "@sam-lang/diagnostics";
import type { LoopExpressionNode } from "../../ast";
import type { IParserContext } from "../../types";
import { parseBlock } from "./parseBlock";
import { parseExpression } from "./parseExpression";
import { spanFrom } from "../../span";

/**
 * Parses a bounded `loop` expression.
 *
 * @example
 * ```sb
 * let repair = loop with { max_rounds: 3 } {
 *   stop "passed"
 * }
 * ```
 */
export function parseLoopExpression(context: IParserContext): LoopExpressionNode {
  const loopToken = context.peek();
  context.consume("LOOP", "Expected 'loop' keyword");

  const withToken = context.consume(
    "IDENTIFIER",
    "Expected 'with' after 'loop'",
  );
  if (withToken.value !== "with") {
    syntaxError(
      `SyntaxError: Expected 'with' after 'loop' at line ${withToken.line}, column ${withToken.column}.`,
    );
  }

  context.consume("LBRACE", "Expected '{' after 'loop with'");

  let maxRounds: LoopExpressionNode["maxRounds"] | undefined;
  const seenKeys = new Set<string>();

  while (!context.isAtEnd() && context.peek().type !== "RBRACE") {
    const keyToken = context.consume(
      "IDENTIFIER",
      "Expected an option name inside 'loop with { ... }'",
    );

    if (keyToken.value !== "max_rounds") {
      syntaxError(
        `ValidationError in loop (line ${keyToken.line}): Unknown option '${keyToken.value}'. Expected 'max_rounds'.`,
      );
    }
    if (seenKeys.has(keyToken.value)) {
      syntaxError(
        `ValidationError in loop (line ${keyToken.line}): Duplicate option '${keyToken.value}'.`,
      );
    }
    seenKeys.add(keyToken.value);

    context.consume("COLON", `Expected ':' after '${keyToken.value}'`);
    maxRounds = parseExpression(context);

    if (context.peek().type === "COMMA") {
      context.advance();
    } else {
      break;
    }
  }

  context.consume("RBRACE", "Expected '}' after 'loop with { ... }'");

  if (!maxRounds) {
    syntaxError(
      "ValidationError in loop: 'max_rounds' is required, for example 'loop with { max_rounds: 3 }'.",
    );
  }

  const body = parseBlock(context);

  return {
    type: "LoopExpression",
    maxRounds,
    body,
    span: spanFrom(loopToken, context.previous()),
  };
}
