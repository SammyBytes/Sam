import { afterEach, describe, expect, test } from "bun:test";
import { createVerify, generateKeyPairSync } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  clearGithubAppTokenCache,
  createAppJwt,
  githubAppEnv,
  githubTokenEnv,
  mintInstallationToken,
  readGithubAppCredentials,
  repositoryFromRemote,
  resolveGithubAppEnv,
  type FetchLike,
  type GithubAppToken,
} from "./githubAppAuth";

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const privatePem = privateKey.export({ type: "pkcs1", format: "pem" });
const publicPem = publicKey.export({ type: "spki", format: "pem" });

const tempDirs: string[] = [];

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sam-github-app-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  clearGithubAppTokenCache();
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function decode(segment: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));
}

describe("createAppJwt", () => {
  test("signs a verifiable RS256 JWT with a ten-minute ceiling", () => {
    const now = 1_800_000_000_000;
    const jwt = createAppJwt("123456", privatePem.toString(), now);
    const [header, payload, signature] = jwt.split(".");

    expect(decode(header!)).toEqual({ alg: "RS256", typ: "JWT" });
    expect(decode(payload!)).toMatchObject({
      iss: "123456",
      iat: Math.floor(now / 1000) - 60,
      exp: Math.floor(now / 1000) + 540,
    });

    const verifier = createVerify("RSA-SHA256");
    verifier.update(`${header}.${payload}`);
    expect(
      verifier.verify(publicPem.toString(), signature!, "base64url"),
    ).toBe(true);
  });
});

describe("repositoryFromRemote", () => {
  test("parses HTTPS and SSH remotes", () => {
    expect(
      repositoryFromRemote("https://github.com/SammyBytes/Sam.git"),
    ).toBe("SammyBytes/Sam");
    expect(repositoryFromRemote("git@github.com:SammyBytes/Sam.git")).toBe(
      "SammyBytes/Sam",
    );
  });

  test("rejects remotes that are not GitHub-style", () => {
    expect(repositoryFromRemote("/tmp/local/repo")).toBeNull();
  });
});

describe("readGithubAppCredentials", () => {
  test("returns null when no app is configured", () => {
    expect(readGithubAppCredentials({})).toEqual({ ok: true, value: null });
  });

  test("requires both the app id and a key", () => {
    const missingId = readGithubAppCredentials({
      SAM_GITHUB_APP_PRIVATE_KEY: "key",
    });
    expect(missingId.ok).toBe(false);
    if (!missingId.ok) {
      expect(missingId.error.code).toBe("GITHUB_APP_AUTH_FAILED");
    }

    const missingKey = readGithubAppCredentials({
      SAM_GITHUB_APP_ID: "1",
    });
    expect(missingKey.ok).toBe(false);
  });

  test("reads a private key file", () => {
    const dir = tempDir();
    const file = path.join(dir, "app.pem");
    fs.writeFileSync(file, privatePem);

    const result = readGithubAppCredentials({
      SAM_GITHUB_APP_ID: "123456",
      SAM_GITHUB_APP_PRIVATE_KEY_FILE: file,
    });

    expect(result.ok).toBe(true);
    if (result.ok && result.value) {
      expect(result.value.privateKey).toContain("BEGIN RSA PRIVATE KEY");
    }
  });

  test("restores escaped newlines in an inline key", () => {
    const result = readGithubAppCredentials({
      SAM_GITHUB_APP_ID: "123456",
      SAM_GITHUB_APP_PRIVATE_KEY: privatePem.toString().replace(/\n/g, "\\n"),
    });

    expect(result.ok).toBe(true);
    if (result.ok && result.value) {
      expect(result.value.privateKey).toContain("\n");
    }
  });
});

