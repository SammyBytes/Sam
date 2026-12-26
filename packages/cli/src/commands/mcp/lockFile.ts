/** The lock file of a program: `<file>.mcp.lock.json`, next to it. */
import type { McpLockFile } from "@sam-lang/compiler";
import { existsSync, readFileSync } from "node:fs";

export const lockPath = (source: string) => `${source.replace(/\.sb$/, "")}.mcp.lock.json`;

export function loadMcpLock(source: string): McpLockFile | undefined {
  const path = lockPath(source);
  if (!existsSync(path)) return undefined;
  try {
    const lock = JSON.parse(readFileSync(path, "utf8")) as McpLockFile;
    if (lock && typeof lock.servers === "object") return lock;
  } catch {
    // said below
  }
  throw new Error(`${path} is not a lock file. Run 'sam mcp sync' again.`);
}
