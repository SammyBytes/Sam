// The course: one lesson per part of Studio, one step per thing a node has. Each step says what it is for,
// when to use it and what to do now (`l<lesson>-<step>-for`, `-when`, `-do` and `-done` in the translations).
// A new step is one entry here and its texts.
import { select, world } from "../../actions/navigate";
import { centre } from "../../actions/pointer";
import { choose } from "../../actions/steps";
import { insert } from "../../core/compose";
import { dataFor } from "../../core/data";
import { bodyOf, connect, patch } from "../../core/graph";
import { emptyFlow, presets } from "../../core/presets";
import { field } from "../../core/schema";
import type { Field } from "../../core/schema";
import type { Flow, Kind, Step } from "../../core/types";
import { run, setInput, setStandIn, startRun, stopRun } from "../../state/rehearsal";
import { change, flow, list, now, open, selected, setOpen, setSelected } from "../../state/store";
import { setPalette } from "../../state/ui";
import { tr } from "../../i18n";

export type CourseStep = {
  id: string;
  /** Where a press is welcome. */
  open: () => string;
  never?: (target: Element) => boolean;
  /** A double click on the empty board is part of it. */
  board?: boolean;
  /** What to light now. */
  aim: () => string | null;
  done: () => boolean;
  forMe: () => void;
  /** Whether a step's panel may open during it. */
  panel?: boolean;
  /** The panel of the step before stays open. */
  keep?: boolean;
  /** Gets the board ready as the step starts. */
  enter?: () => void;
  /** Dragging from one thing to another, shown by the hand. */
  drag?: () => [string, string];
  /** A dry run: the note follows it. */
  try?: boolean;
  /** The real run, which costs money and can be skipped. */
  real?: boolean;
};

export type Lesson = { steps: CourseStep[]; practice: (agent: string) => void };

const card = (id: string | undefined) => `[data-card="${id}"]`;
const opened = (id: string | undefined) => !!id && open() && selected() === id;
const palette = () => !!document.querySelector(".palette");
const after = (f: Flow, id: string | undefined, out = "next"): Step | undefined => f.steps[f.links.find((l) => l.from === id && l.out === out)?.to ?? ""];
/** The first agent after the input, and the one after it. */
export const first = (): Step | undefined => after(flow(), "start");
const second = (): Step | undefined => after(flow(), first()?.id);
const anyAgent = (): Step | undefined => Object.values(flow().steps).find((s) => s.kind === "agent");
const the = (kind: Kind): Step | undefined => Object.values(flow().steps).find((s) => s.kind === kind);
const inside = (kind: Kind, at = 0): Step | undefined => { const loop = the(kind); return loop ? flow().steps[bodyOf(flow(), loop.id)[at] ?? ""] : undefined; };
const words = (step: Step | undefined) => (step?.prompt ?? "").replace(/\{[^{}]*\}/g, "").trim();
const rehearsed = () => run().on && run().done && !run().real;

/** Things that only have to be looked at count once seen, also after closing them. */
let seen = new Set<string>();
const look = (key: string, cond: boolean): boolean => { if (cond) seen.add(key); return seen.has(key); };

