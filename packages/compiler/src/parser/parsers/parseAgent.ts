import {
  AgentRunner,
  CLAUDE_PERMISSION_MODES,
  IsolateAgentRunner,
  type AgentRunnerKind,
  type ClaudePermissionMode,
  type IsolateAgentRunnerKind,
} from "@sam-lang/spec";
import type {
  AgentNode,
  AgentPermissions,
  AgentPropertyNode,
  AgentPropertyType,
} from "../ast";
import type { IParserContext } from "../types";
import type { Token } from "../../lexer/tokens";
import { parseDuration, resolveTimeoutMs } from "../duration";

type AgentPropertyValidator = (
  value: AgentPropertyType,
  agentToken: Token,
) => void;

const AGENT_PROPERTY_VALIDATORS: Record<string, AgentPropertyValidator> = {
  name: validateString,
  provider: validateProviderRef,
  runner: validateRunnerKind,
  model: validateStringOrEnv,
  workspace: validateStringOrEnv,
  system_prompt: validateStringOrEnv,
  system_prompt_file: validateString,
  timeout: validateTimeout,
  temperature: validateNumber,
  max_tokens: validatePositiveInteger,
  max_input_chars: validatePositiveInteger,
  retries: validateNonNegativeInteger,
  reasoning_effort: validateReasoningEffort,
  permission_mode: validatePermissionMode,
  max_turns: validatePositiveInteger,
  fallback_model: validateStringOrEnv,
  allowed_tools: validateStringOrEnv,
  disallowed_tools: validateStringOrEnv,
  max_budget_usd: validatePositiveNumber,
  bare: validateBoolean,
  isolate: validateIsolateAgentRunnerKind,
  permissions: validatePermissionsBlock,
  capabilities: validateCapabilityList,
};

export function parseAgent(context: IParserContext): AgentNode {
  context.consume("AGENT", "Expected 'agent' keyword");

  const nameToken = context.consume("IDENTIFIER", "Expected agent name");

  context.consume("LBRACE", "Expected '{' after agent name");

  const properties: AgentPropertyNode[] = [];
  const propertiesNameSet = new Set<string>();

  while (!context.isAtEnd() && context.peek().type !== "RBRACE") {
    const propertyNameToken = consumeAgentPropertyName(context);

    if (propertiesNameSet.has(propertyNameToken.value)) {
      throw new Error(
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
    });

    if (context.peek().type === "COMMA") {
      context.advance(); // Consume the comma
    }
  }

  context.consume("RBRACE", "Expected '}' after agent properties");

  // Validate required properties
  validateAgentProperties(nameToken, properties);

  return {
    type: "AgentDeclaration",
    name: nameToken.value,
    properties,
  };
}

