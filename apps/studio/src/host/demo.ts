import { parsePlan, type Plan } from "../domain/plan";
import type { Step } from "../domain/plan";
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

const STEP_MS = 650;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The lines `sam run --events` would print for a plan: every call runs once and succeeds; branches take `then`; loops run twice. */
export function* simulate(plan: Plan): Generator<string> {
  let seq = 0;
  const line = (event: object) => JSON.stringify({ ...event, seq: seq++, t: seq * STEP_MS });
  const usage = { inputTokens: 1200, outputTokens: 300, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0, costUsd: 0.0042, source: "reported" };
  const walk = function* (steps: Step[]): Generator<string> {
    for (const step of steps) {
      if (step.kind === "agent" || step.kind === "check") {
        yield line({ type: "step:start", node: step.id, kind: step.kind, name: step.kind === "agent" ? step.agent : step.name, prompt: step.kind === "agent" ? `Summarize the change for ${step.agent}.` : step.command });
        yield line({ type: "step:end", node: step.id, kind: step.kind, ok: true, duration_ms: STEP_MS, ...(step.kind === "agent" ? { usage, output: { summary: "Looks fine; one small risk in the retry path." } } : { exit_code: 0, output: "ok" }) });
      } else if (step.kind === "branch") {
        yield line({ type: "mark", node: step.id, phase: "then" });
        yield* walk(step.then);
      } else {
        yield line({ type: "mark", node: step.id, phase: "enter" });
        for (let round = 0; round < 2; round++) {
          yield line({ type: "mark", node: step.id, phase: "iteration" });
          yield* walk(step.body);
        }
        yield line({ type: "mark", node: step.id, phase: "exit" });
      }
    }
  };
  yield line({ type: "run:start", schema: 1, flow: plan.flow, dry_run: false });
  yield* walk(plan.steps);
  yield line({ type: "run:end", ok: true, exit_code: 0, usage: { totals: usage } });
}

/** Stands in for `sam` when the app runs in a plain browser (development and screenshots). Each Open alternates between two samples. */
export function createDemoHost(): SamHost {
  let next = 0;
  const plans = new Map<string, Plan>();
  return {
    samVersion: async () => "demo",
    openFlow: async () => Object.keys(samples)[next++ % 2]!,
    async loadFlow(path): Promise<LoadResult> {
      const chosen = pasted() ?? samples[path] ?? plan;
      plans.set(path, chosen);
      return {
        path,
        diagnostics: path === "review.sb"
          ? [{ code: "lint/unused-schema", severity: "warning", message: "Schema Review is never used", line: 1, column: 8 }]
          : [],
        outcome: { ok: true, plan: chosen },
      };
    },
    // Editing needs the real sam: the browser demo only shows flows.
    inspectText: async () => {
      throw new Error("Editing needs the Sam Studio app.");
    },
    writeFlow: async () => {},
    createProject: async (name) => (name === "cancel" ? null : "review.sb"),
    // Positions live in localStorage in the browser demo, by path.
    readLayout: async (path) => localStorage.getItem(`sam-demo-layout:${path}`),
    writeLayout: async (path, text) => (text === null ? localStorage.removeItem(`sam-demo-layout:${path}`) : localStorage.setItem(`sam-demo-layout:${path}`, text)),
    // A source made from the plan: the first agent is on line 1 (where the demo's sample problem points), then each provider.
    // To see the missing-variable warning in a browser: localStorage["sam-demo-unset"] = "1"; every provider then reads `<NAME>_API_KEY`.
    readFlow: async (path) => {
      const agents = (plans.get(path)?.steps ?? []).flatMap((s) => (s.kind === "agent" ? [s] : []));
      const providers = new Set(agents.flatMap((s) => (s.provider ? [s.provider] : [])));
      return [...(agents[0] ? [`agent ${agents[0].agent} { runner: mock }`] : []), ...[...providers].map((p) => `provider ${p} { api_key: env("${p.toUpperCase()}_API_KEY") }`)].join("\n");
    },
    unsetEnv: async (names) => (localStorage.getItem("sam-demo-unset") ? names : []),
    listExamples: async () => ["studio_tour.sb", "studio_live.sb", "full_pipeline.sb"],
    onFileDrag(handler) {
      // A browser never reveals real paths: file names stand in, and the demo loads its samples by name.
      const names = (e: DragEvent) => [...(e.dataTransfer?.files ?? [])].map((f) => f.name);
      const on = (type: "enter" | "leave" | "drop") => (e: DragEvent) => {
        e.preventDefault();
        handler({ type, paths: type === "leave" ? [] : names(e) });
      };
      const [enter, leave, drop] = [on("enter"), on("leave"), on("drop")];
      const over = (e: DragEvent) => e.preventDefault();
      window.addEventListener("dragenter", enter);
      window.addEventListener("dragleave", leave);
      window.addEventListener("dragover", over);
      window.addEventListener("drop", drop);
      return () => {
        window.removeEventListener("dragenter", enter);
        window.removeEventListener("dragleave", leave);
        window.removeEventListener("dragover", over);
        window.removeEventListener("drop", drop);
      };
    },
    runFlow(request, onLine) {
      let stopped = false;
      const finished = (async () => {
        for (const text of simulate(plans.get(request.path) ?? plan)) {
          if (stopped) return;
          onLine(text);
          if (text.includes('"step:start"')) await sleep(STEP_MS);
        }
      })();
      return { finished, cancel: async () => { stopped = true; } };
    },
  };
}
