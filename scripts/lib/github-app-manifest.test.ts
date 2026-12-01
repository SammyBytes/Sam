import { afterEach, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildManifest,
  parseManifestCallback,
  renderManifestPage,
  statesMatch,
  upsertEnvFile,
} from "./github-app-manifest";

const tempDirs: string[] = [];

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sam-manifest-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("buildManifest", () => {
  test("requests only the permissions Sam needs", () => {
    const manifest = buildManifest({
      name: "Sam",
      homepage: "https://github.com/SammyBytes/Sam",
      redirectUrl: "http://127.0.0.1:38080/callback",
    });

    expect(manifest.name).toBe("Sam");
    expect(manifest.public).toBe(false);
    expect(manifest.redirect_url).toBe("http://127.0.0.1:38080/callback");
    expect(manifest.default_permissions).toEqual({
      contents: "write",
      pull_requests: "write",
      issues: "read",
      metadata: "read",
    });
    expect(manifest.default_events).toEqual([]);
  });
});

describe("renderManifestPage", () => {
  test("auto-submits the manifest to GitHub for the given account", () => {
    const manifest = buildManifest({
      name: "Sam",
      homepage: "https://github.com/SammyBytes/Sam",
      redirectUrl: "http://127.0.0.1:38080/callback",
    });

    const html = renderManifestPage(manifest, "state-123");

    expect(html).toContain('method="post"');
    expect(html).toContain("https://github.com/settings/apps/new?state=state-123");
    expect(html).toContain('name="manifest"');
    expect(html).toContain("manifest-form");
    expect(html).toContain("default_permissions");
  });

  test("uses the organization endpoint when provided", () => {
    const manifest = buildManifest({
      name: "Sam",
      homepage: "https://example.com",
      redirectUrl: "http://127.0.0.1:38080/callback",
    });

    const html = renderManifestPage(
      manifest,
      "s",
      "https://github.com/organizations/acme/settings/apps/new",
    );

    expect(html).toContain("/organizations/acme/settings/apps/new");
  });
});

describe("statesMatch", () => {
  test("accepts only the expected state", () => {
    expect(statesMatch("abc", "abc")).toBe(true);
    expect(statesMatch("abc", "abd")).toBe(false);
    expect(statesMatch("abc", "abcd")).toBe(false);
    expect(statesMatch("abc", null)).toBe(false);
  });
});

describe("parseManifestCallback", () => {
  test("returns the code when the state matches", () => {
    const params = new URLSearchParams({ code: "temp-code", state: "abc" });
    expect(parseManifestCallback(params, "abc")).toEqual({
      ok: true,
      code: "temp-code",
    });
  });

  test("rejects a state mismatch", () => {
    const params = new URLSearchParams({ code: "temp-code", state: "wrong" });
    const result = parseManifestCallback(params, "abc");
    expect(result.ok).toBe(false);
  });

  test("rejects a missing code", () => {
    const params = new URLSearchParams({ state: "abc" });
    const result = parseManifestCallback(params, "abc");
    expect(result.ok).toBe(false);
  });

  test("surfaces a GitHub error", () => {
    const params = new URLSearchParams({
      error: "access_denied",
      error_description: "The user denied the request",
    });
    expect(parseManifestCallback(params, "abc")).toEqual({
      ok: false,
      error: "access_denied: The user denied the request",
    });
  });
});

describe("upsertEnvFile", () => {
  test("creates the file with mode 600 and trailing newline", () => {
    const file = path.join(tempDir(), ".env");

    const added = upsertEnvFile(file, {
      SAM_GITHUB_APP_ID: "123",
      SAM_GITHUB_APP_SLUG: "sam",
    });

    expect(added).toEqual(["SAM_GITHUB_APP_ID", "SAM_GITHUB_APP_SLUG"]);
    expect(fs.readFileSync(file, "utf8")).toBe(
      "SAM_GITHUB_APP_ID=123\nSAM_GITHUB_APP_SLUG=sam\n",
    );
    if (process.platform !== "win32") {
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    }
  });

  test("keeps existing values and only appends missing keys", () => {
    const file = path.join(tempDir(), ".env");
    fs.writeFileSync(file, "SAM_GITHUB_APP_ID=keep-me\nOTHER=1\n");

    const added = upsertEnvFile(file, {
      SAM_GITHUB_APP_ID: "overwrite",
      SAM_GITHUB_APP_SLUG: "sam",
    });

    expect(added).toEqual(["SAM_GITHUB_APP_SLUG"]);
    expect(fs.readFileSync(file, "utf8")).toBe(
      "SAM_GITHUB_APP_ID=keep-me\nOTHER=1\nSAM_GITHUB_APP_SLUG=sam\n",
    );
  });
});