describe("githubAppEnv", () => {
  const token: GithubAppToken = {
    appId: "123456",
    slug: "sam",
    userId: "363373233",
    login: "sam[bot]",
    email: "363373233+sam[bot]@users.noreply.github.com",
    token: "ghs_test",
    expiresAt: "2026-12-01T05:00:00Z",
  };

  test("sets identity, gh token and a scoped HTTPS auth header", () => {
    const env = githubAppEnv(token, {});

    expect(env.GH_TOKEN).toBe("ghs_test");
    expect(env.GIT_AUTHOR_NAME).toBe("sam[bot]");
    expect(env.GIT_AUTHOR_EMAIL).toBe(
      "363373233+sam[bot]@users.noreply.github.com",
    );
    expect(env.GIT_COMMITTER_EMAIL).toBe(
      "363373233+sam[bot]@users.noreply.github.com",
    );
    expect(env.GIT_CONFIG_COUNT).toBe("1");
    expect(env.GIT_CONFIG_KEY_0).toBe(
      "http.https://github.com/.extraheader",
    );
    expect(env.GIT_CONFIG_VALUE_0).toBe(
      `AUTHORIZATION: basic ${Buffer.from("x-access-token:ghs_test").toString("base64")}`,
    );
  });

  test("appends to existing git config entries", () => {
    const env = githubAppEnv(token, {
      GIT_CONFIG_COUNT: "2",
      GIT_CONFIG_KEY_1: "core.foo",
      GIT_CONFIG_VALUE_1: "bar",
    });

    expect(env.GIT_CONFIG_COUNT).toBe("3");
    expect(env.GIT_CONFIG_KEY_2).toBe(
      "http.https://github.com/.extraheader",
    );
    expect(env.GIT_CONFIG_VALUE_2).toContain("AUTHORIZATION: basic");
  });
});

describe("githubTokenEnv", () => {
  test("builds a scoped HTTPS auth header from a personal token", () => {
    const env = githubTokenEnv("ghp_test", {});

    expect(env.GH_TOKEN).toBe("ghp_test");
    expect(env.GIT_CONFIG_COUNT).toBe("1");
    expect(env.GIT_CONFIG_KEY_0).toBe("http.https://github.com/.extraheader");
    expect(env.GIT_CONFIG_VALUE_0).toBe(
      `AUTHORIZATION: basic ${Buffer.from("x-access-token:ghp_test").toString("base64")}`,
    );
  });

  test("appends to existing git config entries", () => {
    const env = githubTokenEnv("ghp_test", { GIT_CONFIG_COUNT: "1" });

    expect(env.GIT_CONFIG_COUNT).toBe("2");
    expect(env.GIT_CONFIG_KEY_1).toBe("http.https://github.com/.extraheader");
  });
});

describe("mintInstallationToken", () => {
  test("resolves the installation and slug, then exchanges the JWT", async () => {
    const calls: Array<{ url: string; method: string }> = [];
    const fetchImpl: FetchLike = async (url, init) => {
      calls.push({ url, method: init?.method ?? "GET" });

      if (url.endsWith("/repos/SammyBytes/Sam/installation")) {
        return new Response(JSON.stringify({ id: 987 }), { status: 200 });
      }
      if (url.endsWith("/app")) {
        return new Response(JSON.stringify({ slug: "sam" }), { status: 200 });
      }
      if (url.endsWith("/users/sam%5Bbot%5D")) {
        return new Response(JSON.stringify({ id: 363373233 }), {
          status: 200,
        });
      }
      if (url.endsWith("/app/installations/987/access_tokens")) {
        return new Response(
          JSON.stringify({
            token: "ghs_installation",
            expires_at: "2026-12-01T05:00:00Z",
          }),
          { status: 201 },
        );
      }
      return new Response("not found", { status: 404 });
    };

    const result = await mintInstallationToken(
      {
        appId: "123456",
        privateKey: privatePem.toString(),
        repository: "SammyBytes/Sam",
      },
      fetchImpl,
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.token).toBe("ghs_installation");
      expect(result.value.login).toBe("sam[bot]");
      expect(result.value.email).toBe(
        "363373233+sam[bot]@users.noreply.github.com",
      );
    }
    expect(calls.map((call) => call.method)).toEqual([
      "GET",
      "GET",
      "GET",
      "POST",
    ]);
  });

  test("surfaces GitHub failures as auth errors", async () => {
    const fetchImpl: FetchLike = async () =>
      new Response(JSON.stringify({ message: "Bad credentials" }), {
        status: 401,
      });

    const result = await mintInstallationToken(
      {
        appId: "123456",
        privateKey: privatePem.toString(),
        installationId: "987",
      },
      fetchImpl,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("GITHUB_APP_AUTH_FAILED");
      expect(result.error.message).toContain("Bad credentials");
      expect(result.error.message).not.toContain(privatePem.toString());
    }
  });
});

