import { withoutSecrets } from "../engine/secrets";
import { inSharedCopy } from "../engine/worktree/sharedWorktree";
import { resolve } from "node:path";

/** Maximum characters kept from the end of the command output. */
export const MAX_OUTPUT_TAIL = 4000;

/** What a `check` declaration compiles to. */
export interface CheckSpec {
  /** Declared name, used by hosts for reporting and dry runs. */
  name?: string;
  /** Shell command to run. */
  command: string;
  /** Working directory, relative to the host process or absolute. */
  cwd: string;
  /** Hard limit in milliseconds. */
  timeoutMs: number;
}

/** Result shape exposed to flows by `check Name`. */
export interface CheckResult {
  ok: boolean;
  exit_code: number;
  output_tail: string;
}

const stripAnsi = (text: string): string =>
  text.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, "").trim();

/** Keeps the end of the output, where failures usually are. */
function tail(text: string): string {
  if (text.length <= MAX_OUTPUT_TAIL) return text;
  return `…${text.slice(text.length - MAX_OUTPUT_TAIL)}`;
}

/**
 * Runs a declared command and returns a deterministic result object.
 *
 * @remarks
 * This is the runtime side of `check Name`. The agent never runs the command
 * and cannot report a different exit code. The process runs through the
 * platform shell because `check.run` is a command line, not an argv array.
 * A timeout or a failure to spawn is reported as `ok: false` with
 * `exit_code: -1`; the function never throws for expected failures.
 *
 * @param spec - Command, working directory and timeout from the declaration.
 * @param options - Optional cancellation signal from the surrounding flow, and
 *   the node id that hosts use to report this call (ignored here).
 * @returns `{ ok, exit_code, output_tail }`.
 *
 * @example
 * ```ts
 * const result = await runCheck({
 *   command: "bun test",
 *   cwd: ".",
 *   timeoutMs: 120_000,
 * });
 * ```
 */
export async function runCheck(
  spec: CheckSpec,
  options?: { signal?: AbortSignal; node?: string },
): Promise<CheckResult> {
  // with `share: run`, what is being checked lives in the run's copy
  const cwd = inSharedCopy(resolve(spec.cwd));
  const isWindows = process.platform === "win32";
  const cmd = isWindows
    ? [process.env.ComSpec ?? "cmd.exe", "/d", "/s", "/c", spec.command]
    : ["/bin/sh", "-c", spec.command];

  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;

  try {
    const proc = Bun.spawn({
      cmd,
      cwd,
      env: withoutSecrets(process.env),
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      signal: options?.signal,
    });

    timer = setTimeout(() => {
      timedOut = true;
      proc.kill();
    }, spec.timeoutMs);

    const [rawStdout, rawStderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);

    const output = stripAnsi([rawStdout, rawStderr].filter(Boolean).join("\n"));

    if (timedOut) {
      const message = `Check timed out after ${spec.timeoutMs}ms.`;
      return {
        ok: false,
        exit_code: -1,
        output_tail: tail([message, output].filter(Boolean).join("\n")),
      };
    }

    return {
      ok: exitCode === 0,
      exit_code: exitCode,
      output_tail: tail(output),
    };
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    const prefix = options?.signal?.aborted
      ? "Check aborted."
      : "Check failed to start:";
    return {
      ok: false,
      exit_code: -1,
      output_tail: tail(`${prefix} ${details}`.trim()),
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
