import { runCheck } from "../../builtins/check";
import type { AgentError } from "../../errors";
import { err, ok, type Result } from "../../result";
import type { LocalAgentConfig } from "../agents/agentConfig";
import type { ForgeSessionInfo } from "../capabilities";
import { publishVcs } from "../publish/publishVcs";
import { publishEnv } from "../secrets";
import { checkWriteScope, validateWriteScope } from "../worktree/writeScope";
import type { ExecuteOptions } from "./options";
import type { RunPolicy } from "./policy";
import type { FailureStage, Workspace } from "./workspace";

/** Hard limit applied to each `verify` command. */
const VERIFY_TIMEOUT_MS = 300_000;

export interface Delivery {
  workspace: Workspace;
  policy: RunPolicy;
  /** Set when publishing as a GitHub App. */
  githubEnv: Record<string, string> | null;
  options?: ExecuteOptions;
}

/** After the agent answered: check what it wrote, verify it, then publish. */
export async function deliver(delivery: Delivery, answer: string): Promise<Result<string, AgentError>> {
  try {
    return await checkAndPublish(delivery, answer);
  } catch (error) {
    // whatever threw, the copy is still closed by its `keep` policy
    return delivery.workspace.fail(unexpected(delivery.workspace.agent, error), "agent-failure");
  }
}

function unexpected(agent: LocalAgentConfig, error: unknown): AgentError {
  return {
    code: "EXECUTION_ERROR",
    agentName: agent.name,
    runner: agent.runner,
    exitCode: 0,
    stderr: error instanceof Error ? error.message : String(error),
    message: `Could not finish the work of agent '${agent.name}'.`,
  };
}

async function checkAndPublish(delivery: Delivery, answer: string): Promise<Result<string, AgentError>> {
  const { workspace } = delivery;
  const failed = (error: AgentError, stage: FailureStage) => workspace.fail(error, stage);

  const scope = writeScope(workspace);
  if (!scope.ok) return failed(scope.error, "agent-failure");
  const verified = await verify(delivery);
  if (!verified.ok) return failed(verified.error, "post-agent-failure");
  const published = await publish(delivery, answer);
  if (!published.ok) return failed(published.error, "post-agent-failure");
  return workspace.succeed(answer, published.value.forge);
}

/** A writing agent must have stayed inside `allow_paths`. */
function writeScope({ agent, session, turn }: Workspace): Result<void, AgentError> {
  if (!agent.allowWrites) return ok(undefined);
  const failure = (message: string) => err<AgentError>({ code: "WRITE_SCOPE_CHECK_FAILED", agentName: agent.name, workspace: agent.workspace, message });
  if (!session) return failure(`Agent '${agent.name}' allows writes but is not running in an isolated worktree.`);

  const allowed = agent.allowPaths ?? "";
  try {
    const scope = turn?.changedPaths
      ? checkWriteScope(agent.name, turn.changedPaths(), allowed)
      : validateWriteScope(agent.name, agent.workspace, allowed, session.baseCommit);
    return scope.ok ? ok(undefined) : scope;
  } catch (error) {
    return failure(`Could not inspect changes in '${agent.workspace}': ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function verify({ workspace, policy, options }: Delivery): Promise<Result<void, AgentError>> {
  const { agent } = workspace;
  const vcs = policy.vcs;
  for (const command of vcs?.verify ?? []) {
    const check = await runCheck({ command, cwd: agent.workspace, timeoutMs: VERIFY_TIMEOUT_MS }, { signal: options?.signal });
    if (check.ok) continue;
    return err({
      code: "CAPABILITY_ERROR",
      agentName: agent.name,
      capability: vcs!.name,
      outcome: "rejected",
      command,
      exit_code: check.exit_code,
      output_tail: check.output_tail,
      worktree: workspace.info,
      message: `Verification failed before publish: '${command}' exited with code ${check.exit_code}.`,
    });
  }
  return ok(undefined);
}

async function publish({ workspace, policy, githubEnv, options }: Delivery, output: string): Promise<Result<{ forge?: ForgeSessionInfo }, AgentError>> {
  const { vcs, forge } = policy;
  if (!vcs || !workspace.ownCopy || (vcs.publish ?? "none") === "none") return ok({});
  return publishVcs({
    agentName: workspace.agent.name,
    vcs,
    forge,
    session: workspace.ownCopy,
    output,
    env: publishEnv(process.env, githubEnv ?? {}),
    appAuth: Boolean(githubEnv),
    signal: options?.signal,
    fetchImpl: options?.forgeFetch,
    apiBaseUrl: options?.forgeApiBaseUrl,
  });
}
