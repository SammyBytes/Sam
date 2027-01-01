// What a `.sb` agent may do: read from its declaration and written back. Only the properties that grant something
// are touched; whatever else the block says stays. Writing needs a copy to work in, so one is added if there is none.

type Ast = { type: string; [key: string]: any };
type At = (p: { line: number; column: number }) => number;
type Cut = { from: number; to: number; text: string };

export type Rights = { writes: string; commands: boolean; web: boolean };

/** What is compared and kept as a pending change. */
export const granted = (r: Rights): string => JSON.stringify({ writes: r.writes, commands: Boolean(r.writes) && r.commands, web: r.web });

const agent = (program: Ast, name: string): Ast | undefined => (program.body as Ast[]).find((d) => d.type === "AgentDeclaration" && d.name === name);
const property = (declared: Ast, name: string): Ast | undefined => declared.properties?.find((p: Ast) => p.name === name);

/** Null when the switches cannot be trusted to write it: an old edition, or an agent that runs elsewhere. */
export function rightsOf(program: Ast, name: string): Rights | null {
  const declared = agent(program, name);
  if (program.edition !== "2027" || !declared || !property(declared, "runner")) return null;
  const said = property(declared, "permissions")?.value.value ?? {};
  return { writes: said.allowWrites ? String(said.allowPaths ?? "**") : "", commands: Boolean(said.allowCommands), web: Boolean(said.allowWeb) };
}

/** The language's own lists; a test holds them equal to `packages/spec`. */
export const COMMAND_TOOLS = ["Bash", "PowerShell", "Monitor"];
export const WEB_TOOLS = ["WebFetch", "WebSearch"];

/** A `vcs` that gives the agent a copy of its own to write in. */
const isCopy = (d: Ast): boolean => d.type === "CapabilityDeclaration" && d.kind === "vcs" && d.properties?.some((p: Ast) => p.name === "mode" && (p.value?.value ?? p.value) === "worktree");

const PAIR = /([A-Za-z_]\w*)\s*:\s*("(?:\\.|[^"\\\n])*"|env\([^)]*\)|[\w.]+)/g;
const OURS = ["allow_writes", "allow_paths", "allow_commands", "allow_web"];

