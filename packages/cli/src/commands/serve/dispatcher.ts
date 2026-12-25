import type { TriggerConfig } from "@sam-lang/analysis";
import type { RunRecord, Store } from "./store";

/** Runs one record and says how it ended. */
export type Worker = (record: RunRecord, signal: AbortSignal) => Promise<{ exitCode: number; result: unknown }>;

export type Refusal = "queue-full" | "daily-limit" | "stopping";

export interface DispatcherOptions {
  store: Store;
  worker: Worker;
  concurrency: number;
  queueLimit: number;
}

const DAY_MS = 86_400_000;

/**
 * The queue between events and runs. A run that was going when the process
 * stopped is marked `interrupted` and never repeated: it may have written.
 */
export async function createDispatcher({ store, worker, concurrency, queueLimit }: DispatcherOptions) {
  const queue: string[] = [];
  const running = new Map<string, Promise<void>>();
  const cancel = new AbortController();
  let stopping = false;

  for (const record of store.all()) {
    if (record.state === "running") await store.save({ ...record, state: "interrupted" });
    if (record.state === "queued") queue.push(record.id);
  }

  const run = async (record: RunRecord): Promise<void> => {
    await store.save({ ...record, state: "running" });
    try {
      const { exitCode, result } = await worker(record, cancel.signal);
      const state = cancel.signal.aborted ? "interrupted" : exitCode === 0 ? "done" : "failed";
      await store.save({ ...record, state, exitCode, result });
    } catch (error) {
      console.error(`sam serve: run ${record.id} failed to start: ${error instanceof Error ? error.message : error}`);
      await store.save({ ...record, state: "failed" });
    }
  };

  const next = (): void => {
    while (!stopping && running.size < concurrency && queue.length > 0) {
      const record = store.get(queue.shift()!)!;
      running.set(record.id, run(record).catch(logFailure).finally(() => {
        running.delete(record.id);
        next();
      }));
    }
  };

  const overDailyLimit = (trigger: string, config: TriggerConfig): boolean => {
    if (config.maxRunsPerDay === undefined) return false;
    const since = Date.now() - DAY_MS;
    return store.all().filter((record) => record.trigger === trigger && record.createdAt > since).length >= config.maxRunsPerDay;
  };

  // events are accepted one at a time, so two cannot both take the last place
  let accepting: Promise<unknown> = Promise.resolve();
  const accept = async (trigger: string, config: TriggerConfig, args: string[], idempotencyKey?: string): Promise<{ id: string } | { refused: Refusal }> => {
    const repeated = idempotencyKey && store.all().find((record) => record.trigger === trigger && record.idempotencyKey === idempotencyKey);
    if (repeated) return { id: repeated.id };
    if (stopping) return { refused: "stopping" };
    if (queue.length >= queueLimit) return { refused: "queue-full" };
    if (overDailyLimit(trigger, config)) return { refused: "daily-limit" };

    const id = crypto.randomUUID();
    // on disk before anyone is told it was accepted
    await store.save({ id, trigger, state: "queued", createdAt: Date.now(), args, ...(idempotencyKey ? { idempotencyKey } : {}) });
    queue.push(id);
    next();
    return { id };
  };

  next();
  return {
    submit(trigger: string, config: TriggerConfig, args: string[], idempotencyKey?: string) {
      const answer = accepting.then(() => accept(trigger, config, args, idempotencyKey));
      accepting = answer.catch(() => {});
      return answer;
    },
    /** Whether a run of this trigger is queued or going. */
    busy: (trigger: string) => store.all().some((record) => record.trigger === trigger && (record.state === "queued" || record.state === "running")),
    /** Waits for running flows, then cancels them. Queued ones stay for the next start. */
    async stop(timeoutMs: number): Promise<void> {
      stopping = true;
      const finished = Promise.all(running.values());
      const timer = setTimeout(() => cancel.abort(), timeoutMs);
      await finished;
      clearTimeout(timer);
    },
    idle: async () => {
      while (running.size > 0) await Promise.all(running.values());
    },
  };
}

export type Dispatcher = Awaited<ReturnType<typeof createDispatcher>>;

function logFailure(error: unknown): void {
  console.error(`sam serve: could not record a run: ${error instanceof Error ? error.message : error}`);
}
