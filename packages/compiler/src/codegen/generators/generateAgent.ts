import { RUNNER_PROFILES, type AgentRunnerKind } from "@sam-lang/spec";
import type { AgentNode, AgentPropertyNode } from "../../parser/ast";
import { formatStringOrEnv } from "../helper";
import {
  loadSystemPromptFile,
  SystemPromptFileError,
} from "../systemPromptFile";

export interface GenerateAgentOptions {
  /** Absolute directory of the `.sb` source file, used for `system_prompt_file`. */
  sourceDir?: string;
  /** Edition `2027`: what `permissions` does not grant is denied, and said so. */
  denyByDefault?: boolean;
}

export function getPropertyValue<TValue>(
  prop?: AgentPropertyNode,
): TValue | undefined {
  if (!prop) return undefined;
  return prop.value.value as TValue;
}

/**
 * Resolves a `timeout` property to milliseconds.
 *
 * @remarks
 * `DurationLiteral` already stores milliseconds (`60s` -> 60000). A bare
 * `NumberLiteral` is the legacy seconds form (validated to a sane range), so it
 * is multiplied once, here.
 */
function resolveTimeoutMs(prop?: AgentPropertyNode): number | undefined {
  if (!prop) return undefined;
  if (prop.value.type === "DurationLiteral") return prop.value.value;
  if (prop.value.type === "NumberLiteral") return prop.value.value * 1000;
  return undefined;
}

