import type { Plan } from "../domain/plan";
import type { LoadResult, SamHost } from "./types";

const plan: Plan = {
  flow: "ReviewPullRequest",
  agents: 4,
  checks: 1,
  steps: [
    { kind: "agent", id: "ReviewPullRequest:3:15", agent: "Reviewer", variant: "safe", schema: "Review", runner: "claude", model: "sonnet" },
    { kind: "check", id: "ReviewPullRequest:4:15", name: "tests", command: "bun test" },
    {
      kind: "branch", id: "ReviewPullRequest:6:3", condition: "!review.ok",
      then: [{ kind: "agent", id: "ReviewPullRequest:7:19", agent: "Fixer", variant: "safe", provider: "openai", model: "gpt-5" }],
      else: [{ kind: "agent", id: "ReviewPullRequest:9:19", agent: "Summarizer", variant: "unsafe", runner: "opencode", model: "deepseek-v4" }],
    },
    {
      kind: "for", id: "ReviewPullRequest:12:3", iterator: "file", iterable: "files", parallel: true,
      body: [{ kind: "agent", id: "ReviewPullRequest:13:19", agent: "Reviewer", variant: "safe", runner: "claude" }],
    },
  ],
};

/** Stands in for `sam` when the app runs in a plain browser (development and screenshots). */
export const demoHost: SamHost = {
  samVersion: async () => "demo",
  openFlow: async () => "review.sb",
  async loadFlow(path): Promise<LoadResult> {
    return {
      path,
      diagnostics: [{ code: "lint/unused-schema", severity: "warning", message: "Schema Review is never used", line: 1, column: 8 }],
      outcome: { ok: true, plan },
    };
  },
};
