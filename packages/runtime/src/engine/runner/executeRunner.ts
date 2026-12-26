import type z from "zod";
import { askProcess } from "../../adapters/processAdapter";
import { runnerAdapters } from "../../adapters/registry";
import type { AgentError } from "../../errors";
import { err, ok, type Result } from "../../result";
import type { LocalAgentConfig } from "../agents/agentConfig";
import type { CapabilityConfig } from "../capabilities";
import type { Filter } from "../../mcp/filter";
import { inputTooLarge } from "./inputSize";
import type { SharedTurn } from "../worktree/sharedWorktree";
import { deliver } from "./delivery";
import { githubIdentity } from "./identity";
import type { ExecuteOptions } from "./options";
import { runPolicy } from "./policy";
import { openWorkspace } from "./workspace";
import { withWriteNotice } from "./writeNotice";

export async function executeRunner(
  agent: LocalAgentConfig,
  inputPrompt: string,
  schema?: z.ZodTypeAny,
  options?: ExecuteOptions,
  capabilities: CapabilityConfig[] = [],
): Promise<Result<string, AgentError>> {
  const held: { turn?: SharedTurn } = {};
  let filter: Filter | undefined;
  try {
    const granted = (agent.capabilities ?? []).filter((entry) => entry.includes("."));
    if (granted.length > 0) {
      // never silently run an agent without tools its program gave it
      if (agent.runner !== "claude" || !options?.toolFilter) return toolsUnavailable(agent);
      filter = options.toolFilter(agent.name, granted);
    }
    const equipped = filter ? { ...agent, mcp: { configPath: filter.configPath, toolNames: filter.toolNames } } : agent;
    return await runInWorkspace(held, equipped, inputPrompt, schema, options, capabilities);
  } finally {
    filter?.close();
    // however the call ended, the next agent must get its turn; a turn already closed ignores this
    held.turn?.finish(false);
  }
}

async function runInWorkspace(
  held: { turn?: SharedTurn },
  agent: LocalAgentConfig,
  prompt: string,
  schema: z.ZodTypeAny | undefined,
  options: ExecuteOptions | undefined,
  capabilities: CapabilityConfig[],
): Promise<Result<string, AgentError>> {
  const adapter = runnerAdapters.get(agent.runner);
  if (!adapter) {
    return err({ code: "RUNNER_NOT_SUPPORTED", agentName: agent.name, runner: agent.runner, message: `Runner '${agent.runner}' is not supported.` });
  }
  const policy = runPolicy(agent.name, capabilities);
  if (!policy.ok) return policy;
  const opened = await openWorkspace(held, agent, policy.value.vcs, options);
  if (!opened.ok) return opened;
  const workspace = opened.value;

  const refused = modelRefusal(workspace.agent);
  if (refused) return workspace.fail(refused, "pre-run");
  const githubEnv = await githubIdentity(agent.name, policy.value, workspace.agent.workspace);
  if (!githubEnv.ok) return workspace.fail(githubEnv.error, "pre-run");

  const input = withWriteNotice(workspace.agent, prompt);
  const ask = recorded(workspace.agent.name, options, (text) => askProcess(adapter, { agent: workspace.agent, prompt: text, schema, env: githubEnv.value ?? {}, options }));
  const answer = await ask(input);
  if (!answer.ok) return workspace.fail(answer.error, "agent-failure");
  const askAgain = async (failure: string) => {
    const safe = options?.protect ? await options.protect(failure) : ok(failure);
    if (!safe.ok) return safe;
    const next = `${input}\n\n${safe.value}`;
    const tooLarge = inputTooLarge(workspace.agent, next);
    if (tooLarge) return err(tooLarge);
    return ask(next);
  };
  return deliver({ workspace, policy: policy.value, githubEnv: githubEnv.value, options, askAgain }, answer.value);
}

type Ask = (prompt: string) => Promise<Result<string, AgentError>>;

/** Once an agent is asked again, each of its calls goes to the audit record, the first one too. */
function recorded(agent: string, options: ExecuteOptions | undefined, ask: Ask): Ask {
  let calls = 0;
  let first: [string, Result<string, AgentError>];

  return async (prompt) => {
    const result = await ask(prompt);
    calls++;
    if (calls === 1) first = [prompt, result];
    else {
      if (calls === 2) await options?.recorder?.attempt(agent, 1, ...first);
      await options?.recorder?.attempt(agent, calls, prompt, result);
    }
    return result;
  };
}

function toolsUnavailable(agent: LocalAgentConfig): Result<never, AgentError> {
  return err({ code: "RUNNER_NOT_SUPPORTED", agentName: agent.name, runner: agent.runner, message: `Agent '${agent.name}' cannot be given MCP tools here.` });
}

/** `allowed_models`, checked after `env()` has been expanded. */
function modelRefusal(agent: LocalAgentConfig): AgentError | undefined {
  if (agent.allowedModels === undefined || !agent.model) return undefined;
  const allowed = agent.allowedModels.split(",").map((item) => item.trim()).filter(Boolean);
  if (allowed.includes(agent.model)) return undefined;
  return {
    code: "MODEL_NOT_ALLOWED",
    agentName: agent.name,
    model: agent.model,
    allowedModels: allowed,
    message: `Model '${agent.model}' is not in allowed_models (${allowed.join(", ")}) for agent '${agent.name}'.`,
  };
}
