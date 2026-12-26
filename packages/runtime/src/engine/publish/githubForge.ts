import type { AgentError } from "../../errors";
import { err, ok, type Result } from "../../result";
import type { FetchLike } from "../github/githubAppAuth";
import { GITHUB_API_VERSION } from "../github/apiVersion";
import { outputTail } from "./git";

const GITHUB_API = "https://api.github.com";
const USER_AGENT = "sam-runtime";

/** Data needed to open one pull request. */
export interface CreatePullRequestInput {
  agentName: string;
  /** `owner/repo`. */
  repository: string;
  title: string;
  body: string;
  head: string;
  base: string;
  /** Open the pull request as a draft. */
  draft?: boolean;
  /** Added once the pull request exists; GitHub creates the missing ones. */
  labels?: string[];
  token?: string;
  /** Injected for tests; defaults to global `fetch`. */
  fetchImpl?: FetchLike;
  /** Injected for tests; defaults to `https://api.github.com`. */
  apiBaseUrl?: string;
}

/** Runtime-owned pull request information. */
export interface PullRequestInfo {
  url: string;
  number?: number;
  /** Whether the pull request was created as a draft. */
  draft: boolean;
}

/**
 * Opens a pull request through the GitHub REST API.
 *
 * @remarks
 * The runtime owns this call. The agent never supplies the branch, the
 * repository or the URL, so a model cannot report a pull request that does not
 * exist.
 */
export async function createGithubPullRequest(
  input: CreatePullRequestInput,
): Promise<Result<PullRequestInfo, AgentError>> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const apiBase = (input.apiBaseUrl ?? GITHUB_API).replace(/\/$/, "");
  const draft = input.draft === true;
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": GITHUB_API_VERSION,
    "User-Agent": USER_AGENT,
    "Content-Type": "application/json",
  };
  if (input.token && input.token.trim().length > 0) {
    headers.Authorization = `Bearer ${input.token}`;
  }

  let response: Response;
  try {
    response = await fetchImpl(
      `${apiBase}/repos/${input.repository}/pulls`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          title: input.title,
          body: input.body,
          head: input.head,
          base: input.base,
          draft,
        }),
      },
    );
  } catch (error) {
    return err({
      code: "PUBLISH_FAILED",
      agentName: input.agentName,
      capability: "forge",
      stage: "pr",
      message: `Could not reach GitHub to open a pull request for agent '${input.agentName}': ${error instanceof Error ? error.message : String(error)}`,
    });
  }

  const raw = await response.text();

  if (!response.ok) {
    return err({
      code: "PUBLISH_FAILED",
      agentName: input.agentName,
      capability: "forge",
      stage: "pr",
      exit_code: response.status,
      output_tail: outputTail(raw),
      message: `GitHub rejected the pull request for agent '${input.agentName}' (HTTP ${response.status}).`,
    });
  }

  let body: { html_url?: unknown; number?: unknown };
  try {
    body = JSON.parse(raw) as { html_url?: unknown; number?: unknown };
  } catch {
    return err({
      code: "PUBLISH_FAILED",
      agentName: input.agentName,
      capability: "forge",
      stage: "pr",
      output_tail: outputTail(raw),
      message: `GitHub returned an invalid response while opening a pull request for agent '${input.agentName}'.`,
    });
  }

  if (typeof body.html_url !== "string" || body.html_url.length === 0) {
    return err({
      code: "PUBLISH_FAILED",
      agentName: input.agentName,
      capability: "forge",
      stage: "pr",
      output_tail: outputTail(raw),
      message: `GitHub did not return a pull request URL for agent '${input.agentName}'.`,
    });
  }

  const number = typeof body.number === "number" ? body.number : undefined;
  if (input.labels?.length) {
    const labelled = await addLabels(fetchImpl, `${apiBase}/repos/${input.repository}/issues/${number}/labels`, headers, input.labels);
    if (!labelled) {
      return err({
        code: "PUBLISH_FAILED",
        agentName: input.agentName,
        capability: "forge",
        stage: "pr",
        message: `The pull request ${body.html_url} was opened for agent '${input.agentName}', but its labels could not be added.`,
      });
    }
  }

  return ok({ url: body.html_url, number, draft });
}

async function addLabels(fetchImpl: FetchLike, url: string, headers: Record<string, string>, labels: string[]): Promise<boolean> {
  try {
    const response = await fetchImpl(url, { method: "POST", headers, body: JSON.stringify({ labels }) });
    return response.ok;
  } catch {
    return false;
  }
}
