import { createEffect, createSignal, For, Show, untrack } from "solid-js";
import { defaultFor, run, startRun, stopRun } from "./run";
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

/** The decision that ended the path with nothing behind it, if any. */
function deadEnd(flow: Flow, entries: ReturnType<typeof run>["entries"]): { id: string; out: string; word: string } | null {
  const last = entries.at(-1);
  if (!last || last.kind !== "if") return null;
  const out = last.answer[0]?.value === "sí" ? "yes" : "no";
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
    if (!run().done) return "Ensayando…";
    if (end()) return "Aquí falta un paso";
    const loop = run().entries.find((e) => e.kind === "repeat");
    if (loop) {
      const turns = parseInt(loop.answer[0]?.value ?? "0", 10);
      const max = flow().steps[loop.id]?.rounds ?? turns;
      return loop.answer[0]?.value.includes("salió bien") ? `Salió bien en la vuelta ${turns} de ${max}` : `No salió bien en ${max} vueltas`;
    }
    const steps = run().entries.length;
    return `Terminó en ${steps} ${steps === 1 ? "paso" : "pasos"}`;
  };
  const brief = (e: ReturnType<typeof run>["entries"][number]) => {
    if (e.state === "running") return e.kind === "if" ? "Decidiendo…" : "Trabajando…";
    if (e.kind === "if") return `Fue por «${e.answer[0]?.value}», ${e.note}`;
    const approved = e.answer.find((a) => a.label === "aprobado");
    if (approved) {
      const n = e.answer.find((a) => a.value.startsWith("• "))?.value.split("\n").length;
      return approved.value === "sí" ? "Aprobó" : `No aprobó${n ? `: ${n} problemas` : ""}`;
    }
    return e.answer.map((a) => a.value).join(" · ").replace(/^• /, "").replace(/\n• /g, ", ");
  };
  const [copied, setCopied] = createSignal(false);
  let line: HTMLDivElement | undefined;
  createEffect(() => [run().entries.length, run().done] as const, ([, done]) => queueMicrotask(() => line?.scrollTo({ top: !done || run().entries.some((e) => e.turn) ? line.scrollHeight : 0, behavior: "smooth" })));
  return (
    <aside class="bench bench--run" aria-label="El ensayo">
      <header class="bench__head">
        <b>{headline()}</b>
        <small>Ensayo con respuestas inventadas</small>
        <span class="bench__space" />
        <button type="button" class="top__button" onClick={props.onChange}>Cambiar datos</button>
        <button type="button" class="top__run" onClick={stopRun}>Seguir editando</button>
      </header>
      <div class="bench__body log">
        <div class="log__outcome">
          <Show when={!run().done}><p class="log__wait"><i /><i /><i /></p></Show>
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
        </div>
        <div class="log__line" ref={(el) => (line = el)}>
          <For each={run().entries.map((e) => e.key)}>
            {(key) => {
              const entry = () => run().entries.find((e) => e.key === key)!;
              const on = () => selected() === entry().id;
              return (
                <Show when={run().entries.some((e) => e.key === key)}>
                  <Show when={entry().turn && run().entries.find((e) => e.key === key - 1)?.turn !== entry().turn}><p class="log__turn">{entry().turn}</p></Show>
                  <div class="log__row" data-kind={entry().kind} data-on={on() ? "" : undefined} data-inside={entry().turn ? "" : undefined}>
                    <button type="button" class="log__head" aria-expanded={on() ? "true" : "false"} onClick={() => setSelected(on() ? null : entry().id)}>
                      <span class="card__icon"><svg class="icon" viewBox="0 0 24 24"><path d={KIND[entry().kind].icon} /></svg></span>
                      <b>{entry().name}</b>
                      <span class="log__brief">{brief(entry())}</span>
                    </button>
                    <Show when={entry().kind === "if" && run().done}><button type="button" class="log__flip" onClick={() => flip(entry().id)}>Ver el otro camino</button></Show>
                    <Show when={on()}>
                      <div class="log__detail">
                        <Show when={entry().read && entry().kind !== "if"}><span class="log__read">Leyó: {entry().read}</span></Show>
                        <For each={entry().answer}>{(a) => <span class="log__answer"><em>{a.label}</em>{a.value}</span>}</For>
                      </div>
                    </Show>
                  </div>
                </Show>
              );
            }}
          </For>
        </div>
      </div>
    </aside>
  );
}
