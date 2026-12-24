// Lessons 3 to 5, written as data: what each beat lights, what it lets through and when it is done. A new
// lesson is one more entry here, with its texts.
import { select, world } from "../../actions/navigate";
import { centre } from "../../actions/pointer";
import { choose } from "../../actions/steps";
import { insert } from "../../core/compose";
import { dataFor } from "../../core/data";
import { bodyOf, patch } from "../../core/graph";
import { emptyFlow, presets } from "../../core/presets";
import { field } from "../../core/schema";
import type { Flow, Kind, Step } from "../../core/types";
import { run, setInput, setStandIn, startRun, stopRun } from "../../state/rehearsal";
import { change, flow, now, open, selected, setOpen, setSelected } from "../../state/store";
import { tr } from "../../i18n";

export type Spot = { x: number; y: number };
export type ChapterBeat = {
  id: `${"r" | "e" | "t"}-${string}`;
  /** Where a press is welcome. */
  open: () => string;
  /** Inside what is welcome, what is still not. */
  never?: (target: Element) => boolean;
  done: () => boolean;
  /** What to light now. */
  aim: () => string | null;
  forMe: (spot: Spot) => void;
  /** Waits for "Continue" instead of moving on by itself. */
  manual?: boolean;
  /** Gets the board ready as the beat starts. */
  enter?: () => void;
  /** Whether a step's panel may open during it. */
  panel?: boolean;
};

const after = (f: Flow, id: string | undefined): Step | undefined => f.steps[f.links.find((l) => l.from === id && l.out === "next")?.to ?? ""];
const first = (): Step | undefined => after(flow(), "start");
/** The step of a kind the lesson asks for, wherever it was put after the start. */
const the = (kind: Kind): Step | undefined => Object.values(flow().steps).find((s) => s.kind === kind);
const card = (id: string | undefined) => `.card[data-card="${id}"]`;
const palette = () => !!document.querySelector(".palette");
const rehearsed = () => run().on && run().done && !run().real;
const inputOf = (f: Flow, id: string) => dataFor(f, id).find((d) => d.step.id === "start")!.ref;

/** "Press the + there and pick this kind of step". */
const addBeat = (id: ChapterBeat["id"], from: () => string | undefined, kind: Kind): ChapterBeat => ({
  id,
  open: () => `.out[data-from="${from()}"], .palette .steps button[data-kind="${kind}"], .catch`,
  done: () => after(flow(), from())?.kind === kind,
  aim: () => (palette() ? `.palette .steps button[data-kind="${kind}"]` : `.out[data-from="${from()}"] .out__add`),
  forMe: (spot) => { const step = from(); if (step) choose(presets().find((p) => p.kind === kind)!.key, { at: centre(world(spot.x, spot.y)), screen: spot, from: { id: step, out: "next" } }); },
});

/** "Watch it happen": a free dry run of the practice flow. */
const tryBeat = (id: ChapterBeat["id"]): ChapterBeat => ({
  id,
  manual: true,
  open: () => ".top__run, .bench--run",
  done: rehearsed,
  aim: () => (run().on ? null : ".top__run"),
  forMe: () => { setOpen(false); setSelected(null); void startRun(now(), run().input, {}); },
});

/** A practice board that replaces what was there; undo brings it back. */
function board(made: Flow, input: string): void {
  stopRun();
  setOpen(false);
  setSelected(null);
  change(() => made);
  setInput(input);
}

/** An agent after the input, ready to be built on. */
function reader(agent: string, name: string, job: string, fields: ReturnType<typeof field>[]): Flow {
  const made = insert(emptyFlow(), `ai-${agent}`, { x: 420, y: 0 }, { id: "start", out: "next" }, { name });
  return patch(made.flow, made.id, { prompt: `${job} {${inputOf(made.flow, made.id)}}`, fields });
}

// lesson 3: choosing what the flow hands over
const replyRef = () => `${first()?.name}.${tr("r-reply")}`;
const result: ChapterBeat[] = [
  addBeat("r-add", () => first()?.id, "end"),
  {
    id: "r-pick",
    manual: true,
    panel: true,
    open: () => `${card(the("end")?.id)}, .bench section, .bench__close`,
    done: () => the("end")?.result === replyRef(),
    aim: () => (open() && selected() === the("end")?.id ? ".bench__body section" : card(the("end")?.id)),
    forMe: () => { const end = the("end"); if (!end) return; change((f) => patch(f, end.id, { result: replyRef() })); select(end.id, true); },
  },
  tryBeat("r-try"),
];