export function generateAgent(
  agentNode: AgentNode,
  options: GenerateAgentOptions = {},
): string {
  const props = new Map(agentNode.properties.map((prop) => [prop.name, prop]));

  const providerProp = props.get("provider");
  const runnerProp = props.get("runner");
  const workspaceProp = props.get("workspace");
  const modelProp = props.get("model");
  const systemPromptProp = props.get("system_prompt");
  const systemPromptFileProp = props.get("system_prompt_file");
  const maxTokens = getPropertyValue<number>(props.get("max_tokens"));
  const maxInputChars = getPropertyValue<number>(props.get("max_input_chars"));
  const retries = getPropertyValue<number>(props.get("retries"));
  const reasoningEffort = getPropertyValue<string>(
    props.get("reasoning_effort"),
  );
  const temperature = getPropertyValue<number>(props.get("temperature"));
  const timeoutMs = resolveTimeoutMs(props.get("timeout"));

  // Claude Code runner options. They are only emitted for local runners.
  const permissionMode = getPropertyValue<string>(props.get("permission_mode"));
  const maxTurns = getPropertyValue<number>(props.get("max_turns"));
  const fallbackModelProp = props.get("fallback_model");
  const allowedToolsProp = props.get("allowed_tools");
  const disallowedToolsProp = props.get("disallowed_tools");
  const maxBudgetUsd = getPropertyValue<number>(props.get("max_budget_usd"));
  const bare = getPropertyValue<boolean>(props.get("bare"));
  const capabilitiesProp = props.get("capabilities");
  const capabilities =
    capabilitiesProp?.value.type === "CapabilityList"
      ? capabilitiesProp.value.value
      : undefined;
  const permissionsProp = props.get("permissions");
  const permissions =
    permissionsProp?.value.type === "PermissionsBlock"
      ? permissionsProp.value.value
      : undefined;
  const allowWrites = permissions?.allowWrites;
  const allowPaths = permissions?.allowPaths;
  const granted = [["allowCommands", permissions?.allowCommands], ["allowWeb", permissions?.allowWeb]] as const;
  const allowedModels = permissions?.allowedModels;
  const auth = permissions?.auth;

  const configFields: string[] = [`name: ${JSON.stringify(agentNode.name)}`];

  if (providerProp !== undefined) {
    const providerName = getPropertyValue(providerProp) as string | undefined;
    if (!providerName) {
      throw new Error(
        `CodegenError: Missing provider identifier in agent '${agentNode.name}'`,
      );
    }
    if (!modelProp) {
      throw new Error(
        `CodegenError: Missing required property 'model' in agent '${agentNode.name}'`,
      );
    }

    configFields.push(`provider: ${JSON.stringify(providerName)}`);
    configFields.push(`model: ${formatStringOrEnv(modelProp.value)}`);
  } else {
    const runner = getPropertyValue(runnerProp) as string | undefined;
    if (!runner) {
      throw new Error(
        `CodegenError: Missing required property 'runner' in agent '${agentNode.name}'`,
      );
    }
    if (!workspaceProp || !workspaceProp.value.value) {
      throw new Error(
        `CodegenError: Missing required property 'workspace' in agent '${agentNode.name}'`,
      );
    }
    configFields.push(`runner: ${JSON.stringify(runner)}`);
    configFields.push(`workspace: ${formatStringOrEnv(workspaceProp.value)}`);

    if (capabilities !== undefined) {
      configFields.push(`capabilities: ${JSON.stringify(capabilities)}`);
    }

    if (modelProp !== undefined) {
      configFields.push(`model: ${formatStringOrEnv(modelProp.value)}`);
    }

    if (permissionMode !== undefined) {
      configFields.push(`permissionMode: ${JSON.stringify(permissionMode)}`);
    }

    if (RUNNER_PROFILES[runner as AgentRunnerKind]?.properties.includes("permissions")) {
      if (allowWrites !== undefined) {
        configFields.push(`allowWrites: ${allowWrites}`);
      }
      if (allowPaths !== undefined) {
        configFields.push(`allowPaths: ${JSON.stringify(allowPaths)}`);
      }
      // left out, the runtime does as it did before 2027
      for (const [field, value] of granted) {
        if (value || options.denyByDefault) configFields.push(`${field}: ${value === true}`);
      }
      if (allowedModels !== undefined) {
        configFields.push(`allowedModels: ${JSON.stringify(allowedModels)}`);
      }
      if (auth !== undefined) {
        configFields.push(`auth: ${JSON.stringify(auth)}`);
      }
    }

    if (maxTurns !== undefined) {
      configFields.push(`maxTurns: ${maxTurns}`);
    }

    if (fallbackModelProp !== undefined) {
      configFields.push(
        `fallbackModel: ${formatStringOrEnv(fallbackModelProp.value)}`,
      );
    }

    if (allowedToolsProp !== undefined) {
      configFields.push(
        `allowedTools: ${formatStringOrEnv(allowedToolsProp.value)}`,
      );
    }

    if (disallowedToolsProp !== undefined) {
      configFields.push(
        `disallowedTools: ${formatStringOrEnv(disallowedToolsProp.value)}`,
      );
    }

    if (maxBudgetUsd !== undefined) {
      configFields.push(`maxBudgetUsd: ${maxBudgetUsd}`);
    }

    if (bare !== undefined) {
      configFields.push(`bare: ${bare}`);
    }
  }

  if (systemPromptProp !== undefined) {
    configFields.push(
      `systemPrompt: ${formatStringOrEnv(systemPromptProp.value)}`,
    );
  } else if (systemPromptFileProp !== undefined) {
    const filePath = getPropertyValue(systemPromptFileProp);
    if (typeof filePath !== "string" || !filePath) {
      throw new SystemPromptFileError(
        `Invalid 'system_prompt_file' in agent '${agentNode.name}'.`,
      );
    }
    if (!options.sourceDir) {
      throw new SystemPromptFileError(
        `Agent '${agentNode.name}' uses 'system_prompt_file', but no source directory was provided to codegen.`,
      );
    }

    const prompt = loadSystemPromptFile(filePath, options.sourceDir);
    configFields.push(`systemPrompt: ${JSON.stringify(prompt)}`);
  }

  if (temperature !== undefined) {
    configFields.push(`temperature: ${temperature}`);
  }

  if (maxTokens !== undefined) {
    configFields.push(`maxTokens: ${maxTokens}`);
  }

  if (maxInputChars !== undefined) {
    configFields.push(`maxInputChars: ${maxInputChars}`);
  }

  if (retries !== undefined) {
    configFields.push(`retries: ${retries}`);
  }

  if (reasoningEffort !== undefined) {
    configFields.push(`reasoningEffort: ${JSON.stringify(reasoningEffort)}`);
  }

  const tokenLimit = getPropertyValue<number>(props.get("token_limit"));
  if (tokenLimit !== undefined) {
    configFields.push(`tokenLimit: ${tokenLimit}`);
  }
  for (const [name, field] of [["fallback", "fallback"], ["on_token_limit", "onTokenLimit"]] as const) {
    const value = getPropertyValue<string>(props.get(name));
    if (value !== undefined) configFields.push(`${field}: ${JSON.stringify(value)}`);
  }

  if (timeoutMs !== undefined) {
    configFields.push(`timeout: ${timeoutMs}`);
  }

  return `{ ${configFields.join(", ")} }`;
}
