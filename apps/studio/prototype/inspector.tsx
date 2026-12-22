import { createMemo, createSignal, For, Show } from "solid-js";
import { answersOf, bodyOf, dataFor, field, KIND, patch, pretty, renameItem, type Condition, type FieldType, type Step } from "./model";
import { Editor } from "./editor";
import { change, flow, now, setHint } from "./state";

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
      <div class="field field--new">
        <input placeholder="Nuevo dato + Enter" aria-label="Nuevo campo" value={draft()} onInput={(e) => { setDraft(e.currentTarget.value); setClash(""); }} onBlur={(e) => { if (!(e.relatedTarget as HTMLElement | null)?.closest(".field--new")) addField(); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addField(); } }} />
        <select aria-label="Tipo del nuevo campo" value={type()} onChange={(e) => setType(e.currentTarget.value as FieldType)}>
          <For each={TYPES}>{(t) => <option value={t.id} selected={type() === t.id}>{t.label}</option>}</For>
        </select>
        <button type="button" aria-label="Añadir campo" onClick={addField}>+</button>
      </div>
      <Show when={clash()}><p class="help help--warn">«{clash()}» ya se usa: elige otro nombre.</p></Show>
    </section>
  );

  return (
    <Show when={flow().steps[props.id]}>
      <aside class="bench" aria-label={`Paso ${step().name}`} data-kind={step().kind}>
        <header class="bench__head">
          <span class="card__icon"><svg class="icon" viewBox="0 0 24 24"><path d={KIND[step().kind].icon} /></svg></span>
          <label class="bench__title">
            <input aria-label="Nombre del paso" size={Math.max(6, step().name.length + 1)} value={step().name} readonly={step().kind === "start"} onChange={(e) => rename(e.currentTarget.value)} />
            <Show when={step().kind !== "start"}><svg class="icon bench__pencil" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" /></svg></Show>
          </label>
          <small>{clash() && step().kind !== "agent" ? `Ya existe «${clash()}»` : KIND[step().kind].hint}</small>
          <span class="bench__space" />
          <Show when={step().kind !== "start"}><button type="button" class="bench__remove" onClick={props.onRemove}>Quitar</button></Show>
          <button type="button" class="bench__close" aria-label="Cerrar" onClick={props.onClose}>Listo</button>
        </header>
        <div class="bench__body">
          <Show when={step().kind === "start"}><Fields title="Qué recibe" help="Cada paso puede leer estos datos." /></Show>
          <Show when={step().kind === "agent"}>
            <section>
              <h3>Qué hace</h3>
              <Editor value={step().prompt} data={data()} onChange={(prompt) => set({ prompt }, "prompt")} />
            </section>
            <Fields title="Qué responde" help="Nombra lo que quieres que conteste y podrás usarlo después. Sin nada, responde texto libre." />
            <section>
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
                  <select aria-label="Qué dato" onChange={(e) => { const ref = e.currentTarget.value; cond({ ref, op: data().find((d) => d.ref === ref)?.type === "boolean" ? "true" : "==", value: "" }); }}>
                    <Show when={!step().cond.ref}><option value="" selected>elige un dato</option></Show>
                    <For each={data()}>{(d) => <option value={d.ref} selected={step().cond.ref === d.ref}>{pretty(d.ref)}</option>}</For>
                  </select>
                  <Show when={step().cond.ref}>
                    <select aria-label="Comparación" onChange={(e) => cond({ op: e.currentTarget.value as Condition["op"] })}>
                      <For each={opsFor(data().find((d) => d.ref === step().cond.ref)?.type)}>{(o) => <option value={o[0]} selected={step().cond.op === o[0]}>{o[1]}</option>}</For>
                    </select>
                    <Show when={!["true", "false"].includes(step().cond.op)}>
                      <input aria-label="Valor" placeholder="escribe el valor" value={step().cond.value} onInput={(e) => cond({ value: e.currentTarget.value })} />
                    </Show>
                  </Show>
                </div>
                <p class="help">Si no se cumple, sigue por «no».</p>
              </Show>
            </section>
          </Show>
          <Show when={step().kind === "each"}>
            <section>
              <h3>Lo que hay dentro se hace una vez por cada elemento de</h3>
              <Chips only="array" pick={(ref) => set({ list: ref })} chosen={step().list} />
              <label class="inline">y a cada uno lo llamamos<input value={step().item} onChange={(e) => { const item = e.currentTarget.value.trim().replace(/[^\p{L}\p{N}_]/gu, ""); if (item) change((f) => renameItem(f, props.id, item)); }} /></label>
            </section>
          </Show>
          <Show when={step().kind === "repeat"}>
            <section class="say">
              <p class="say__line">
                Repite hasta que
                <Show when={stoppers().length > 0} fallback={<em>(pon dentro un agente que responda sí o no)</em>}>
                  <select aria-label="Cuándo parar" onChange={(e) => cond({ ref: e.currentTarget.value, op: "true" })}>
                    <Show when={!step().cond.ref}><option value="" selected>elige</option></Show>
                    <For each={stoppers()}>{(a) => <option value={a.ref} selected={step().cond.ref === a.ref}>{pretty(a.ref)}</option>}</For>
                  </select>
                  sea sí,
                </Show>
                como máximo
                <span class="stepper">
                  <button type="button" aria-label="Menos" onClick={() => set({ rounds: Math.max(1, now().steps[props.id]!.rounds - 1) })}>−</button>
                  <b>{step().rounds}</b>
                  <button type="button" aria-label="Más" onClick={() => set({ rounds: Math.min(20, now().steps[props.id]!.rounds + 1) })}>+</button>
                </span>
                veces.
              </p>
              <p class="help">Cada vuelta empieza sin recordar la anterior: avanza lo que los agentes cambien en tu proyecto. Al final entrega el último trabajo. Cada vuelta cuesta, por eso hay un máximo.</p>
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
