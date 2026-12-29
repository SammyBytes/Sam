import { watchPolicy, type TriggerConfig } from "@sam-lang/analysis";
import { dirname, resolve } from "node:path";
import type { ApprovalRequestLine } from "../run/approvalChannel";
import type { Approvals } from "./approvals";
import type { Worker } from "./dispatcher";

/** The command that runs this same Sam, from source or as a compiled binary. */
export function samCommand(main = Bun.main, executable = process.execPath): string[] {
  const compiled = main.includes("$bunfs") || main.includes("~BUN");
  return compiled ? [executable] : [executable, main];
}

export interface WorkerOptions {
  command?: string[];
  /** Where the questions of a run wait; without it they are denied. */
  approvals?: Approvals;
}

/**
 * Runs each event as its own `sam run`, so a crash or an exhausted budget stays
 * inside it. Arguments go on stdin, out of sight of the process list, and the
 * server's secrets are not passed on.
 *
 * @param directory - Project folder, where the runs start.
 */
export function processWorker(triggers: Map<string, TriggerConfig>, secretNames: readonly string[], directory: string, { command = samCommand(), approvals }: WorkerOptions = {}): Worker {
  // as they were when the server started: a restart is what accepts a new policy
  const policies = new Map([...triggers.values()].map((trigger) => [trigger.file, watchPolicy(dirname(resolve(directory, trigger.file))).during()]));

  return async (record, signal) => {
    const trigger = triggers.get(record.trigger);
    if (!trigger) throw new Error(`no trigger '${record.trigger}' in the configuration any more`);

    const changed = policies.get(trigger.file)?.();
    if (changed) {
      const message = `${changed} changed since the server started. Review it and restart sam serve.`;
      console.error(`sam serve: ${message}`);
      return { exitCode: 1, result: { ok: false, error: { code: "POLICY_CHANGED", message } } };
    }

    const limit = trigger.tokenLimit === undefined ? [] : ["--token-limit", String(trigger.tokenLimit)];
    const asking = approvals ? ["--approve-stdin"] : [];
    // empty rather than absent: Bun would fill an absent name from a `.env` file
    const env = { ...process.env, ...Object.fromEntries(secretNames.map((name) => [name, ""])) };
    const child = Bun.spawn([...command, "run", trigger.file, "--json", "--args-stdin", ...asking, ...limit], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "inherit",
      env,
      cwd: directory,
      // its own process group, so Ctrl+C reaches only `sam serve`, which waits for the run
      detached: true,
    });
    const send = (line: string) => writeLine(child.stdin, line);
    send(JSON.stringify(record.args));
    // without questions the arguments are all there is to say
    if (!approvals) child.stdin.end();

    const cancel = () => killGroup(child.pid);
    signal.addEventListener("abort", cancel, { once: true });
    const output = await readOutput(child.stdout, (request) => {
      void approvals?.ask({ run: record.id, trigger: record.trigger, message: request.message, data: request.data })
        .then((approved) => send(JSON.stringify({ id: request.id, approved })));
    });
    const exitCode = await child.exited;
    signal.removeEventListener("abort", cancel);
    approvals?.forget(record.id);
    return { exitCode: exitCode ?? 1, result: parseEnvelope(output) };
  };
}

function writeLine(stdin: { write(text: string): unknown; flush(): unknown }, line: string): void {
  try {
    stdin.write(`${line}\n`);
    stdin.flush();
  } catch {
    // the run already ended
  }
}

/** Takes the questions out of the stream and returns the rest, which is the result. */
export async function readOutput(stdout: ReadableStream<Uint8Array>, onQuestion: (request: ApprovalRequestLine) => void): Promise<string> {
  const decoder = new TextDecoder();
  const rest: string[] = [];
  let buffered = "";
  const take = (line: string) => {
    const request = asQuestion(line);
    if (request) onQuestion(request);
    else rest.push(line);
  };

  for await (const chunk of stdout) {
    const lines = (buffered + decoder.decode(chunk, { stream: true })).split("\n");
    buffered = lines.pop()!;
    lines.forEach(take);
  }
  take(buffered);
  return rest.join("\n");
}

function asQuestion(line: string): ApprovalRequestLine | undefined {
  if (!line.startsWith('{"type":"approval:request"')) return undefined;
  try {
    return JSON.parse(line) as ApprovalRequestLine;
  } catch {
    return undefined;
  }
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
