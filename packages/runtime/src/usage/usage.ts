/**
 * Token and cost usage reported by a runner.
 *
 * @remarks
 * Token counts are kept separate on purpose. Cache reads and writes are not
 * added into `inputTokens`, and reasoning tokens stay separate when the
 * provider reports them.
 */
export interface RunnerUsage {
  /** Non-cached prompt tokens when the provider separates them. */
  inputTokens: number;
  /** Completion tokens, including reasoning when it is not separate. */
  outputTokens: number;
  /** Prompt tokens served from the provider cache. */
  cacheReadTokens: number;
  /** Prompt tokens written to the provider cache. */
  cacheWriteTokens: number;
  /** Reasoning tokens when the provider reports them separately. */
  reasoningTokens: number;
  /** Cost in USD, or `null` when the provider does not report a cost. */
  costUsd: number | null;
  /** Whether the numbers were reported by the runner or estimated by Sam. */
  source: "reported" | "estimated";
}

/** Usage attributed to one agent. */
export interface AgentUsageReport {
  agent: string;
  calls: number;
  usage: RunnerUsage;
}

/** Aggregated usage for a whole run. */
export interface FlowUsageReport {
  totals: RunnerUsage;
  agents: AgentUsageReport[];
}

/**
 * A run-scoped usage collector.
 *
 * @remarks
 * Fan-out runs agents concurrently, so the collector is an object owned by the
 * run rather than a module-level accumulator. `record` is synchronous, which is
 * enough because each call appends to its agent's bucket.
 */
export interface UsageCollector {
  /** Adds one completed call to the agent's totals. */
  record(agent: string, usage: RunnerUsage): void;
  /** Builds an immutable report of everything recorded so far. */
  report(): FlowUsageReport;
  /** Clears every bucket. Intended for tests and host-managed run boundaries. */
  reset(): void;
}

/** A zeroed usage value. */
export function emptyUsage(source: RunnerUsage["source"] = "reported"): RunnerUsage {
  return {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    costUsd: source === "reported" ? 0 : null,
    source,
  };
}

/** A zeroed value whose cost is unknown, used as the aggregation seed. */
function neutralUsage(): RunnerUsage {
  return {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    costUsd: null,
    source: "reported",
  };
}

/**
 * Combines two usage values.
 *
 * @remarks
 * `costUsd` is `null` only when neither side reported a cost; a known cost plus
 * an unknown one keeps the known value. `source` becomes `estimated` when
 * either side was estimated.
 */
export function mergeUsage(a: RunnerUsage, b: RunnerUsage): RunnerUsage {
  const costUsd =
    a.costUsd === null && b.costUsd === null
      ? null
      : (a.costUsd ?? 0) + (b.costUsd ?? 0);

  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
    reasoningTokens: a.reasoningTokens + b.reasoningTokens,
    costUsd,
    source:
      a.source === "estimated" || b.source === "estimated"
        ? "estimated"
        : "reported",
  };
}

/** Total tokens across prompt, completion and cache buckets. */
export function totalTokens(usage: RunnerUsage): number {
  return (
    usage.inputTokens +
    usage.outputTokens +
    usage.cacheReadTokens +
    usage.cacheWriteTokens +
    usage.reasoningTokens
  );
}

/**
 * Creates an empty collector.
 *
 * @example
 * ```ts
 * const usage = createUsageCollector();
 * usage.record("Fixer", reported);
 * const report = usage.report();
 * ```
 */
export function createUsageCollector(): UsageCollector {
  const buckets = new Map<string, AgentUsageReport>();

  return {
    record(agent, usage) {
      const current = buckets.get(agent);
      if (current) {
        current.calls += 1;
        current.usage = mergeUsage(current.usage, usage);
        return;
      }
      buckets.set(agent, { agent, calls: 1, usage: { ...usage } });
    },

    report() {
      const agents = [...buckets.values()].map((entry) => ({
        ...entry,
        usage: { ...entry.usage },
      }));
      const totals = agents.reduce<RunnerUsage>(
        (acc, entry) => mergeUsage(acc, entry.usage),
        neutralUsage(),
      );
      return { totals, agents };
    },

    reset() {
      buckets.clear();
    },
  };
}
