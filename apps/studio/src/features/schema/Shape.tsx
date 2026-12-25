import { For, Show, createSignal, untrack } from "solid-js";
import { type Field, type FieldType, TYPES, cleanName, field } from "../../core/schema";
import { KINDS, Kinds } from "./Kinds";
import { tr } from "../../i18n";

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
        <button type="button" class="fieldrow__kind" data-type={f().type} aria-expanded={picking() ? "true" : "false"} title={tr("change-type")} onClick={() => setPicking(!picking())}><i>{KINDS[f().type].icon}</i>{TYPES.find((t) => t.id === f().type)!.label}</button>
        <input class="fieldrow__name" aria-label={tr("field-name-of", { name: f().name })} value={f().name} ref={(el) => { if (untrack(() => props.fresh)) queueMicrotask(() => { el.focus({ preventScroll: true }); el.select(); el.scrollIntoView({ block: "nearest" }); }); }} onChange={(e) => rename(e.currentTarget)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); rename(e.currentTarget); if (option) option.focus(); else e.currentTarget.blur(); } }} />
        <button type="button" class="fieldrow__many" aria-pressed={f().list ? "true" : "false"} title={tr("many-as-list")} onClick={() => set({ list: !f().list })}>{tr("list")}</button>
        <button type="button" class="fieldrow__remove" title={tr("remove")} aria-label={`Quitar ${f().name}`} onClick={() => props.owner.onChange(props.owner.fields.filter((x) => x.id !== props.id))}>×</button>
      </div>
      <Show when={picking()}>
        <Kinds small on={f().type} onPick={(type) => { set({ type }); setPicking(false); }} />
      </Show>
      <Show when={f().type === "choice"}>
        <div class="fieldrow__inside fieldrow__options">
          <For each={f().options}>{(o) => <button type="button" title={tr("remove-option")} onClick={() => set({ options: f().options.filter((x) => x !== o) })}>{o}<span>×</span></button>}</For>
          <input ref={(el) => (option = el)} placeholder={f().options.length ? tr("another-option-ph") : tr("write-option-ph")} aria-label={tr("new-option", { name: f().name })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addOption(e.currentTarget); } }} onChange={(e) => addOption(e.currentTarget)} />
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

// ready answers, named by what they are for: building one field by field is the other way
const TEMPLATES: { id: "verdict" | "tasks" | "summary"; fields: () => Field[] }[] = [
  { id: "verdict", fields: () => [field(tr("field-approved"), "boolean"), field(tr("name-problems"), "string", { list: true })] },
  { id: "tasks", fields: () => [field(tr("name-tasks"), "string", { list: true })] },
  { id: "summary", fields: () => [field(tr("name-summary"), "string"), field(tr("name-points"), "string", { list: true })] },
];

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
      <Show when={!props.nested && props.fields.length === 0}>
        <p class="help">{tr("answer-why")}</p>
        <div class="templates">
          <For each={TEMPLATES}>{(t) => <button type="button" onClick={() => props.onChange(t.fields())}><b>{tr(`template-${t.id}`)}</b><small>{tr(`template-${t.id}-hint`)}</small></button>}</For>
        </div>
      </Show>
      <p class="fields__add">{props.nested ? (props.fields.length ? tr("add-inside-field") : tr("what-inside")) : props.fields.length ? tr("add-field") : tr("press-type")}</p>
      <Kinds small={props.nested} onPick={add} />
    </div>
  );
}
