import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import type { AgentError } from "../../errors";
import { err, ok, type Result } from "../../result";
import { GITHUB_API_VERSION } from "./apiVersion";

const GITHUB_API = "https://api.github.com";
const USER_AGENT = "sam-github-app";

export interface GithubAppCredentials {
  appId: string;
  privateKey: string;
  /** Optional: discovered from the repository when omitted. */
  installationId?: string;
  /** Optional: owner/repo used to discover the installation. */
  repository?: string;
}

export interface GithubAppIdentity {
  appId: string;
  slug: string;
  /** Numeric GitHub user id of `<slug>[bot]`, not the App ID. */
  userId: string;
  /** e.g. `sam[bot]` */
  login: string;
  /** e.g. `363373233+sam[bot]@users.noreply.github.com` */
  email: string;
}

export interface GithubAppToken extends GithubAppIdentity {
  token: string;
  expiresAt: string;
}

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

function base64url(value: string | Buffer): string {
  return (typeof value === "string" ? Buffer.from(value) : value).toString(
    "base64url",
  );
}

/**
 * Builds the short-lived JWT that authenticates as the GitHub App itself.
 * GitHub rejects `iat` in the future and caps `exp` at ten minutes.
 */
export function createAppJwt(
  appId: string,
  privateKey: string,
  nowMs: number = Date.now(),
): string {
  const issuedAt = Math.floor(nowMs / 1000) - 60;
  const expiresAt = Math.floor(nowMs / 1000) + 540;

  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({ iat: issuedAt, exp: expiresAt, iss: appId }),
  );
  const signingInput = `${header}.${payload}`;

  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  const signature = signer.sign(privateKey, "base64url");

  return `${signingInput}.${signature}`;
}

/**
 * Extracts `owner/repo` from an HTTPS or SSH GitHub remote URL.
 */
export function repositoryFromRemote(remote: string): string | null {
  const trimmed = remote.trim().replace(/\.git$/, "");

  const ssh = /^git@[^:]+:(.+)$/.exec(trimmed);
  if (ssh) return ssh[1] ?? null;

  const https = /^https?:\/\/[^/]+\/(.+)$/.exec(trimmed);
  if (https) return https[1] ?? null;

  return null;
}

function readPrivateKey(env: Record<string, string | undefined>): string | null {
  const inline = env.SAM_GITHUB_APP_PRIVATE_KEY;
  if (inline && inline.trim().length > 0) {
    // Allow single-line secrets that store real newlines as "\n".
    return inline.includes("\\n") ? inline.replace(/\\n/g, "\n") : inline;
  }

  const file = env.SAM_GITHUB_APP_PRIVATE_KEY_FILE;
  if (file && file.trim().length > 0) {
    return readFileSync(file, "utf8");
  }

  return null;
}

/**
 * Reads app credentials from the environment. Returns `null` when no app is
 * configured, so callers can fall back to whatever git/gh already uses.
 */
export function readGithubAppCredentials(
  env: Record<string, string | undefined> = process.env,
): Result<GithubAppCredentials | null, AgentError> {
  const appId = env.SAM_GITHUB_APP_ID?.trim();
  const hasKey =
    Boolean(env.SAM_GITHUB_APP_PRIVATE_KEY?.trim()) ||
    Boolean(env.SAM_GITHUB_APP_PRIVATE_KEY_FILE?.trim());
  const installationId = env.SAM_GITHUB_APP_INSTALLATION_ID?.trim();
  const repository = env.SAM_GITHUB_APP_REPOSITORY?.trim();

  if (!appId && !hasKey) {
    return ok(null);
  }

  if (!appId) {
    return err({
      code: "GITHUB_APP_AUTH_FAILED",
      message:
        "SAM_GITHUB_APP_ID is required when configuring a GitHub App for Sam.",
    });
  }

  if (!hasKey) {
    return err({
      code: "GITHUB_APP_AUTH_FAILED",
      message:
        "Set SAM_GITHUB_APP_PRIVATE_KEY_FILE (path) or SAM_GITHUB_APP_PRIVATE_KEY (PEM) for the GitHub App.",
    });
  }

  let privateKey: string;
  try {
    privateKey = readPrivateKey(env) ?? "";
  } catch (error) {
    return err({
      code: "GITHUB_APP_AUTH_FAILED",
      message: `Could not read the GitHub App private key: ${
        error instanceof Error ? error.message : String(error)
      }`,
    });
  }

  if (privateKey.trim().length === 0) {
    return err({
      code: "GITHUB_APP_AUTH_FAILED",
      message: "The GitHub App private key is empty.",
    });
  }

  return ok({
    appId,
    privateKey,
    installationId: installationId || undefined,
    repository: repository || undefined,
  });
}

