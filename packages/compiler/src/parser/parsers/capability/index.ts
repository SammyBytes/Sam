import { syntaxError } from "@sam-lang/diagnostics";
import type { CapabilityNode, CapabilityPropertyNode } from "../../ast";
import type { IParserContext } from "../../types";
import type { Token } from "../../../lexer/tokens";
import { spanFrom } from "../../span";
import { parseCapabilityValue } from "./values";
import { CAPABILITY_KINDS, CAPABILITY_PROPERTIES } from "./keys";
import { validateCapability } from "./rules";

export { CAPABILITY_PROPERTY_NAMES } from "./keys";

/**
 * Parses a contextual capability declaration.
 *
 * @remarks
 * `kind` is a plain identifier, not a keyword. The top-level parser recognizes
 * this shape with a lookahead, then this function validates the kind and its
 * properties. Unknown kinds fail with the supported list.
 *
 * @example
 * ```sb
 * vcs Worktree {
 *   provider: git,
 *   mode: worktree,
 *   root: ".."
 * }
 * ```
 */
export function parseCapability(context: IParserContext): CapabilityNode {
  const kindToken = context.consume(
    "IDENTIFIER",
    "Expected a capability kind (vcs, forge or sandbox)",
  );

  if (!CAPABILITY_KINDS.has(kindToken.value)) {
    syntaxError(
      `SyntaxError: Unknown capability kind '${kindToken.value}' at line ${kindToken.line}, column ${kindToken.column}. Expected one of: ${[...CAPABILITY_KINDS].join(", ")}.`,
    );
  }

  const nameToken = context.consume("IDENTIFIER", "Expected capability name");
  context.consume("LBRACE", "Expected '{' after capability name");

  const allowedProperties = CAPABILITY_PROPERTIES[kindToken.value];
  const properties: CapabilityPropertyNode[] = [];
  const seen = new Set<string>();

  while (!context.isAtEnd() && context.peek().type !== "RBRACE") {
    const propertyToken = consumePropertyName(context);

    if (!allowedProperties?.has(propertyToken.value)) {
      syntaxError(
        `SyntaxError: Unknown property '${propertyToken.value}' in ${kindToken.value} '${nameToken.value}' at line ${propertyToken.line}, column ${propertyToken.column}. Expected one of: ${[...(allowedProperties ?? [])].join(", ")}.`,
      );
    }
    if (seen.has(propertyToken.value)) {
      syntaxError(
        `SyntaxError: Duplicate property '${propertyToken.value}' in ${kindToken.value} '${nameToken.value}' at line ${propertyToken.line}, column ${propertyToken.column}.`,
      );
    }
    seen.add(propertyToken.value);

    context.consume("COLON", "Expected ':' after capability property name");
    const value = parseCapabilityValue(context, propertyToken.value);

    properties.push({
      type: "CapabilityProperty",
      name: propertyToken.value,
      value,
      span: spanFrom(propertyToken, context.previous()),
    });

    if (context.peek().type === "COMMA") {
      context.advance();
    }
  }

  const closingBrace = context.consume(
    "RBRACE",
    "Expected '}' after capability properties",
  );

  validateCapability(kindToken, nameToken, properties);

  return {
    type: "CapabilityDeclaration",
    kind: kindToken.value,
    name: nameToken.value,
    properties,
    span: spanFrom(kindToken, closingBrace),
    nameSpan: spanFrom(nameToken),
  };
}

/** `provider` is also a keyword, so accept it as a property name. */
function consumePropertyName(context: IParserContext): Token {
  const token = context.peek();
  if (token.type === "IDENTIFIER" || token.type === "PROVIDER") {
    return context.advance();
  }
  syntaxError(
    `SyntaxError: Expected capability property name at line ${token.line}, column ${token.column}`,
  );
}
