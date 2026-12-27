/** `sam mcp tools`: asks each declared server for everything it offers and prints it. Nothing is written. */
import { loadAllowedHosts } from "@sam-lang/analysis";
import { connectMcp } from "@sam-lang/runtime";
import { dirname } from "node:path";
import { checkHost, declaredServers } from "./servers";

export async function listMcpTools(sourcePath: string, print: (json: string) => void): Promise<void> {
  const cwd = dirname(sourcePath);
  const servers = await declaredServers(sourcePath);
  const allowed = await loadAllowedHosts(cwd, "mcp");
  const found: Record<string, { name: string; description?: string }[]> = {};
  for (const server of servers) {
    checkHost(server, allowed);
    const connection = await connectMcp(server, { cwd });
    try {
      found[server.name] = (await connection.listTools()).map(({ name, description }) => ({ name, ...(description ? { description } : {}) }));
    } finally {
      await connection.close();
    }
  }
  print(JSON.stringify(found));
}
