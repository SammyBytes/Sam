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
 *
 * @param directory - Project folder, where the runs start.
 */
export function processWorker(triggers: Map<string, TriggerConfig>, secretNames: readonly string[], directory: string, command = samCommand()): Worker {
  return async (record, signal) => {
    const trigger = triggers.get(record.trigger);
    if (!trigger) throw new Error(`no trigger '${record.trigger}' in the configuration any more`);

    const limit = trigger.tokenLimit === undefined ? [] : ["--token-limit", String(trigger.tokenLimit)];
    // empty rather than absent: Bun would fill an absent name from a `.env` file
    const env = { ...process.env, ...Object.fromEntries(secretNames.map((name) => [name, ""])) };
    const child = Bun.spawn([...command, "run", trigger.file, "--json", "--args-stdin", ...limit], {
      stdin: new Blob([JSON.stringify(record.args)]),
      stdout: "pipe",
      stderr: "inherit",
      env,
      cwd: directory,
      // its own process group, so Ctrl+C reaches only `sam serve`, which waits for the run
      detached: true,
    });
    const cancel = () => killGroup(child.pid);
    signal.addEventListener("abort", cancel, { once: true });
    const [output, exitCode] = await Promise.all([new Response(child.stdout).text(), child.exited]);
    signal.removeEventListener("abort", cancel);
    return { exitCode: exitCode ?? 1, result: parseEnvelope(output) };
  };
}

/** Ends the run and whatever it started. */
function killGroup(pid: number): void {
  try {
    // Windows has no process groups
    process.kill(process.platform === "win32" ? pid : -pid, "SIGTERM");
  } catch {
    // already gone
  }
}

function parseEnvelope(output: string): unknown {
  try {
    return JSON.parse(output);
  } catch {
    return null;
  }
}
