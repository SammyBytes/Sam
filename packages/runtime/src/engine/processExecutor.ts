import fs from "node:fs";
import type { AgentError } from "../errors";
import { err, ok, type Result } from "../result";
import type { AgentConfig, LocalAgentConfig } from "./agents/agentConfig";
import { resolve } from "node:path";

const stripAnsi = (text: string): string =>
  text.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, "").trim();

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
  options?: { signal?: AbortSignal },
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

    const proc = Bun.spawn({
      cmd: [resolvedBinary, ...args],
      cwd: workspace,
      env,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      signal: options?.signal,
    });

    let timedOut = false;
    const timer = agent.timeout
      ? setTimeout(() => {
          timedOut = true;
          proc.kill();
        }, agent.timeout)
      : undefined;

    const [rawStdout, rawStderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);

    if (timer) clearTimeout(timer);

    if (timedOut) {
      return err({
        code: "TIMEOUT_ERROR",
        agentName: agent.name,
        timeoutMs: agent.timeout!,
        message: `Agent '${agent.name}' exceeded timeout of ${agent.timeout}ms.`,
      });
    }

    if (exitCode !== 0) {
      const cleanStderr = stripAnsi(rawStderr);
      const cleanStdout = stripAnsi(rawStdout);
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
  }
}
