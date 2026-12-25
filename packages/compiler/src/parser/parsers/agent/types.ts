/** What each property's value must look like, on its own. */

import { AgentRunner, CLAUDE_PERMISSION_MODES, type AgentRunnerKind, type ClaudePermissionMode } from "@sam-lang/spec";
import type { AgentPropertyType } from "../../ast";
import type { Token } from "../../../lexer/tokens";
import { resolveTimeoutMs } from "../../duration";
import { REASONING_EFFORTS } from "./keys";
import { failAgent } from "./fail";

// --- Type-specific validators ---
export function validateRunnerKind(value: AgentPropertyType, token: Token): void {
  if (
    value.type !== "Identifier" ||
    !Object.values(AgentRunner).includes(value.value as AgentRunnerKind)
  ) {
    failAgent(token, `Invalid 'runner'. Expected one of: ${Object.values(AgentRunner).join(", ")}`);
  }
}

export function validateProviderRef(value: AgentPropertyType, token: Token): void {
  if (value.type !== "Identifier") {
    failAgent(token, `'provider' must be an identifier referencing a declared provider (e.g., provider: Groq).`);
  }
}

export function validateAgentRef(value: AgentPropertyType, token: Token): void {
  if (value.type !== "Identifier") {
    failAgent(token, `'fallback' must be the name of another agent (e.g., fallback: Backup).`);
  }
}

export function validateString(value: AgentPropertyType, token: Token): void {
  if (value.type !== "StringLiteral") {
    failAgent(token, `Expected a string value.`);
  }
}

export function validateStringOrEnv(value: AgentPropertyType, token: Token): void {
  if (value.type !== "StringLiteral" && value.type !== "EnvLiteral") {
    failAgent(token, `Expected a string or env("VAR") value.`);
  }
}

export function validateNumber(value: AgentPropertyType, token: Token): void {
  if (value.type !== "NumberLiteral") {
    failAgent(token, `Expected a numeric value.`);
  }
}

export function validateTimeout(value: AgentPropertyType, token: Token): void {
  resolveTimeoutMs(value, token, `in agent '${token.value}'`);
}

export function validatePositiveInteger(value: AgentPropertyType, token: Token): void {
  if (
    value.type !== "NumberLiteral" ||
    !Number.isInteger(value.value) ||
    value.value <= 0
  ) {
    failAgent(token, `Expected a positive integer value.`);
  }
}

export function validatePositiveNumber(value: AgentPropertyType, token: Token): void {
  if (
    value.type !== "NumberLiteral" ||
    !Number.isFinite(value.value) ||
    value.value <= 0
  ) {
    failAgent(token, `Expected a positive number value.`);
  }
}

export function validateNonNegativeInteger(
  value: AgentPropertyType,
  token: Token,
): void {
  if (
    value.type !== "NumberLiteral" ||
    !Number.isInteger(value.value) ||
    value.value < 0
  ) {
    failAgent(token, `Expected a non-negative integer value.`);
  }
}

export function validateBoolean(value: AgentPropertyType, token: Token): void {
  if (value.type !== "BooleanLiteral") {
    failAgent(token, `Expected a boolean value.`);
  }
}

export function validateCapabilityList(
  value: AgentPropertyType,
  token: Token,
): void {
  if (value.type !== "CapabilityList") {
    failAgent(token, `'capabilities' must be a list of declared capability names.`);
  }
}

export function validatePermissionsBlock(
  value: AgentPropertyType,
  token: Token,
): void {
  if (value.type !== "PermissionsBlock") {
    failAgent(token, `'permissions' must be a block, for example 'permissions { allow_writes: true }'.`);
  }
}

export function validateReasoningEffort(value: AgentPropertyType, token: Token): void {
  const isStringOrIdentifier =
    value.type === "StringLiteral" || value.type === "Identifier";

  if (
    !isStringOrIdentifier ||
    !REASONING_EFFORTS.includes(
      String(value.value) as (typeof REASONING_EFFORTS)[number],
    )
  ) {
    failAgent(token, `Invalid 'reasoning_effort'. Expected one of: ${REASONING_EFFORTS.join(", ")}.`);
  }
}

export function validatePermissionMode(value: AgentPropertyType, token: Token): void {
  const isStringOrIdentifier =
    value.type === "StringLiteral" || value.type === "Identifier";

  if (
    !isStringOrIdentifier ||
    !CLAUDE_PERMISSION_MODES.includes(
      String(value.value) as ClaudePermissionMode,
    )
  ) {
    failAgent(token, `Invalid 'permission_mode'. Expected one of: ${CLAUDE_PERMISSION_MODES.join(", ")}.`);
  }
}

export function validateOnTokenLimit(value: AgentPropertyType, token: Token): void {
  if (value.type !== "StringLiteral" || (value.value !== "stop" && value.value !== "warn")) {
    failAgent(token, `'on_token_limit' must be "stop" or "warn".`);
  }
}
