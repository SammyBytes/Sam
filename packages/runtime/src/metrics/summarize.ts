import type { RunMetrics, StepMetrics } from "./types";

export interface StepSummary {
  flow: string;
  step: string;
  model: string | null;
  /** Sam version and source hash, when grouping by them. */
  version?: string;
  calls: number;
  ok: number;
  /** Succeeded without a retry. */
  first_try: number;
  retries: number;
  avg_ms: number;
  /** Input and output tokens of the calls that reported them. */
  tokens: number;
  cost_usd: number | null;
  /** Calls whose cost nobody reported: `cost_usd` is short by these. */
  unpriced: number;
}

export function summarize(records: readonly RunMetrics[], options: { byVersion?: boolean } = {}): StepSummary[] {
  const groups = new Map<string, { head: Pick<StepSummary, "flow" | "step" | "model" | "version">; steps: StepMetrics[] }>();
  for (const record of records) {
    for (const step of record.steps) {
      const head = {
        flow: record.flow,
        step: step.name,
        model: step.model ?? null,
        ...(options.byVersion ? { version: `${record.sam} ${record.source}` } : {}),
      };
      const key = JSON.stringify(head);
      const group = groups.get(key) ?? { head, steps: [] };
      group.steps.push(step);
      groups.set(key, group);
    }
  }
  return [...groups.values()].map(({ head, steps }) => ({ ...head, ...totals(steps) }));
}

function totals(steps: readonly StepMetrics[]) {
  const sum = (value: (step: StepMetrics) => number) => steps.reduce((total, step) => total + value(step), 0);
  // a check costs nothing; an agent with no reported cost has an unknown one
  const agents = steps.filter((step) => step.kind === "agent");
  const priced = agents.filter((step) => step.usage?.costUsd != null);
  return {
    calls: steps.length,
    ok: sum((step) => Number(step.ok)),
    first_try: sum((step) => Number(step.ok && step.retries === 0)),
    retries: sum((step) => step.retries),
    avg_ms: Math.round(sum((step) => step.duration_ms) / steps.length),
    tokens: sum((step) => (step.usage ? step.usage.inputTokens + step.usage.outputTokens : 0)),
    cost_usd: priced.length === 0 ? null : priced.reduce((total, step) => total + step.usage!.costUsd!, 0),
    unpriced: agents.length - priced.length,
  };
}
