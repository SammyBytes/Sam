import fs from "node:fs";
import type { AgentError } from "../errors";
import { err, ok, type Result } from "../result";
import type { LocalAgentConfig } from "./agents/agentConfig";
import { resolve } from "node:path";
import { killProcessTree, type RunnerSupervisor } from "./runnerSupervisor";

const stripAnsi = (text: string): string =>
  text.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, "").trim();

/** Per-call host options for a local runner process. */
export interface AgentExecuteOptions {
  /** Cancels the process tree. */
  signal?: AbortSignal;
  /** Bounds and tracks the child process. */
  supervisor?: RunnerSupervisor;
  /** Receives each line of stdout as it arrives. A failure then reports only the last one. */
  onLine?: (line: string) => void;
}

/**
 * Resolves a command to the path Bun will execute. Bare names are looked up on
 * PATH so failures name the binary rather than a bare ENOENT.
 */
function resolveBinary(binary: string): string {
  if (binary.includes("/") || binary.includes("\\")) {
    return resolve(binary);
  }
  return Bun.which(binary) ?? binary;
}

export async function agentExecute(
  agent: LocalAgentConfig,
  binary: string,
  args: string[],
  options?: AgentExecuteOptions,
  envOverrides?: Record<string, string | undefined>,
): Promise<Result<string, AgentError>> {
  const workspace = resolve(agent.workspace);

  if (!fs.existsSync(workspace)) {
    return err({
      code: "WORKSPACE_NOT_FOUND",
      agentName: agent.name,
      workspace,
      message: `Workspace '${workspace}' does not exist for agent '${agent.name}'.`,
    });
  }

  const resolvedBinary = resolveBinary(binary);
  const runProcess = () =>
    spawnAgent(agent, resolvedBinary, args, workspace, options, envOverrides);

  if (!options?.supervisor) {
    return runProcess();
  }

  const key = `${agent.runner}:${agent.model ?? "default"}`;
  try {
    return await options.supervisor.run(key, runProcess, options.signal);
  } catch (error) {
    if (options.signal?.aborted) {
      return err({
        code: "EXECUTION_ERROR",
        agentName: agent.name,
        runner: agent.runner,
        exitCode: null,
        stderr: "Aborted.",
        message: `Execution for agent '${agent.name}' was aborted before it could start.`,
      });
    }
    throw error;
  }
}

async function readOutput(stream: ReadableStream<Uint8Array>, onLine?: (line: string) => void): Promise<string> {
  if (!onLine) return new Response(stream).text();
  const decoder = new TextDecoder();
  let all = "";
  let rest = "";
  const tell = (line: string) => {
    // showing the run never breaks it
    try {
      if (line.trim()) onLine(line);
    } catch {}
  };
  for await (const chunk of stream) {
    const text = decoder.decode(chunk, { stream: true });
    all += text;
    const lines = (rest + text).split("\n");
    rest = lines.pop()!;
    lines.forEach(tell);
  }
  tell(rest);
  return all + decoder.decode();
}

async function spawnAgent(
  agent: LocalAgentConfig,
  resolvedBinary: string,
  args: string[],
  workspace: string,
  options: AgentExecuteOptions | undefined,
  envOverrides: Record<string, string | undefined> | undefined,
): Promise<Result<string, AgentError>> {
  let proc: ReturnType<typeof Bun.spawn> | undefined;
  let unregister: (() => void) | undefined;

  try {
    const env: Record<string, string | undefined> = {
      ...process.env,
      // Some CLIs resolve their project root from PWD instead of cwd. Keep it
      // in sync with the workspace we spawn in, including isolated worktrees.
      PWD: workspace,
    };
    if (envOverrides) {
      for (const [key, value] of Object.entries(envOverrides)) {
        if (value === undefined) {
          delete env[key];
        } else {
          env[key] = value;
        }
      }
    }

    proc = Bun.spawn({
      cmd: [resolvedBinary, ...args],
      cwd: workspace,
      env,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      // Own process group so a timeout or abort can kill grandchildren too.
      detached: true,
    });
    unregister = options?.supervisor?.track(proc);

    let timedOut = false;
    let aborted = false;

    const kill = () => {
      if (proc) killProcessTree(proc);
    };

    const onAbort = () => {
      aborted = true;
      kill();
    };
    if (options?.signal?.aborted) {
      onAbort();
    } else {
      options?.signal?.addEventListener("abort", onAbort, { once: true });
    }

    const timer = agent.timeout
      ? setTimeout(() => {
          timedOut = true;
          kill();
        }, agent.timeout)
      : undefined;

    const [rawStdout, rawStderr, exitCode] = await Promise.all([
      readOutput(proc.stdout as ReadableStream<Uint8Array>, options?.onLine),
      new Response(proc.stderr as ReadableStream<Uint8Array>).text(),
      proc.exited,
    ]);

    if (timer) clearTimeout(timer);
    options?.signal?.removeEventListener("abort", onAbort);

    if (timedOut) {
      return err({
        code: "TIMEOUT_ERROR",
        agentName: agent.name,
        timeoutMs: agent.timeout!,
        message: `Agent '${agent.name}' exceeded timeout of ${agent.timeout}ms.`,
      });
    }

    if (aborted) {
      return err({
        code: "EXECUTION_ERROR",
        agentName: agent.name,
        runner: agent.runner,
        exitCode: null,
        stderr: stripAnsi(rawStderr),
        message: `Execution for agent '${agent.name}' was aborted.`,
      });
    }

    if (exitCode !== 0) {
      const cleanStderr = stripAnsi(rawStderr);
      // a stream holds everything the agent read: only its end belongs in an error
      const cleanStdout = stripAnsi(options?.onLine ? (rawStdout.trim().split("\n").at(-1) ?? "") : rawStdout);
      const details = [cleanStderr, cleanStdout].filter(Boolean).join("\n");

      return err({
        code: "EXECUTION_ERROR",
        agentName: agent.name,
        runner: agent.runner,
        exitCode,
        stderr: details,
        message: `Agent '${agent.name}' failed with exit code ${exitCode}.${details ? ` Details: ${details}` : ""}`,
      });
    }

    return ok(stripAnsi(rawStdout));
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    return err({
      code: "EXECUTION_ERROR",
      agentName: agent.name,
      runner: agent.runner,
      exitCode: null,
      stderr: details,
      message: `Execution for agent '${agent.name}' failed while starting binary '${resolvedBinary}'.${details ? ` Details: ${details}` : ""}`,
    });
  } finally {
    // The runner may have left background grandchildren behind even when it
    // exited cleanly; close the whole group before releasing the slot.
    if (proc) killProcessTree(proc);
    unregister?.();
  }
}
