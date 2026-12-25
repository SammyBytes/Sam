import { describe, expect, test } from "bun:test";
import { err } from "../../result";
import { deliver } from "./delivery";
import type { Workspace } from "./workspace";

describe("deliver", () => {
  test("closes the copy and returns an error when something throws", async () => {
    const stages: string[] = [];
    const workspace: Workspace = {
      agent: { name: "M", runner: "mock", workspace: "." },
      fail(error, stage) {
        stages.push(stage);
        return err(error);
      },
      succeed() {
        throw new Error("boom");
      },
    };

    const result = await deliver({ workspace, policy: {}, githubEnv: null }, "answer");

    expect(result.ok ? "" : result.error.code).toBe("EXECUTION_ERROR");
    expect(stages).toEqual(["agent-failure"]);
  });
});