// lesson 4: the same thing for every item of a list
const inner = (): Step | undefined => { const loop = the("each"); return loop ? flow().steps[bodyOf(flow(), loop.id)[0] ?? ""] : undefined; };
let looked = false;
const each: ChapterBeat[] = [
  {
    id: "e-list",
    manual: true,
    panel: true,
    open: () => `${card(first()?.id)}, .answers-to .fieldrow__many, .bench__close`,
    done: () => !!first()?.fields[0]?.list,
    aim: () => (open() && selected() === first()?.id ? ".answers-to .fieldrow__many" : card(first()?.id)),
    forMe: () => { const step = first(); if (!step) return; change((f) => patch(f, step.id, { fields: f.steps[step.id]!.fields.map((x) => ({ ...x, list: true })) })); select(step.id, true); },
  },
  addBeat("e-add", () => first()?.id, "each"),
  {
    id: "e-look",
    // what the loop brought inside is said in this lesson's words, and only answers
    enter: () => {
      const loop = the("each"), step = inner();
      if (loop && step) change((f) => patch(f, step.id, { name: tr("e-worker"), prompt: `${tr("e-worker-job")} {${loop.name}.${f.steps[loop.id]!.item}}`, writes: "" }));
    },
    manual: true,
    panel: true,
    open: () => `${card(inner()?.id)}, .bench__close`,
    // seen once is enough, also after closing it
    done: () => (looked ||= open() && !!inner() && selected() === inner()!.id),
    aim: () => (open() ? ".does" : card(inner()?.id)),
    forMe: () => { const step = inner(); if (step) select(step.id, true); },
  },
  tryBeat("e-try"),
];

// lesson 5: again until it is good, with a limit
const judge = (): Step | undefined => { const loop = the("repeat"); return loop ? flow().steps[bodyOf(flow(), loop.id)[1] ?? ""] : undefined; };
let judged = false;
const turns: ChapterBeat[] = [
  addBeat("t-add", () => first()?.id, "repeat"),
  {
    id: "t-judge",
    manual: true,
    panel: true,
    enter: () => {
      const loop = the("repeat");
      if (!loop) return;
      change((f) => {
        const [author, judge] = bodyOf(f, loop.id).map((id) => f.steps[id]!);
        if (!author || !judge) return f;
        // the author answers in a box, so the reviewer has something of the author's to judge
        const written = patch(f, author.id, { writes: "", fields: [field(tr("t-slogan"), "string")] });
        return patch(written, judge.id, { writes: "", prompt: `${tr("t-judge")} {${author.name}.${tr("t-slogan")}}` });
      });
    },
    open: () => `${card(judge()?.id)}, .bench__close`,
    // seen once is enough, also after closing it
    done: () => (judged ||= open() && !!judge() && selected() === judge()!.id),
    aim: () => (open() && selected() === judge()?.id ? ".answers-to .fieldrow" : card(judge()?.id)),
    forMe: () => { const step = judge(); if (step) select(step.id, true); },
  },
  {
    id: "t-rounds",
    manual: true,
    panel: true,
    open: () => ".loop, .bench .stepper, .bench__close",
    never: (target) => !!target.closest(".card, .out"),
    done: () => (the("repeat")?.rounds ?? 0) >= 4,
    aim: () => (open() && selected() === the("repeat")?.id ? ".bench .stepper" : ".loop__head"),
    forMe: () => { const loop = the("repeat"); if (!loop) return; change((f) => patch(f, loop.id, { rounds: 4 })); select(loop.id, true); },
  },
  tryBeat("t-try"),
];

export const CHAPTERS: { number: number; prefix: "r" | "e" | "t"; beats: ChapterBeat[]; practice: (agent: string) => void }[] = [
  {
    number: 3, prefix: "r", beats: result,
    practice(agent) {
      board(reader(agent, tr("s-reader"), tr("s-reader-job"), [field(tr("r-summary"), "string"), field(tr("r-reply"), "string")]), tr("s-message"));
      setStandIn((_, f) => (f.name === tr("r-reply") ? tr("s-stand-reply") : f.name === tr("r-summary") ? tr("s-stand-detail") : undefined));
    },
  },
  {
    number: 4, prefix: "e", beats: each,
    practice(agent) {
      looked = false;
      board(reader(agent, tr("e-reader"), tr("e-reader-job"), [field(tr("e-list"), "string")]), tr("e-messages"));
      // one answer per message, in order, so each turn is seen to be its own
      let turn = 0;
      setStandIn((_, f) => (f.name === tr("e-list") && f.list ? [tr("e-one"), tr("e-two"), tr("e-three")] : f.list ? undefined : tr(["e-stand-one", "e-stand-two", "e-stand-three"][turn++ % 3]!)));
    },
  },
  {
    number: 5, prefix: "t", beats: turns,
    practice(agent) {
      judged = false;
      board(reader(agent, tr("t-reader"), tr("t-reader-job"), [field(tr("t-idea"), "string")]), tr("t-ask"));
      // the second slogan takes the note in: the correction is there to be seen
      let round = 0;
      setStandIn((_, f) => (f.type !== "string" ? undefined : f.list ? [tr("t-note")] : f.name === tr("t-slogan") ? tr(round++ % 2 ? "t-stand-better" : "t-stand") : tr("t-stand-idea")));
    },
  },
];

export const chapterOf = (at: string) => CHAPTERS.find((c) => at.startsWith(`${c.prefix}-`));
export const chapterBeat = (at: string): ChapterBeat | undefined => chapterOf(at)?.beats.find((b) => b.id === at);
