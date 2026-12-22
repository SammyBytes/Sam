// What a step answers, as an outline: one line per field, typed as it is written, nested by indenting.

import { createSignal, For, Show } from "solid-js";
import { cleanName, field, Pascal, readField, schemaBlocks, type Field, type FieldType } from "./schema";

type Props = {
  fields: Field[];
  onChange: (fields: Field[]) => void;
  /** Renaming goes through the owner, which keeps what reads the field pointing at it. */
  onRename?: (id: string, name: string) => void;
};
type Line = { field: Field; depth: number; path: string[] };

const TYPE_KEYS: [FieldType, string][] = [["string", "texto"], ["number", "número"], ["boolean", "sí/no"], ["choice", "opciones"], ["object", "objeto"]];
const EXAMPLES: [string, () => Field[]][] = [
  ["Aprobado o no", () => [field("aprobado", "boolean"), field("motivo", "string")]],
  ["Lista de hallazgos", () => [field("hallazgos", "object", { list: true, fields: [field("titulo", "string"), field("gravedad", "choice", { options: ["alta", "media", "baja"] })] })]],
  ["Prioridad", () => [field("prioridad", "choice", { options: ["alta", "media", "baja"] })]],
];
const word = (f: Field) => {
  const one = f.type === "choice" ? f.options.join(" · ") || "opciones" : TYPE_KEYS.find((t) => t[0] === f.type)![1];
  return f.list ? `lista de ${f.type === "object" ? "objetos" : one}` : one;
};
const flatten = (fields: Field[], depth = 0, path: string[] = []): Line[] => fields.flatMap((f) => [{ field: f, depth, path: [...path, f.id] }, ...(f.type === "object" ? flatten(f.fields, depth + 1, [...path, f.id]) : [])]);
/** Applies a change to the list that holds the field at `path`. */
const at = (fields: Field[], path: string[], change: (list: Field[], i: number) => Field[]): Field[] => {
  const [head, ...rest] = path;
  const i = fields.findIndex((f) => f.id === head);
  if (i < 0) return fields;
  return rest.length ? fields.map((f, k) => (k === i ? { ...f, fields: at(f.fields, rest, change) } : f)) : change(fields, i);
};

