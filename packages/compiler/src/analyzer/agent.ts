import { RETRY_LIMIT } from "@sam-lang/spec";
import type { Diagnostic } from "@sam-lang/diagnostics";
import type { AgentNode, AgentPropertyNode } from "../parser/ast";
import {
  ABSURD_TIMEOUT_MS,
  MAX_TOKENS_CEILING,
  MAX_TOKENS_FLOOR,
  REASONING_TOKEN_FLOOR,
} from "./limits";

/**
 * Runs every agent-level lint rule.
 *
 * @param agent - Parsed agent declaration.
 * @returns Diagnostics for the agent's properties.
 */
export function analyzeAgent(agent: AgentNode): Diagnostic[] {
  const properties = new Map(
    agent.properties.map((property) => [property.name, property]),
  );
  const diagnostics: Diagnostic[] = [];

  const model = properties.get("model");
  if (model?.value.type === "StringLiteral") {
    diagnostics.push({
      code: "lint/hardcoded-model",
      severity: "warning",
      message: `Agent '${agent.name}' hardcodes the model '${model.value.value}'.`,
      span: model.span,
      help: "Use an environment variable or a provider so the model can change per environment.",
    });
  }

  const timeout = properties.get("timeout");
  if (
    timeout?.value.type === "DurationLiteral" &&
    timeout.value.value > ABSURD_TIMEOUT_MS
  ) {
    diagnostics.push({
      code: "lint/absurd-timeout",
      severity: "warning",
      message: `Agent '${agent.name}' declares a timeout above one hour.`,
      span: timeout.span,
      help: "Use a value under 60m unless the task genuinely needs more time.",
    });
  }

  const maxTokens = properties.get("max_tokens");
  const maxTokensValue =
    maxTokens?.value.type === "NumberLiteral"
      ? maxTokens.value.value
      : undefined;

  if (maxTokensValue !== undefined && maxTokens !== undefined) {
    if (maxTokensValue > MAX_TOKENS_CEILING) {
      diagnostics.push({
        code: "lint/absurd-max-tokens",
        severity: "warning",
        message: `Agent '${agent.name}' declares max_tokens: ${maxTokensValue}, above the ${MAX_TOKENS_CEILING} ceiling most models accept.`,
        span: maxTokens.span,
        help: "Lower max_tokens to the output limit of the models you actually use.",
      });
    } else if (maxTokensValue < MAX_TOKENS_FLOOR) {
      diagnostics.push({
        code: "lint/absurd-max-tokens",
        severity: "warning",
        message: `Agent '${agent.name}' declares max_tokens: ${maxTokensValue}, too small to return a schema-shaped answer.`,
        span: maxTokens.span,
        help: `Use at least ${MAX_TOKENS_FLOOR} tokens, or omit max_tokens to use the model default.`,
      });
    }
  }

  const effort = properties.get("reasoning_effort");
  const effortValue = readEffort(effort);
  if (
    effort !== undefined &&
    effortValue !== undefined &&
    (effortValue === "medium" || effortValue === "high") &&
    maxTokensValue !== undefined &&
    maxTokensValue < REASONING_TOKEN_FLOOR
  ) {
    diagnostics.push({
      code: "lint/reasoning-budget",
      severity: "warning",
      message: `Agent '${agent.name}' asks for ${effortValue} reasoning with max_tokens: ${maxTokensValue}, which reasoning tokens can exhaust.`,
      span: effort.span,
      help: `Raise max_tokens to at least ${REASONING_TOKEN_FLOOR} or lower reasoning_effort.`,
    });
  }

  const retries = properties.get("retries");
  if (
    retries?.value.type === "NumberLiteral" &&
    retries.value.value > RETRY_LIMIT
  ) {
    diagnostics.push({
      code: "lint/retries-clamped",
      severity: "warning",
      message: `Agent '${agent.name}' declares retries: ${retries.value.value}, but the runtime clamps retries to ${RETRY_LIMIT}.`,
      span: retries.span,
      help: `Set retries to ${RETRY_LIMIT} or fewer so the declaration matches behavior.`,
    });
  }

  return diagnostics;
}

/** Reads `reasoning_effort` as a string, accepting both literal forms. */
function readEffort(property: AgentPropertyNode | undefined): string | undefined {
  if (
    property?.value.type === "StringLiteral" ||
    property?.value.type === "Identifier"
  ) {
    return String(property.value.value);
  }

  return undefined;
}