async function githubFetch(
  path: string,
  jwt: string,
  fetchImpl: FetchLike,
  init?: RequestInit,
): Promise<Response> {
  return fetchImpl(`${GITHUB_API}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${jwt}`,
      "X-GitHub-Api-Version": GITHUB_API_VERSION,
      "User-Agent": USER_AGENT,
      ...(init?.headers ?? {}),
    },
  });
}

async function responseError(
  response: Response,
  action: string,
): Promise<AgentError> {
  let detail = "";
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body.message === "string") detail = `: ${body.message}`;
  } catch {
    // Ignore a non-JSON body; the status code still explains the failure.
  }

  return {
    code: "GITHUB_APP_AUTH_FAILED",
    statusCode: response.status,
    message: `GitHub App request failed while ${action} (HTTP ${response.status})${detail}`,
  };
}

async function resolveInstallationId(
  credentials: GithubAppCredentials,
  jwt: string,
  fetchImpl: FetchLike,
): Promise<Result<string, AgentError>> {
  if (credentials.installationId) {
    return ok(credentials.installationId);
  }

  if (!credentials.repository) {
    return err({
      code: "GITHUB_APP_AUTH_FAILED",
      message:
        "Set SAM_GITHUB_APP_INSTALLATION_ID or SAM_GITHUB_APP_REPOSITORY so Sam can find the GitHub App installation.",
    });
  }

  const response = await githubFetch(
    `/repos/${credentials.repository}/installation`,
    jwt,
    fetchImpl,
  );

  if (!response.ok) {
    return err(await responseError(response, "resolving the installation"));
  }

  const body = (await response.json()) as { id?: number | string };
  if (body.id === undefined) {
    return err({
      code: "GITHUB_APP_AUTH_FAILED",
      message: "GitHub did not return an installation id for this repository.",
    });
  }

  return ok(String(body.id));
}

async function resolveSlug(
  jwt: string,
  fetchImpl: FetchLike,
): Promise<Result<string, AgentError>> {
  // Always ask GitHub: a cached or configured slug goes stale when the app is
  // renamed, and the old value resolves to a bot user that no longer exists.
  const response = await githubFetch("/app", jwt, fetchImpl);
  if (!response.ok) {
    return err(await responseError(response, "reading the app slug"));
  }

  const body = (await response.json()) as { slug?: unknown };
  if (typeof body.slug !== "string" || body.slug.length === 0) {
    return err({
      code: "GITHUB_APP_AUTH_FAILED",
      message: "GitHub did not return a slug for this app.",
    });
  }

  return ok(body.slug);
}

/**
 * The commit noreply address uses the bot user's numeric id, not the App ID.
 * Looking it up avoids commits that push fine but are never linked to the app.
 */
async function resolveBotUserId(
  slug: string,
  fetchImpl: FetchLike,
): Promise<Result<string, AgentError>> {
  const login = `${slug}[bot]`;
  // This is a public endpoint; an App JWT is not accepted as a user token.
  const response = await fetchImpl(
    `${GITHUB_API}/users/${encodeURIComponent(login)}`,
    {
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": GITHUB_API_VERSION,
        "User-Agent": USER_AGENT,
      },
    },
  );

  if (!response.ok) {
    return err(await responseError(response, "reading the bot user id"));
  }

  const body = (await response.json()) as { id?: unknown };
  if (typeof body.id !== "number") {
    return err({
      code: "GITHUB_APP_AUTH_FAILED",
      message: `GitHub did not return a user id for '${login}'.`,
    });
  }

  return ok(String(body.id));
}

/**
 * Exchanges the app JWT for a one-hour installation token.
 */
export async function mintInstallationToken(
  credentials: GithubAppCredentials,
  fetchImpl: FetchLike = fetch,
): Promise<Result<GithubAppToken, AgentError>> {
  const jwt = createAppJwt(credentials.appId, credentials.privateKey);

  const installationId = await resolveInstallationId(
    credentials,
    jwt,
    fetchImpl,
  );
  if (!installationId.ok) return installationId;

  const slug = await resolveSlug(jwt, fetchImpl);
  if (!slug.ok) return slug;

  const userId = await resolveBotUserId(slug.value, fetchImpl);
  if (!userId.ok) return userId;

  const response = await githubFetch(
    `/app/installations/${installationId.value}/access_tokens`,
    jwt,
    fetchImpl,
    { method: "POST" },
  );

  if (!response.ok) {
    return err(await responseError(response, "creating an installation token"));
  }

  const body = (await response.json()) as {
    token?: unknown;
    expires_at?: unknown;
  };

  if (typeof body.token !== "string" || body.token.length === 0) {
    return err({
      code: "GITHUB_APP_AUTH_FAILED",
      message: "GitHub did not return an installation token.",
    });
  }

  const login = `${slug.value}[bot]`;
  return ok({
    appId: credentials.appId,
    slug: slug.value,
    userId: userId.value,
    login,
    email: `${userId.value}+${login}@users.noreply.github.com`,
    token: body.token,
    expiresAt:
      typeof body.expires_at === "string" ? body.expires_at : "unknown",
  });
}

