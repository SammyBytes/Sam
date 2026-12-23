import { expect, test } from "bun:test";

import { createUsageCollector, emptyUsage } from "../usage/usage";
import { createRuntime } from "./index";

const agent = { name: "A", runner: "mock" as const, workspace: "." };

test("no agent is started once the run has used its tokens", async () => {
  const usage = createUsageCollector();
  const runtime = createRuntime([agent], [], { usage, tokenLimit: 100 });
  expect((await runtime.useUnsafe("A", "go")).ok).toBe(true);

  usage.record("A", { ...emptyUsage(), inputTokens: 60, outputTokens: 30, cacheReadTokens: 10 });
  const refused = await runtime.useUnsafe("A", "again");
  expect(refused.ok).toBe(false);
  if (!refused.ok) expect(refused.error).toMatchObject({ code: "TOKEN_LIMIT_REACHED", limit: 100, used: 100 });
  runtime.dispose();
});
