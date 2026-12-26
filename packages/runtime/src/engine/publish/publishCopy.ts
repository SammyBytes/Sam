import { runCheck } from "../../builtins/check";
import type { AgentError } from "../../errors";
import type { DataGuard } from "../../privacy/guard";
import { err, ok, type Result } from "../../result";
import type { CapabilityConfig, ForgeCapabilityConfig, VcsCapabilityConfig } from "../capabilities";
import type { FetchLike } from "../github/githubAppAuth";
import type { Recorder } from "../recorder";
import { githubIdentity } from "../runner/identity";
import { publishEnv } from "../secrets";
import type { SharedWorktrees } from "../worktree/sharedWorktree";
import { denied, type Confirm, type PublishOutcome, type PublishText } from "./destination";
import { publishVcs } from "./publishVcs";

/** Hard limit applied to each `verify` command. */
const VERIFY_TIMEOUT_MS = 300_000;

export interface PublishHost {
  capabilities: ReadonlyMap<string, CapabilityConfig>;
  shared: SharedWorktrees;
  guard: DataGuard;
  forgeFetch?: FetchLike;
  forgeApiBaseUrl?: string;
  /** The folder a `document` is written in. */
  workspace?: string;
  confirm: Confirm;
  /** `[approval] required`: ask for every destination, whatever it declares. */
  requireApproval?: boolean;
  recorder?: Recorder;
}

/**
 * Publishes the run's shared copy: only the commits of its agents, only after
 * `verify`, and only by Sam. No model holds the token, the branch or the URL.
 */
export async function publishCopy(host: PublishHost, vcs: VcsCapabilityConfig, text: PublishText, signal?: AbortSignal): Promise<PublishOutcome> {
  const { name } = vcs;
  const actor = `publish ${name}`;
  const refuse = (message: string) => err<AgentError>({ code: "CAPABILITY_ERROR", agentName: actor, capability: name, message });

  if (vcs.share !== "run" || (vcs.publish ?? "none") === "none") {
    return refuse(`'publish ${name}' needs a vcs with 'share: run' and 'publish'.`);
  }
  const forges = [...host.capabilities.values()].filter((item): item is ForgeCapabilityConfig => item.kind === "forge");
  if (vcs.publish === "pr" && (forges.length !== 1 || forges[0]!.provider !== "github")) {
    return refuse(`'publish ${name}' opens a pull request, which needs exactly one 'github' forge.`);
  }

  const lent = await host.shared.lend();
  try {
    if (lent.copies.length !== 1) {
      return refuse(lent.copies.length === 0 ? `No agent has worked in '${name}' yet, so there is nothing to publish.` : `Agents worked in more than one repository: 'publish ${name}' cannot tell which to publish.`);
    }
    const copy = lent.copies[0]!;
    if (copy.carriesUnsavedWork()) {
      return refuse(`The copy starts from work you had not committed, which would be published. Commit or stash it and run again.`);
    }

    const verified = await verify(host, vcs, copy.worktreePath, actor, signal);
    if (!verified.ok) return verified;
    // only what the agents committed is published, not what `verify` left behind
    copy.reset();

    const policy = { vcs, forge: forges[0] };
    const identity = await githubIdentity(actor, policy, copy.worktreePath);
    if (!identity.ok) return identity;

    // the text leaves the machine, so marked values stay as placeholders
    const title = await host.guard.outbound(text.title);
    const body = await host.guard.outbound(text.body);
    if (!title.ok || !body.ok) return err({ code: "DATA_PROTECTION_FAILED", agentName: actor, message: "The data protector failed, so nothing was published." });

    const files = copy.changedFiles();
    if (files.length > 0 && (vcs.approve || host.requireApproval)) {
      const what = { title: title.value, body: body.value, publish: vcs.publish, files };
      if (!(await host.confirm(`Publish '${name}'?`, what, signal))) return denied(name);
    }

    const published = await publishVcs({
      agentName: actor,
      ...policy,
      session: copy,
      output: JSON.stringify({ commit_message: title.value, pr_title: title.value, pr_body: body.value }),
      env: publishEnv(process.env, identity.value ?? {}),
      appAuth: Boolean(identity.value),
      signal,
      fetchImpl: host.forgeFetch,
      apiBaseUrl: host.forgeApiBaseUrl,
    });
    if (!published.ok) return published;
    const forge = published.value.forge;
    // a pull request when one was opened, otherwise the branch that holds the commits
    return ok({ location: forge?.pr_url ?? copy.branch, forge }, { forge });
  } finally {
    lent.release();
  }
}

async function verify({ recorder }: PublishHost, vcs: VcsCapabilityConfig, cwd: string, actor: string, signal?: AbortSignal): Promise<Result<void, AgentError>> {
  for (const command of vcs.verify ?? []) {
    let output = "";
    const check = await runCheck({ command, cwd, timeoutMs: VERIFY_TIMEOUT_MS }, { signal, onOutput: (whole) => (output = whole) });
    await recorder?.verify({ command, attempt: 1, result: check, output });
    if (check.ok) continue;
    return err({
      code: "CAPABILITY_ERROR",
      agentName: actor,
      capability: vcs.name,
      outcome: "rejected",
      command,
      exit_code: check.exit_code,
      output_tail: check.output_tail,
      message: `Verification failed before publish: '${command}' exited with code ${check.exit_code}.`,
    });
  }
  return ok(undefined);
}
