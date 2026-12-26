import fs from "node:fs";
import type { AgentError } from "../../errors";
import { err, ok, type Result } from "../../result";
import type { LocalAgentConfig } from "../agents/agentConfig";
import type { ForgeSessionInfo, VcsCapabilityConfig } from "../capabilities";
import type { SharedTurn } from "../worktree/sharedWorktree";
import { createWorktreeManager, type WorktreeSession } from "../worktree/worktreeManager";
import type { ExecuteOptions } from "./options";

/** When a run failed, which decides whether its copy is worth keeping. */
export type FailureStage = "pre-run" | "agent-failure" | "post-agent-failure";

/** Where one agent call works, and how that place is closed. */
export interface Workspace {
  /** The agent, pointed at the directory it must work in. */
  agent: LocalAgentConfig;
  info?: { path: string; branch: string };
  /** The isolated copy, when there is one. */
  session?: { baseCommit: string };
  /** The copy made for this call alone. Only this one is ever published. */
  ownCopy?: WorktreeSession;
  turn?: SharedTurn;
  /** Closes after a failure; a teardown error never hides the original one. */
  fail(error: AgentError, stage: FailureStage): Result<never, AgentError>;
  succeed<T>(value: T, forge?: ForgeSessionInfo): Result<T, AgentError>;
}

/**
 * `share: run` takes a turn on the run's one copy; `mode: worktree` creates one
 * for this call; otherwise the agent works where it was declared.
 *
 * @param held - Lets the caller release the turn however the call ends.
 */
export async function openWorkspace(
  held: { turn?: SharedTurn },
  agent: LocalAgentConfig,
  vcs: VcsCapabilityConfig | undefined,
  options: ExecuteOptions | undefined,
): Promise<Result<Workspace, AgentError>> {
  const taken = await takeTurn(agent, vcs, options);
  if (!taken.ok) return taken;
  const turn = (held.turn = taken.value);

  const manager = createWorktreeManager(agent, options?.signal, vcs?.mode === "worktree" && !turn ? { mode: "worktree", root: vcs.root, base: vcs.base } : {});
  const prepared = await manager.prepare();
  if (!prepared.ok) return prepared;

  const session = turn ?? prepared.value ?? undefined;
  const info = session ? { path: session.worktreePath, branch: session.branch } : undefined;
  const directory = turn?.workspace ?? prepared.value?.worktreePath;
  const keepPolicy = vcs?.keep ?? "on-success";

  return ok({
    agent: directory ? { ...agent, workspace: directory } : agent,
    info,
    session,
    ownCopy: prepared.value ?? undefined,
    turn,
    fail(error, stage) {
      turn?.finish(false);
      const keep = stage === "post-agent-failure" ? keepPolicy !== "never" : keepPolicy === "always";
      if (!manager.dispose(keep).ok) return err(error);
      const enriched = { ...error } as AgentError & { worktree?: { path: string; branch: string } };
      if (info && fs.existsSync(info.path)) enriched.worktree = { ...info };
      else delete enriched.worktree;
      return err(enriched);
    },
    succeed(value, forge) {
      turn?.finish(true);
      manager.dispose(keepPolicy !== "never");
      if (!info) return ok(value, { forge });
      return ok(value, { vcs: { ...info, kept: fs.existsSync(info.path) }, forge });
    },
  });
}

async function takeTurn(
  agent: LocalAgentConfig,
  vcs: VcsCapabilityConfig | undefined,
  options: ExecuteOptions | undefined,
): Promise<Result<SharedTurn | undefined, AgentError>> {
  if (!vcs) return ok(undefined);
  const refuse = (message: string) => err<AgentError>({ code: "CAPABILITY_ERROR", agentName: agent.name, capability: vcs.name, message });

  if (vcs.share !== "run" || vcs.mode !== "worktree") {
    // without `share: run` a directory copy would have nothing to tell what it holds
    return vcs.provider === "directory" ? refuse(`vcs '${vcs.name}' uses 'provider: directory', which requires 'share: run'.`) : ok(undefined);
  }
  const copies = vcs.provider === "directory" ? options?.directories : options?.shared;
  if (!copies) return refuse(`vcs '${vcs.name}' uses 'share: run', which needs a runtime.`);
  // what gets published starts from a commit, never from work the user had not saved there
  const base = (vcs.publish ?? "none") === "none" ? vcs.base : (vcs.base ?? "HEAD");
  return copies.turn(agent.name, agent.workspace, { root: vcs.root, base, writes: Boolean(agent.allowWrites) });
}
