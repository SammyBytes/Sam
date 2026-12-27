/** What `mcp sync` and `mcp tools` share: the servers a program declares and where they may be. */
import { Parser, tokenize, type McpNode } from "@sam-lang/compiler";
import { isHostAllowed, McpError } from "@sam-lang/runtime";

export async function declaredServers(sourcePath: string): Promise<McpNode[]> {
  const program = new Parser(tokenize(await Bun.file(sourcePath).text())).parse();
  const servers = program.body.filter((node): node is McpNode => node.type === "McpDeclaration");
  if (servers.length === 0) throw new McpError("The program declares no mcp server.");
  return servers;
}

export function checkHost(server: McpNode, allowed: string[] | undefined): void {
  if (server.url !== undefined && allowed && !isHostAllowed(server.url, allowed)) {
    throw new McpError(`mcp '${server.name}' may not reach '${new URL(server.url).host}': it is not in [mcp] allowed_hosts.`);
  }
}
