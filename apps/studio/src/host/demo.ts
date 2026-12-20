import { parsePlan, type Plan } from "../domain/plan";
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

const small: Plan = {
  flow: "Triage",
  agents: 1,
  checks: 0,
  steps: [{ kind: "agent", id: "Triage:2:11", agent: "Triager", variant: "safe", provider: "openai", model: "gpt-5" }],
};

const samples: Record<string, Plan> = { "review.sb": plan, "triage.sb": small };

/** A plan pasted as JSON into `localStorage["sam-demo-plan"]` (output of `sam plan --json --full`) replaces the samples. */
function pasted(): Plan | null {
  const text = globalThis.localStorage?.getItem("sam-demo-plan");
  return text ? parsePlan(JSON.parse(text)) : null;
}

/** Stands in for `sam` when the app runs in a plain browser (development and screenshots). Each Open alternates between two samples. */
export function createDemoHost(): SamHost {
  let next = 0;
  return {
    samVersion: async () => "demo",
    openFlow: async () => Object.keys(samples)[next++ % 2]!,
    async loadFlow(path): Promise<LoadResult> {
      return {
        path,
        diagnostics: path === "review.sb"
          ? [{ code: "lint/unused-schema", severity: "warning", message: "Schema Review is never used", line: 1, column: 8 }]
          : [],
        outcome: { ok: true, plan: pasted() ?? samples[path] ?? plan },
      };
    },
  };
}
