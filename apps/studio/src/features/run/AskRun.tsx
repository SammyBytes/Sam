import { For, createSignal, untrack } from "solid-js";
import { defaultFor } from "../../core/samples";
import { isYesNo } from "../../core/schema";
import { run, startRun, stopRun } from "../../state/rehearsal";
import { flow, now } from "../../state/store";
import { draft, keepDraft } from "../../state/draft";
import { tr } from "../../i18n";
import { Layer } from "../../ui/layers";

/** The yes-or-no answers a rehearsal has to make up, and which one it starts with. */
export const questions = () => {
  const stoppers = new Set(Object.values(flow().steps).filter((s) => s.kind === "repeat").map((s) => s.cond.ref));
  return Object.values(flow().steps).flatMap((s): { ref: string; text: string; options: [boolean | number, string][]; start: boolean | number }[] => {
    if (s.kind === "repeat") return [{ ref: `${s.name}.round`, text: tr("which-round"), options: [...Array.from({ length: Math.min(s.rounds, 6) }, (_, i): [number, string] => [i + 1, String(i + 1)]), [99, tr("never")]], start: Math.min(2, s.rounds) }];
    const refs = s.kind === "check" ? [`${s.name}.ok`] : s.kind === "agent" ? s.fields.filter(isYesNo).map((f) => `${s.name}.${f.name}`) : [];
    return refs.filter((ref) => !stoppers.has(ref)).map((ref) => ({ ref, text: tr("does-answer", { name: s.name, field: ref.slice(s.name.length + 1) }), options: [[true, tr("yes-up")], [false, tr("no-up")]], start: defaultFor(flow(), ref) }));
  });
};

export function AskRun() {
  let box: HTMLTextAreaElement | undefined;
  const [choices, setChoices] = createSignal<Record<string, boolean | number>>(untrack(() => run().choices));
  const go = () => void startRun(now(), box?.value.trim() || run().input, choices());
  return (
    <div class="scrim" onClick={stopRun}>
      <Layer close={stopRun} modal />
      <div class="sheet ask" role="dialog" aria-label={tr("rehearse-flow")} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) go(); }}>
        <h2>{tr("rehearse-with")}</h2>
        <textarea rows="3" ref={(el) => { box = el; queueMicrotask(() => { el.focus(); el.select(); }); }} value={untrack(draft)} onInput={(e) => keepDraft(e.currentTarget.value)} />
        <For each={questions()}>
          {(q) => (
            <div class="ask__choice">
              <span>{q.text}</span>
              <div class="seg">
                <For each={q.options}>{(o) => <button type="button" aria-pressed={(choices()[q.ref] ?? q.start) === o[0] ? "true" : "false"} onClick={() => setChoices({ ...choices(), [q.ref]: o[0] })}>{o[1]}</button>}</For>
              </div>
            </div>
          )}
        </For>
        <p class="help">{tr("rehearse-free")}</p>
        <footer>
          <button type="button" class="top__button" onClick={stopRun}>{tr("cancel")}</button>
          <button type="button" class="top__run" onClick={go}>{tr("rehearse")} <kbd>Ctrl Enter</kbd></button>
        </footer>
      </div>
    </div>
  );
}
