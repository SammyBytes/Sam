import type { RuntimeEvent } from "../events";
import { VERSION } from "../version";
import { sha256 } from "../audit/log";
import type { RunMetrics, StepMetrics } from "./types";

/** What is known about a run before it starts. */
export interface RunIdentity {
  flow: string;
  file: string;
  source: string;
  agents: ReadonlyMap<string, { runner?: string; model?: string }>;
}

export interface MetricsCollector {
  observe(event: RuntimeEvent): void;
  finish(outcome: { ok: boolean; error?: string }): RunMetrics;
}

type StepEvent = Extract<RuntimeEvent, { type: "step:start" | "step:retry" | "step:end" }>;

/** Steps in flight are told apart by what their events share. */
const keyOf = (event: StepEvent): string => [event.kind, event.name, event.node, event.worker].join("|");

export function createMetricsCollector(identity: RunIdentity, now: () => number = Date.now): MetricsCollector {
  const started = now();
  const steps: StepMetrics[] = [];
  const retries = new Map<string, { all: number; verify: number }>();

  const retried = (event: Extract<StepEvent, { type: "step:retry" }>): void => {
    const count = retries.get(keyOf(event)) ?? { all: 0, verify: 0 };
    count.all++;
    if (event.reason.startsWith("verify failed")) count.verify++;
    retries.set(keyOf(event), count);
  };

  const ended = (event: Extract<StepEvent, { type: "step:end" }>): void => {
    const count = retries.get(keyOf(event)) ?? { all: 0, verify: 0 };
    retries.delete(keyOf(event));
    const agent = event.kind === "agent" ? identity.agents.get(event.name) : undefined;
    const error = event.error?.code ?? (event.ok ? undefined : event.exit_code === undefined ? undefined : `EXIT_${event.exit_code}`);
    steps.push({
      kind: event.kind,
      name: event.name,
      ...agent,
      ok: event.ok,
      duration_ms: event.duration_ms,
      retries: count.all,
      verify_retries: count.verify,
      ...(error ? { error } : {}),
      usage: event.usage ?? null,
    });
  };

  return {
    observe(event) {
      if (event.type === "step:retry") retried(event);
      if (event.type === "step:end") ended(event);
    },
    finish: ({ ok, error }) => ({
      v: 1,
      time: new Date(started).toISOString(),
      run: crypto.randomUUID(),
      sam: VERSION,
      flow: identity.flow,
      file: identity.file,
      source: sha256(identity.source).slice(0, 12),
      ok,
      ...(error ? { error } : {}),
      duration_ms: Math.round(now() - started),
      steps,
    }),
  };
}
