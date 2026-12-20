import { AsyncLocalStorage } from "node:async_hooks";
import type { CheckResult, CheckSpec } from "./builtins/check";
import type { Runtime } from "./types";
import {
  mergeUsage,
  type FlowUsageReport,
  type RunnerUsage,
  type UsageCollector,
} from "./usage/usage";

/** Version of the NDJSON event contract. Bump on any breaking change. */
export const EVENTS_SCHEMA_VERSION = 1;

/**
 * What a control-flow marker reports.
 *
 * - `enter` / `exit`: a `for` or `loop` starts or finishes.
 * - `iteration`: one more round of the nearest `for` or `loop`.
 * - `then` / `else`: the branch an `if` took.
 */
export type MarkPhase = "enter" | "exit" | "iteration" | "then" | "else";

/** Whether a step is an agent call or a `check`. */
export type StepKind = "agent" | "check";

/** Error summary carried by events. Never includes prompts or outputs. */
export interface EventError {
  code?: string;
  message?: string;
}

/** Fields shared by every event, added by the tap. */
export interface EventEnvelope {
  /** Monotonic counter; defines order even when workers run in parallel. */
  seq: number;
  /** Milliseconds since the tap was created. */
  t: number;
}

/** Events without the envelope; what producers hand to the tap. */
export type RuntimeEventBody =
  | {
      type: "run:start";
      schema: typeof EVENTS_SCHEMA_VERSION;
      flow: string;
      dry_run: boolean;
    }
  | {
      type: "step:start";
      node?: string;
      kind: StepKind;
      name: string;
      worker?: number;
    }
  | {
      type: "step:end";
      node?: string;
      kind: StepKind;
      name: string;
      ok: boolean;
      duration_ms: number;
      error?: EventError;
      exit_code?: number;
      usage?: RunnerUsage;
      worker?: number;
    }
  | { type: "mark"; node: string; phase: MarkPhase; worker?: number }
  | {
      type: "run:end";
      ok: boolean;
      exit_code: number;
      error?: EventError;
      stop_reason?: string;
      usage: FlowUsageReport | null;
    };

/** One line of the NDJSON stream. */
export type RuntimeEvent = RuntimeEventBody & EventEnvelope;

interface Scope {
  worker?: number;
  usage?: { value: RunnerUsage | undefined };
}

/** Sink-bound helpers that turn runtime activity into {@link RuntimeEvent}s. */
export interface EventTap {
  /** Stamps and writes one event. */
  emit(body: RuntimeEventBody): void;
  /** Decorates a runtime so agent calls, markers and workers emit events. */
  wrapRuntime(base: Runtime): Runtime;
  /** Decorates `runCheck` so every `check` emits events. */
  wrapCheck<
    T extends (
      spec: CheckSpec,
      options?: { signal?: AbortSignal; node?: string },
    ) => Promise<CheckResult>,
  >(
    base: T,
  ): T;
  /** Decorates a usage collector so each step reports its own usage. */
  wrapUsage(base: UsageCollector): UsageCollector;
}

/**
 * Creates the event tap for one run.
 *
 * @remarks
 * Events describe what happened, not the data involved: names, node ids,
 * durations, error codes and token counts. Prompts, outputs and the flow's
 * return value are deliberately absent, so the stream is safe to show in a UI
 * or keep in a log. The decorators sit at the `Runtime` port, so real and
 * dry runs emit the same stream.
 *
 * @param write - Receives every event, already stamped with `seq` and `t`.
 */
export function createEventTap(write: (event: RuntimeEvent) => void): EventTap {
  const origin = performance.now();
  const scopes = new AsyncLocalStorage<Scope>();
  let seq = 0;

  const emit = (body: RuntimeEventBody): void => {
    write({
      ...body,
      seq: seq++,
      t: Math.round(performance.now() - origin),
    } as RuntimeEvent);
  };

  const worker = (): { worker?: number } => {
    const index = scopes.getStore()?.worker;
    return index === undefined ? {} : { worker: index };
  };

  async function trackAgent<R extends { ok: boolean }>(
    name: string,
    node: string | undefined,
    run: () => Promise<R>,
  ): Promise<R> {
    const started = performance.now();
    const scope: Scope = { ...scopes.getStore(), usage: { value: undefined } };
    emit({
      type: "step:start",
      ...(node ? { node } : {}),
      kind: "agent",
      name,
      ...worker(),
    });
    let result: R | undefined;
    try {
      result = await scopes.run(scope, run);
      return result;
    } finally {
      const failure = result && !result.ok ? (result as unknown as {
        error?: { code?: unknown; message?: unknown };
      }).error : undefined;
      emit({
        type: "step:end",
        ...(node ? { node } : {}),
        kind: "agent",
        name,
        ok: result?.ok === true,
        duration_ms: Math.round(performance.now() - started),
        ...(result === undefined
          ? { error: { code: "EXCEPTION" } }
          : failure
            ? {
                error: {
                  ...(typeof failure.code === "string"
                    ? { code: failure.code }
                    : {}),
                },
              }
            : {}),
        ...(scope.usage?.value ? { usage: scope.usage.value } : {}),
        ...worker(),
      });
    }
  }

  return {
    emit,

    wrapRuntime(base) {
      return {
        ...base,
        use: (agentName, inputPrompt, schema, options) =>
          trackAgent(agentName, options?.node, () =>
            base.use(agentName, inputPrompt, schema, options),
          ),
        useUnsafe: (agentName, inputPrompt, options) =>
          trackAgent(agentName, options?.node, () =>
            base.useUnsafe(agentName, inputPrompt, options),
          ),
        mark: (node, phase) => {
          emit({ type: "mark", node, phase, ...worker() });
          base.mark(node, phase);
        },
        mapParallel: async (iterable, options, workerFn) => {
          const { node } = options;
          let index = 0;
          if (node) emit({ type: "mark", node, phase: "enter", ...worker() });
          try {
            return await base.mapParallel(
              iterable,
              options,
              (item, signal) => {
                const current = index++;
                if (node) {
                  emit({ type: "mark", node, phase: "iteration", worker: current });
                }
                return scopes.run({ ...scopes.getStore(), worker: current }, () =>
                  workerFn(item, signal),
                );
              },
            );
          } finally {
            if (node) emit({ type: "mark", node, phase: "exit", ...worker() });
          }
        },
      };
    },

    wrapCheck(base) {
      const wrapped = async (
        spec: CheckSpec,
        options?: { signal?: AbortSignal; node?: string },
      ): Promise<CheckResult> => {
        const started = performance.now();
        const node = options?.node;
        const name = spec.name ?? "check";
        emit({
          type: "step:start",
          ...(node ? { node } : {}),
          kind: "check",
          name,
          ...worker(),
        });
        let result: CheckResult | undefined;
        try {
          result = await base(spec, options);
          return result;
        } finally {
          emit({
            type: "step:end",
            ...(node ? { node } : {}),
            kind: "check",
            name,
            ok: result?.ok === true,
            duration_ms: Math.round(performance.now() - started),
            ...(result === undefined
              ? { error: { code: "EXCEPTION" } }
              : { exit_code: result.exit_code }),
            ...worker(),
          });
        }
      };
      return wrapped as unknown as typeof base;
    },

    wrapUsage(base) {
      return {
        ...base,
        record(agent, usage) {
          const slot = scopes.getStore()?.usage;
          if (slot) {
            slot.value = slot.value ? mergeUsage(slot.value, usage) : usage;
          }
          base.record(agent, usage);
        },
        report: () => base.report(),
        reset: () => base.reset(),
      };
    },
  };
}
