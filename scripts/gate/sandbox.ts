// Runs the branch's code with no network, no credentials and one writable folder.
import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { Box } from "./types";

/** What a process needs to start, and no key. */
const SYSTEM = ["PATH", "Path", "SystemRoot", "ComSpec", "TEMP", "TMP", "TMPDIR", "USERPROFILE"];
const HIDDEN = [".ssh", ".config", ".aws", ".gnupg", ".claude", ".docker", ".kube"];

async function spawn(command: string[], cwd: string, timeout = 30 * 60_000, env?: Record<string, string>) {
  const run = Bun.spawn(command, { cwd, env, stdin: "ignore", stdout: "pipe", stderr: "pipe", timeout });
  const [out, error, code] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text(), run.exited]);
  return { code, output: `${out}\n${error}` };
}

const toolPath = () => {
  const found = ["bun", "node"].flatMap((tool) => {
    const at = tool === "bun" ? process.execPath : Bun.which(tool);
    return at ? [dirname(realpathSync(at))] : [];
  });
  return [...found, "/usr/bin", "/bin"].join(":");
};

/** Only the branches of people you trust: this is a fence, not a jail. */
export const contained: Box = (command, dir, timeoutMs) => {
  const hide = HIDDEN.map((name) => join(homedir(), name)).filter(existsSync).flatMap((at) => ["--tmpfs", at]);
  return spawn([
    "bwrap", "--ro-bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "--tmpfs", "/tmp", ...hide,
    "--bind", dir, dir, "--chdir", dir, "--unshare-net", "--unshare-pid", "--die-with-parent",
    "--clearenv", "--setenv", "HOME", "/tmp", "--setenv", "PATH", toolPath(), ...command,
  ], dir, timeoutMs);
};

/** No containment. Keys are still not passed on. */
export const uncontained: Box = (command, dir, timeoutMs) =>
  spawn(command[0] === "bun" ? [process.execPath, ...command.slice(1)] : command, dir, timeoutMs, {
    ...Object.fromEntries(SYSTEM.flatMap((name) => process.env[name] ? [[name, process.env[name]!]] : [])),
    HOME: dir,
  });