// --- Parsing logic for agent property values ---
function parseAgentPropertyValue(
  context: IParserContext,
  propertyName: string,
): AgentPropertyType {
  const valueToken = context.peek();

  if (valueToken.type === "LBRACE") {
    if (propertyName !== "permissions") {
      throw new Error(
        `SyntaxError: Unexpected block for property '${propertyName}' at line ${valueToken.line}, column ${valueToken.column}. Only 'permissions' accepts a block.`,
      );
    }
    return parsePermissionsBlock(context);
  }

  if (valueToken.type === "LBRACKET") {
    if (propertyName !== "capabilities") {
      throw new Error(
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
      throw new Error(
        `SyntaxError: Unexpected token '${valueToken.value}' at line ${valueToken.line}, column ${valueToken.column} for property '${propertyName}'.`,
      );
  }
}

const PERMISSION_KEYS = new Set([
  "allowed_models",
  "allow_writes",
  "allow_paths",
  "auth",
]);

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
      throw new Error(
        `SyntaxError: Unknown permission '${key.value}' at line ${key.line}, column ${key.column}. Expected one of: ${[...PERMISSION_KEYS].join(", ")}.`,
      );
    }
    if (seen.has(key.value)) {
      throw new Error(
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
          throw new Error(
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

/** Parses `capabilities: [Worktree, Origin]` into a list of names. */
function parseCapabilityList(context: IParserContext): AgentPropertyType {
  context.consume("LBRACKET", "Expected '[' to start 'capabilities'");
  const names: string[] = [];

  while (!context.isAtEnd() && context.peek().type !== "RBRACKET") {
    const name = context.consume(
      "IDENTIFIER",
      "Expected a capability name inside 'capabilities'",
    );
    if (names.includes(name.value)) {
      throw new Error(
        `SyntaxError: Duplicate capability '${name.value}' at line ${name.line}, column ${name.column}.`,
      );
    }
    names.push(name.value);

    if (context.peek().type === "COMMA") {
      context.advance();
    } else {
      break;
    }
  }

  context.consume("RBRACKET", "Expected ']' after 'capabilities'");
  if (names.length === 0) {
    throw new Error(
      "SyntaxError: 'capabilities' must list at least one capability.",
    );
  }

  return { type: "CapabilityList", value: names };
}

// --- Orchestration and validation logic for agent properties ---
function validateAgentProperties(
  agentToken: Token,
  properties: AgentPropertyNode[],
): void {
  const present = new Set<string>();

  for (const prop of properties) {
    const validator = AGENT_PROPERTY_VALIDATORS[prop.name];

    if (!validator) {
      throw new Error(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): Unknown property '${prop.name}'.`,
      );
    }

    validator(prop.value, agentToken);
    present.add(prop.name);
  }

  validateExecutionTarget(agentToken, present);
  validateCapabilityCompatibility(agentToken, properties);
  validatePromptExclusivity(agentToken, present);
  validateClaudeRunnerProperties(agentToken, properties);
  validateRunnerSpecificProperties(agentToken, properties);
}

/** Rejects capability combinations that would give ambiguous ownership. */
function validateCapabilityCompatibility(
  agentToken: Token,
  properties: AgentPropertyNode[],
): void {
  const hasProvider = properties.some((prop) => prop.name === "provider");
  const capabilities = properties.find((prop) => prop.name === "capabilities");
  const hasCapabilities =
    capabilities?.value.type === "CapabilityList" &&
    capabilities.value.value.length > 0;
  const isolate = properties.find((prop) => prop.name === "isolate");

  if (hasProvider && hasCapabilities) {
    throw new Error(
      `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'capabilities' is only supported for local runner agents.`,
    );
  }

  if (hasCapabilities && isolate !== undefined) {
    throw new Error(
      `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'isolate' and 'capabilities' are mutually exclusive. Use a 'vcs' capability instead of 'isolate'.`,
    );
  }
}

// Properties that the claude runner cannot honor. Claude Code has no
// temperature, max-tokens or HTTP-style retry control, and Sam does not retry
// process runs, so accepting these would silently do nothing.
// `timeout` is not listed: the process executor enforces it for every runner.
const CLAUDE_UNSUPPORTED_PROPERTIES = new Set([
  "temperature",
  "max_tokens",
  "retries",
]);

function validateClaudeRunnerProperties(
  agentToken: Token,
  properties: AgentPropertyNode[],
): void {
  const runner = properties.find((prop) => prop.name === "runner");
  if (!runner || String(runner.value.value) !== AgentRunner.CLAUDE) return;

  for (const prop of properties) {
    if (CLAUDE_UNSUPPORTED_PROPERTIES.has(prop.name)) {
      throw new Error(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): '${prop.name}' is not supported by runner 'claude'. Remove it, or use a 'provider' for HTTP models.`,
      );
    }
  }

  const permissions = readPermissions(properties);
  const permissionMode = properties.find(
    (prop) => prop.name === "permission_mode",
  );
  const mode = permissionMode
    ? String(permissionMode.value.value)
    : undefined;

  if (mode && WRITE_PERMISSION_MODES.has(mode) && !permissions.allowWrites) {
    throw new Error(
      `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): permission_mode '${mode}' can write to the workspace. Add 'permissions { allow_writes: true }' to acknowledge it, or use 'permission_mode: "plan"'.`,
    );
  }

  const isolate = properties.find((prop) => prop.name === "isolate");
  const isolateValue = isolate ? String(isolate.value.value) : undefined;

  if (permissions.allowWrites) {
    if (!permissions.allowPaths || splitCommaList(permissions.allowPaths).length === 0) {
      throw new Error(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'allow_writes: true' needs 'allow_paths' with at least one glob, for example 'allow_paths: "src/**, tests/**"'.`,
      );
    }
    if (isolateValue !== IsolateAgentRunner.ISOLATE) {
      throw new Error(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): write-capable agents must set 'isolate: isolate' so changes stay in a disposable worktree.`,
      );
    }
    if (!mode) {
      throw new Error(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'allow_writes: true' needs an explicit write-capable 'permission_mode', for example 'permission_mode: "acceptEdits"'.`,
      );
    }
  } else if (permissions.allowPaths !== undefined) {
    throw new Error(
      `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'allow_paths' is only meaningful with 'allow_writes: true'.`,
    );
  }

  const model = properties.find((prop) => prop.name === "model");
  if (model?.value.type === "StringLiteral" && permissions.allowedModels) {
    const allowed = splitCommaList(permissions.allowedModels);
    if (!allowed.includes(model.value.value)) {
      throw new Error(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): model '${model.value.value}' is not in allowed_models (${allowed.join(", ")}).`,
      );
    }
  }

  const bare = properties.find((prop) => prop.name === "bare");
  if (
    bare?.value.type === "BooleanLiteral" &&
    bare.value.value === true &&
    permissions.auth !== "api_key"
  ) {
    throw new Error(
      `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'bare: true' needs API-key authentication. Add 'permissions { auth: "api_key" }'.`,
    );
  }
}

/** Reads the `permissions` block, defaulting to deny-writes/no-auth. */
function readPermissions(
  properties: AgentPropertyNode[],
): AgentPermissions {
  const prop = properties.find((candidate) => candidate.name === "permissions");
  return prop?.value.type === "PermissionsBlock" ? prop.value.value : {};
}

/** Splits a comma-separated list, trimming and dropping empty entries. */
function splitCommaList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Permission modes that can modify the workspace. */
const WRITE_PERMISSION_MODES = new Set([
  "acceptEdits",
  "bypassPermissions",
]);

/** Properties only the `claude` runner understands. */
const CLAUDE_ONLY_PROPERTIES = new Set([
  "permission_mode",
  "max_turns",
  "fallback_model",
  "allowed_tools",
  "disallowed_tools",
  "max_budget_usd",
  "bare",
  "permissions",
]);

/** Rejects Claude-only properties on agents that are not the `claude` runner. */
function validateRunnerSpecificProperties(
  agentToken: Token,
  properties: AgentPropertyNode[],
): void {
  const runner = properties.find((prop) => prop.name === "runner");
  const isClaude =
    runner !== undefined && String(runner.value.value) === AgentRunner.CLAUDE;
  if (isClaude) return;

  for (const prop of properties) {
    if (CLAUDE_ONLY_PROPERTIES.has(prop.name)) {
      throw new Error(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): '${prop.name}' is only supported by runner 'claude'.`,
      );
    }
  }
}

// --- Business logic validators for specific properties ---
function validateExecutionTarget(
  agentToken: Token,
  present: Set<string>,
): void {
  const hasProvider = present.has("provider");
  const hasRunner = present.has("runner");

  if (hasProvider && hasRunner) {
    throw new Error(
      `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'provider' and 'runner' are mutually exclusive.`,
    );
  }

  if (!hasProvider && !hasRunner) {
    throw new Error(
      `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): Agent must specify either 'provider' or 'runner'.`,
    );
  }

  if (hasProvider) {
    if (present.has("workspace")) {
      throw new Error(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'workspace' is not allowed when using an HTTP 'provider'.`,
      );
    }

    // `isolate` is a brand-new property in this change. Before it existed,
    // provider agents using it already failed with "Unknown property
    // 'isolate'", so this targeted message does not reject any program that
    // compiled under edition 2026; it only explains the same rejection better.
    if (present.has("isolate")) {
      throw new Error(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'isolate' is not allowed when using an HTTP 'provider'.`,
      );
    }

    if (!present.has("model")) {
      throw new Error(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'model' is required when using a 'provider'.`,
      );
    }
  }

  if (hasRunner) {
    if (!present.has("workspace")) {
      throw new Error(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): Missing required property 'workspace' for local runner.`,
      );
    }
  }
}

function validatePromptExclusivity(
  agentToken: Token,
  present: Set<string>,
): void {
  if (present.has("system_prompt") && present.has("system_prompt_file")) {
    throw new Error(
      `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'system_prompt' and 'system_prompt_file' are mutually exclusive.`,
    );
  }
}

// --- Type-specific validators ---
function validateRunnerKind(value: AgentPropertyType, token: Token): void {
  if (
    value.type !== "Identifier" ||
    !Object.values(AgentRunner).includes(value.value as AgentRunnerKind)
  ) {
    throw new Error(
      `ValidationError in agent '${token.value}' (line ${token.line}): Invalid 'runner'. Expected one of: ${Object.values(AgentRunner).join(", ")}`,
    );
  }
}

function validateProviderRef(value: AgentPropertyType, token: Token): void {
  if (value.type !== "Identifier") {
    throw new Error(
      `ValidationError in agent '${token.value}' (line ${token.line}): 'provider' must be an identifier referencing a declared provider (e.g., provider: Groq).`,
    );
  }
}

function validateIsolateAgentRunnerKind(
  value: AgentPropertyType,
  token: Token,
): void {
  if (
    value.type !== "Identifier" ||
    !Object.values(IsolateAgentRunner).includes(
      value.value as IsolateAgentRunnerKind,
    )
  ) {
    throw new Error(
      `ValidationError in agent '${token.value}' (line ${token.line}): Invalid 'isolate'. Expected one of: ${Object.values(
        IsolateAgentRunner,
      ).join(", ")}`,
    );
  }
}

function validateString(value: AgentPropertyType, token: Token): void {
  if (value.type !== "StringLiteral") {
    throw new Error(
      `ValidationError in agent '${token.value}' (line ${token.line}): Expected a string value.`,
    );
  }
}

function validateStringOrEnv(value: AgentPropertyType, token: Token): void {
  if (value.type !== "StringLiteral" && value.type !== "EnvLiteral") {
    throw new Error(
      `ValidationError in agent '${token.value}' (line ${token.line}): Expected a string or env("VAR") value.`,
    );
  }
}

function validateNumber(value: AgentPropertyType, token: Token): void {
  if (value.type !== "NumberLiteral") {
    throw new Error(
      `ValidationError in agent '${token.value}' (line ${token.line}): Expected a numeric value.`,
    );
  }
}

function validateTimeout(value: AgentPropertyType, token: Token): void {
  resolveTimeoutMs(value, token, `in agent '${token.value}'`);
}

function validatePositiveInteger(value: AgentPropertyType, token: Token): void {
  if (
    value.type !== "NumberLiteral" ||
    !Number.isInteger(value.value) ||
    value.value <= 0
  ) {
    throw new Error(
      `ValidationError in agent '${token.value}' (line ${token.line}): Expected a positive integer value.`,
    );
  }
}

function validatePositiveNumber(value: AgentPropertyType, token: Token): void {
  if (
    value.type !== "NumberLiteral" ||
    !Number.isFinite(value.value) ||
    value.value <= 0
  ) {
    throw new Error(
      `ValidationError in agent '${token.value}' (line ${token.line}): Expected a positive number value.`,
    );
  }
}

function validateBoolean(value: AgentPropertyType, token: Token): void {
  if (value.type !== "BooleanLiteral") {
    throw new Error(
      `ValidationError in agent '${token.value}' (line ${token.line}): Expected a boolean value.`,
    );
  }
}

function validateNonNegativeInteger(
  value: AgentPropertyType,
  token: Token,
): void {
  if (
    value.type !== "NumberLiteral" ||
    !Number.isInteger(value.value) ||
    value.value < 0
  ) {
    throw new Error(
      `ValidationError in agent '${token.value}' (line ${token.line}): Expected a non-negative integer value.`,
    );
  }
}

function validateCapabilityList(
  value: AgentPropertyType,
  token: Token,
): void {
  if (value.type !== "CapabilityList") {
    throw new Error(
      `ValidationError in agent '${token.value}' (line ${token.line}): 'capabilities' must be a list of declared capability names.`,
    );
  }
}

function validatePermissionsBlock(
  value: AgentPropertyType,
  token: Token,
): void {
  if (value.type !== "PermissionsBlock") {
    throw new Error(
      `ValidationError in agent '${token.value}' (line ${token.line}): 'permissions' must be a block, for example 'permissions { allow_writes: true }'.`,
    );
  }
}

const REASONING_EFFORTS = ["low", "medium", "high"] as const;

function validateReasoningEffort(value: AgentPropertyType, token: Token): void {
  const isStringOrIdentifier =
    value.type === "StringLiteral" || value.type === "Identifier";

  if (
    !isStringOrIdentifier ||
    !REASONING_EFFORTS.includes(
      String(value.value) as (typeof REASONING_EFFORTS)[number],
    )
  ) {
    throw new Error(
      `ValidationError in agent '${token.value}' (line ${token.line}): Invalid 'reasoning_effort'. Expected one of: ${REASONING_EFFORTS.join(", ")}.`,
    );
  }
}

function validatePermissionMode(value: AgentPropertyType, token: Token): void {
  const isStringOrIdentifier =
    value.type === "StringLiteral" || value.type === "Identifier";

  if (
    !isStringOrIdentifier ||
    !CLAUDE_PERMISSION_MODES.includes(
      String(value.value) as ClaudePermissionMode,
    )
  ) {
    throw new Error(
      `ValidationError in agent '${token.value}' (line ${token.line}): Invalid 'permission_mode'. Expected one of: ${CLAUDE_PERMISSION_MODES.join(", ")}.`,
    );
  }
}

function consumeAgentPropertyName(context: IParserContext): Token {
  const token = context.peek();
  if (token.type === "IDENTIFIER" || token.type === "PROVIDER") {
    return context.advance();
  }
  throw new Error(
    `SyntaxError: Expected property name at line ${token.line}, column ${token.column}`,
  );
}
