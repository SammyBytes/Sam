// The runs of the files being looked at. They are kept here, not in the view, so leaving the view does not lose one.
import { createSignal } from "solid-js";
import { answered, begin, end, read, type Live } from "../../core/sbview/live";
import { type Step } from "../../core/sbview/translate";
import { backend, type Running } from "../backend";

export type Run = { flow: string; dry: boolean; from: number; until: number | null; stopped: boolean; live: Live; going: Running };

const all = new Map<string, ReturnType<typeof slot>>();
function slot() {
  const [run, set] = createSignal<Run | null>(null);
  let now: Run | null = null;
  return { run, get: () => now, set: (next: Run | null) => { now = next; set(next); } };
}

/** The run of a file, if it has one. */
export function runOf(file: string) {
  let at = all.get(file);
  if (!at) all.set(file, (at = slot()));
  const over = (run: Run, ok: boolean, error: string) => ({ ...run, until: run.until ?? Date.now(), live: run.live.over ? run.live : end(run.live, order, { ok, error, cost: run.live.cost, tokens: 0 }) });
  let order: Step[] = [];
  return {
    run: at.run,
    async start(flow: string, steps: Step[], args: string[], dry: boolean, env: string[]): Promise<void> {
      if (at.get() && at.get()!.until === null) return;
      order = steps;
      // only the keys that are saved are asked for; the rest come from the computer's own variables, if they are there
      const saved = dry || !env.length ? [] : await backend.savedKeys(env).catch(() => []);
      let mine: Running | null = null;
      const change = (with_: (run: Run) => Run) => {
        const run = at.get();
        if (run && run.going === mine) at.set(with_(run));
      };
      const lines: string[] = [];
      const hear = (line: string) => {
        if (!mine) return void lines.push(line);
        change((run) => {
          const live = read(run.live, order, line);
          return { ...run, live, until: live.over ? (run.until ?? Date.now()) : run.until };
        });
      };
      mine = backend.runSb({ path: file, flow, args, dry, wanted: Object.fromEntries(saved.map((n) => [n, n])) }, hear);
      at.set({ flow, dry, from: Date.now(), until: null, stopped: false, live: begin(steps, dry), going: mine });
      lines.forEach(hear);
      mine.done.then(
        () => change((run) => over(run, false, "")),
        (error: unknown) => change((run) => over(run, false, String(error instanceof Error ? error.message : error))),
      );
    },
    stop(): void {
      const run = at.get();
      if (!run || run.until !== null) return;
      run.going.stop();
      at.set({ ...over(run, false, ""), stopped: true });
    },
    answer(approved: boolean): void {
      const run = at.get();
      if (!run?.live.asked) return;
      run.going.answer(run.live.asked.id, approved);
      at.set({ ...run, live: answered(run.live, approved) });
    },
    forget(): void {
      if (at.get()?.until !== null) at.set(null);
    },
  };
}