export function Shape(props: Props) {
  const [on, setOn] = createSignal("");
  const [draft, setDraft] = createSignal("");
  /** Where the next new field goes: the id of an object, or nothing for the top. */
  const [into, setInto] = createSignal<string[]>([]);
  const [problem, setProblem] = createSignal("");
  let next: HTMLInputElement | undefined;
  let root: HTMLDivElement | undefined;
  const lines = () => flatten(props.fields);
  const line = (id: string) => lines().find((l) => l.field.id === id);
  const focusOn = (id: string) => queueMicrotask(() => root?.querySelector<HTMLInputElement>(`[data-field="${id}"]`)?.focus());
  const set = (path: string[], part: Partial<Field>) => props.onChange(at(props.fields, path, (list, i) => list.map((f, k) => (k === i ? { ...f, ...part } : f))));
  const retype = (l: Line, type: FieldType) => {
    set(l.path, { type });
    if (type === "object") { setInto(l.path); queueMicrotask(() => next?.focus()); }
    else if (type === "choice" && !l.field.options.length) queueMicrotask(() => root?.querySelector<HTMLInputElement>(".outline__options input")?.focus());
  };
  const remove = (l: Line) => {
    const rows = lines();
    const before = rows[rows.findIndex((r) => r.field.id === l.field.id) - 1];
    props.onChange(at(props.fields, l.path, (list, i) => list.filter((_, k) => k !== i)));
    setInto([]);
    if (before) focusOn(before.field.id); else queueMicrotask(() => next?.focus());
  };
  /** A line typed with its type (`nota: número`) rewrites the field; a bare name renames it. */
  const commit = (l: Line, typed: string, el: HTMLInputElement) => {
    const read = typed.includes(":") ? readField(typed) : null;
    if (read && "problem" in read) { setProblem(read.problem); return; }
    const name = read ? read.field.name : cleanName(typed);
    if (!name) { el.value = l.field.name; return; }
    const siblings = l.path.length > 1 ? line(l.path.at(-2)!)!.field.fields : props.fields;
    if (siblings.some((f) => f.id !== l.field.id && f.name === name)) { setProblem(`«${name}» ya está.`); el.value = l.field.name; return; }
    setProblem("");
    el.value = name;
    if (read) set(l.path, { name, type: read.field.type, list: read.field.list, options: read.field.options });
    else if (name !== l.field.name) { if (l.path.length === 1 && props.onRename) props.onRename(l.field.id, name); else set(l.path, { name }); }
  };
  const move = (l: Line, step: number) => { props.onChange(at(props.fields, l.path, (list, i) => { const j = i + step; if (j < 0 || j >= list.length) return list; const out = [...list]; [out[i], out[j]] = [out[j]!, out[i]!]; return out; })); focusOn(l.field.id); };
  /** Tab puts a field inside the one above it, which becomes an object; Shift+Tab takes it out. */
  const nest = (l: Line, out: boolean): boolean => {
    const moved = l.field;
    const without = at(props.fields, l.path, (list, i) => list.filter((_, k) => k !== i));
    if (out) {
      if (l.path.length < 2) return false;
      props.onChange(at(without, l.path.slice(0, -1), (list, i) => [...list.slice(0, i + 1), moved, ...list.slice(i + 1)]));
    } else {
      const siblings = l.path.length > 1 ? line(l.path.at(-2)!)!.field.fields : props.fields;
      const above = siblings[siblings.findIndex((f) => f.id === moved.id) - 1];
      if (!above) return false;
      props.onChange(at(without, [...l.path.slice(0, -1), above.id], (list, i) => list.map((f, k) => (k === i ? { ...f, type: "object", fields: [...(f.type === "object" ? f.fields : []), moved] } : f))));
    }
    focusOn(moved.id);
    return true;
  };
  const rowKey = (e: KeyboardEvent, l: Line) => {
    const el = e.currentTarget as HTMLInputElement;
    if (e.key === "Enter") { e.preventDefault(); commit(l, el.value, el); setInto(l.field.type === "object" ? l.path : l.path.slice(0, -1)); next?.focus(); }
    else if (e.key === "Tab") { if (nest(l, e.shiftKey)) e.preventDefault(); }
    else if (e.key === "Backspace" && !el.value) { e.preventDefault(); remove(l); }
    else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); move(l, e.key === "ArrowUp" ? -1 : 1); }
  };

  const target = () => (into().length ? line(into().at(-1)!)?.field : undefined);
  const reading = () => readField(draft());
  const add = (typed: string): boolean => {
    const read = readField(typed);
    if (!read) return false;
    if ("problem" in read) { setProblem(read.problem); return false; }
    const holder = target();
    const siblings = holder ? holder.fields : props.fields;
    if (siblings.some((f) => f.name === read.field.name)) { setProblem(`«${read.field.name}» ya está.`); return false; }
    setProblem("");
    if (holder) props.onChange(at(props.fields, into(), (list, i) => list.map((f, k) => (k === i ? { ...f, fields: [...f.fields, read.field] } : f))));
    else props.onChange([...props.fields, read.field]);
    // what was just made an object is filled next
    if (read.field.type === "object") setInto([...into(), read.field.id]);
    return true;
  };
  const paste = (e: ClipboardEvent) => {
    const rows = (e.clipboardData?.getData("text/plain") ?? "").split("\n").map((r) => r.trim()).filter(Boolean);
    if (rows.length < 2) return;
    e.preventDefault();
    const made = rows.map(readField).flatMap((r) => (r && "field" in r ? [r.field] : []));
    props.onChange([...props.fields, ...made.filter((f) => !props.fields.some((x) => x.name === f.name))]);
  };
  const newKey = (e: KeyboardEvent) => {
    const el = e.currentTarget as HTMLInputElement;
    if (e.key === "Enter") { e.preventDefault(); if (add(el.value)) { setDraft(""); el.value = ""; } else if (!el.value && into().length) setInto(into().slice(0, -1)); }
    else if (e.key === "Tab" && e.shiftKey && into().length) { e.preventDefault(); setInto(into().slice(0, -1)); }
    else if (e.key === "Tab" && !e.shiftKey && !el.value) { const last = (target()?.fields ?? props.fields).at(-1); if (last) { e.preventDefault(); if (last.type !== "object") set([...into(), last.id], { type: "object" }); setInto([...into(), last.id]); } }
    else if (e.key === "Backspace" && !el.value && into().length) { e.preventDefault(); setInto(into().slice(0, -1)); }
  };

  return (
    <div class="outline" ref={(el) => (root = el)} onFocusOut={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOn(""); }}>
      <Show when={props.fields.length === 0}>
        <div class="roles"><span>Un ejemplo</span><For each={EXAMPLES}>{(x) => <button type="button" onClick={() => props.onChange(x[1]())}>{x[0]}</button>}</For></div>
      </Show>
      <For each={lines().map((l) => l.field.id)}>
        {(id) => {
          const l = () => line(id);
          return (
            <Show when={l()}>
              <div class="outline__line" data-on={on() === id ? "" : undefined} style={{ "--depth": String(l()!.depth) }}>
                <input data-field={id} aria-label={`Campo ${l()!.field.name}`} spellcheck={false} value={l()!.field.name} onFocus={() => { setOn(id); setProblem(""); }} onChange={(e) => commit(l()!, e.currentTarget.value, e.currentTarget)} onKeyDown={(e) => rowKey(e, l()!)} />
                <button type="button" class="outline__type" data-type={l()!.field.type} tabindex="-1" onClick={() => { setOn(id); focusOn(id); }}>{word(l()!.field)}</button>
              </div>
              <Show when={on() === id}>
                <div class="outline__keys" style={{ "--depth": String(l()!.depth) }} onPointerDown={(e) => { if (!(e.target as HTMLElement).closest("input")) e.preventDefault(); }}>
                  <For each={TYPE_KEYS}>{(t) => <button type="button" tabindex="-1" aria-pressed={l()!.field.type === t[0] ? "true" : "false"} onClick={() => retype(l()!, t[0])}>{t[1]}</button>}</For>
                  <button type="button" tabindex="-1" class="outline__many" aria-pressed={l()!.field.list ? "true" : "false"} onClick={() => set(l()!.path, { list: !l()!.field.list })}>lista</button>
                  <button type="button" tabindex="-1" class="outline__remove" title="Quitar (borra el nombre y Retroceso)" onClick={() => remove(l()!)}>quitar</button>
                  <Show when={l()!.field.type === "choice"}>
                    <span class="outline__options">
                      <For each={l()!.field.options}>{(o) => <button type="button" tabindex="-1" onClick={() => set(l()!.path, { options: l()!.field.options.filter((x) => x !== o) })}>{o} ×</button>}</For>
                      <input placeholder="alta, media, baja y Enter" aria-label="Nuevas opciones" onKeyDown={(e) => { if (e.key !== "Enter") return; e.preventDefault(); const more = e.currentTarget.value.split(/[|,]/).map((o) => o.trim().replace(/["\\]/g, "")).filter((o) => o && !l()!.field.options.includes(o)); e.currentTarget.value = ""; if (more.length) set(l()!.path, { options: [...l()!.field.options, ...more] }); }} />
                    </span>
                  </Show>
                </div>
              </Show>
            </Show>
          );
        }}
      </For>
      <div class="outline__line outline__line--new" style={{ "--depth": String(into().length) }}>
        <input class="outline__new" ref={(el) => (next = el)} aria-label="Nuevo campo" spellcheck={false} placeholder={target() ? `campo de ${target()!.name}` : "+ nombre, o nombre: a | b | c"} onFocus={() => setOn("")} onInput={(e) => { setDraft(e.currentTarget.value); setProblem(""); }} onKeyDown={newKey} onPaste={paste} />
        <Show when={reading()}>{(r) => <Show when={"field" in r() ? (r() as { field: Field }).field : undefined}>{(f) => <span class="outline__type" data-type={f().type}>{word(f())} ↵</span>}</Show>}</Show>
      </div>
      <Show when={problem()} fallback={<p class="outline__hint">Enter siguiente · Tab mete dentro · Shift Tab saca</p>}><p class="help help--warn">{problem()}</p></Show>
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
