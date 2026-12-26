import type { AgentError } from "../../errors";
import type { AgentConfig } from "../agents/agentConfig";

/** `max_input_chars`, applied to every prompt an agent is sent. */
export function inputTooLarge(agent: AgentConfig, prompt: string): AgentError | undefined {
  if (agent.maxInputChars === undefined || prompt.length <= agent.maxInputChars) return undefined;
  return {
    code: "INPUT_TOO_LARGE",
    agentName: agent.name,
    runner: "runner" in agent ? agent.runner : undefined,
    providerName: "provider" in agent ? agent.provider : undefined,
    message: `Input prompt length (${prompt.length} chars) exceeds max_input_chars (${agent.maxInputChars}) for agent '${agent.name}'.`,
    retryable: false,
  };
}
