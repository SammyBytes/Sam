import { type McpServer } from "../types";
import { tr } from "../../i18n";

const argument = (text: string) => (/^[^\s"']+$/.test(text) ? text : JSON.stringify(text));

/** What the person agrees to before connecting: what will run or be called, and where a key will be sent. */
export function notice(server: McpServer): string {
  const { url, command, args, token } = server;
  if (command) return tr("mcp-sync-command", { command: [command, ...(args ?? [])].map(argument).join(" ") });
  const { host } = new URL(url!);
  return tr(token ? "mcp-sync-url-key" : "mcp-sync-url", { host });
}
