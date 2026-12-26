/** `sam mcp sync`: asks each declared server for its tools and writes what was found to the lock file. */
import { loadAllowedHosts } from "@sam-lang/analysis";
import { Parser, tokenize, type McpNode } from "@sam-lang/compiler";
import { connectMcp, isHostAllowed, lockedTools, McpError, writeLock, type McpLock } from "@sam-lang/runtime";
import { dirname } from "node:path";

export const lockPath = (source: string) => `${source.replace(/\.sb$/, "")}.mcp.lock.json`;

export async function syncMcp(sourcePath: string, log: (line: string) => void): Promise<void> {
  const program = new Parser(tokenize(await Bun.file(sourcePath).text())).parse();
  const servers = program.body.filter((node): node is McpNode => node.type === "McpDeclaration");
  if (servers.length === 0) throw new McpError("The program declares no mcp server.");

  const cwd = dirname(sourcePath);
  const allowed = await loadAllowedHosts(cwd, "mcp");
  const locked: McpLock["servers"] = {};
  for (const server of servers) locked[server.name] = await syncServer(server, cwd, allowed, log);
  await Bun.write(lockPath(sourcePath), writeLock(locked));
  log(`wrote ${lockPath(sourcePath)}`);
}

async function syncServer(server: McpNode, cwd: string, allowed: string[] | undefined, log: (line: string) => void) {
  if (server.url !== undefined && allowed && !isHostAllowed(server.url, allowed)) {
    throw new McpError(`mcp '${server.name}' may not reach '${new URL(server.url).host}': it is not in [mcp] allowed_hosts.`);
  }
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
