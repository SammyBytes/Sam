// What a step answers, built from buttons: every kind of field is in sight, and adding one is picking its kind.

import { createSignal, For, Show, untrack } from "solid-js";
import { cleanName, field, Pascal, schemaBlocks, TYPES, type Field, type FieldType } from "./schema";

/** How each kind looks, what it is good for and the name it starts with. */
const KINDS: Record<FieldType, { icon: string; eg: string; name: string }> = {
  string: { icon: "Aa", eg: "un resumen", name: "respuesta" },
  number: { icon: "123", eg: "horas", name: "cantidad" },
  boolean: { icon: "✓✗", eg: "¿aprobado?", name: "aprobado" },
  choice: { icon: "◉○", eg: "alta, baja", name: "prioridad" },
  object: { icon: "{ }", eg: "con partes", name: "detalle" },
};
const free = (fields: Field[], name: string, but = ""): string => {
  const used = new Set(fields.filter((f) => f.id !== but).map((f) => f.name));
  for (let n = 1; ; n++) { const tried = n === 1 ? name : `${name} ${n}`; if (!used.has(tried)) return tried; }
};

type Props = {
  fields: Field[];
  onChange: (fields: Field[]) => void;
  /** Renaming goes through the owner too, so what reads the field follows it. */
  onRenames?: (pairs: [string, string][]) => void;
  onFocus?: () => void;
  nested?: boolean;
};

/** The kinds as buttons: to add one, or to change the one a field has. */
function Kinds(props: { on?: FieldType; small?: boolean; onPick: (type: FieldType) => void }) {
  return (
    <div class="kinds" data-small={props.small ? "" : undefined} role="group" aria-label="Tipo de campo">
      <For each={TYPES}>
        {(t) => (
          <button type="button" data-add={t.id} data-type={t.id} aria-pressed={props.on === undefined ? undefined : props.on === t.id ? "true" : "false"} title={`${t.label}: por ejemplo, ${KINDS[t.id].eg}`} onClick={() => props.onPick(t.id)}>
            <i>{KINDS[t.id].icon}</i><b>{t.label}</b>
            <Show when={!props.small}><small>{KINDS[t.id].eg}</small></Show>
          </button>
        )}
      </For>
    </div>
  );
}

function Row(props: { id: string; owner: Props; fresh: boolean }) {
  const f = () => props.owner.fields.find((x) => x.id === props.id) ?? untrack(() => field("", "string"));
  const set = (part: Partial<Field>) => props.owner.onChange(props.owner.fields.map((x) => (x.id === props.id ? { ...x, ...part } : x)));
  const [picking, setPicking] = createSignal(false);
  let option: HTMLInputElement | undefined;
  const rename = (el: HTMLInputElement) => {
    const old = f().name;
    const clean = cleanName(el.value);
    const name = clean ? free(props.owner.fields, clean, props.id) : old;
    el.value = name;
    if (name === old) return;
    set({ name });
    props.owner.onRenames?.([[old, name]]);
  };
  const addOption = (el: HTMLInputElement) => {
    const more = el.value.split(",").map((o) => o.trim().replace(/["\\]/g, "")).filter((o) => o && !f().options.includes(o));
    if (more.length) set({ options: [...f().options, ...new Set(more)] });
    el.value = "";
  };
  return (
    <div class="fieldrow">
      <div class="fieldrow__top">
        <button type="button" class="fieldrow__kind" data-type={f().type} aria-expanded={picking() ? "true" : "false"} title="Cambiar el tipo" onClick={() => setPicking(!picking())}><i>{KINDS[f().type].icon}</i>{TYPES.find((t) => t.id === f().type)!.label}</button>
        <input class="fieldrow__name" aria-label={`Nombre del campo ${f().name}`} value={f().name} ref={(el) => { if (untrack(() => props.fresh)) queueMicrotask(() => { el.focus({ preventScroll: true }); el.select(); el.scrollIntoView({ block: "nearest" }); }); }} onChange={(e) => rename(e.currentTarget)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); rename(e.currentTarget); if (option) option.focus(); else e.currentTarget.blur(); } }} />
        <button type="button" class="fieldrow__many" aria-pressed={f().list ? "true" : "false"} title="Contesta varios, como una lista" onClick={() => set({ list: !f().list })}>lista</button>
        <button type="button" class="fieldrow__remove" title="Quitar" aria-label={`Quitar ${f().name}`} onClick={() => props.owner.onChange(props.owner.fields.filter((x) => x.id !== props.id))}>×</button>
      </div>
      <Show when={picking()}>
        <Kinds small on={f().type} onPick={(type) => { set({ type }); setPicking(false); }} />
      </Show>
      <Show when={f().type === "choice"}>
        <div class="fieldrow__inside fieldrow__options">
          <For each={f().options}>{(o) => <button type="button" title="Quitar opción" onClick={() => set({ options: f().options.filter((x) => x !== o) })}>{o}<span>×</span></button>}</For>
          <input ref={(el) => (option = el)} placeholder={f().options.length ? "otra opción ↵" : "escribe una opción y Enter"} aria-label={`Nueva opción de ${f().name}`} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addOption(e.currentTarget); } }} onChange={(e) => addOption(e.currentTarget)} />
        </div>
      </Show>
      <Show when={f().type === "object"}>
        <div class="fieldrow__inside">
          <Shape nested fields={f().fields} onChange={(fields) => set({ fields })} />
        </div>
      </Show>
    </div>
  );
}

const example = (): Field[] => [field("aprobado", "boolean"), field("prioridad", "choice", { options: ["alta", "media", "baja"] }), field("hallazgos", "object", { list: true, fields: [field("titulo", "string"), field("horas", "number")] })];

export function Shape(props: Props) {
  const [fresh, setFresh] = createSignal("");
  const add = (type: FieldType) => {
    const made = field(free(props.fields, KINDS[type].name), type);
    setFresh(made.id);
    props.onChange([...props.fields, made]);
  };
  return (
    <div class="fields" onClick={() => props.onFocus?.()}>
      <For each={props.fields.map((f) => f.id)}>{(id) => <Row id={id} owner={props} fresh={untrack(fresh) === id} />}</For>
      <p class="fields__add">{props.nested ? (props.fields.length ? "Añadir dentro" : "¿Qué lleva dentro? Pulsa un tipo") : props.fields.length ? "Añadir otro campo" : "Pulsa el tipo de lo que quieres que conteste"}</p>
      <Kinds small={props.nested} onPick={add} />
      <Show when={!props.nested && props.fields.length === 0}><button type="button" class="link" onClick={() => props.onChange(example())}>o empieza con un ejemplo</button></Show>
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
