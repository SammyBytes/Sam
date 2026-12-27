// The person names things freely; a `.sb` (and the TypeScript it becomes) cannot. Every name in the file is given out here.
import { everyAgent, standInOf } from "./limits";
import { profileSlug } from "./profiles";
import { providerOf } from "./providers";
import { Pascal, camel, schemaBlocks } from "./schema";
import { type Flow, type Step } from "./types";

/** Words of Sam and of the JavaScript it compiles to, plus what the generated program already uses. */
export const RESERVED = new Set(`schema agent edition provider env true false flow private check loop stop parallel use unsafe let if else return for break continue yield in
  await async class const var new delete this super typeof instanceof void null undefined function import export default switch case try catch finally throw while do with enum
  interface type static public protected package implements arguments eval sam chunk createRuntime value ok vcs api call`.split(/\s+/));

const identifier = (wanted: string, taken: Set<string>): string => {
  const base = /^\d/.test(wanted) ? `_${wanted}` : RESERVED.has(wanted) ? `${wanted}Step` : wanted;
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base}${n}`;
  taken.add(name);
  return name;
};

/** A field of an answer, as written in its `schema` and read after a dot. */
/** A `snake_case` name is how a service spells its data, so it stays as it is. */
export const fieldName = (name: string): string => identifier(/^[a-z][a-zA-Z0-9]*(_[a-zA-Z0-9]+)+$/.test(name) ? name : camel(name), new Set());

export type Names = {
  flow: string;
  input: string;
  /** The `agent` or `check` block of a step. */
  block: (id: string) => string;
  /** The variable that holds what a step made. */
  value: (id: string) => string;
  /** The variable a "for each" hands to what is inside it. */
  item: (id: string) => string;
};

// a chosen profile is its own `provider` block, with its own variable
export const chosen = (s: Step) => (s.profile && s.profile.of === s.provider && !providerOf(s.provider).local ? profileSlug(s.profile.name) : "");
export const blockOf = (s: Step) => [providerOf(s.provider).block, chosen(s)].filter(Boolean).join("_");
// an agent still called like its provider would clash with the `provider` block of the same name
export const naming = (flow: Flow) => namesOf(flow, everyAgent(flow).flatMap((x) => blockOf(x) || []));
export const backup = (block: string) => `${block}_backup`;

/** Every name the file already gives to something. */
export function takenNames(flow: Flow): Set<string> {
  const names = naming(flow);
  const taken = new Set([names.flow, names.input, "Worktree", ...everyAgent(flow).flatMap((s) => blockOf(s) || [])]);
  for (const s of Object.values(flow.steps)) {
    if (s.kind === "start") continue;
    taken.add(names.value(s.id));
    if (s.kind === "each") taken.add(names.item(s.id));
    if (s.kind === "agent" || s.kind === "check" || s.kind === "api") taken.add(names.block(s.id));
    if (standInOf(s)) taken.add(backup(names.block(s.id)));
    if (s.kind === "agent" && s.fields.length) for (const line of schemaBlocks(`${names.block(s.id)}Answer`, s.fields)) {
      const schema = /^schema (\w+)/.exec(line)?.[1];
      if (schema) taken.add(schema);
    }
  }
  return taken;
}

export function namesOf(flow: Flow, taken: Iterable<string>): Names {
  const blocks = new Set([...taken, "Worktree"]);
  const values = new Set<string>();
  const steps = Object.values(flow.steps);
  const name = identifier(Pascal(flow.name), blocks);
  const input = identifier(camel(flow.steps.start!.fields[0]?.name ?? "input"), values);
  const block = new Map(steps.filter((s) => s.kind === "agent" || s.kind === "check" || s.kind === "api").map((s) => [s.id, identifier(Pascal(s.name), blocks)]));
  const value = new Map(steps.filter((s) => s.id !== "start").map((s) => [s.id, identifier(camel(s.name), values)]));
  // the item may not repeat any other name: a loop inside a loop would hide the outer one
  const item = new Map(steps.filter((s) => s.kind === "each").map((s) => [s.id, identifier(camel(s.item), values)]));
  return { flow: name, input, block: (id) => block.get(id)!, value: (id) => value.get(id)!, item: (id) => item.get(id)! };
}
