import { RESERVED, takenNames } from "../names";
import { providerOf } from "../providers";
import { type Flow, type McpServer, type Step } from "../types";
import { tr } from "../../i18n";

// the longest name keeps its key within what the keychain accepts
const SERVER = /^[A-Za-z_]\w{0,63}$/;
const TOOL = /^[A-Za-z_]\w*$/;

// a `.sb` string can only escape a line break and a tab: `sam` reads any other escape as plain letters.
// Invisible and direction-changing characters would make the confirmation read unlike what runs
const UNWRITABLE = /[\x00-\x08\x0B-\x1F\x7F-\x9F\p{Cs}\p{Cf}\p{Zl}\p{Zp}]/u;

/** Named after where the key goes, never after the server's name: a flow from someone else cannot send it elsewhere. */
export function tokenKey({ name, url }: Pick<McpServer, "name" | "url">): string {
  const host = url && URL.canParse(url) ? new URL(url).host : name;
  return `STUDIO_MCP_${host.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;
}

function nameProblem(flow: Flow, { name }: McpServer): string | undefined {
  if (!SERVER.test(name) || RESERVED.has(name)) return tr("mcp-bad-name", { name });
  // two names that differ only in case would share one key
  if (flow.servers!.filter((s) => s.name.toLowerCase() === name.toLowerCase()).length > 1) return tr("mcp-repeated-name", { name });
  return takenNames(flow).has(name) ? tr("mcp-taken-name", { name }) : undefined;
}

function urlProblem(text: string): string | undefined {
  // `URL` silently drops some of these, so the address confirmed would not be the one written
  if (/[\s\x00-\x1F]/.test(text)) return tr("mcp-bad-url");
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return tr("mcp-bad-url");
  }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && url.hostname === "localhost")) return tr("mcp-not-https");
  return url.username || url.password ? tr("mcp-url-credentials") : undefined;
}

function reachProblem({ url, command, args, token }: McpServer): string | undefined {
  if (Boolean(url) === Boolean(command)) return tr("mcp-url-or-command");
  if (url && args?.length) return tr("mcp-args-on-url");
  if (command && token) return tr("mcp-token-on-command");
  if (command && [command, ...(args ?? [])].some((part) => UNWRITABLE.test(part))) return tr("mcp-control-character");
  return url ? urlProblem(url) : undefined;
}

function toolsProblem({ tools }: McpServer): string | undefined {
  if (!tools.length) return tr("mcp-no-tools");
  const bad = tools.find((t) => !TOOL.test(t));
  if (bad !== undefined) return tr("mcp-bad-tool", { tool: bad });
  return new Set(tools).size < tools.length ? tr("mcp-repeated-tool") : undefined;
}

/** What keeps a server of the flow out of the file, as the person reads it. */
export const serverProblem = (flow: Flow, server: McpServer): string | undefined => nameProblem(flow, server) ?? reachProblem(server) ?? toolsProblem(server);

export const validServers = (flow: Flow): McpServer[] => (flow.servers ?? []).filter((s) => !serverProblem(flow, s));

const declared = (flow: Flow): Set<string> => new Set(validServers(flow).flatMap((s) => s.tools.filter((t) => !s.mut?.includes(t)).map((t) => `${s.name}.${t}`)));

/** What is wrong with the tools granted to an agent. */
export function grantProblem(flow: Flow, step: Step): string | undefined {
  if (!step.mcp?.length) return undefined;
  if (providerOf(step.provider).id !== "claude") return tr("mcp-only-claude");
  if (step.standIn && step.standIn.provider !== "claude") return tr("mcp-stand-in-only-claude");
  const known = declared(flow);
  const lost = step.mcp.find((grant) => !known.has(grant));
  return lost === undefined ? undefined : tr("mcp-unknown-tool", { tool: lost });
}

/** The tools one `agent` block may use: `card` is the agent the person set, `runner` who this block runs with. */
export function grantsFor(flow: Flow, card: Step, runner: Step): string[] {
  if (card.provider !== "claude" || runner.provider !== "claude" || !card.mcp?.length) return [];
  const known = declared(flow);
  return [...new Set(card.mcp)].filter((grant) => known.has(grant));
}
