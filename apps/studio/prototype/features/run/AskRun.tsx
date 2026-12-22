import { For, createSignal, untrack } from "solid-js";
import { defaultFor } from "../../core/samples";
import { isYesNo } from "../../core/schema";
import { run, startRun, stopRun } from "../../state/rehearsal";
import { flow, now } from "../../state/store";

/** The yes-or-no answers a rehearsal has to make up, and which one it starts with. */
export const questions = () => {
  const stoppers = new Set(Object.values(flow().steps).filter((s) => s.kind === "repeat").map((s) => s.cond.ref));
  return Object.values(flow().steps).flatMap((s): { ref: string; text: string; options: [boolean | number, string][]; start: boolean | number }[] => {
    if (s.kind === "repeat") return [{ ref: `${s.name}.round`, text: `¿En qué vuelta sale bien?`, options: [...Array.from({ length: Math.min(s.rounds, 6) }, (_, i): [number, string] => [i + 1, String(i + 1)]), [99, "Nunca"]], start: Math.min(2, s.rounds) }];
    const refs = s.kind === "check" ? [`${s.name}.ok`] : s.kind === "agent" ? s.fields.filter(isYesNo).map((f) => `${s.name}.${f.name}`) : [];
    return refs.filter((ref) => !stoppers.has(ref)).map((ref) => ({ ref, text: `¿${s.name} responde «${ref.slice(s.name.length + 1)}»?`, options: [[true, "Sí"], [false, "No"]], start: defaultFor(flow(), ref) }));
  });
};

export function AskRun() {
  let box: HTMLTextAreaElement | undefined;
  const [choices, setChoices] = createSignal<Record<string, boolean | number>>(untrack(() => run().choices));
  const go = () => void startRun(now(), box?.value.trim() || run().input, choices());
  return (
    <div class="scrim" onClick={stopRun}>
      <div class="sheet ask" role="dialog" aria-label="Ensayar el flujo" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) go(); }}>
        <h2>¿Con qué lo ensayamos?</h2>
        <textarea rows="3" ref={(el) => { box = el; queueMicrotask(() => { el.focus(); el.select(); }); }} value={untrack(() => run().input)} />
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
        <p class="help">Un ensayo es gratis: no llama a ninguna IA, las respuestas son de ejemplo. Sirve para ver por dónde pasa.</p>
        <footer>
          <button type="button" class="top__button" onClick={stopRun}>Cancelar</button>
          <button type="button" class="top__run" onClick={go}>Ensayar <kbd>Ctrl Enter</kbd></button>
        </footer>
      </div>
    </div>
  );
}
