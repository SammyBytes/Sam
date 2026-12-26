import { For, Show, createEffect, createSignal } from "solid-js";
import { next } from "../../core/graph";
import { KIND } from "../../core/presets";
import { defaultFor } from "../../core/samples";
import { type Flow } from "../../core/types";
import { questions } from "./AskRun";
import { run, startRun, stopRun } from "../../state/rehearsal";
import { flow, now, selected, setSelected } from "../../state/store";
import { Mark } from "../../ui/Mark";
import { Markdown } from "../../ui/Markdown";
import { tr } from "../../i18n";
import { Layer } from "../../ui/layers";
import { Close } from "../../ui/Close";

/** The decision that ended the path with nothing behind it, if any. */
function deadEnd(flow: Flow, entries: ReturnType<typeof run>["entries"]): { id: string; out: string; word: string } | null {
  const last = entries.at(-1);
  if (!last || last.kind !== "if") return null;
  const out = last.answer[0]?.value === tr("yes") ? "yes" : "no";
  return next(flow, last.id, out) ? null : { id: last.id, out, word: last.answer[0]!.value };
}

export function RunPanel(props: { onAdd: (id: string, out: string) => void; onChange: () => void }) {
  const end = () => (run().done ? deadEnd(flow(), run().entries) : null);
  const flip = (id: string) => {
    const c = now().steps[id]!.cond;
    const yesNo = c.op === "true" || c.op === "false";
    const key = yesNo ? c.ref : `flip:${id}`;
    const current = yesNo ? (run().choices[key] ?? defaultFor(now(), c.ref)) : run().choices[key];
    void startRun(now(), run().input, { ...run().choices, [key]: !current });
  };
  /** The one thing to know first. */
  const headline = () => {
    if (!run().done) return tr("rehearsing");
    const loop = run().entries.find((e) => e.kind === "repeat");
    if (loop) {
      return loop.answer[0]?.value ?? "";
    }
    const judge = run().entries.filter((e) => approval(e)).at(-1);
    const last = run().entries.filter((e) => e.kind === "agent" || e.kind === "check").at(-1);
    if (judge) {
      const yes = ![tr("no"), tr("failed")].includes(approval(judge)!.value);
      const head = tr(yes ? "approved-by" : "not-approved-by", { name: judge.name });
      return last && last !== judge && last.key > judge.key ? tr("followed", { head, next: last.name }) : head;
    }
    const steps = run().entries.length;
    return tr("ended-in", { n: steps });
  };
  const approval = (e: ReturnType<typeof run>["entries"][number]) => e.answer.find((a) => a.label === tr("field-approved") || a.value === tr("passed") || a.value === tr("failed"));
  const verdict = (e: ReturnType<typeof run>["entries"][number]) => {
    if (e.state === "running") return e.kind === "if" ? tr("deciding") : tr("working");
    if (e.kind === "if") return tr("by-way", { way: e.answer[0]?.value ?? "" });
    if (e.kind === "each") return e.answer[0] ? tr("did-the", { n: e.answer[0].value }) : "";
    const a = approval(e);
    return a ? (a.value === tr("yes") || a.value === tr("passed") ? tr("approved-verdict") : tr("not-approved")) : tr("done");
  };
  const tone = (e: ReturnType<typeof run>["entries"][number]) => (e.state === "running" ? undefined : approval(e) && [tr("no"), tr("failed")].includes(approval(e)!.value) ? "warn" : "good");
  const told = (e: ReturnType<typeof run>["entries"][number]) => {
    if (e.state === "running" || e.kind === "each") return "";
    if (e.kind === "if") return e.note ? `${e.note[0]!.toUpperCase()}${e.note.slice(1)}.` : "";
    if (approval(e)) return e.answer.find((a) => a.value.startsWith("• "))?.value && tone(e) === "warn" ? e.answer.find((a) => a.value.startsWith("• "))!.value : "";
    return e.answer.map((a) => a.value).join("\n");
  };
  /** The notes a repetition carries into this pass. */
  const remembered = (key: number) => {
    const mine = run().entries.find((e) => e.key === key);
    const earlier = run().entries.filter((e) => e.key < key && e.turn && e.turn !== mine?.turn && e.answer.some((a) => a.value.startsWith("• "))).at(-1);
    const loop = Object.values(flow().steps).find((s) => s.kind === "repeat" && s.memory);
    return loop && mine?.turn && earlier ? earlier.answer.find((a) => a.value.startsWith("• "))!.value : "";
  };
  const [copied, setCopied] = createSignal(false);
  let line: HTMLDivElement | undefined;
  createEffect(() => [run().entries.length, run().done] as const, () => queueMicrotask(() => line?.scrollTo({ top: line.scrollHeight, behavior: "smooth" })));
  return (
    <aside class="bench bench--side bench--run" aria-label={tr("the-rehearsal")}>
      <Layer close={stopRun} />
      <header class="bench__head">
        <div>
          <b>{headline()}</b>
          <small>{tr("made-up-answers")}</small>
        </div>
        <span class="bench__space" />
        <Close label={tr("close")} onClick={stopRun} />
      </header>
      <div class="played">
        <button type="button" class="played__text" title={tr("change-test-text")} onClick={props.onChange}>«{run().input}»</button>
        <For each={questions()}>
          {(q) => (
            <div class="ask__choice">
              <span>{q.text}</span>
              <div class="seg">
                <For each={q.options}>{(o) => <button type="button" aria-pressed={(run().choices[q.ref] ?? q.start) === o[0] ? "true" : "false"} onClick={() => void startRun(now(), run().input, { ...run().choices, [q.ref]: o[0] })}>{o[1]}</button>}</For>
              </div>
            </div>
          )}
        </For>
      </div>
      <div class="bench__body log">
        <div class="log__line" ref={(el) => (line = el)}>
          <For each={run().entries.filter((e) => e.kind !== "repeat").map((e) => e.key)}>
            {(key) => {
              const entry = () => run().entries.find((e) => e.key === key)!;
              const on = () => selected() === entry().id;
              return (
                <Show when={run().entries.some((e) => e.key === key)}>
                  <Show when={entry().turn && run().entries.filter((e) => e.kind !== "repeat" && e.key < key).at(-1)?.turn !== entry().turn}>
                    <p class="log__turn">{entry().turn}</p>
                    <Show when={remembered(key)}><p class="log__memory"><b>{tr("remembers")}</b>{remembered(key)}</p></Show>
                  </Show>
                  <div class="log__row" data-kind={entry().kind} data-on={on() ? "" : undefined} data-inside={entry().turn ? "" : undefined} onClick={() => setSelected(entry().id)}>
                    <span class="log__head"><Show when={entry().kind === "agent" && flow().steps[entry().id]} fallback={<span class="card__icon"><svg class="icon" viewBox="0 0 24 24"><path d={KIND[entry().kind].icon} /></svg></span>}><Mark id={flow().steps[entry().id]!.provider} /></Show><b>{entry().name}</b><span class="log__verdict" data-tone={tone(entry())}>{verdict(entry())}</span></span>
                    <Show when={told(entry())}><Markdown class="log__told" text={told(entry())} /></Show>
                    <Show when={entry().kind === "if" && run().done}><button type="button" class="log__flip" onClick={() => flip(entry().id)}>{tr("see-other-way")}</button></Show>
                  </div>
                </Show>
              );
            }}
          </For>
        </div>
        <Show when={run().done}>
          <div class="log__final">
            <small>{end() ? tr("by-way-ends", { way: end()!.word }) : tr("flow-gives")}</small>
            <Show when={run().result !== run().input} fallback={<p>{tr("nothing-new")}</p>}><Markdown text={run().result} /></Show>
            <div>
              <button type="button" onClick={() => void navigator.clipboard.writeText(run().result).then(() => setCopied(true))}>{copied() ? tr("copied") : tr("copy")}</button>
              <Show when={end()}><button type="button" onClick={() => props.onAdd(end()!.id, end()!.out)}>{tr("add-on-way", { way: end()!.word })}</button></Show>
            </div>
          </div>
        </Show>
      </div>
      <footer class="bench__foot">
        <button type="button" class="top__button" onClick={props.onChange}>{tr("change-data")}</button>
      </footer>
    </aside>
  );
}
