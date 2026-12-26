import type { McpNode } from "@sam-lang/compiler";
import type { PlanMcp } from "./steps";

/** What a server is and which tools it gives. Variables are named, never read. */
export function describeMcp(server: McpNode): PlanMcp {
  return {
    name: server.name,
    destination: server.url ?? [server.command, ...server.args].join(" "),
    ...(server.token === undefined ? {} : { credential: server.token }),
    env: server.env,
    tools: server.tools,
  };
}
