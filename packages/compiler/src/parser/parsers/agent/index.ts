import { syntaxError } from "@sam-lang/diagnostics";
import type { AgentNode, AgentPropertyNode } from "../../ast";
import type { IParserContext } from "../../types";
import type { Token } from "../../../lexer/tokens";
import { spanFrom } from "../../span";
import { parseAgentPropertyValue } from "./values";
import { validateAgentProperties } from "./rules";

export { AGENT_PROPERTIES } from "./properties";
export { PERMISSION_AUTH_VALUES, PERMISSION_PROPERTIES, REASONING_EFFORT_VALUES } from "./keys";

export function parseAgent(context: IParserContext): AgentNode {
  const agentStart = context.consume("AGENT", "Expected 'agent' keyword");

  const nameToken = context.consume("IDENTIFIER", "Expected agent name");

  context.consume("LBRACE", "Expected '{' after agent name");

  const properties: AgentPropertyNode[] = [];
  const propertiesNameSet = new Set<string>();

  while (!context.isAtEnd() && context.peek().type !== "RBRACE") {
    const propertyNameToken = consumeAgentPropertyName(context);

    if (propertiesNameSet.has(propertyNameToken.value)) {
      syntaxError(
        `SyntaxError: Duplicate property name '${propertyNameToken.value}' at line ${propertyNameToken.line}, column ${propertyNameToken.column}. Each property name must be unique within an agent declaration.`,
      );
    }

    propertiesNameSet.add(propertyNameToken.value);

    // `permissions { ... }` is a block, not a key/value property. Every other
    // property keeps the `name: value` form.
    const isPermissionsBlock =
      propertyNameToken.value === "permissions" &&
      context.peek().type === "LBRACE";

    if (!isPermissionsBlock) {
      context.consume("COLON", "Expected ':' after property name");
    }

    const value = parseAgentPropertyValue(context, propertyNameToken.value);

    properties.push({
      type: "AgentProperty",
      name: propertyNameToken.value,
      value,
      span: spanFrom(propertyNameToken, context.previous()),
    });

    if (context.peek().type === "COMMA") {
      context.advance(); // Consume the comma
    }
  }

  const closingBrace = context.consume(
    "RBRACE",
    "Expected '}' after agent properties",
  );

  // Validate required properties
  validateAgentProperties(nameToken, properties, context.edition);

  return {
    type: "AgentDeclaration",
    name: nameToken.value,
    properties,
    span: spanFrom(agentStart, closingBrace),
    nameSpan: spanFrom(nameToken),
  };
}

function consumeAgentPropertyName(context: IParserContext): Token {
  const token = context.peek();
  if (token.type === "IDENTIFIER" || token.type === "PROVIDER") {
    return context.advance();
  }
  syntaxError(
    `SyntaxError: Expected property name at line ${token.line}, column ${token.column}`,
  );
}
