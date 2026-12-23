import { syntaxError } from "@sam-lang/diagnostics";
import {
  CapabilityKind,
  ForgeAuth,
  ForgeProvider,
  SandboxProvider,
  VcsKeep,
  VcsShare,
  VcsMode,
  VcsProvider,
  VcsPublish,
} from "@sam-lang/spec";
import type {
  CapabilityNode,
  CapabilityPropertyNode,
  CapabilityPropertyValue,
} from "../ast";
import type { IParserContext } from "../types";
import type { Token } from "../../lexer/tokens";
import { spanFrom } from "../span";

const CAPABILITY_KINDS = new Set<string>(Object.values(CapabilityKind));

const CAPABILITY_PROPERTIES: Record<string, Set<string>> = {
  [CapabilityKind.VCS]: new Set([
    "provider",
    "mode",
    "base",
    "root",
    "publish",
    "draft",
    "keep",
    "share",
    "verify",
  ]),
  [CapabilityKind.FORGE]: new Set(["provider", "auth", "repository"]),
  [CapabilityKind.SANDBOX]: new Set([
    "provider",
    "image",
    "memory",
    "network",
  ]),
};

/** Property names accepted by each capability kind. */
export const CAPABILITY_PROPERTY_NAMES: Record<string, readonly string[]> =
  Object.freeze(
    Object.fromEntries(
      Object.entries(CAPABILITY_PROPERTIES).map(([kind, names]) => [
        kind,
        Object.freeze([...names]),
      ]),
    ),
  );

const VCS_PROVIDERS = new Set<string>(Object.values(VcsProvider));
const VCS_MODES = new Set<string>(Object.values(VcsMode));
const VCS_PUBLISH_VALUES = new Set<string>(Object.values(VcsPublish));
const VCS_KEEP_VALUES = new Set<string>(Object.values(VcsKeep));
const VCS_SHARE_VALUES = new Set<string>(Object.values(VcsShare));
const FORGE_PROVIDERS = new Set<string>(Object.values(ForgeProvider));
const FORGE_AUTH_VALUES = new Set<string>(Object.values(ForgeAuth));
const SANDBOX_PROVIDERS = new Set<string>(Object.values(SandboxProvider));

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

function parseCapabilityValue(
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
      if (propertyName !== "verify") {
        syntaxError(
          `SyntaxError: A list is only accepted for 'verify' at line ${token.line}, column ${token.column}.`,
        );
      }
      return parseStringList(context);
    default:
      syntaxError(
        `SyntaxError: Unexpected token '${token.value}' at line ${token.line}, column ${token.column} for capability property '${propertyName}'.`,
      );
  }
}

function parseStringList(context: IParserContext): CapabilityPropertyValue {
  const open = context.consume("LBRACKET", "Expected '['");
  const values: string[] = [];

  while (!context.isAtEnd() && context.peek().type !== "RBRACKET") {
    const item = context.peek();
    if (item.type !== "STRING") {
      syntaxError(
        `SyntaxError: Expected a string inside 'verify' at line ${item.line}, column ${item.column}.`,
      );
    }
    context.advance();

    if (item.value.trim().length === 0) {
      syntaxError(
        `SyntaxError: 'verify' commands cannot be empty at line ${item.line}, column ${item.column}.`,
      );
    }

    values.push(item.value);

    if (context.peek().type === "COMMA") {
      context.advance();
    } else {
      break;
    }
  }

  context.consume("RBRACKET", "Expected ']' after 'verify' commands");

  if (values.length === 0) {
    syntaxError(
      `SyntaxError: 'verify' must contain at least one command at line ${open.line}, column ${open.column}.`,
    );
  }

  return { type: "StringList", value: values };
}

function validateCapability(
  kindToken: Token,
  nameToken: Token,
  properties: CapabilityPropertyNode[],
): void {
  const byName = new Map(properties.map((prop) => [prop.name, prop]));
  const provider = byName.get("provider");

  if (!provider) {
    syntaxError(
      `SyntaxError: Missing required property 'provider' in ${kindToken.value} '${nameToken.value}'.`,
    );
  }

  const providerName = String(provider.value.value);
  const label = `${kindToken.value} '${nameToken.value}'`;

  switch (kindToken.value) {
    case CapabilityKind.VCS:
      assertOneOf(providerName, VCS_PROVIDERS, "provider", label);
      if (byName.has("mode")) {
        assertOneOf(
          String(byName.get("mode")?.value.value),
          VCS_MODES,
          "mode",
          label,
        );
      }
      if (byName.has("publish")) {
        assertOneOf(
          String(byName.get("publish")?.value.value),
          VCS_PUBLISH_VALUES,
          "publish",
          label,
        );
      }
      if (byName.has("keep")) {
        assertOneOf(
          String(byName.get("keep")?.value.value),
          VCS_KEEP_VALUES,
          "keep",
          label,
        );
      }
      if (byName.has("share")) {
        assertOneOf(String(byName.get("share")?.value.value), VCS_SHARE_VALUES, "share", label);
      }
      if (
        byName.has("draft") &&
        byName.get("draft")?.value.type !== "BooleanLiteral"
      ) {
        syntaxError(
          `SyntaxError: 'draft' in ${label} must be true or false.`,
        );
      }
      assertStringOrEnv(byName.get("root"), "root", label);
      assertStringOrEnv(byName.get("base"), "base", label);
      if (
        byName.has("verify") &&
        byName.get("verify")?.value.type !== "StringList"
      ) {
        syntaxError(
          `SyntaxError: 'verify' in ${label} must be a list of strings, e.g. verify: ["bun test"].`,
        );
      }
      break;

    case CapabilityKind.FORGE:
      assertOneOf(providerName, FORGE_PROVIDERS, "provider", label);
      if (byName.has("auth")) {
        assertOneOf(
          String(byName.get("auth")?.value.value),
          FORGE_AUTH_VALUES,
          "auth",
          label,
        );
      }
      assertStringOrEnv(byName.get("repository"), "repository", label);
      break;

    case CapabilityKind.SANDBOX:
      assertOneOf(providerName, SANDBOX_PROVIDERS, "provider", label);
      assertStringOrEnv(byName.get("image"), "image", label);
      assertStringOrEnv(byName.get("memory"), "memory", label);
      break;
  }
}

function assertOneOf(
  value: string,
  allowed: Set<string>,
  property: string,
  label: string,
): void {
  if (!allowed.has(value)) {
    syntaxError(
      `SyntaxError: Invalid '${property}' value '${value}' in ${label}. Expected one of: ${[...allowed].join(", ")}.`,
    );
  }
}

function assertStringOrEnv(
  property: CapabilityPropertyNode | undefined,
  name: string,
  label: string,
): void {
  if (
    property &&
    property.value.type !== "StringLiteral" &&
    property.value.type !== "EnvLiteral"
  ) {
    syntaxError(
      `SyntaxError: '${name}' in ${label} must be a string or env("...").`,
    );
  }
}
