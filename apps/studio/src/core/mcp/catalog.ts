// The services that connect with one press. Each address and program here was tried against the real one.
import type { McpServer } from "../types";

export type Entry = { id: "wiki" | "github" | "files"; title: string; server: (folder: string) => Omit<McpServer, "tools">; keys?: string; folder?: boolean };

export const CATALOG: Entry[] = [
  { id: "wiki", title: "DeepWiki", server: () => ({ name: "wiki", url: "https://mcp.deepwiki.com/mcp" }) },
  { id: "github", title: "GitHub", server: () => ({ name: "github", url: "https://api.githubcopilot.com/mcp/", token: true }), keys: "https://github.com/settings/tokens" },
  { id: "files", title: "", server: (folder) => ({ name: "files", command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", folder] }), folder: true },
];

/** A server of one's own is named after where it is, so its key stays with that address. */
export function custom(where: string, key: boolean): Omit<McpServer, "tools"> {
  const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "tool";
  if (/^https?:\/\//.test(where)) return { name: slug(URL.canParse(where) ? new URL(where).host : where), url: where, ...(key ? { token: true } : {}) };
  const [command = "", ...args] = where.trim().split(/\s+/);
  return { name: slug(args.filter((a) => !a.startsWith("-"))[0] ?? command), command, args };
}
