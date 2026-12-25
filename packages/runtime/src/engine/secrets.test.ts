import { describe, expect, test } from "bun:test";
import { runCheck } from "../builtins/check";
import { ClaudeStrategy } from "../strategies/agent/claudeStrategy";
import { createRuntime } from "./index";
import { protectSecrets, publishEnv, withheldNames, withoutSecrets } from "./secrets";

const KEY = "sk-provider-0123456789";

describe("secrets", () => {
  test("removes provider keys under any name, and GitHub App credentials", () => {
    protectSecrets([KEY]);
    const env = { CRM_KEY: KEY, COPY: KEY, SAM_GITHUB_APP_PRIVATE_KEY: "pem", PATH: "/usr/bin" };

    expect(withoutSecrets(env)).toEqual({ PATH: "/usr/bin" });
    expect(withheldNames(env, ["CRM_KEY"]).sort()).toEqual(["COPY", "SAM_GITHUB_APP_PRIVATE_KEY"]);
  });

  test("git hooks run while publishing get the forge token and no other key", () => {
    protectSecrets([KEY]);
    const env = publishEnv({ CRM_KEY: KEY, GH_TOKEN: KEY, SAM_GITHUB_APP_ID: "1" }, { GIT_CONFIG_COUNT: "1" });

    expect(env).toEqual({ GH_TOKEN: KEY, GIT_CONFIG_COUNT: "1" });
  });

  test("only Claude gets a provider key back, and only its own", () => {
    protectSecrets([KEY]);
    const env = { ANTHROPIC_API_KEY: KEY, OPENAI_API_KEY: KEY };

    expect(withheldNames(env, new ClaudeStrategy().ownCredentials)).toEqual(["OPENAI_API_KEY"]);
    expect(withheldNames(env)).toEqual(["ANTHROPIC_API_KEY", "OPENAI_API_KEY"]);
  });

  test("ignores empty and very short values", () => {
    protectSecrets(["", undefined, "1"]);
    expect(withoutSecrets({ DEBUG: "1", EMPTY: "" })).toEqual({ DEBUG: "1", EMPTY: "" });
  });

  test.skipIf(process.platform === "win32")("a check cannot read the key of a provider the runtime knows", async () => {
    const key = "sk-check-9876543210";
    process.env.SAM_TEST_PROVIDER_KEY = key;
    try {
      createRuntime([], [{ name: "P", protocol: "openai-compatible", baseUrl: "http://localhost:1", apiKey: key }]);
      const result = await runCheck({ name: "Env", command: 'echo "[${SAM_TEST_PROVIDER_KEY}]"', cwd: ".", timeoutMs: 5_000 });
      expect(result.output_tail).toContain("[]");
    } finally {
      delete process.env.SAM_TEST_PROVIDER_KEY;
    }
  });
});
