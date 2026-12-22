import { createMemo, createSignal, For, Show } from "solid-js";
import { answersOf, bodyOf, dataFor, field, KIND, next, wantsToChange, freeName, roleFor, patch, pretty, says, type Condition, type FieldType, type Step } from "./model";
import { Editor } from "./editor";
import { change, flow, now, setHint } from "./state";
import { run, preview, setInput } from "./run";

const TYPES: { id: FieldType; label: string }[] = [{ id: "string", label: "texto" }, { id: "number", label: "número" }, { id: "boolean", label: "sí o no" }, { id: "array", label: "lista" }];
const MODELS: Record<Step["runner"], [string, string][]> = {
  claude: [["haiku", "Rápido y barato"], ["sonnet", "Equilibrado"], ["opus", "El más capaz"]],
  opencode: [["default", "El que tengas configurado"]],
  online: [["gpt-5", "El más capaz"], ["gpt-5-mini", "Rápido y barato"]],
};
const RUNNERS = { claude: "Claude en tu equipo", opencode: "OpenCode en tu equipo", online: "Un servicio en línea" } as const;

const opsFor = (type: FieldType | undefined): [Condition["op"], string][] =>
  type === "boolean" ? [["true", "es sí"], ["false", "es no"]]
  : type === "number" ? [["==", "es"], ["!=", "no es"], [">", "mayor que"], ["<", "menor que"]]
  : [["==", "es"], ["!=", "no es"]];

