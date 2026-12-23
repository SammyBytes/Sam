import { syntaxError } from "@sam-lang/diagnostics";
import {
  AgentRunner,
  CLAUDE_PERMISSION_MODES,
  type AgentRunnerKind,
  RUNNER_PROFILES,
  type ClaudePermissionMode,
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
import { spanFrom } from "../span";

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
  permissions: validatePermissionsBlock,
  capabilities: validateCapabilityList,
  token_limit: validatePositiveInteger,
  fallback: validateAgentRef,
  on_token_limit: validateOnTokenLimit,
};

/** Every property name accepted inside an `agent` declaration. */
export const AGENT_PROPERTIES: readonly string[] = Object.freeze(
  Object.keys(AGENT_PROPERTY_VALIDATORS),
);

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
  validateAgentProperties(nameToken, properties);

  return {
    type: "AgentDeclaration",
    name: nameToken.value,
    properties,
    span: spanFrom(agentStart, closingBrace),
    nameSpan: spanFrom(nameToken),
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

const PERMISSION_KEYS = new Set([
  "allowed_models",
  "allow_writes",
  "allow_paths",
  "auth",
]);

/** Property names accepted inside a `permissions` block. */
export const PERMISSION_PROPERTIES: readonly string[] = Object.freeze([
  ...PERMISSION_KEYS,
]);

/** Values accepted by `permissions { auth: ... }`. */
export const PERMISSION_AUTH_VALUES = ["session", "api_key"] as const;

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
      syntaxError(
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
    syntaxError(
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
      if (prop.name === "isolate") {
        syntaxError(
          `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'isolate' was removed. Declare a 'vcs' capability with 'mode: worktree' and reference it with 'capabilities: [Name]'.`,
        );
      }
      syntaxError(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): Unknown property '${prop.name}'.`,
      );
    }

    validator(prop.value, agentToken);
    present.add(prop.name);
  }

  validateExecutionTarget(agentToken, present);
  validateCapabilityCompatibility(agentToken, properties);
  validatePromptExclusivity(agentToken, present);
  validateRunnerGuarantees(agentToken, properties);
  validateRunnerSpecificProperties(agentToken, properties);
  validateTokenLimit(agentToken, properties);
}

/** What an agent may say happens at its limit; what `fallback` points to is checked with the whole program. */
function validateTokenLimit(agentToken: Token, properties: AgentPropertyNode[]): void {
  const has = (name: string) => properties.some((prop) => prop.name === name);
  const fail = (why: string): never => syntaxError(`ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): ${why}`);
  for (const name of ["fallback", "on_token_limit"]) {
    if (has(name) && !has("token_limit")) fail(`'${name}' needs a 'token_limit'.`);
  }
  const onLimit = properties.find((prop) => prop.name === "on_token_limit");
  if (has("fallback") && onLimit?.value.value === "warn") {
    fail(`'on_token_limit: "warn"' keeps this agent going, so its 'fallback' would never take over. Keep one of the two.`);
  }
}

function validateAgentRef(value: AgentPropertyType, token: Token): void {
  if (value.type !== "Identifier") {
    syntaxError(`ValidationError in agent '${token.value}' (line ${token.line}): 'fallback' must be the name of another agent (e.g., fallback: Backup).`);
  }
}

function validateOnTokenLimit(value: AgentPropertyType, token: Token): void {
  if (value.type !== "StringLiteral" || (value.value !== "stop" && value.value !== "warn")) {
    syntaxError(`ValidationError in agent '${token.value}' (line ${token.line}): 'on_token_limit' must be "stop" or "warn".`);
  }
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

  if (hasProvider && hasCapabilities) {
    syntaxError(
      `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'capabilities' is only supported for local runner agents.`,
    );
  }
}

function runnerOf(properties: AgentPropertyNode[]): AgentRunnerKind | undefined {
  const runner = properties.find((prop) => prop.name === "runner");
  const name = runner ? String(runner.value.value) : undefined;
  return name !== undefined && name in RUNNER_PROFILES ? (name as AgentRunnerKind) : undefined;
}

/** Holds an agent to what its runner can guarantee; see `RUNNER_PROFILES`. */
function validateRunnerGuarantees(
  agentToken: Token,
  properties: AgentPropertyNode[],
): void {
  const runner = runnerOf(properties);
  if (!runner) return;
  const profile = RUNNER_PROFILES[runner];

  for (const prop of properties) {
    if (profile.refused.includes(prop.name)) {
      syntaxError(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): '${prop.name}' is not supported by runner '${runner}'. Remove it, or use a 'provider' for HTTP models.`,
      );
    }
  }
  if (!profile.properties.includes("permissions")) return;

  const permissions = readPermissions(properties);
  const permissionMode = properties.find(
    (prop) => prop.name === "permission_mode",
  );
  const mode = permissionMode
    ? String(permissionMode.value.value)
    : undefined;

  if (mode && !profile.permissionModes.includes(mode)) {
    syntaxError(
      `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): runner '${runner}' does not have permission_mode '${mode}'. Expected one of: ${profile.permissionModes.join(", ")}.`,
    );
  }

  if (mode && profile.writeModes.includes(mode) && !permissions.allowWrites) {
    syntaxError(
      `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): permission_mode '${mode}' can write to the workspace. Add 'permissions { allow_writes: true }' to acknowledge it, or use 'permission_mode: "plan"'.`,
    );
  }

  if (permissions.allowWrites) {
    if (!permissions.allowPaths || splitCommaList(permissions.allowPaths).length === 0) {
      syntaxError(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'allow_writes: true' needs 'allow_paths' with at least one glob, for example 'allow_paths: "src/**, tests/**"'.`,
      );
    }
    if (!mode) {
      syntaxError(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'allow_writes: true' needs an explicit write-capable 'permission_mode', for example 'permission_mode: "acceptEdits"'.`,
      );
    }
  } else if (permissions.allowPaths !== undefined) {
    syntaxError(
      `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'allow_paths' is only meaningful with 'allow_writes: true'.`,
    );
  }

  // only Claude Code can be told how to sign in; the others use their own session
  if (permissions.auth !== undefined && !profile.properties.includes("bare")) {
    syntaxError(
      `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'permissions { auth }' is not supported by runner '${runner}'.`,
    );
  }

  const model = properties.find((prop) => prop.name === "model");
  if (model?.value.type === "StringLiteral" && permissions.allowedModels) {
    const allowed = splitCommaList(permissions.allowedModels);
    if (!allowed.includes(model.value.value)) {
      syntaxError(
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
    syntaxError(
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

/** Properties some runner acts on, and only there. */
const RUNNER_SPECIFIC = new Set(Object.values(RUNNER_PROFILES).flatMap((profile) => profile.properties));

/** Rejects them on agents whose runner does not, and on HTTP agents. */
function validateRunnerSpecificProperties(
  agentToken: Token,
  properties: AgentPropertyNode[],
): void {
  const runner = runnerOf(properties);
  const own = runner ? RUNNER_PROFILES[runner].properties : [];

  for (const prop of properties) {
    if (RUNNER_SPECIFIC.has(prop.name) && !own.includes(prop.name)) {
      const who = Object.entries(RUNNER_PROFILES).filter(([, profile]) => profile.properties.includes(prop.name)).map(([name]) => `'${name}'`);
      syntaxError(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): '${prop.name}' is only supported by runner ${who.join(" or ")}.`,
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
    syntaxError(
      `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'provider' and 'runner' are mutually exclusive.`,
    );
  }

  if (!hasProvider && !hasRunner) {
    syntaxError(
      `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): Agent must specify either 'provider' or 'runner'.`,
    );
  }

  if (hasProvider) {
    if (present.has("workspace")) {
      syntaxError(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'workspace' is not allowed when using an HTTP 'provider'.`,
      );
    }

    if (!present.has("model")) {
      syntaxError(
        `ValidationError in agent '${agentToken.value}' (line ${agentToken.line}): 'model' is required when using a 'provider'.`,
      );
    }
  }

  if (hasRunner) {
    if (!present.has("workspace")) {
      syntaxError(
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
    syntaxError(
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
    syntaxError(
      `ValidationError in agent '${token.value}' (line ${token.line}): Invalid 'runner'. Expected one of: ${Object.values(AgentRunner).join(", ")}`,
    );
  }
}

function validateProviderRef(value: AgentPropertyType, token: Token): void {
  if (value.type !== "Identifier") {
    syntaxError(
      `ValidationError in agent '${token.value}' (line ${token.line}): 'provider' must be an identifier referencing a declared provider (e.g., provider: Groq).`,
    );
  }
}

function validateString(value: AgentPropertyType, token: Token): void {
  if (value.type !== "StringLiteral") {
    syntaxError(
      `ValidationError in agent '${token.value}' (line ${token.line}): Expected a string value.`,
    );
  }
}

function validateStringOrEnv(value: AgentPropertyType, token: Token): void {
  if (value.type !== "StringLiteral" && value.type !== "EnvLiteral") {
    syntaxError(
      `ValidationError in agent '${token.value}' (line ${token.line}): Expected a string or env("VAR") value.`,
    );
  }
}

function validateNumber(value: AgentPropertyType, token: Token): void {
  if (value.type !== "NumberLiteral") {
    syntaxError(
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
    syntaxError(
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
    syntaxError(
      `ValidationError in agent '${token.value}' (line ${token.line}): Expected a positive number value.`,
    );
  }
}

function validateBoolean(value: AgentPropertyType, token: Token): void {
  if (value.type !== "BooleanLiteral") {
    syntaxError(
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
    syntaxError(
      `ValidationError in agent '${token.value}' (line ${token.line}): Expected a non-negative integer value.`,
    );
  }
}

function validateCapabilityList(
  value: AgentPropertyType,
  token: Token,
): void {
  if (value.type !== "CapabilityList") {
    syntaxError(
      `ValidationError in agent '${token.value}' (line ${token.line}): 'capabilities' must be a list of declared capability names.`,
    );
  }
}

function validatePermissionsBlock(
  value: AgentPropertyType,
  token: Token,
): void {
  if (value.type !== "PermissionsBlock") {
    syntaxError(
      `ValidationError in agent '${token.value}' (line ${token.line}): 'permissions' must be a block, for example 'permissions { allow_writes: true }'.`,
    );
  }
}

const REASONING_EFFORTS = ["low", "medium", "high"] as const;

/** Values accepted by `reasoning_effort`. */
export const REASONING_EFFORT_VALUES: readonly string[] = REASONING_EFFORTS;

function validateReasoningEffort(value: AgentPropertyType, token: Token): void {
  const isStringOrIdentifier =
    value.type === "StringLiteral" || value.type === "Identifier";

  if (
    !isStringOrIdentifier ||
    !REASONING_EFFORTS.includes(
      String(value.value) as (typeof REASONING_EFFORTS)[number],
    )
  ) {
    syntaxError(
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
    syntaxError(
      `ValidationError in agent '${token.value}' (line ${token.line}): Invalid 'permission_mode'. Expected one of: ${CLAUDE_PERMISSION_MODES.join(", ")}.`,
    );
  }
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
