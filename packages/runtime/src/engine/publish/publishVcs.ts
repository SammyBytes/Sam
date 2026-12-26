import type { AgentError } from "../../errors";
import { err, ok, type Result } from "../../result";
import type {
  ForgeCapabilityConfig,
  ForgeSessionInfo,
  VcsCapabilityConfig,
} from "../capabilities";
import type { FetchLike } from "../github/githubAppAuth";
import {
  githubTokenEnv,
  repositoryFromRemote,
} from "../github/githubAppAuth";
import type { WorktreeSession } from "../worktree/worktreeManager";
import { createGithubPullRequest } from "./githubForge";
import {
  commitAll,
  hasCommitsAhead,
  outputTail,
  pushBranch,
  runGit,
  type GitCommandOptions,
} from "./git";

/** Data needed to publish a worktree. */
export interface PublishVcsInput {
  agentName: string;
  vcs: VcsCapabilityConfig;
  forge?: ForgeCapabilityConfig;
  session: WorktreeSession;
  /** Raw agent output, used only for optional commit and PR text. */
  output: string;
  env: Record<string, string | undefined>;
  /** True when the GitHub App adapter already added push credentials. */
  appAuth?: boolean;
  signal?: AbortSignal;
  fetchImpl?: FetchLike;
  apiBaseUrl?: string;
}

/** Runtime-owned metadata produced by a successful publish. */
export interface PublishVcsOutcome {
  forge?: ForgeSessionInfo;
}

/** Reads optional text fields from the agent JSON without failing the publish. */
function readAgentFields(output: string): Record<string, unknown> {
  try {
    const cleaned = output.replace(/^```json\s*|\s*```$/g, "").trim();
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function textField(
  fields: Record<string, unknown>,
  name: string,
): string | undefined {
  const value = fields[name];
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

function publishError(
  input: PublishVcsInput,
  stage: "commit" | "push" | "pr",
  message: string,
): AgentError {
  return {
    code: "PUBLISH_FAILED",
    agentName: input.agentName,
    capability: stage === "pr" ? "forge" : "vcs",
    stage,
    worktree: {
      path: input.session.worktreePath,
      branch: input.session.branch,
    },
    message,
  };
}

function resolveBaseBranch(
  input: PublishVcsInput,
  options: GitCommandOptions,
): Result<string, AgentError> {
  if (input.vcs.base && input.vcs.base !== "HEAD") {
    return ok(input.vcs.base);
  }

  const branch = runGit(
    ["rev-parse", "--abbrev-ref", "HEAD"],
    input.session.repoRoot,
    options,
  );
  const name = branch.stdout.trim();

  if (branch.exitCode !== 0 || name.length === 0 || name === "HEAD") {
    return err(
      publishError(
        input,
        "pr",
        `Cannot determine the base branch for vcs '${input.vcs.name}'. Set 'base' to a branch name.`,
      ),
    );
  }

  return ok(name);
}

function resolveRepository(
  input: PublishVcsInput,
  options: GitCommandOptions,
): Result<string, AgentError> {
  if (input.forge?.repository) return ok(input.forge.repository);

  const remote = runGit(
    ["remote", "get-url", "origin"],
    input.session.repoRoot,
    options,
  );
  if (remote.exitCode !== 0) {
    return err(
      publishError(
        input,
        "pr",
        `Cannot read 'origin' for forge '${input.forge?.name ?? "forge"}': ${outputTail(remote.stderr)}`,
      ),
    );
  }

  const repository = repositoryFromRemote(remote.stdout);
  if (!repository) {
    return err(
      publishError(
        input,
        "pr",
        `Cannot derive a GitHub repository from '${remote.stdout.trim()}'. Set 'repository' on forge '${input.forge?.name ?? "forge"}'.`,
      ),
    );
  }

  return ok(repository);
}

/**
 * Commits, pushes and opens a pull request for a finished worktree.
 *
 * @remarks
 * Only the runtime decides the branch, the remote and the pull request URL.
 * The agent output can contribute `commit_message`, `pr_title`, `pr_body` and
 * `summary`, but it never controls where the changes go.
 */
export async function publishVcs(
  input: PublishVcsInput,
): Promise<Result<PublishVcsOutcome, AgentError>> {
  const publish = input.vcs.publish ?? "none";
  if (publish === "none") return ok({});

  const token = input.env.GH_TOKEN ?? input.env.GITHUB_TOKEN;
  const gitEnv =
    !input.appAuth && token
      ? { ...input.env, ...githubTokenEnv(token, input.env) }
      : input.env;
  const options: GitCommandOptions = {
    env: gitEnv,
    signal: input.signal,
  };
  const fields = readAgentFields(input.output);
  const commitMessage =
    textField(fields, "commit_message") ??
    `sam: changes from ${input.agentName}`;

  const committed = commitAll(
    input.session,
    input.agentName,
    commitMessage,
    options,
  );
  if (!committed.ok) return committed;

  const ahead = hasCommitsAhead(input.session, options);
  if (!ahead.ok) return ahead;
  if (!ahead.value) {
    return err(
      publishError(
        input,
        "commit",
        `No changes to publish for agent '${input.agentName}'.`,
      ),
    );
  }

  if (publish === "commit") return ok({});

  const pushed = pushBranch(input.session, input.agentName, options);
  if (!pushed.ok) return pushed;

  if (publish === "push") return ok({});

  if (!input.forge) {
    return err({
      code: "CAPABILITY_MISSING",
      agentName: input.agentName,
      capability: "forge",
      message: `vcs '${input.vcs.name}' uses 'publish: pr', but agent '${input.agentName}' has no forge capability.`,
    });
  }

  if (input.forge.provider !== "github") {
    return err({
      code: "PUBLISH_FAILED",
      agentName: input.agentName,
      capability: "forge",
      stage: "pr",
      message: `forge provider '${input.forge.provider}' is not supported by agent '${input.agentName}'.`,
    });
  }

  const base = resolveBaseBranch(input, options);
  if (!base.ok) return base;

  const repository = resolveRepository(input, options);
  if (!repository.ok) return repository;

  if (input.forge.auth !== "none" && !token) {
    return err({
      code: "PUBLISH_FAILED",
      agentName: input.agentName,
      capability: "forge",
      stage: "pr",
      worktree: {
        path: input.session.worktreePath,
        branch: input.session.branch,
      },
      message: `No GitHub token available to open a pull request for agent '${input.agentName}'. Set GH_TOKEN or configure forge auth.`,
    });
  }

  const title =
    textField(fields, "pr_title") ?? commitMessage.split("\n")[0] ?? commitMessage;
  const body = textField(fields, "pr_body") ?? textField(fields, "summary") ?? "";

  const pullRequest = await createGithubPullRequest({
    agentName: input.agentName,
    repository: repository.value,
    title,
    body,
    head: input.session.branch,
    base: base.value,
    draft: input.vcs.draft === true,
    labels: input.vcs.labels,
    token,
    fetchImpl: input.fetchImpl,
    apiBaseUrl: input.apiBaseUrl,
  });
  if (!pullRequest.ok) return pullRequest;

  return ok({
    forge: {
      pr_url: pullRequest.value.url,
      number: pullRequest.value.number,
      draft: pullRequest.value.draft,
    },
  });
}
