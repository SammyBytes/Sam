/** Rules that look at several properties together. */

import type { AgentPropertyNode, SamEdition } from "../../ast";
import type { Token } from "../../../lexer/tokens";
import { AGENT_PROPERTY_VALIDATORS } from "./properties";
import { validateRunnerGuarantees, validateRunnerSpecificProperties } from "./runnerRules";
import { failAgent } from "./fail";

// --- Orchestration and validation logic for agent properties ---
export function validateAgentProperties(
  agentToken: Token,
  properties: AgentPropertyNode[],
  edition: SamEdition,
): void {
  const present = new Set<string>();

  for (const prop of properties) {
    const validator = Object.hasOwn(AGENT_PROPERTY_VALIDATORS, prop.name) ? AGENT_PROPERTY_VALIDATORS[prop.name] : undefined;

    if (!validator) {
      if (prop.name === "isolate") {
        failAgent(agentToken, `'isolate' was removed. Declare a 'vcs' capability with 'mode: worktree' and reference it with 'capabilities: [Name]'.`);
      }
      failAgent(agentToken, `Unknown property '${prop.name}'.`);
    }

    validator(prop.value, agentToken);
    present.add(prop.name);
  }

  validateExecutionTarget(agentToken, present);
  validateCapabilityCompatibility(agentToken, properties);
  validatePromptExclusivity(agentToken, present);
  validateRunnerGuarantees(agentToken, properties, edition);
  validateRunnerSpecificProperties(agentToken, properties);
  validateTokenLimit(agentToken, properties);
}

// --- Business logic validators for specific properties ---
function validateExecutionTarget(
  agentToken: Token,
  present: Set<string>,
): void {
  const hasProvider = present.has("provider");
  const hasRunner = present.has("runner");

  if (hasProvider && hasRunner) {
    failAgent(agentToken, `'provider' and 'runner' are mutually exclusive.`);
  }

  if (!hasProvider && !hasRunner) {
    failAgent(agentToken, `Agent must specify either 'provider' or 'runner'.`);
  }

  if (hasProvider) {
    if (present.has("workspace")) {
      failAgent(agentToken, `'workspace' is not allowed when using an HTTP 'provider'.`);
    }

    if (!present.has("model")) {
      failAgent(agentToken, `'model' is required when using a 'provider'.`);
    }
  }

  if (hasRunner) {
    if (!present.has("workspace")) {
      failAgent(agentToken, `Missing required property 'workspace' for local runner.`);
    }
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
    failAgent(agentToken, `'capabilities' is only supported for local runner agents.`);
  }
}

function validatePromptExclusivity(
  agentToken: Token,
  present: Set<string>,
): void {
  if (present.has("system_prompt") && present.has("system_prompt_file")) {
    failAgent(agentToken, `'system_prompt' and 'system_prompt_file' are mutually exclusive.`);
  }
}

/** What an agent may say happens at its limit; what `fallback` points to is checked with the whole program. */
function validateTokenLimit(agentToken: Token, properties: AgentPropertyNode[]): void {
  const has = (name: string) => properties.some((prop) => prop.name === name);
  const fail = (why: string): never => failAgent(agentToken, why);
  for (const name of ["fallback", "on_token_limit"]) {
    if (has(name) && !has("token_limit")) fail(`'${name}' needs a 'token_limit'.`);
  }
  const onLimit = properties.find((prop) => prop.name === "on_token_limit");
  if (has("fallback") && onLimit?.value.value === "warn") {
    fail(`'on_token_limit: "warn"' keeps this agent going, so its 'fallback' would never take over. Keep one of the two.`);
  }
}
