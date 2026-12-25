import type z from "zod";
import { providerAdapters } from "../adapters/registry";
import type { AgentError } from "../errors";
import { err, type Result } from "../result";
import type { AgentConfig } from "./agents/agentConfig";
import type { CapabilityConfig } from "./capabilities";
import { providerExecute } from "./httpExecutor";
import type { ProviderConfig } from "./provider/providerConfig";
import { executeRunner } from "./runner/executeRunner";
import type { ExecuteOptions } from "./runner/options";

export { executeRunner } from "./runner/executeRunner";
export type { ExecuteOptions } from "./runner/options";

export async function executeAgent(
  agent: AgentConfig,
  providerMap: Map<string, ProviderConfig>,
  inputPrompt: string,
  schema?: z.ZodTypeAny,
  options?: ExecuteOptions,
  capabilityMap: Map<string, CapabilityConfig> = new Map(),
): Promise<Result<string, AgentError>> {
  if (
    agent.maxInputChars !== undefined &&
    inputPrompt.length > agent.maxInputChars
  ) {
    return err({
      code: "INPUT_TOO_LARGE",
      agentName: agent.name,
      runner: "runner" in agent ? agent.runner : undefined,
      providerName: "provider" in agent ? agent.provider : undefined,
      message: `Input prompt length (${inputPrompt.length} chars) exceeds max_input_chars (${agent.maxInputChars}) for agent '${agent.name}'.`,
      retryable: false,
    });
  }

  if ("runner" in agent) {
    const resolved: CapabilityConfig[] = [];
    for (const name of agent.capabilities ?? []) {
      const capability = capabilityMap.get(name);
      if (!capability) {
        return err({
          code: "CAPABILITY_MISSING",
          agentName: agent.name,
          capability: name,
          message: `Agent '${agent.name}' references capability '${name}', but it was not registered with the runtime.`,
        });
      }
      resolved.push(capability);
    }
    return executeRunner(agent, inputPrompt, schema, options, resolved);
  }

  const provider = providerMap.get(agent.provider);
  if (!provider) {
    return err({
      code: "PROVIDER_NOT_FOUND",
      agentName: agent.name,
      providerName: agent.provider,
      message: `Provider '${agent.provider}' referenced by agent '${agent.name}' was not found.`,
    });
  }

  const strategy = providerAdapters.get(provider.protocol);
  if (!strategy) {
    return err({
      code: "PROVIDER_NOT_SUPPORTED",
      agentName: agent.name,
      protocol: provider.protocol,
      message: `Protocol '${provider.protocol}' is not supported.`,
    });
  }

  const spec = strategy.buildRequest(
    provider,
    agent,
    inputPrompt,
    schema,
    options,
  );
  return providerExecute(
    provider,
    agent,
    strategy,
    spec,
    undefined,
    options?.recordUsage,
    options?.onRetry,
  );
}
