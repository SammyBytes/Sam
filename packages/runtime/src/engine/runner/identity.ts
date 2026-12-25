import type { AgentError } from "../../errors";
import { err, ok, type Result } from "../../result";
import { resolveGithubAppEnv } from "../github/githubAppAuth";
import type { RunPolicy } from "./policy";

/** The GitHub App environment a publish runs under, or `null` without an app. */
export async function githubIdentity(agentName: string, { vcs, forge }: RunPolicy, cwd: string): Promise<Result<Record<string, string> | null, AgentError>> {
  const usesApp = vcs?.publish === "pr" && forge !== undefined && (forge.auth === undefined || forge.auth === "auto" || forge.auth === "app");
  if (!usesApp) return ok(null);

  const env = await resolveGithubAppEnv(process.env, { cwd });
  if (!env.ok) return err({ ...env.error, agentName: env.error.agentName ?? agentName });
  if (forge.auth === "app" && !env.value) {
    return err({
      code: "CAPABILITY_ERROR",
      agentName,
      capability: forge.name,
      message: `forge '${forge.name}' uses 'auth: app', but SAM_GITHUB_APP_* is not configured for agent '${agentName}'.`,
    });
  }
  return env;
}
