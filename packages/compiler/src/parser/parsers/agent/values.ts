/** Reads the value of one agent property, including the two that are blocks. */

import { syntaxError } from "@sam-lang/diagnostics";
import type { AgentPermissions, AgentPropertyType } from "../../ast";
import type { IParserContext } from "../../types";
import { parseDuration } from "../../duration";
import { PERMISSION_KEYS } from "./keys";
import { isWord } from "../mcp/values";

// --- Parsing logic for agent property values ---
export function parseAgentPropertyValue(
  context: IParserContext,
  propertyName: string,
): AgentPropertyType {
  const valueToken = context.peek();

  if (valueToken.type === "LBRACE") {
    if (propertyName !== "permissions") {
      syntaxError(
        `SyntaxError: Unexpected block for property '${propertyName}' at line ${valueToken.line}, column ${valueToken.column}. Only 'permissions' accepts a block.`,
      );
    }
    return parsePermissionsBlock(context);
  }

  if (valueToken.type === "LBRACKET") {
    if (propertyName !== "capabilities") {
      syntaxError(
        `SyntaxError: Unexpected list for property '${propertyName}' at line ${valueToken.line}, column ${valueToken.column}. Only 'capabilities' accepts a list.`,
      );
    }
    return parseCapabilityList(context);
  }

  switch (valueToken.type) {
    case "STRING":
      context.advance();
      return { type: "StringLiteral", value: valueToken.value };
    case "NUMBER":
      context.advance();
      return { type: "NumberLiteral", value: parseFloat(valueToken.value) };
    case "DURATION":
      context.advance();
      return {
        type: "DurationLiteral",
        value: parseDuration(valueToken.value, valueToken),
      };
    case "BOOLEAN":
      context.advance();
      return { type: "BooleanLiteral", value: valueToken.value === "true" };
    case "IDENTIFIER":
      context.advance();
      // Save the free Identifier; the validator checks if it's runner or provider
      return { type: "Identifier", value: valueToken.value };
    case "ENV": {
      context.advance();
      context.consume("LPAREN", "Expected '(' after 'env'");
      const envVarToken = context.consume(
        "STRING",
        "Expected environment variable name inside 'env()'",
      );
      context.consume("RPAREN", "Expected ')' after environment variable name");
      return { type: "EnvLiteral", value: envVarToken.value };
    }
    default:
      syntaxError(
        `SyntaxError: Unexpected token '${valueToken.value}' at line ${valueToken.line}, column ${valueToken.column} for property '${propertyName}'.`,
      );
  }
}

/** Parses `permissions { ... }` into a typed block. */
function parsePermissionsBlock(context: IParserContext): AgentPropertyType {
  context.consume(
    "LBRACE",
    "Expected '{' to start the 'permissions' block",
  );
  const permissions: AgentPermissions = {};
  const seen = new Set<string>();

  while (!context.isAtEnd() && context.peek().type !== "RBRACE") {
    const key = context.consume(
      "IDENTIFIER",
      "Expected a permission name inside 'permissions'",
    );

    if (!PERMISSION_KEYS.has(key.value)) {
      syntaxError(
        `SyntaxError: Unknown permission '${key.value}' at line ${key.line}, column ${key.column}. Expected one of: ${[...PERMISSION_KEYS].join(", ")}.`,
      );
    }
    if (seen.has(key.value)) {
      syntaxError(
        `SyntaxError: Duplicate permission '${key.value}' at line ${key.line}, column ${key.column}.`,
      );
    }
    seen.add(key.value);

    context.consume("COLON", `Expected ':' after '${key.value}'`);

    switch (key.value) {
      case "allowed_models": {
        const value = context.consume(
          "STRING",
          "Expected a quoted, comma-separated list of models for 'allowed_models'",
        );
        permissions.allowedModels = value.value;
        break;
      }
      case "allow_writes": {
        const value = context.consume(
          "BOOLEAN",
          "Expected true or false for 'allow_writes'",
        );
        permissions.allowWrites = value.value === "true";
        break;
      }
      case "allow_commands":
      case "allow_web": {
        const value = context.consume("BOOLEAN", `Expected true or false for '${key.value}'`);
        permissions[key.value === "allow_web" ? "allowWeb" : "allowCommands"] = value.value === "true";
        break;
      }
      case "allow_paths": {
        const value = context.consume(
          "STRING",
          "Expected a quoted, comma-separated list of globs for 'allow_paths'",
        );
        permissions.allowPaths = value.value;
        break;
      }
      case "auth": {
        const value = context.consume(
          "STRING",
          "Expected a quoted authentication mode for 'auth'",
        );
        if (value.value !== "session" && value.value !== "api_key") {
          syntaxError(
            `ValidationError at line ${value.line}, column ${value.column}: Invalid 'auth' value '${value.value}'. Expected 'session' or 'api_key'.`,
          );
        }
        permissions.auth = value.value;
        break;
      }
    }

    if (context.peek().type === "COMMA") {
      context.advance();
    }
  }

  context.consume("RBRACE", "Expected '}' after permissions");
  return { type: "PermissionsBlock", value: permissions };
}

/** A declared name, or `server.tool`: a tool of an MCP server. */
function parseCapabilityEntry(context: IParserContext): string {
  const name = context.consume("IDENTIFIER", "Expected a capability name inside 'capabilities'");
  if (context.peek().type !== "DOT") return name.value;
  context.advance();
  const tool = context.advance();
  if (!isWord(tool)) {
    syntaxError(`SyntaxError: Expected a tool name after '${name.value}.' at line ${tool.line}, column ${tool.column}.`);
  }
  return `${name.value}.${tool.value}`;
}

/** Parses `capabilities: [Worktree, Origin]` into a list of names. */
function parseCapabilityList(context: IParserContext): AgentPropertyType {
  context.consume("LBRACKET", "Expected '[' to start 'capabilities'");
  const names: string[] = [];

  while (!context.isAtEnd() && context.peek().type !== "RBRACKET") {
    const name = context.peek();
    const entry = parseCapabilityEntry(context);
    if (names.includes(entry)) {
      syntaxError(
        `SyntaxError: Duplicate capability '${entry}' at line ${name.line}, column ${name.column}.`,
      );
    }
    names.push(entry);

    if (context.peek().type === "COMMA") {
      context.advance();
    } else {
      break;
    }
  }

  context.consume("RBRACKET", "Expected ']' after 'capabilities'");
  if (names.length === 0) {
    syntaxError(
      "SyntaxError: 'capabilities' must list at least one capability.",
    );
  }

  return { type: "CapabilityList", value: names };
}
