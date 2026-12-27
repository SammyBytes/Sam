/** Reads one property value. */

import { syntaxError } from "@sam-lang/diagnostics";
import type { CapabilityPropertyValue } from "../../ast";
import type { IParserContext } from "../../types";

const LIST_PROPERTIES = new Set(["verify", "labels"]);

export function parseCapabilityValue(
  context: IParserContext,
  propertyName: string,
): CapabilityPropertyValue {
  const token = context.peek();

  switch (token.type) {
    case "STRING":
      context.advance();
      return { type: "StringLiteral", value: token.value };
    case "NUMBER":
      context.advance();
      return { type: "NumberLiteral", value: Number(token.value) };
    case "BOOLEAN":
      context.advance();
      return { type: "BooleanLiteral", value: token.value === "true" };
    case "IDENTIFIER":
      context.advance();
      return { type: "Identifier", value: token.value };
    case "ENV":
      context.advance();
      context.consume("LPAREN", "Expected '(' after 'env'");
      const envToken = context.consume(
        "STRING",
        "Expected environment variable name inside 'env()'",
      );
      context.consume("RPAREN", "Expected ')' after environment variable name");
      return { type: "EnvLiteral", value: envToken.value };
    case "LBRACKET":
      if (!LIST_PROPERTIES.has(propertyName)) {
        syntaxError(
          `SyntaxError: A list is only accepted for ${[...LIST_PROPERTIES].map((name) => `'${name}'`).join(" and ")} at line ${token.line}, column ${token.column}.`,
        );
      }
      return parseStringList(context, propertyName);
    default:
      syntaxError(
        `SyntaxError: Unexpected token '${token.value}' at line ${token.line}, column ${token.column} for capability property '${propertyName}'.`,
      );
  }
}

function parseStringList(context: IParserContext, propertyName: string): CapabilityPropertyValue {
  const open = context.consume("LBRACKET", "Expected '['");
  const values: string[] = [];
  const entry = propertyName === "verify" ? "command" : "name";

  while (!context.isAtEnd() && context.peek().type !== "RBRACKET") {
    const item = context.peek();
    if (item.type !== "STRING") {
      syntaxError(
        `SyntaxError: Expected a string inside '${propertyName}' at line ${item.line}, column ${item.column}.`,
      );
    }
    context.advance();

    if (item.value.trim().length === 0) {
      syntaxError(
        `SyntaxError: '${propertyName}' ${entry}s cannot be empty at line ${item.line}, column ${item.column}.`,
      );
    }

    values.push(item.value);

    if (context.peek().type === "COMMA") {
      context.advance();
    } else {
      break;
    }
  }

  context.consume("RBRACKET", `Expected ']' after '${propertyName}' ${entry}s`);

  if (values.length === 0) {
    syntaxError(
      `SyntaxError: '${propertyName}' must contain at least one ${entry} at line ${open.line}, column ${open.column}.`,
    );
  }

  return { type: "StringList", value: values };
}