/** Where a new card goes when it is added for the person: to the right of the one it follows. */
function spotBy(id: string | undefined): { x: number; y: number } {
  const r = document.querySelector(card(id))?.getBoundingClientRect();
  return r ? { x: r.right + 190, y: r.y + r.height / 2 } : { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}
function add(key: string, from: string | undefined, out = "next"): void {
  if (!from) return;
  const screen = spotBy(from);
  choose(key, { at: centre(world(screen.x, screen.y)), screen, from: { id: from, out } });
}

/** A step about one section of a step's panel. */
const section = (id: string, of: () => Step | undefined, part: string, done: () => boolean, forMe: () => void, more: Partial<CourseStep> = {}): CourseStep => ({
  id,
  panel: true,
  open: () => `${card(of()?.id)}, ${part}, .bench__close`,
  aim: () => (opened(of()?.id) ? part : card(of()?.id)),
  done,
  forMe: () => { const step = of(); if (!step) return; select(step.id, true); forMe(); },
  ...more,
});

/** "Press the + there and pick this kind of step". */
const adds = (id: string, from: () => string | undefined, kind: Kind): CourseStep => ({
  id,
  open: () => `.out[data-from="${from()}"], .palette .steps button[data-kind="${kind}"], .catch`,
  aim: () => (palette() ? `.palette .steps button[data-kind="${kind}"]` : `.out[data-from="${from()}"] .out__add`),
  done: () => after(flow(), from())?.kind === kind,
  forMe: () => add(presets().find((p) => p.kind === kind)!.key, from()),
});

const tries = (id: string, enter?: () => void): CourseStep => ({
  id,
  try: true,
  ...(enter ? { enter } : {}),
  open: () => ".top__run, .bench--run",
  aim: () => (run().on ? null : ".top__run"),
  done: rehearsed,
  forMe: () => { setOpen(false); setSelected(null); void startRun(now(), run().input, {}); },
});

const set = (of: () => Step | undefined, change_: (step: Step) => Partial<Step>) => () => { const step = of(); if (step) change((f) => patch(f, step.id, change_(f.steps[step.id]!))); };

// ── the practice flows ──
function board(made: Flow, input: string): void {
  seen = new Set();
  stopRun();
  setOpen(false);
  setSelected(null);
  setPalette(null);
  change(() => made);
  setInput(input);
  setStandIn();
}
const inputOf = (f: Flow, id: string) => `{${dataFor(f, id).find((d) => d.step.id === "start")!.ref}}`;
/** An agent added after `from`, with what it does and what it answers. */
function agentOn(f: Flow, provider: string, from: string, name: string, job: string, fields: Field[] = []): { flow: Flow; id: string } {
  const made = insert(f, `ai-${provider}`, { x: f.steps[from]!.x + 420, y: f.steps[from]!.y }, { id: from, out: "next" }, { name });
  return { flow: patch(made.flow, made.id, { prompt: job, fields }), id: made.id };
}
function reader(provider: string, name: string, job: string, fields: Field[] = []): Flow {
  const made = agentOn(emptyFlow(), provider, "start", name, "", fields);
  return patch(made.flow, made.id, { prompt: job ? `${job} ${inputOf(made.flow, made.id)}` : "" });
}

// 1 · nodes and connections
const nodes: CourseStep[] = [
  section("input", () => flow().steps.start, ".bench__body section", () => look("input", opened("start")), () => {}),
  {
    id: "create",
    board: true,
    open: () => ".palette input, .palette .agents, .palette .pick, .catch, .coach-spot",
    never: (target) => !!target.closest(".palette .steps, .palette .role"),
    aim: () => (palette() ? ".palette .agents" : ".coach-spot"),
    done: () => !!anyAgent(),
    forMe: () => { const screen = spotBy("start"); choose(`ai-${agent}`, { at: centre(world(screen.x, screen.y)), screen }); },
  },
  section("model", anyAgent, ".bench .who", () => look("model", opened(anyAgent()?.id)), () => {}),
  {
    id: "join",
    open: () => '.out[data-from="start"]',
    aim: () => "join",
    drag: () => ['.out[data-from="start"] .port--out', card(anyAgent()?.id)],
    done: () => !!anyAgent() && flow().links.some((l) => l.from === "start" && l.to === anyAgent()!.id),
    forMe: () => { const step = anyAgent(); if (step) change((f) => connect(f, "start", "next", step.id)); },
  },
];

// 2 · what a node does
let before = 0;
const does: CourseStep[] = [
  section("instruction", first, ".does", () => words(first()).length >= 8, set(first, () => ({ prompt: tr("l2-example") }))),
  section("behaviour", first, ".does", () => words(first()).length >= before + 12, set(first, (s) => ({ prompt: `${s.prompt.trim()} ${tr("l2-behaviour-example")}` })), { keep: true, enter: () => { before = words(first()).length; } }),
  section("data", first, ".does", () => /\{[^{}]+\.[^{}]+\}/.test(first()?.prompt ?? ""), () => { const step = first(); if (step) change((f) => patch(f, step.id, { prompt: `${f.steps[step.id]!.prompt.trim()} ${inputOf(f, step.id)}` })); }, { keep: true }),
  section("files", first, ".rights .may", () => look("files", opened(first()?.id)), () => {}, { keep: true }),
];

// 3 · what it hands to the others
const has = (type: Field["type"], many = false) => !!first()?.fields.some((f) => f.type === type && f.list === many);
const addField = (type: Field["type"], name: () => string) => set(first, (s) => ({ fields: [...s.fields, field(name(), type)] }));
const hands: CourseStep[] = [
  section("text", first, '.answers-to', () => has("string") || has("string", true), addField("string", () => tr("l3-text-name"))),
  section("yesno", first, '.answers-to', () => has("boolean"), addField("boolean", () => tr("l3-yesno-name")), { keep: true }),
  section("list", first, '.answers-to', () => has("string", true), set(first, (s) => ({ fields: s.fields.map((f) => (f.type === "string" ? { ...f, list: true } : f)) })), { keep: true }),
  section("read", second, ".does", () => !!first()?.fields.some((f) => second()?.prompt.includes(`{${first()!.name}.${f.name}}`)), () => { const a = first(), b = second(); if (a?.fields[0] && b) change((f) => patch(f, b.id, { prompt: `${f.steps[b.id]!.prompt.trim()} {${a.name}.${a.fields[0]!.name}}` })); }),
];

// 4 · limits and handover
const limits: CourseStep[] = [
  section("cap", first, ".limit", () => !!first()?.tokenLimit, set(first, () => ({ tokenLimit: 20000 }))),
  section("atcap", first, ".limit", () => !!first()?.standIn, () => document.querySelector<HTMLElement>(".limit .seg button:last-child")?.click(), { keep: true }),
  section("standin", first, ".limit", () => !!first()?.standIn, () => {}, { keep: true }),
  section("money", first, ".more", () => look("money", !!document.querySelector(".more input")), () => document.querySelector<HTMLElement>(".more .fold")?.click(), { keep: true }),
];

// 5 · paths
const paths: CourseStep[] = [
  adds("decide", () => first()?.id, "if"),
  section("when", () => the("if"), ".bench__body", () => look("when", opened(the("if")?.id)), () => {}),
  {
    id: "branch",
    open: () => `.out[data-from="${the("if")?.id}"][data-branch="yes"], .palette input, .palette .agents, .palette .pick, .catch`,
    never: (target) => !!target.closest(".palette .steps, .palette .role"),
    aim: () => (palette() ? ".palette .agents" : `.out[data-from="${the("if")?.id}"][data-branch="yes"] .out__add`),
    done: () => after(flow(), the("if")?.id, "yes")?.kind === "agent",
    forMe: () => add(`ai-${agent}`, the("if")?.id, "yes"),
  },
  tries("try", () => {
    const reply = after(flow(), the("if")?.id, "yes"), from = first();
    if (reply && from?.fields[1]) change((f) => patch(f, reply.id, { prompt: `${tr("l5-reply")} {${from.name}.${from.fields[1]!.name}}` }));
  }),
];

// 6 · loops
const loops: CourseStep[] = [
  adds("each", () => first()?.id, "each"),
  section("inside", () => inside("each"), ".does", () => look("inside", opened(inside("each")?.id)), () => {}, {
    enter: () => {
      const loop = the("each"), step = inside("each");
      if (loop && step) change((f) => patch(f, step.id, { name: tr("l6-worker"), prompt: `${tr("l6-worker-job")} {${loop.name}.${f.steps[loop.id]!.item}}`, writes: "" }));
    },
  }),
  adds("repeat", () => the("each")?.id, "repeat"),
  section("judge", () => inside("repeat", 1), ".answers-to", () => look("judge", opened(inside("repeat", 1)?.id)), () => {}, {
    enter: () => {
      const loop = the("repeat");
      if (!loop) return;
      change((f) => {
        const [author, judge] = bodyOf(f, loop.id).map((id) => f.steps[id]!);
        if (!author || !judge) return f;
        // the author answers in a box, so the reviewer has something of the author's to judge
        const written = patch(f, author.id, { writes: "", prompt: tr("l6-author-job"), fields: [field(tr("l6-draft"), "string")] });
        return patch(written, judge.id, { writes: "", prompt: `${tr("l6-judge-job")} {${author.name}.${tr("l6-draft")}}` });
      });
    },
  }),
  {
    id: "rounds",
    panel: true,
    open: () => `${card(the("repeat")?.id)}, .bench .stepper, .bench__close`,
    never: (target) => !!target.closest(".card, .out"),
    aim: () => (opened(the("repeat")?.id) ? ".bench .stepper" : `${card(the("repeat")?.id)} .loop__head`),
    done: () => (the("repeat")?.rounds ?? 0) >= 4,
    forMe: () => { const loop = the("repeat"); if (!loop) return; change((f) => patch(f, loop.id, { rounds: 4 })); select(loop.id, true); },
  },
  tries("try"),
];

// 7 · the result and running it
const ending: CourseStep[] = [
  {
    ...adds("check", () => first()?.id, "check"),
    // it is not in the list until it is searched for
    open: () => `.out[data-from="${first()?.id}"], .palette input, .palette .steps button[data-kind="check"], .catch`,
    never: (target) => !!target.closest(".palette .agents, .palette .role"),
    aim: () => (!palette() ? `.out[data-from="${first()?.id}"] .out__add` : document.querySelector('.palette button[data-kind="check"]') ? '.palette button[data-kind="check"]' : ".palette input"),
  },
  adds("result", () => the("check")?.id, "end"),
  section("pick", () => the("end"), ".bench__body section", () => the("end")?.result === `${first()?.name}.${tr("l7-reply")}`, set(() => the("end"), () => ({ result: `${first()?.name}.${tr("l7-reply")}` }))),
  tries("dry"),
  {
    id: "real",
    real: true,
    // the check above would fail in an empty folder: the real run is of the agent alone
    enter: () => { stopRun(); setStandIn(); change(() => reader(agent, tr("l7-reader"), tr("l7-job"), [field(tr("l7-reply"), "string")])); },
    open: () => ".scrim, .bench--run",
    aim: () => null,
    done: () => !!run().real && run().done && !run().error,
    forMe: () => {},
  },
];

/** The agent the lessons build with: the one this computer has. */
let agent = "claude";

export const COURSE: Lesson[] = [
  { steps: nodes, practice: () => board(emptyFlow(), tr("l-message")) },
  { steps: does, practice: (a) => board(reader(a, tr("l2-reader"), ""), tr("l-message")) },
  {
    steps: hands,
    practice(a) {
      const one = reader(a, tr("l3-reader"), tr("l3-job"));
      board(agentOn(one, a, Object.values(one.steps).find((s) => s.kind === "agent")!.id, tr("l3-writer"), tr("l3-writer-job")).flow, tr("l-message"));
    },
  },
  // only Claude has a spending limit per call, so this practice flow is built with it
  { steps: limits, practice: () => board(reader("claude", tr("l3-reader"), tr("l3-job")), tr("l-message")) },
  {
    steps: paths,
    practice(a) {
      board(reader(a, tr("l3-reader"), tr("l3-job"), [field(tr("l3-yesno-name"), "boolean"), field(tr("l3-text-name"), "string")]), tr("l-message"));
      setStandIn((_, f) => (f.type === "string" && !f.list ? tr("l5-stand") : undefined));
    },
  },
  {
    steps: loops,
    practice(a) {
      board(reader(a, tr("l6-reader"), tr("l6-job"), [field(tr("l6-list"), "string", { list: true })]), tr("l6-messages"));
      // one answer per message, and a second draft that takes the note in
      let turn = 0, draft = 0;
      setStandIn((_, f) => {
        if (f.name === tr("l6-list")) return [tr("l6-one"), tr("l6-two"), tr("l6-three")];
        if (f.name === tr("l6-draft")) return tr(draft++ % 2 ? "l6-better" : "l6-first");
        if (f.type !== "string") return undefined;
        return f.list ? [tr("l6-note")] : tr(["l6-answer-one", "l6-answer-two", "l6-answer-three"][turn++ % 3]!);
      });
    },
  },
  {
    steps: ending,
    practice(a) {
      board(reader(a, tr("l7-reader"), tr("l7-job"), [field(tr("l7-summary"), "string"), field(tr("l7-reply"), "string")]), tr("l-message"));
      setStandIn((_, f) => tr(f.name === tr("l7-reply") ? "l7-stand-reply" : "l7-stand-summary"));
    },
  },
];

/** Builds the practice flow of a lesson with this computer's agent. */
export function practise(number: number, with_: string): void {
  agent = with_;
  COURSE[number - 1]!.practice(with_);
}

export const hasAgent = (): boolean => list().some((id) => flow().steps[id]?.kind === "agent");
