import { createEffect, createSignal, For, Show, untrack } from "solid-js";
import { defaultFor, run, startRun, stopRun } from "./run";
import { KIND, next, type Flow } from "./model";
import { isYesNo } from "./schema";
import { Mark } from "./agent-parts";
import { flow, now, selected, setSelected } from "./state";

/** The yes-or-no answers a rehearsal has to make up, and which one it starts with. */
const questions = () => {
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
    const loop = run().entries.find((e) => e.kind === "repeat");
    if (loop) {
      return loop.answer[0]?.value ?? "";
    }
    const judge = run().entries.filter((e) => approval(e)).at(-1);
    const last = run().entries.filter((e) => e.kind === "agent" || e.kind === "check").at(-1);
    if (judge) {
      const yes = !["no", "falló"].includes(approval(judge)!.value);
      const then = last && last !== judge && last.key > judge.key ? `, siguió ${last.name}` : "";
      return `${judge.name} ${yes ? "aprobó" : "no aprobó"}${then}`;
    }
    const steps = run().entries.length;
    return `Terminó en ${steps} ${steps === 1 ? "paso" : "pasos"}`;
  };
  const approval = (e: ReturnType<typeof run>["entries"][number]) => e.answer.find((a) => a.label === "aprobado" || a.value === "pasó" || a.value === "falló");
  const verdict = (e: ReturnType<typeof run>["entries"][number]) => {
    if (e.state === "running") return e.kind === "if" ? "Decidiendo…" : "Trabajando…";
    if (e.kind === "if") return `Por «${e.answer[0]?.value}»`;
    if (e.kind === "each") return e.answer[0] ? `Hizo los ${e.answer[0].value}` : "";
    const a = approval(e);
    return a ? (a.value === "sí" || a.value === "pasó" ? "Aprobó" : "No aprobó") : "Listo";
  };
  const tone = (e: ReturnType<typeof run>["entries"][number]) => (e.state === "running" ? undefined : approval(e) && ["no", "falló"].includes(approval(e)!.value) ? "warn" : "good");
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
    <aside class="bench bench--side bench--run" aria-label="El ensayo">
      <header class="bench__head">
        <div>
          <b>{headline()}</b>
          <small>Ensayo con respuestas inventadas</small>
        </div>
      </header>
      <div class="played">
        <button type="button" class="played__text" title="Cambiar el texto de prueba" onClick={props.onChange}>«{run().input}»</button>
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
                    <Show when={remembered(key)}><p class="log__memory"><b>Recuerda</b>{remembered(key)}</p></Show>
                  </Show>
                  <div class="log__row" data-kind={entry().kind} data-on={on() ? "" : undefined} data-inside={entry().turn ? "" : undefined} onClick={() => setSelected(entry().id)}>
                    <span class="log__head"><Show when={entry().kind === "agent" && flow().steps[entry().id]} fallback={<span class="card__icon"><svg class="icon" viewBox="0 0 24 24"><path d={KIND[entry().kind].icon} /></svg></span>}><Mark id={flow().steps[entry().id]!.provider} /></Show><b>{entry().name}</b><span class="log__verdict" data-tone={tone(entry())}>{verdict(entry())}</span></span>
                    <Show when={told(entry())}><span class="log__told">{told(entry())}</span></Show>
                    <Show when={entry().kind === "if" && run().done}><button type="button" class="log__flip" onClick={() => flip(entry().id)}>Ver el otro camino</button></Show>
                  </div>
                </Show>
              );
            }}
          </For>
        </div>
        <Show when={run().done}>
          <div class="log__final">
            <small>{end() ? `Por «${end()!.word}» el flujo termina aquí y entrega` : "El flujo entrega"}</small>
            <Show when={run().result !== run().input} fallback={<p>Este camino no produce nada nuevo: entrega tu texto.</p>}><p>{run().result}</p></Show>
            <div>
              <button type="button" onClick={() => void navigator.clipboard.writeText(run().result).then(() => setCopied(true))}>{copied() ? "Copiado" : "Copiar"}</button>
              <Show when={end()}><button type="button" onClick={() => props.onAdd(end()!.id, end()!.out)}>+ Añadir un paso por «{end()!.word}»</button></Show>
            </div>
          </div>
        </Show>
      </div>
      <footer class="bench__foot">
        <button type="button" class="top__button" onClick={props.onChange}>Cambiar datos</button>
      </footer>
    </aside>
  );
}
