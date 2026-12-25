import type { TriggerConfig } from "@sam-lang/analysis";
import type { Worker } from "./dispatcher";

/** The command that runs this same Sam, from source or as a compiled binary. */
export function samCommand(main = Bun.main, executable = process.execPath): string[] {
  const compiled = main.includes("$bunfs") || main.includes("~BUN");
  return compiled ? [executable] : [executable, main];
}

/**
 * Runs each event as its own `sam run`, so a crash or an exhausted budget stays
 * inside it. Arguments go on stdin, out of sight of the process list, and the
 * webhook secrets are not passed on.
 */
export function processWorker(triggers: Map<string, TriggerConfig>, secretNames: readonly string[], command = samCommand()): Worker {
  return async (record, signal) => {
    const trigger = triggers.get(record.trigger);
    if (!trigger) throw new Error(`no trigger '${record.trigger}' in the configuration any more`);

    const limit = trigger.tokenLimit === undefined ? [] : ["--token-limit", String(trigger.tokenLimit)];
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !secretNames.includes(name)));
    const child = Bun.spawn([...command, "run", trigger.file, "--json", "--args-stdin", ...limit], {
      stdin: new Blob([JSON.stringify(record.args)]),
      stdout: "pipe",
      stderr: "inherit",
      env,
      signal,
    });
    const [output, exitCode] = await Promise.all([new Response(child.stdout).text(), child.exited]);
    return { exitCode: exitCode ?? 1, result: parseEnvelope(output) };
  };
}

function parseEnvelope(output: string): unknown {
  try {
    return JSON.parse(output);
  } catch {
    return null;
  }
}
