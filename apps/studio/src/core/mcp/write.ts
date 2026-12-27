import { type Flow, type McpServer } from "../types";
import { tokenKey, validServers } from "./problems";

const quoted = (text: string) => JSON.stringify(text);

function reach({ name, url, command, args, token }: McpServer): string[] {
  if (url) return [`  url: ${quoted(url)},`, ...(token ? [`  token: env(${quoted(tokenKey({ name, url }))}),`] : [])];
  return [`  command: ${quoted(command!)},`, ...(args?.length ? [`  args: [${args.map(quoted).join(", ")}],`] : [])];
}

/** One `mcp` block for each sound server of the flow. */
export const mcpBlocks = (flow: Flow): string[] =>
  validServers(flow).flatMap((server) => [`mcp ${server.name} {`, ...reach(server), `  tools: [${server.tools.map((t) => (server.mut?.includes(t) ? `mut ${t}` : t)).join(", ")}]`, "}", ""]);
