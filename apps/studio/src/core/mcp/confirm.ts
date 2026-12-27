import { type Flow, type McpServer } from "../types";
import { tr } from "../../i18n";
import { tokenKey, validServers } from "./problems";

const argument = (text: string) => (/^[^\s"']+$/.test(text) ? text : JSON.stringify(text));

function line({ name, url, command, args, token }: McpServer): string {
  if (command) return tr("mcp-sync-command", { command: [command, ...(args ?? [])].map(argument).join(" ") });
  const { host } = new URL(url!);
  return token ? tr("mcp-sync-url-key", { host, key: tokenKey(name) }) : tr("mcp-sync-url", { host });
}

/** What the person agrees to before syncing: everything that will run or be called, and every key that will be sent. */
export const syncNotice = (flow: Flow): string[] => [...validServers(flow).map(line), tr("mcp-sync-checks")];
