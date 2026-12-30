import type { TokenNotice } from "./engine/tokenBudget";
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

/** Error summary carried by events. `message` appears only in verbose mode. */
export interface EventError {
  code?: string;
  message?: string;
}

/** A failed HTTP attempt that the runtime is about to retry. */
export interface RetryInfo {
  /** 1-based number of the attempt that just failed. */
  attempt: number;
  /** Why it failed, for example `HTTP 429` or `network error`. */
  reason: string;
  /** Backoff the runtime will wait before the next attempt. */
  delayMs: number;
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
      /** Verbose only: the agent prompt or the check command. */
      prompt?: string;
      worker?: number;
    }
  | {
      type: "step:retry";
      node?: string;
      kind: StepKind;
      name: string;
      attempt: number;
      reason: string;
      delay_ms: number;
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
      /** Verbose only: the agent value, or the check output tail. */
      output?: unknown;
      worker?: number;
    }
  | { type: "mark"; node: string; phase: MarkPhase; worker?: number }
  /** A token limit: close, reached, handed over to another agent, or gone past. */
  | ({ type: "notice" } & TokenNotice)
  | {
      type: "run:end";
      ok: boolean;
      exit_code: number;
      error?: EventError;
      stop_reason?: string;
      usage: FlowUsageReport | null;
      /** Verbose only: the value the entry flow returned. */
      result?: unknown;
    };

/** One line of the NDJSON stream. */
export type RuntimeEvent = RuntimeEventBody & EventEnvelope;

interface Scope {
  worker?: number;
  usage?: { value: RunnerUsage | undefined };
}

/** Options for {@link createEventTap}. */
export interface EventTapOptions {
  /**
   * Include prompts, agent outputs, check output, error messages and the flow
   * result. Off by default: those can hold secrets or private data.
   */
  verbose?: boolean;
  /** Keep private values as they are in that content, instead of what a model would see. */
  reveal?: boolean;
}

/** Sink-bound helpers that turn runtime activity into {@link RuntimeEvent}s. */
export interface EventTap {
  /** Whether content (prompts, outputs, result) is included in events. */
  readonly verbose: boolean;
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
 * or keep in a log, unless `verbose` is set; that content shows private values as a model sees them,
 * unless `reveal` is set too. The decorators sit at the `Runtime` port, so real and
 * dry runs emit the same stream.
 *
 * @param write - Receives every event, already stamped with `seq` and `t`.
 * @param options - `verbose` adds content to events.
 */
export function createEventTap(
  write: (event: RuntimeEvent) => void,
  options: EventTapOptions = {},
): EventTap {
  const verbose = options.verbose === true;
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

  /** Set once a runtime is wrapped: it knows which values are private. */
  let redact: Runtime["redact"];
  const shown = async (value: unknown): Promise<unknown> => (options.reveal || !redact ? value : redact(value));

  const worker = (): { worker?: number } => {
    const index = scopes.getStore()?.worker;
    return index === undefined ? {} : { worker: index };
  };

  async function trackAgent<R extends { ok: boolean }>(
    name: string,
    node: string | undefined,
    prompt: string,
    run: (onRetry: (info: RetryInfo) => void) => Promise<R>,
  ): Promise<R> {
    const started = performance.now();
    const scope: Scope = { ...scopes.getStore(), usage: { value: undefined } };
    emit({
      type: "step:start",
      ...(node ? { node } : {}),
      kind: "agent",
      name,
      ...(verbose ? { prompt: (await shown(prompt)) as string } : {}),
      ...worker(),
    });
    let result: R | undefined;
    const retried: Promise<void>[] = [];
    const onRetry = (info: RetryInfo): void => void retried.push(shown(info.reason).then((reason) =>
      emit({
        type: "step:retry",
        ...(node ? { node } : {}),
        kind: "agent",
        name,
        attempt: info.attempt,
        reason: reason as string,
        delay_ms: info.delayMs,
        ...worker(),
      })));
    try {
      result = await scopes.run(scope, () => run(onRetry));
      return result;
    } finally {
      const failure = result && !result.ok ? (result as unknown as {
        error?: { code?: unknown; message?: unknown };
      }).error : undefined;
      const value = result?.ok ? (result as unknown as { value?: unknown }).value : undefined;
      await Promise.all(retried);
      const output = verbose && value !== undefined ? await shown(value) : undefined;
      const message = verbose && typeof failure?.message === "string" ? ((await shown(failure.message)) as string) : undefined;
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
                  ...(message === undefined ? {} : { message }),
                },
              }
            : {}),
        ...(scope.usage?.value ? { usage: scope.usage.value } : {}),
        ...(output === undefined ? {} : { output }),
        ...worker(),
      });
    }
  }

  return {
    verbose,
    emit,

    wrapRuntime(base) {
      redact = base.redact;
      return {
        ...base,
        use: (agentName, inputPrompt, schema, options) =>
          trackAgent(agentName, options?.node, inputPrompt, (onRetry) =>
            base.use(agentName, inputPrompt, schema, { ...options, onRetry }),
          ),
        useUnsafe: (agentName, inputPrompt, options) =>
          trackAgent(agentName, options?.node, inputPrompt, (onRetry) =>
            base.useUnsafe(agentName, inputPrompt, { ...options, onRetry }),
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
          ...(verbose ? { prompt: (await shown(spec.command)) as string } : {}),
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
            ...(verbose && result ? { output: (await shown(result.output_tail)) as string } : {}),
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