export function Inspector(props: { id: string; onClose: () => void; onRemove: () => void }) {
  const step = createMemo(() => flow().steps[props.id]!);
  const data = createMemo(() => dataFor(flow(), props.id));
  const set = (fields: Partial<Step>, tag = "") => change((f) => patch(f, props.id, fields), tag && `${props.id}-${tag}`);
  const [draft, setDraft] = createSignal("");
  const [type, setType] = createSignal<FieldType>("string");
  const [more, setMore] = createSignal(false);
  const [adding, setAdding] = createSignal(false);
  const [clash, setClash] = createSignal("");

  /** Renaming a step keeps everything that reads it pointing at it. */
  const rename = (name: string) => {
    const old = now().steps[props.id]!.name;
    const clean = name.replace(/[.{}:]/g, "");
    if (!clean.trim()) return;
    if (Object.values(now().steps).some((s) => s.id !== props.id && s.name === clean)) return setClash(clean);
    setClash("");
    const move = (text: string) => text.replaceAll(`{${old}.`, `{${clean}.`);
    const ref = (r: string) => (r.startsWith(`${old}.`) ? `${clean}.${r.slice(old.length + 1)}` : r);
    change((f) => ({ ...f, steps: Object.fromEntries(Object.entries(f.steps).map(([id, s]) => [id, { ...s, name: id === props.id ? clean : s.name, prompt: move(s.prompt), list: ref(s.list), result: ref(s.result), cond: { ...s.cond, ref: ref(s.cond.ref) } }])) }), `${props.id}-name`);
  };
  const addField = () => {
    const name = draft().trim().replace(/\s+/g, " ").replace(/[.{}:]/g, "");
    if (!name) return;
    if (now().steps[props.id]!.fields.some((f) => f.name === name)) return setClash(name);
    set({ fields: [...now().steps[props.id]!.fields, field(name, type())] });
    setDraft("");
    setType("string");
    setAdding(false);
  };
  /** Renaming an answer field keeps everything that reads it pointing at it. */
  const renameField = (id: string, typed: string) => {
    const mine = now().steps[props.id]!;
    const old = mine.fields.find((f) => f.id === id)!.name;
    const clean = typed.trim().replace(/\s+/g, " ").replace(/[.{}:]/g, "");
    if (clean !== old && mine.fields.some((f) => f.name === clean)) return setClash(clean);
    setClash("");
    if (!clean || clean === old) return;
    const from = `${mine.name}.${old}`, to = `${mine.name}.${clean}`;
    const ref = (r: string) => (r === from ? to : r);
    change((f) => ({ ...f, steps: Object.fromEntries(Object.entries(f.steps).map(([key, s]) => [key, { ...s, fields: key === props.id ? s.fields.map((x) => (x.id === id ? { ...x, name: clean } : x)) : s.fields, prompt: s.prompt.replaceAll(`{${from}}`, `{${to}}`), list: ref(s.list), result: ref(s.result), cond: { ...s.cond, ref: ref(s.cond.ref) } }])) }));
  };
  const stoppers = createMemo(() => (step().kind === "repeat" ? bodyOf(flow(), props.id).flatMap((id) => answersOf(flow().steps[id]!)) : []));
  /** A yes/no is one choice ("Revisor aprueba"); anything else is compared with a value. */
  const choices = () =>
    data().flatMap((d) => (d.type === "boolean" ? [{ value: `${d.ref}|true`, label: says(d.ref) }, { value: `${d.ref}|false`, label: says(d.ref, false) }] : [{ value: `${d.ref}|==`, label: `${pretty(d.ref)}…` }]));
  const chosen = () => { const c = step().cond; return `${c.ref}|${c.op === "true" || c.op === "false" ? c.op : "=="}`; };
  const nameAfter = (out: string) => { const to = next(flow(), props.id, out); return to ? flow().steps[to]!.name : "termina aquí"; };
  const cond = (part: Partial<Condition>) => set({ cond: { ...now().steps[props.id]!.cond, ...part } }, "cond");

  const Chips = (p: { pick: (ref: string) => void; only?: FieldType; chosen?: string }) => {
    const shown = () => data().filter((d) => !p.only || d.type === p.only);
    return (
      <div class="chips">
        <For each={shown()} fallback={<p class="empty">{p.only === "array" ? "Ningún paso anterior devuelve una lista. Añade a un agente un campo de tipo «lista»." : "Conecta este paso después de otro para usar sus datos."}</p>}>
          {(d) => (
            <button type="button" class="chip" data-type={d.type} data-on={p.chosen === d.ref ? "" : undefined} onPointerEnter={() => setHint(d.step.id)} onPointerLeave={() => setHint(null)} onClick={() => p.pick(d.ref)}>
              {pretty(d.ref)}
            </button>
          )}
        </For>
      </div>
    );
  };
  const Fields = (p: { title: string; help: string }) => (
    <section>
      <h3>{p.title}</h3>
      <p class="help">{p.help}</p>
      <For each={step().fields.map((f) => f.id)}>
        {(id) => {
          const f = () => step().fields.find((x) => x.id === id)!;
          return (
            <Show when={step().fields.some((x) => x.id === id)}>
              <div class="field">
                <input class="field__name" aria-label={`Nombre del campo ${f().name}`} value={f().name} onChange={(e) => renameField(id, e.currentTarget.value)} />
                <select aria-label={`Tipo de ${f().name}`} value={f().type} onChange={(e) => { const t = e.currentTarget.value as FieldType; set({ fields: now().steps[props.id]!.fields.map((x) => (x.id === id ? { ...x, type: t } : x)) }); }}>
                  <For each={TYPES}>{(t) => <option value={t.id} selected={f().type === t.id}>{t.label}</option>}</For>
                </select>
                <button type="button" aria-label={`Quitar ${f().name}`} onClick={() => set({ fields: now().steps[props.id]!.fields.filter((x) => x.id !== id) })}>×</button>
              </div>
            </Show>
          );
        }}
      </For>
      <Show when={!adding()}><button type="button" class="link" onClick={() => setAdding(true)}>+ Añadir respuesta</button></Show>
      <Show when={adding()}>
      <div class="field field--new">
        <input placeholder="aprobado, resumen… y Enter" aria-label="Nombre de la respuesta" ref={(el) => queueMicrotask(() => el.focus())} value={draft()} onInput={(e) => { setDraft(e.currentTarget.value); setClash(""); }} onBlur={(e) => { if (!(e.relatedTarget as HTMLElement | null)?.closest(".field--new")) addField(); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addField(); } }} />
        <select aria-label="Tipo del nuevo campo" value={type()} onChange={(e) => setType(e.currentTarget.value as FieldType)}>
          <For each={TYPES}>{(t) => <option value={t.id} selected={type() === t.id}>{t.label}</option>}</For>
        </select>
        <button type="button" aria-label="Añadir" onClick={addField}>+</button>
      </div>
      </Show>
      <Show when={clash()}><p class="help help--warn">«{clash()}» ya se usa: elige otro nombre.</p></Show>
    </section>
  );

  return (
    <Show when={flow().steps[props.id]}>
      <aside class="bench bench--side" aria-label={`Paso ${step().name}`} data-kind={step().kind}>
        <header class="bench__head">
          <span class="card__icon"><svg class="icon" viewBox="0 0 24 24"><path d={step().icon || KIND[step().kind].icon} /></svg></span>
          <label class="bench__title">
            <input aria-label="Nombre del paso" title="Clic para cambiar el nombre" placeholder="¿Cómo lo llamas?" ref={(el) => { if (/^Agente( \d+)?$/.test(el.value || "")) queueMicrotask(() => el.select()); else queueMicrotask(() => { if (/^Agente( \d+)?$/.test(el.value)) { el.focus(); el.select(); } }); }} size={Math.max(6, step().name.length + 1)} value={step().name} readonly={step().kind === "start"} onChange={(e) => rename(e.currentTarget.value)} />
            <Show when={step().kind !== "start"}><svg class="icon bench__pencil" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" /></svg></Show>
          </label>
          <Show when={clash() && step().kind !== "agent"}><small>Ya existe «{clash()}»</small></Show>
          <span class="bench__space" />
          <Show when={step().kind !== "start"}><button type="button" class="bench__remove" onClick={props.onRemove}>Quitar</button></Show>
          <button type="button" class="bench__close" aria-label="Cerrar" onClick={props.onClose}>Listo</button>
        </header>
        <div class="bench__body">
          <Show when={step().kind === "start"}>
            <section>
              <h3>Lo que llega al flujo</h3>
              <textarea rows="3" aria-label="Texto de prueba" value={run().input} onInput={(e) => setInput(e.currentTarget.value)} />
              <p class="help">Este es el texto de prueba: con él se ensaya.</p>
            </section>
          </Show>
          <Show when={step().kind === "agent"}>
            <section>
              <h3>Qué hace</h3>
              <div onFocusOut={(e) => { if (e.currentTarget.contains(e.relatedTarget as Node | null)) return; const s = now().steps[props.id]; const role = s && /^Agente( \d+)?$/.test(s.name) ? roleFor(s.prompt) : undefined; if (role) rename(freeName(now(), role)); }}>
              <Editor value={step().prompt} data={data()} onChange={(prompt) => set({ prompt }, "prompt")} />
              </div>
              <div class="may" data-warn={wantsToChange(step()) ? "" : undefined}>
                <div class="seg" role="group" aria-label="Qué puede hacer con tu proyecto">
                  <button type="button" aria-pressed={step().writes ? "false" : "true"} onClick={() => set({ writes: "" })}>Solo propone</button>
                  <button type="button" aria-pressed={step().writes ? "true" : "false"} onClick={() => set({ writes: "**" })}>Cambia archivos</button>
                </div>
                <p>{step().writes ? "Trabaja en una copia: tu proyecto no se toca hasta que tú lo aceptes." : wantsToChange(step()) ? "Si quieres que haga el cambio, elige «Cambia archivos»." : "Lee y responde. No toca tu proyecto."}</p>
              </div>
            </section>
            <Fields title="Qué responde" help="Pide cosas concretas para usarlas en pasos siguientes." />
            <Show when={preview(flow(), props.id, run().input).length > 0}>
              <section class="preview">
                <h3>En el ensayo respondería</h3>
                <For each={preview(flow(), props.id, run().input)}>{(a) => <p><b>{a.label}</b><span>{a.value}</span></p>}</For>
              </section>
            </Show>
            <section class="more">
              <button type="button" class="fold" aria-expanded={more() ? "true" : "false"} onClick={() => setMore(!more())}>
                <span>Ajustes avanzados</span>
              </button>
              <Show when={more()}>
                <label>Quién lo hace
                  <select onChange={(e) => { const runner = e.currentTarget.value as Step["runner"]; set({ runner, model: MODELS[runner][runner === "claude" ? 1 : 0]![0] }); }}>
                    <For each={Object.entries(RUNNERS)}>{([id, label]) => <option value={id} selected={step().runner === id}>{label}</option>}</For>
                  </select>
                </label>
                <label>Cómo de listo
                  <select onChange={(e) => set({ model: e.currentTarget.value })}>
                    <For each={MODELS[step().runner]}>{(m) => <option value={m[0]} selected={step().model === m[0]}>{m[1]}</option>}</For>
                  </select>
                </label>
                <label>Gasto máximo cada vez (USD)<input type="number" min="0.05" step="0.05" value={step().budget} onInput={(e) => set({ budget: Number(e.currentTarget.value) || 0.05 }, "budget")} /></label>
              </Show>
            </section>
          </Show>
          <Show when={step().kind === "check"}>
            <section>
              <h3>Comando</h3>
              <input class="mono" value={step().command} onInput={(e) => set({ command: e.currentTarget.value }, "command")} />
              <p class="help">Devuelve «ok» si termina bien.</p>
            </section>
          </Show>
          <Show when={step().kind === "if"}>
            <section>
              <h3>Sigue por «sí» cuando</h3>
              <Show when={data().length > 0} fallback={<p class="empty">Conecta esta decisión después de otro paso para mirar lo que responde.</p>}>
                <div class="sentence">
                  <select aria-label="Cuándo sigue por sí" onChange={(e) => { const [ref = "", op = "=="] = e.currentTarget.value.split("|"); cond({ ref, op: op as Condition["op"], value: "" }); }}>
                    <Show when={!step().cond.ref}><option value="" selected>elige</option></Show>
                    <For each={choices()}>{(c) => <option value={c.value} selected={c.value === chosen()}>{c.label}</option>}</For>
                  </select>
                  <Show when={step().cond.ref && !["true", "false"].includes(step().cond.op)}>
                    <select aria-label="Comparación" onChange={(e) => cond({ op: e.currentTarget.value as Condition["op"] })}>
                      <For each={opsFor(data().find((d) => d.ref === step().cond.ref)?.type)}>{(o) => <option value={o[0]} selected={step().cond.op === o[0]}>{o[1]}</option>}</For>
                    </select>
                    <input aria-label="Valor" placeholder="escribe el valor" value={step().cond.value} onInput={(e) => cond({ value: e.currentTarget.value })} />
                  </Show>
                </div>
                <Show when={step().cond.ref && ["true", "false"].includes(step().cond.op)}>
                  <ul class="example">
                    <li><b>{says(step().cond.ref, step().cond.op === "true")}</b><span>→ {nameAfter("yes")}</span></li>
                    <li><b>{says(step().cond.ref, step().cond.op !== "true")}</b><span>→ {nameAfter("no")}</span></li>
                  </ul>
                </Show>
              </Show>
            </section>
          </Show>
          <Show when={step().kind === "each"}>
            <section class="say">
              <p class="say__line">
                Con cada una de
                <select aria-label="De qué lista" onChange={(e) => set({ list: e.currentTarget.value })}>
                  <Show when={!step().list}><option value="" selected>elige una lista</option></Show>
                  <For each={data().filter((d) => d.type === "array")}>{(d) => <option value={d.ref} selected={step().list === d.ref}>{pretty(d.ref)}</option>}</For>
                </select>
              </p>
              <p class="help">{data().some((d) => d.type === "array") ? "Lo que hay dentro de la caja se hace una vez por cada una." : "Todavía no hay ninguna lista. Pon antes un paso que responda una, por ejemplo un Planificador."}</p>
            </section>
          </Show>
          <Show when={step().kind === "repeat"}>
            <section class="say">
              <p class="say__line">
                Repite hasta que
                <Show when={stoppers().length > 0} fallback={<em>(pon dentro un agente que responda sí o no)</em>}>
                  <select aria-label="Cuándo parar" onChange={(e) => cond({ ref: e.currentTarget.value, op: "true" })}>
                    <Show when={!step().cond.ref}><option value="" selected>elige</option></Show>
                    <For each={stoppers()}>{(a) => <option value={a.ref} selected={step().cond.ref === a.ref}>{says(a.ref)}</option>}</For>
                  </select>
                  ,
                </Show>
                como máximo
                <span class="stepper">
                  <button type="button" aria-label="Menos" onClick={() => set({ rounds: Math.max(1, now().steps[props.id]!.rounds - 1) })}>−</button>
                  <b>{step().rounds}</b>
                  <button type="button" aria-label="Más" onClick={() => set({ rounds: Math.min(20, now().steps[props.id]!.rounds + 1) })}>+</button>
                </span>
                veces.
              </p>
              <label class="switch">
                <input type="checkbox" checked={step().memory} onChange={(e) => set({ memory: e.currentTarget.checked })} />
                <span>La siguiente vuelta recuerda lo que faltó</span>
              </label>
              <p class="help">El revisor lo anota en una copia aparte del proyecto y los demás lo leen. Cada vuelta cuesta, por eso hay un máximo.</p>
            </section>
          </Show>
          <Show when={step().kind === "end"}>
            <section>
              <h3>Qué entrega el flujo</h3>
              <Chips pick={(ref) => set({ result: ref })} chosen={step().result} />
            </section>
          </Show>
        </div>
      </aside>
    </Show>
  );
}
