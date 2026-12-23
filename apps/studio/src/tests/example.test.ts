// An example a person opens from the menu is built with the agent their computer has, and is complete.
import { expect, test } from "bun:test";
import { example } from "../core/compose";
import { problems } from "../core/rules";
import { toSb } from "../core/sb";
import { setLanguage } from "../menu/i18n";

test.each(["en", "es"] as const)("every example is ready to run, in %s and with any agent", (language) => {
  setLanguage(language as "en" | "es");
  for (const key of ["fix", "plan", "loop"]) {
    for (const agent of ["claude", "antigravity", "opencode", "ollama", "none"] as const) {
      const flow = example(key, agent);
      expect({ key, agent, missing: problems(flow).map((p) => p.short) }).toEqual({ key, agent, missing: [] });
      const used = Object.values(flow.steps).filter((s) => s.kind === "agent").map((s) => s.provider);
      expect(new Set(used)).toEqual(new Set([agent === "none" ? "claude" : agent]));
      expect(toSb(flow)).toContain("flow ");
    }
  }
});

test("a flow that changes files says how its copy is made", () => {
  const flow = example("fix", "claude");
  expect(toSb(flow)).toContain("provider: git");
  expect(toSb(flow, { git: false })).toContain("provider: directory");
});

test("an Antigravity agent may change files, without a spending limit of its own", () => {
  const sb = toSb(example("fix", "antigravity"), { git: false });
  expect(sb).toContain("runner: antigravity");
  expect(sb).toContain('permission_mode: "acceptEdits"');
  expect(sb).not.toContain("max_budget_usd");
  expect(sb).not.toContain("model:");
});
