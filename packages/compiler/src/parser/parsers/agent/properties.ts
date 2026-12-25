/** Which properties an agent has, and how each is checked. */

import type { AgentPropertyType } from "../../ast";
import type { Token } from "../../../lexer/tokens";
import { validateRunnerKind, validateProviderRef, validateAgentRef, validateString, validateStringOrEnv, validateNumber, validateTimeout, validatePositiveInteger, validatePositiveNumber, validateNonNegativeInteger, validateBoolean, validateCapabilityList, validatePermissionsBlock, validateReasoningEffort, validatePermissionMode, validateOnTokenLimit } from "./types";

type AgentPropertyValidator = (
  value: AgentPropertyType,
  agentToken: Token,
) => void;

export const AGENT_PROPERTY_VALIDATORS: Record<string, AgentPropertyValidator> = {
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
