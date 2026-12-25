import type { AgentConfig } from "../engine/agents/agentConfig";
import type { AgentError } from "../errors";
import { err, ok, type Result } from "../result";
import type { DataGuard } from "./guard";

/** What may be sent to a model for one call: the prompt and the agent's instructions. */
export async function shield(
  guard: DataGuard,
  agent: AgentConfig,
  inputPrompt: string,
): Promise<Result<{ agent: AgentConfig; prompt: string }, AgentError>> {
  const prompt = await guard.outbound(inputPrompt);
  const instructions = agent.systemPrompt === undefined ? undefined : await guard.outbound(agent.systemPrompt);
  const failure = !prompt.ok ? prompt.error : instructions?.ok === false ? instructions.error : undefined;
  if (failure !== undefined) {
    return err({ code: "DATA_PROTECTION_FAILED", agentName: agent.name, message: `Agent '${agent.name}' was not called. ${failure}` });
  }
  return ok({
    agent: instructions?.ok ? { ...agent, systemPrompt: instructions.value } : agent,
    prompt: prompt.value!,
  });
}
