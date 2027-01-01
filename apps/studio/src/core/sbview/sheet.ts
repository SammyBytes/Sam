// What the drawing hands the panel about a step: the values the file says and which of them can be changed.
import { blocksOf, connectionOf, givenUp, type Block as Provider, type Connection } from "./connect";
import { answers, type Answer, type Changes, type Name, type Target } from "./edit";
import { messageAt, type Block, type Message } from "./message";
import { locksOf, rightsOf, type Locks, type Rights } from "./rights";
import { readers, shapeOf } from "./shape";
import type { Field } from "../schema";
import { type Detail, type Step } from "./translate";

export type Sheet = {
  name: string;
  /** Where the file is: its project. */
  folder?: string;
  kind: Step["kind"];
  runner?: string;
  values: { prompt: string | null; model: string | null; budget: number | null; tokenLimit: number | null; command: string | null; writes: string; commands: boolean; web: boolean };
  answers: Answer[];
  /** The agent's schema as it may be changed here: its fields, which of them are read elsewhere, how many calls share it. */
  /** What `sam check` would refuse to grant or take away. */
  locks: Locks;
  /** How the agent reaches a model over HTTP, when that may be changed here. */
  connect: { current: Connection | null; blocks: Record<string, Provider>; gives: string[] } | null;
  shape: { fields: Field[]; used: Record<string, string[]>; shared: number } | null;
  /** What this call sends its agent, when it can be changed here. */
  message: Message | null;
  /** The names, as the editor's sections know them, of what may be changed. */
  can: ("prompt" | "model" | "budget" | "limit" | "command" | "question" | "rights")[];
  numbers: { name: Name; value: number | null }[];
  /** Why something cannot be changed. */
  notes: string[];
  /** The note about the model, which stops being true once the agent answers over HTTP. */
  modelNote?: string;
  /** What the file says that no control shows. */
  details: Detail[];
};

/** What a run says of the step, already in the person's words. */
export type Ran = { title: string; line: string; state?: string; error?: string; output?: string };

export type Panel = {
  show: (sheet: Sheet, change: (name: Name, value: string | number | null) => void, close: () => void) => void;
  ran: (said: Ran | null) => void;
};

/** Shown by a control, so not listed again. */
const COVERED = ["system_prompt", "model", "runner", "provider", "max_turns", "max_budget_usd", "timeout", "token_limit", "run", "value", "on error", "answers"];

export type Words = { locked: (name: string, how: string) => string; file: string; shared: (count: number) => string; unknown: (runner: string) => string; runners: readonly string[] };

/** The message of the step, with what is pending in it. */
function messageOf(program: { type: string; [key: string]: any }, step: Step, changes: Changes, editable: boolean): Message | null {
  if (!editable || step.kind !== "agent" || !step.spot) return null;
  const found = messageAt(program, step.spot);
  const pending = changes[`use:${step.spot}|input`];
  return found && pending !== undefined ? { ...found, blocks: JSON.parse(String(pending)) as Block[] } : found;
}

function shapeFor(program: { type: string; [key: string]: any }, step: Step, changes: Changes, editable: boolean): Sheet["shape"] {
  if (!editable || step.kind !== "agent" || !step.schema) return null;
  const fields = shapeOf(program, step.schema);
  if (!fields) return null;
  const pending = changes[`schema:${step.schema}|answers`];
  const shown = pending === undefined ? fields : (JSON.parse(String(pending)) as Field[]).map((f) => ({ ...f, fields: [] }));
  const shared = (JSON.stringify(program).match(new RegExp(`"schema":${JSON.stringify(step.schema)}[,}]`, "g")) ?? []).length;
  return { fields: shown, used: readers(program, step.schema), shared };
}

export function sheetFor(step: Step, name: string, target: Target | null, program: { type: string; [key: string]: any }, changes: Changes, uses: number, editable: boolean, words: Words): Sheet {
  const field = (n: Name) => target?.fields.find((f) => f.name === n);
  const value = (n: Name) => changes[`${target?.id}|${n}`] ?? field(n)?.value ?? null;
  const text = (n: Name) => (value(n) === null ? null : String(value(n)));
  const number = (n: Name) => (value(n) === null ? null : Number(value(n)));
  const detail = (label: string) => step.details.find((d) => d.label === label)?.value ?? "";
  const permissions = detail("permissions");
  const writes = /allow_paths: ([^,]+(?:, [^,:]+)*)/.exec(permissions)?.[1] ?? (permissions.includes("allow_writes: true") ? "**" : "");
  const blocks = blocksOf(program);
  const pendingConnection = changes[`${target?.id}|connection`];
  const to: Connection | null = pendingConnection !== undefined ? JSON.parse(String(pendingConnection)) : null;
  const runner = to?.block ?? target?.runner;
  const known = !runner || words.runners.includes(runner) || runner in blocks;
  const open = (n: Name) => editable && Boolean(field(n)) && !field(n)!.locked;
  const can: Sheet["can"] = [];
  // instructions kept in a file of their own are changed there
  const aside = detail("system_prompt_file") !== "";
  if (open("system_prompt") && !aside) can.push("prompt");
  if (open("model") && known) can.push("model");
  if (open("max_budget_usd") && runner === "claude") can.push("budget");
  if (open("token_limit")) can.push("limit");
  if (open("run")) can.push("command");
  if (open("message")) can.push("question");
  const rights = editable && step.kind === "agent" ? rightsOf(program, target?.name ?? "") : null;
  if (rights) can.push("rights");
  const pendingRights = changes[`${target?.id}|rights`];
  const may: Rights = pendingRights !== undefined ? JSON.parse(String(pendingRights)) : rights ?? { writes, commands: permissions.includes("allow_commands: true"), web: permissions.includes("allow_web: true") };
  const notes = (target?.fields ?? []).filter((f) => f.locked).map((f) => words.locked(f.name, f.locked!));
  if (aside) notes.push(words.locked("system_prompt_file", detail("system_prompt_file")));
  if (!known) notes.push(words.unknown(runner!));
  if (uses > 1) notes.push(words.shared(uses));
  if (!target) notes.push(words.file);
  return {
    name, kind: step.kind, runner, can, notes,
    modelNote: target?.fields.filter((f) => f.name === "model" && f.locked).map((f) => words.locked(f.name, f.locked!))[0],
    values: {
      prompt: step.kind === "approve" ? text("message") ?? step.name : text("system_prompt"),
      model: typeof to?.model === "string" ? to.model : text("model"), budget: number("max_budget_usd"), tokenLimit: number("token_limit"), command: text("run") ?? (detail("run") || null),
      writes: may.writes, commands: may.commands, web: may.web,
    },
    answers: answers(program, step.schema),
    message: messageOf(program, step, changes, editable),
    connect: editable && step.kind === "agent" && target ? { current: to ?? connectionOf(program, target.name), blocks, gives: givenUp(program, target.name) } : null,
    locks: rights ? locksOf(program, target?.name ?? "") : {},
    shape: shapeFor(program, step, changes, editable),
    numbers: (["max_turns", "timeout"] as Name[]).filter((n) => open(n)).map((n) => ({ name: n, value: number(n) })),
    details: [...(step.when ? [{ label: "if", value: step.when }] : []), ...step.details.filter((d) => !COVERED.includes(d.label) && !(rights && ["permissions", "permission_mode", "capabilities"].includes(d.label)) && d.value !== "" && !(d.label === "input" && messageOf(program, step, changes, editable)))],
  };
}
