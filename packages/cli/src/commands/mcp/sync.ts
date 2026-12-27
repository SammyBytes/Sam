/** `sam mcp sync`: asks each declared server for its tools and writes what was found to the lock file. */
import { loadAllowedHosts } from "@sam-lang/analysis";
import type { McpNode } from "@sam-lang/compiler";
import { connectMcp, lockedTools, writeLock, type McpLock } from "@sam-lang/runtime";
import { dirname } from "node:path";
import { lockPath } from "./lockFile";
import { checkHost, declaredServers } from "./servers";

export async function syncMcp(sourcePath: string, log: (line: string) => void): Promise<void> {
  const servers = await declaredServers(sourcePath);

  const cwd = dirname(sourcePath);
  const allowed = await loadAllowedHosts(cwd, "mcp");
  const locked: McpLock["servers"] = {};
  for (const server of servers) locked[server.name] = await syncServer(server, cwd, allowed, log);
  await Bun.write(lockPath(sourcePath), writeLock(locked));
  log(`wrote ${lockPath(sourcePath)}`);
}

async function syncServer(server: McpNode, cwd: string, allowed: string[] | undefined, log: (line: string) => void) {
  checkHost(server, allowed);
  // said before it happens: this runs a command, or sends a token
  log(server.url === undefined ? `${server.name}: starting ${server.command}` : `${server.name}: connecting to ${new URL(server.url).host}`);
  const connection = await connectMcp(server, { cwd });
  try {
    const locked = lockedTools(server.name, server.tools, await connection.listTools());
    log(`${server.name}: ${server.tools.length} tool(s)`);
    return locked;
  } finally {
    await connection.close();
  }
}
