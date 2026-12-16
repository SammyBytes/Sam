import { semanticError } from "@sam-lang/diagnostics";
import type { CheckNode } from "../ast";
import type { IParserContext } from "../types";
import { parseDuration, resolveTimeoutMs, type TimeoutCandidate } from "../duration";
import { spanFrom } from "../span";

export const CHECK_PROPERTIES = new Set(["run", "cwd", "timeout"]);

/**
 * Parses a top-level runtime-executed command.
 *
 * @example
 * ```sb
 * check Tests {
 *   run: "bun test",
 *   cwd: ".",
 *   timeout: 120s
 * }
 * ```
 */
export function parseCheck(context: IParserContext): CheckNode {
  const checkStart = context.consume("CHECK", "Expected 'check' keyword");
  const nameToken = context.consume("IDENTIFIER", "Expected check name");
  context.consume("LBRACE", "Expected '{' after check name");

  const values = new Map<string, string | number>();
  const seen = new Set<string>();

  while (!context.isAtEnd() && context.peek().type !== "RBRACE") {
    const keyToken = context.consume(
      "IDENTIFIER",
      "Expected a property name inside 'check'",
    );

    if (!CHECK_PROPERTIES.has(keyToken.value)) {
      semanticError(
        `ValidationError in check '${nameToken.value}' (line ${keyToken.line}): Unknown property '${keyToken.value}'. Expected one of: run, cwd, timeout.`,
      );
    }
    if (seen.has(keyToken.value)) {
      semanticError(
        `ValidationError in check '${nameToken.value}' (line ${keyToken.line}): Duplicate property '${keyToken.value}'.`,
      );
    }
    seen.add(keyToken.value);

    context.consume("COLON", `Expected ':' after '${keyToken.value}'`);
    const valueToken = context.peek();

    if (keyToken.value === "timeout") {
      const value = parseTimeoutValue(context, valueToken);
      values.set(
        keyToken.value,
        resolveTimeoutMs(
          value,
          nameToken,
          `in check '${nameToken.value}'`,
        ),
      );
    } else {
      const stringToken = context.consume(
        "STRING",
        `Expected a string value for '${keyToken.value}' in check '${nameToken.value}'`,
      );
      values.set(keyToken.value, stringToken.value);
    }

    if (context.peek().type === "COMMA") {
      context.advance();
    }
  }

  const closingBrace = context.consume(
    "RBRACE",
    "Expected '}' after check properties",
  );

  const command = values.get("run");
  const cwd = values.get("cwd");
  const timeoutMs = values.get("timeout");

  if (typeof command !== "string" || command.trim() === "") {
    semanticError(
      `ValidationError in check '${nameToken.value}' (line ${nameToken.line}): 'run' is required and must be a non-empty command.`,
    );
  }
  if (typeof cwd !== "string" || cwd.trim() === "") {
    semanticError(
      `ValidationError in check '${nameToken.value}' (line ${nameToken.line}): 'cwd' is required and must be a non-empty path.`,
    );
  }
  if (typeof timeoutMs !== "number") {
    semanticError(
      `ValidationError in check '${nameToken.value}' (line ${nameToken.line}): 'timeout' is required, for example 'timeout: 120s'.`,
    );
  }

  return {
    type: "CheckDeclaration",
    name: nameToken.value,
    command,
    cwd,
    timeoutMs,
    span: spanFrom(checkStart, closingBrace),
    nameSpan: spanFrom(nameToken),
  };
}

function parseTimeoutValue(
  context: IParserContext,
  valueToken: ReturnType<IParserContext["peek"]>,
): TimeoutCandidate {
  if (valueToken.type === "DURATION") {
    context.advance();
    return {
      type: "DurationLiteral",
      value: parseDuration(valueToken.value, valueToken),
    };
  }

  if (valueToken.type === "NUMBER") {
    context.advance();
    return {
      type: "NumberLiteral",
      value: Number(valueToken.value),
    };
  }

  semanticError(
    `SyntaxError: Expected a duration ('120s', '500ms') or a number of seconds at line ${valueToken.line}, column ${valueToken.column}.`,
  );
}
