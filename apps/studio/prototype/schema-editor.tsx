// What a step answers: write a line and it is typed, or pick the type with one click.

import { createSignal, For, Show, untrack } from "solid-js";
import { cleanName, field, parseField, Pascal, schemaBlocks, TYPES, typeText, type Field, type FieldType } from "./schema";

type Props = {
  fields: Field[];
  onChange: (fields: Field[]) => void;
  /** Renaming goes through the owner, which keeps what reads the field pointing at it. */
  onRename?: (id: string, name: string) => void;
  nested?: boolean;
  /** An object just made has nothing in it yet: the cursor goes there. */
  focus?: boolean;
};

function Row(props: { id: string; owner: Props }) {
  const f = () => props.owner.fields.find((x) => x.id === props.id) ?? untrack(() => field("", "string"));
  const set = (part: Partial<Field>) => props.owner.onChange(props.owner.fields.map((x) => (x.id === props.id ? { ...x, ...part } : x)));
  const [clash, setClash] = createSignal(false);
  const rename = (typed: string) => {
    const name = cleanName(typed);
    const taken = props.owner.fields.some((x) => x.id !== props.id && x.name === name);
    setClash(taken);
    if (!name || taken || name === f().name) return;
    if (props.owner.onRename) props.owner.onRename(props.id, name); else set({ name });
  };
  const addOption = (el: HTMLInputElement) => {
    const more = el.value.split(/[|,]/).map((o) => o.trim().replace(/["\\]/g, "")).filter((o) => o && !f().options.includes(o));
    if (more.length) set({ options: [...f().options, ...more] });
    el.value = "";
  };
  return (
    <div class="shape__row">
      <div class="shape__top">
        <input class="field__name" aria-label={`Nombre de ${f().name}`} value={f().name} onChange={(e) => rename(e.currentTarget.value)} />
        <label class="shape__many" title="Contesta varios, como una lista"><input type="checkbox" checked={f().list} onChange={(e) => set({ list: e.currentTarget.checked })} />lista</label>
        <button type="button" aria-label={`Quitar ${f().name}`} onClick={() => props.owner.onChange(props.owner.fields.filter((x) => x.id !== props.id))}>×</button>
      </div>
      <div class="seg shape__types" role="group" aria-label={`Tipo de ${f().name}`}>
        <For each={props.owner.nested ? TYPES.filter((t) => t.id !== "object") : TYPES}>
          {(t) => <button type="button" aria-pressed={f().type === t.id ? "true" : "false"} onClick={() => set({ type: t.id as FieldType })}>{t.label}</button>}
        </For>
      </div>
      <Show when={f().type === "choice"}>
        <div class="shape__options">
          <For each={f().options}>{(o) => <button type="button" class="shape__option" title="Quitar opción" onClick={() => set({ options: f().options.filter((x) => x !== o) })}>{o}<span>×</span></button>}</For>
          <input placeholder={f().options.length ? "otra y Enter" : "alta, media, baja…"} aria-label={`Nueva opción de ${f().name}`} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addOption(e.currentTarget); } }} onBlur={(e) => addOption(e.currentTarget)} />
        </div>
      </Show>
      <Show when={f().type === "object"}>
        <div class="shape__inside">
          <Shape nested focus={untrack(() => f().fields.length === 0)} fields={f().fields} onChange={(fields) => set({ fields })} />
        </div>
      </Show>
      <Show when={clash()}><p class="help help--warn">Ese nombre ya se usa.</p></Show>
    </div>
  );
}

export function Shape(props: Props) {
  const [draft, setDraft] = createSignal("");
  const [clash, setClash] = createSignal("");
  const add = () => {
    const made = parseField(draft());
    if (!made) return;
    if (props.fields.some((f) => f.name === made.name)) return setClash(made.name);
    setClash("");
    setDraft("");
    props.onChange([...props.fields, made]);
  };
  const read = () => parseField(draft());
  return (
    <div class="shape">
      <For each={props.fields.map((f) => f.id)}>{(id) => <Row id={id} owner={props} />}</For>
      <input class="shape__new" ref={(el) => { if (untrack(() => props.focus)) queueMicrotask(() => { el.focus({ preventScroll: true }); el.scrollIntoView({ block: "nearest" }); }); }} aria-label="Añadir respuesta" placeholder={props.nested ? "campo del objeto, y Enter" : "prioridad: alta | media | baja"} value={draft()} onInput={(e) => { setDraft(e.currentTarget.value); setClash(""); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} onBlur={add} />
      <Show when={read()} fallback={<Show when={!props.nested && props.fields.length === 0}><p class="help">Escribe el nombre y Enter. Con «:» eliges el tipo: <code>nota: número</code>, <code>pasos: texto[]</code>, <code>estado: listo | pendiente</code>, <code>hallazgos: lista de objetos</code>.</p></Show>}>
        {(made) => <p class="shape__reads"><kbd>Enter</kbd> añade <b>{made().name}</b> · {typeText(made())}</p>}
      </Show>
      <Show when={clash()}><p class="help help--warn">«{clash()}» ya se usa: elige otro nombre.</p></Show>
    </div>
  );
}

/** The same shape as Sam writes it. */
export function ShapeCode(props: { name: string; fields: Field[] }) {
  const [shown, setShown] = createSignal(false);
  return (
    <Show when={props.fields.length > 0}>
      <button type="button" class="fold" aria-expanded={shown() ? "true" : "false"} onClick={() => setShown(!shown())}><span>Ver como código</span></button>
      <Show when={shown()}><pre class="shape__code">{schemaBlocks(`${Pascal(props.name)}Answer`, props.fields).join("\n").trim()}</pre></Show>
    </Show>
  );
}
