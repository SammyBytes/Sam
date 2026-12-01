import { timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export interface GithubAppManifestOptions {
  name: string;
  homepage: string;
  redirectUrl: string;
  description?: string;
}

export interface GithubAppManifest {
  name: string;
  url: string;
  description?: string;
  redirect_url: string;
  public: false;
  default_permissions: Record<string, "read" | "write">;
  default_events: string[];
}

/**
 * Permissions Sam needs: push branches, open pull requests, read issues.
 * Everything else stays at no access.
 */
export function buildManifest(
  options: GithubAppManifestOptions,
): GithubAppManifest {
  return {
    name: options.name,
    url: options.homepage,
    ...(options.description ? { description: options.description } : {}),
    redirect_url: options.redirectUrl,
    public: false,
    default_permissions: {
      contents: "write",
      pull_requests: "write",
      issues: "read",
      metadata: "read",
    },
    default_events: [],
  };
}

/**
 * Serves a page that auto-submits the manifest as a POST to GitHub, which is
 * the only supported way to start the manifest flow.
 */
export function renderManifestPage(
  manifest: GithubAppManifest,
  state: string,
  actionBase: string = "https://github.com/settings/apps/new",
): string {
  const action = `${actionBase}?state=${encodeURIComponent(state)}`;
  const manifestLiteral = JSON.stringify(JSON.stringify(manifest));
  const formAction = action.replace(/"/g, "&quot;");

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Create the Sam GitHub App</title></head>
<body>
  <p>Redirecting to GitHub to create the app…</p>
  <form id="manifest-form" action="${formAction}" method="post">
    <input type="hidden" id="manifest" name="manifest">
    <noscript><button type="submit">Continue</button></noscript>
  </form>
  <script>
    document.getElementById("manifest").value = ${manifestLiteral};
    document.getElementById("manifest-form").submit();
  </script>
</body>
</html>`;
}

export function statesMatch(expected: string, actual: string | null): boolean {
  if (!actual) return false;

  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);
  if (expectedBuffer.length !== actualBuffer.length) return false;

  return timingSafeEqual(expectedBuffer, actualBuffer);
}

export type ManifestCallback =
  | { ok: true; code: string }
  | { ok: false; error: string };

export function parseManifestCallback(
  params: URLSearchParams,
  expectedState: string,
): ManifestCallback {
  const githubError = params.get("error");
  if (githubError) {
    const description = params.get("error_description");
    return {
      ok: false,
      error: description ? `${githubError}: ${description}` : githubError,
    };
  }

  if (!statesMatch(expectedState, params.get("state"))) {
    return { ok: false, error: "State mismatch; ignoring the callback." };
  }

  const code = params.get("code");
  if (!code) {
    return { ok: false, error: "GitHub did not send a manifest code." };
  }

  return { ok: true, code };
}

/**
 * Adds missing keys to a dotenv file without overwriting existing values.
 * Returns the keys that were appended.
 */
export function upsertEnvFile(
  filePath: string,
  entries: Record<string, string>,
): string[] {
  const existing = fs.existsSync(filePath)
    ? fs.readFileSync(filePath, "utf8")
    : "";
  const lines = existing.length > 0 ? existing.split(/\r?\n/) : [];
  while (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }

  const present = new Set(
    lines
      .map((line) => /^([A-Z0-9_]+)=/.exec(line)?.[1])
      .filter((key): key is string => Boolean(key)),
  );

  const added: string[] = [];
  for (const [key, value] of Object.entries(entries)) {
    if (present.has(key)) continue;
    lines.push(`${key}=${value}`);
    added.push(key);
  }

  if (added.length > 0) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, `${lines.join("\n")}\n`, { mode: 0o600 });
  }

  return added;
}