/** The cuts that make the agent's declaration grant exactly `want`, or none when it already does. */
export function rewriteRights(source: string, program: Ast, name: string, want: Rights, at: At): Cut[] {
  const declared = agent(program, name);
  const was = rightsOf(program, name);
  if (!declared || !was || granted(want) === granted(was)) return [];
  const commands = Boolean(want.writes) && want.commands;
  const old = property(declared, "permissions");
  const text = old ? source.slice(at(old.span.start), at(old.span.end)) : "";
  // a comment inside the block would be lost: leave it to whoever wrote it
  if (/\/\/|\/\*/.test(text)) return [];
  const pairs = [...text.slice(text.indexOf("{") + 1).matchAll(PAIR)].filter((m) => !OURS.includes(m[1]!)).map((m) => `${m[1]}: ${m[2]}`);
  pairs.push(...(want.writes ? ["allow_writes: true", `allow_paths: ${JSON.stringify(want.writes)}`] : []), ...(commands ? ["allow_commands: true"] : []), ...(want.web ? ["allow_web: true"] : []));
  const block = pairs.length ? (text.includes("\n") ? `permissions {\n    ${pairs.join(",\n    ")}\n  }` : `permissions { ${pairs.join(", ")} }`) : "";

  const set = new Map<string, string>([["permissions", block]]);
  const add: string[] = [];
  const cuts: Cut[] = [];
  const mode = property(declared, "permission_mode")?.value.value;
  if (want.writes && !was.writes) set.set("permission_mode", 'permission_mode: "acceptEdits"');
  if (!want.writes && was.writes && mode !== undefined) set.set("permission_mode", 'permission_mode: "plan"');

  if (want.writes && !was.writes) {
    const copies = (program.body as Ast[]).filter(isCopy);
    const mine: string[] = property(declared, "capabilities")?.value.value ?? [];
    if (!copies.some((d) => mine.includes(d.name))) {
      let copy = copies[0]?.name;
      if (!copy) {
        copy = "Worktree";
        for (let n = 2; (program.body as Ast[]).some((d) => d.name === copy); n++) copy = `Worktree${n}`;
        const first = (program.body as Ast[])[0]!;
        const start = source.lastIndexOf("\n", at(first.span.start)) + 1;
        cuts.push({ from: start, to: start, text: `vcs ${copy} {\n  provider: git,\n  mode: worktree\n}\n\n` });
      }
      set.set("capabilities", `capabilities: [${[...mine, copy].join(", ")}]`);
    }
  }

  const indent = /\n([ \t]+)\S/.exec(source.slice(at(declared.span.start), at(declared.span.end)))?.[1] ?? "  ";
  for (const [key, value] of set) {
    const found = property(declared, key);
    if (!found) { if (value) add.push(value); continue; }
    let from = at(found.span.start), to = at(found.span.end);
    if (!value) {
      // gone with its line and comma
      to += /^[ \t]*,?/.exec(source.slice(to))![0].length;
      from = source.lastIndexOf("\n", from);
    }
    cuts.push({ from, to, text: value });
  }
  if (add.length) {
    const from = at(declared.span.start), end = at(declared.span.end) - 1;
    const last = from + source.slice(from, end).trimEnd().length;
    const comma = /[{,]$/.test(source.slice(from, last)) ? "" : ",";
    cuts.push({ from: last, to: last, text: comma + add.map((line) => `\n${indent}${line}`).join(",") });
  }
  return cuts;
}

export type Option = "read" | "write" | "run" | "web" | "noweb";
export type Locks = Partial<Record<Option, "tools" | "fallback">>;

/** What `sam check` would refuse for this agent, so that it is not offered: what `allowed_tools` names cannot be
 * taken away, and an agent that stands in for another never gets more than it. */
export function locksOf(program: Ast, name: string): Locks {
  const declared = agent(program, name);
  const mine = rightsOf(program, name);
  const locks: Locks = {};
  if (!declared || !mine) return locks;
  const hold = (why: "tools" | "fallback", ...options: Option[]) => { for (const option of options) locks[option] ??= why; };
  const listed = String(property(declared, "allowed_tools")?.value.value ?? "").split(",").map((entry) => entry.split("(")[0]!.trim());
  if (listed.some((tool) => COMMAND_TOOLS.includes(tool))) hold("tools", "read", "write");
  if (listed.some((tool) => WEB_TOOLS.includes(tool))) hold("tools", "noweb");

  const value = (d: Ast, key: string) => property(d, key)?.value.value;
  const before = (program.body as Ast[]).filter((d) => d.type === "AgentDeclaration" && value(d, "fallback") === name);
  const after = value(declared, "fallback");
  for (const other of before) {
    const theirs = rightsOf(program, other.name);
    // Sam holds `opencode` to no limit on writing, so neither does the check
    const writing = value(other, "runner") !== "opencode" && (!theirs?.writes || (!mine.writes && theirs.writes !== "**"));
    if (writing) hold("fallback", "write", "run");
    if (!theirs?.commands) hold("fallback", "run");
    if (!theirs?.web) hold("fallback", "web");
  }
  const next = typeof after === "string" ? rightsOf(program, after) : null;
  if (next?.writes) hold("fallback", "read");
  if (next?.commands) hold("fallback", "read", "write");
  if (next?.web) hold("fallback", "noweb");
  // both must declare the same capabilities, and writing would add one to this agent alone
  const copy = (value(declared, "capabilities") as string[] | undefined)?.some((handle) => (program.body as Ast[]).some((d) => isCopy(d) && d.name === handle));
  if ((before.length || typeof after === "string") && !copy) hold("fallback", "write", "run");
  return locks;
}