/**
 * Environment a child process needs to act as the app: `gh` auth through
 * `GH_TOKEN`, commit identity, and an HTTPS auth header for `git push`.
 *
 * The header is injected through Git's `GIT_CONFIG_*` environment instead of a
 * credential helper so it never touches disk and is scoped to this process.
 */
export function githubAppEnv(
  token: GithubAppToken,
  baseEnv: Record<string, string | undefined> = process.env,
): Record<string, string> {
  const existingCount = Number.parseInt(baseEnv.GIT_CONFIG_COUNT ?? "0", 10);
  const count = Number.isFinite(existingCount) ? existingCount : 0;
  const basic = Buffer.from(`x-access-token:${token.token}`).toString("base64");

  return {
    GH_TOKEN: token.token,
    GIT_AUTHOR_NAME: token.login,
    GIT_AUTHOR_EMAIL: token.email,
    GIT_COMMITTER_NAME: token.login,
    GIT_COMMITTER_EMAIL: token.email,
    GIT_CONFIG_COUNT: String(count + 1),
    [`GIT_CONFIG_KEY_${count}`]: "http.https://github.com/.extraheader",
    [`GIT_CONFIG_VALUE_${count}`]: `AUTHORIZATION: basic ${basic}`,
  };
}

/**
 * Builds the environment needed for `git push` with a personal token.
 *
 * @remarks
 * Git does not read `GH_TOKEN` on its own. The scoped extraheader lets an
 * HTTPS GitHub remote authenticate without embedding the token in the URL.
 */
export function githubTokenEnv(
  token: string,
  baseEnv: Record<string, string | undefined> = process.env,
): Record<string, string> {
  const existingCount = Number.parseInt(baseEnv.GIT_CONFIG_COUNT ?? "0", 10);
  const count = Number.isFinite(existingCount) ? existingCount : 0;
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");

  return {
    GH_TOKEN: token,
    GIT_CONFIG_COUNT: String(count + 1),
    [`GIT_CONFIG_KEY_${count}`]: "http.https://github.com/.extraheader",
    [`GIT_CONFIG_VALUE_${count}`]: `AUTHORIZATION: basic ${basic}`,
  };
}

export interface ResolveGithubAppOptions {
  cwd?: string;
  repository?: string;
  fetchImpl?: FetchLike;
}

const TOKEN_REFRESH_SKEW_MS = 5 * 60 * 1000;

let cachedToken: {
  key: string;
  token: GithubAppToken;
  expiresAtMs: number;
} | null = null;

/** Visible for tests and for callers that rotate credentials mid-process. */
export function clearGithubAppTokenCache(): void {
  cachedToken = null;
}

function tokenExpiryMs(token: GithubAppToken): number {
  const parsed = Date.parse(token.expiresAt);
  return Number.isFinite(parsed)
    ? parsed
    : Date.now() + 50 * 60 * 1000;
}

function discoverRepository(cwd?: string): string | undefined {
  if (!cwd) return undefined;

  try {
    const proc = Bun.spawnSync({
      cmd: ["git", "remote", "get-url", "origin"],
      cwd,
      stdout: "pipe",
      stderr: "pipe",
    });
    if (proc.exitCode !== 0) return undefined;

    return repositoryFromRemote(proc.stdout.toString()) ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * Returns environment overrides for a child process, or `null` when no app is
 * configured. A configured but broken app fails the run instead of silently
 * falling back to the user's own account.
 */
export async function resolveGithubAppEnv(
  env: Record<string, string | undefined> = process.env,
  options: ResolveGithubAppOptions = {},
): Promise<Result<Record<string, string> | null, AgentError>> {
  const credentials = readGithubAppCredentials(env);
  if (!credentials.ok) return credentials;
  if (credentials.value === null) return ok(null);

  const repository =
    credentials.value.repository ??
    options.repository ??
    discoverRepository(options.cwd);

  const cacheKey = [
    credentials.value.appId,
    credentials.value.installationId ?? "",
    repository ?? "",
  ].join(":");

  if (
    cachedToken &&
    cachedToken.key === cacheKey &&
    cachedToken.expiresAtMs - Date.now() > TOKEN_REFRESH_SKEW_MS
  ) {
    return ok(githubAppEnv(cachedToken.token, env));
  }

  const token = await mintInstallationToken(
    { ...credentials.value, repository },
    options.fetchImpl,
  );
  if (!token.ok) return token;

  cachedToken = {
    key: cacheKey,
    token: token.value,
    expiresAtMs: tokenExpiryMs(token.value),
  };

  return ok(githubAppEnv(token.value, env));
}