describe("resolveGithubAppEnv", () => {
  test("returns null when no app is configured", async () => {
    const result = await resolveGithubAppEnv({});
    expect(result).toEqual({ ok: true, value: null });
  });

  test("returns environment overrides when the app is configured", async () => {
    const fetchImpl: FetchLike = async (url) => {
      if (url.endsWith("/app")) {
        return new Response(JSON.stringify({ slug: "sam" }), { status: 200 });
      }
      if (url.endsWith("/users/sam%5Bbot%5D")) {
        return new Response(JSON.stringify({ id: 363373233 }), {
          status: 200,
        });
      }
      if (url.endsWith("/app/installations/987/access_tokens")) {
        return new Response(
          JSON.stringify({ token: "ghs_run", expires_at: "later" }),
          { status: 201 },
        );
      }
      return new Response(JSON.stringify({ message: "not found" }), {
        status: 404,
      });
    };

    const result = await resolveGithubAppEnv(
      {
        SAM_GITHUB_APP_ID: "123456",
        SAM_GITHUB_APP_PRIVATE_KEY: privatePem.toString(),
        SAM_GITHUB_APP_INSTALLATION_ID: "987",
        SAM_GITHUB_APP_SLUG: "sam",
      },
      { fetchImpl },
    );

    expect(result.ok).toBe(true);
    if (result.ok && result.value) {
      expect(result.value.GH_TOKEN).toBe("ghs_run");
      expect(result.value.GIT_AUTHOR_EMAIL).toBe(
        "363373233+sam[bot]@users.noreply.github.com",
      );
    }
  });

  test("ignores a stale configured slug after the app is renamed", async () => {
    const fetchImpl: FetchLike = async (url) => {
      if (url.endsWith("/app")) {
        return new Response(JSON.stringify({ slug: "new-name" }), {
          status: 200,
        });
      }
      if (url.endsWith("/users/new-name%5Bbot%5D")) {
        return new Response(JSON.stringify({ id: 424242 }), { status: 200 });
      }
      if (url.endsWith("/app/installations/987/access_tokens")) {
        return new Response(
          JSON.stringify({ token: "ghs_renamed", expires_at: "later" }),
          { status: 201 },
        );
      }
      return new Response(JSON.stringify({ message: "not found" }), {
        status: 404,
      });
    };

    const result = await resolveGithubAppEnv(
      {
        SAM_GITHUB_APP_ID: "123456",
        SAM_GITHUB_APP_PRIVATE_KEY: privatePem.toString(),
        SAM_GITHUB_APP_INSTALLATION_ID: "987",
        SAM_GITHUB_APP_SLUG: "old-name",
      },
      { fetchImpl },
    );

    expect(result.ok).toBe(true);
    if (result.ok && result.value) {
      expect(result.value.GIT_AUTHOR_NAME).toBe("new-name[bot]");
      expect(result.value.GIT_AUTHOR_EMAIL).toBe(
        "424242+new-name[bot]@users.noreply.github.com",
      );
    }
  });

  test("fails loudly when a configured app cannot authenticate", async () => {
    const result = await resolveGithubAppEnv(
      {
        SAM_GITHUB_APP_ID: "123456",
        SAM_GITHUB_APP_PRIVATE_KEY: privatePem.toString(),
        SAM_GITHUB_APP_INSTALLATION_ID: "987",
        SAM_GITHUB_APP_SLUG: "sam",
      },
      {
        fetchImpl: async () =>
          new Response(JSON.stringify({ message: "Bad credentials" }), {
            status: 401,
          }),
      },
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("GITHUB_APP_AUTH_FAILED");
    }
  });

  test("reuses the installation token until it is close to expiry", async () => {
    let posts = 0;
    const fetchImpl: FetchLike = async (url) => {
      if (url.endsWith("/app")) {
        return new Response(JSON.stringify({ slug: "sam" }), { status: 200 });
      }
      if (url.endsWith("/users/sam%5Bbot%5D")) {
        return new Response(JSON.stringify({ id: 363373233 }), {
          status: 200,
        });
      }
      if (url.endsWith("/app/installations/987/access_tokens")) {
        posts += 1;
        return new Response(
          JSON.stringify({
            token: "ghs_cached",
            expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
          }),
          { status: 201 },
        );
      }
      return new Response("not found", { status: 404 });
    };

    const env = {
      SAM_GITHUB_APP_ID: "123456",
      SAM_GITHUB_APP_PRIVATE_KEY: privatePem.toString(),
      SAM_GITHUB_APP_INSTALLATION_ID: "987",
      SAM_GITHUB_APP_SLUG: "sam",
    };

    const first = await resolveGithubAppEnv(env, { fetchImpl });
    const second = await resolveGithubAppEnv(env, { fetchImpl });

    expect(posts).toBe(1);
    expect(first.ok && second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(first.value?.GH_TOKEN).toBe("ghs_cached");
      expect(second.value?.GH_TOKEN).toBe("ghs_cached");
    }
  });
});
