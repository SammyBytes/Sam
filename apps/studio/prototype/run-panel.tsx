import { createSignal, For, Show, untrack } from "solid-js";
import { askRun, defaultFor, run, startRun, stopRun } from "./run";
import { KIND, next, type Flow } from "./model";
import { flow, now, selected, setSelected } from "./state";

/** Before rehearsing: with what, and what each yes/no is going to say. */
export function AskRun() {
  let box: HTMLTextAreaElement | undefined;
  const [choices, setChoices] = createSignal<Record<string, boolean | number>>(untrack(() => run().choices));
  const stoppers = () => new Set(Object.values(flow().steps).filter((s) => s.kind === "repeat").map((s) => s.cond.ref));
  const questions = () =>
    Object.values(flow().steps).flatMap((s): { ref: string; text: string; options: [boolean | number, string][]; start: boolean | number }[] => {
      if (s.kind === "repeat") return [{ ref: `${s.name}.round`, text: `¿En qué vuelta sale bien?`, options: [...Array.from({ length: Math.min(s.rounds, 6) }, (_, i): [number, string] => [i + 1, String(i + 1)]), [99, "Nunca"]], start: Math.min(2, s.rounds) }];
      const refs = s.kind === "check" ? [`${s.name}.ok`] : s.kind === "agent" ? s.fields.filter((f) => f.type === "boolean").map((f) => `${s.name}.${f.name}`) : [];
      return refs.filter((ref) => !stoppers().has(ref)).map((ref) => ({ ref, text: `¿${s.name} responde «${ref.slice(s.name.length + 1)}»?`, options: [[true, "Sí"], [false, "No"]], start: defaultFor(flow(), ref) }));
    });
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

/** What happened: the answer first, then each step. Clicking a card shows its entry. */
/** The decision that ended the path with nothing behind it, if any. */
function deadEnd(flow: Flow, entries: ReturnType<typeof run>["entries"]): { id: string; out: string; word: string } | null {
  const last = entries.at(-1);
  if (!last || last.kind !== "if") return null;
  const out = last.answer[0]?.value === "sí" ? "yes" : "no";
  return next(flow, last.id, out) ? null : { id: last.id, out, word: last.answer[0]!.value };
}

export function RunPanel(props: { onAdd: (id: string, out: string) => void }) {
  const end = () => (run().done ? deadEnd(flow(), run().entries) : null);
  /** Flips the first yes/no that a decision looks at. */
  const otherWay = () => {
    const decision = Object.values(now().steps).find((s) => s.kind === "if" && s.cond.ref);
    if (!decision) return;
    const ref = decision.cond.ref;
    void startRun(now(), run().input, { ...run().choices, [ref]: !(run().choices[ref] ?? defaultFor(now(), ref)) });
  };
  const [copied, setCopied] = createSignal(false);
  return (
    <aside class="panel" aria-label="El ensayo">
      <header class="panel__head">
        <div>
          <b>{run().done ? "Ensayo terminado" : "Ensayando…"}</b>
          <small>Respuestas de ejemplo</small>
        </div>
        <button type="button" class="panel__close" aria-label="Volver a editar" onClick={stopRun}>×</button>
      </header>
      <div class="panel__body log">
        <Show when={end()}>
          {(dead) => (
            <div class="log__empty">
              <p>Por el camino «{dead().word}» no hay nada todavía.</p>
              <button type="button" onClick={() => props.onAdd(dead().id, dead().out)}>Añadir qué pasa si es {dead().word}</button>
            </div>
          )}
        </Show>
        <Show when={run().done && !end()}>
          <div class="log__final">
            <small>El flujo entrega</small>
            <p>{run().result}</p>
            <button type="button" onClick={() => void navigator.clipboard.writeText(run().result).then(() => setCopied(true))}>{copied() ? "Copiado" : "Copiar"}</button>
          </div>
        </Show>
        <For each={run().entries.map((e) => e.key)}>
          {(key) => {
            const entry = () => run().entries.find((e) => e.key === key)!;
            const openIt = () => !run().done || selected() === entry().id;
            return (
              <Show when={run().entries.some((e) => e.key === key)}>
                <Show when={entry().turn && run().entries.find((e) => e.key === key - 1)?.turn !== entry().turn}><p class="log__turn">{entry().turn}</p></Show>
                <button type="button" class="log__entry" data-kind={entry().kind} data-on={selected() === entry().id ? "" : undefined} aria-expanded={openIt() ? "true" : "false"} onClick={() => setSelected(selected() === entry().id ? null : entry().id)}>
                  <span class="log__head"><span class="card__icon"><svg class="icon" viewBox="0 0 24 24"><path d={KIND[entry().kind].icon} /></svg></span><b>{entry().name}</b><small>{entry().note ?? entry().answer.map((a) => a.value).join(" · ")}</small></span>
                  <Show when={openIt()}>
                    <Show when={run().done && entry().read}><span class="log__read">Leyó: {entry().read}</span></Show>
                    <For each={entry().answer}>{(a) => <span class="log__answer"><em>{a.label}</em>{a.value}</span>}</For>
                  </Show>
                  <Show when={entry().state === "running"}><span class="log__wait"><i /><i /><i /></span></Show>
                </button>
              </Show>
            );
          }}
        </For>
      </div>
      <footer class="panel__foot panel__foot--run">
        <button type="button" class="top__button" onClick={askRun}>Texto</button>
        <Show when={Object.values(flow().steps).some((s) => s.kind === "if")}><button type="button" class="top__button" disabled={!run().done} onClick={otherWay}>Otro camino</button></Show>
        <button type="button" class="top__run" onClick={stopRun}>Editar</button>
      </footer>
    </aside>
  );
}
