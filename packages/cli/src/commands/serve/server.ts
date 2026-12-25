import type { ServeConfig, TriggerConfig } from "@sam-lang/analysis";
import { createApprovals } from "./approvals";
import { createDispatcher, type Dispatcher, type Worker } from "./dispatcher";
import { createHandler, MAX_BODY_BYTES } from "./http";
import type { Loaded } from "./load";
import { openStore } from "./store";
import { processWorker } from "./worker";

const MINUTE_MS = 60_000;

/** Starts listening and the schedules. `stop` waits for running flows. */
/** @param command - How to start `sam` again; tests run it from source. */
export async function startServer(config: ServeConfig, loaded: Loaded, worker?: Worker, command?: string[]) {
  const store = await openStore(config.directory);
  await store.prune(config.retentionMs);
  const approvals = config.approval && createApprovals(config.approval.timeoutMs, (pending) => {
    console.error(`sam serve: '${pending.trigger}' is waiting for approval ${pending.id} (\`sam approvals\` shows it)`);
  });
  const secrets = [...config.webhooks.map((webhook) => webhook.secretEnv), ...(config.approval ? [config.approval.secretEnv] : [])];
  const dispatcher = await createDispatcher({
    store,
    worker: worker ?? processWorker(triggersOf(loaded), secrets, config.directory, { command, approvals }),
    concurrency: config.concurrency,
    queueLimit: config.queueLimit,
  });
  const server = Bun.serve({
    hostname: config.host,
    port: config.port,
    maxRequestBodySize: MAX_BODY_BYTES,
    fetch: createHandler(loaded.routes, dispatcher, store, approvals && { approvals, secret: loaded.approvalSecret! }),
    error: () => Response.json({ error: "Internal error." }, { status: 500 }),
  });
  const clock = everyMinute(async (now) => {
    await startDue(loaded, dispatcher, now);
    await store.prune(config.retentionMs);
  });

  return {
    url: `http://${config.host}:${server.port}`,
    dispatcher,
    async stop(): Promise<void> {
      clock.stop();
      // nobody can answer once the server is closed
      approvals?.close();
      server.stop();
      await dispatcher.stop(config.shutdownTimeoutMs);
    },
  };
}

function triggersOf({ routes, schedules }: Loaded): Map<string, TriggerConfig> {
  return new Map<string, TriggerConfig>([
    ...[...routes].map(([path, route]) => [path, route.webhook] as const),
    ...schedules.map((schedule) => [schedule.name, schedule.trigger] as const),
  ]);
}

/** Starts the schedules that are due, skipping those still going. */
export async function startDue(loaded: Loaded, dispatcher: Dispatcher, now: Date): Promise<void> {
  for (const { name, cron, trigger } of loaded.schedules) {
    if (!cron.matches(now)) continue;
    if (dispatcher.busy(name)) {
      console.error(`sam serve: skipping '${name}', the previous run is still going`);
      continue;
    }
    const answer = await dispatcher.submit(name, trigger, []);
    if ("refused" in answer) console.error(`sam serve: skipping '${name}': ${answer.refused}`);
  }
}

/** Calls `tick` once in each minute. Minutes missed while stopped are not caught up. */
function everyMinute(tick: (now: Date) => Promise<void>) {
  let timer: ReturnType<typeof setTimeout>;
  let last = Math.floor(Date.now() / MINUTE_MS);
  const once = async (now: Date) => {
    const minute = Math.floor(now.getTime() / MINUTE_MS);
    // a timer can fire a little early and land in the minute already done
    if (minute === last) return;
    last = minute;
    await tick(now);
  };
  const schedule = () => {
    timer = setTimeout(() => {
      once(new Date()).catch((error) => console.error(`sam serve: ${error instanceof Error ? error.message : error}`));
      schedule();
    }, MINUTE_MS - (Date.now() % MINUTE_MS));
  };
  schedule();
  return { stop: () => clearTimeout(timer) };
}
