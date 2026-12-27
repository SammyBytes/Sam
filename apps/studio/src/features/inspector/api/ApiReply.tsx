// Choosing what later cards get from the reply: press the data of a pasted example.
import { createSignal, For, Show } from "solid-js";
import { offered } from "../../../core/api/example";
import { field, type Field, type FieldType } from "../../../core/schema";
import { tr } from "../../../i18n";

const TYPES = [["string", "type-text"], ["number", "type-number"], ["boolean", "type-yesno"]] as const;

export function ApiReply(props: { fields: Field[]; onChange: (fields: Field[]) => void }) {
  const [text, setText] = createSignal("");
  const found = () => offered(text());
  const has = (name: string) => props.fields.some((f) => f.name === name);
  const without = (keep: (f: Field) => boolean) => props.onChange(props.fields.filter(keep));
  const edit = (id: string, more: Partial<Field>) => props.onChange(props.fields.map((f) => (f.id === id ? { ...f, ...more } : f)));
  return (
    <>
      <label class="api__row">{tr("api-paste")}<textarea rows="4" placeholder={'{ "name": "Ana", "age": 31 }'} value={text()} onInput={(e) => setText(e.currentTarget.value)} /></label>
      <Show when={text().trim() && !found()?.length}><p class="api__warn">{tr("api-paste-bad")}</p></Show>
      <Show when={found()?.length}>
        <p class="help">{tr("api-pick")}</p>
        <div class="api__data"><For each={found()!}>{(d) => (
          <button type="button" aria-pressed={has(d.name) ? "true" : "false"} title={d.sample} onClick={() => (has(d.name) ? without((f) => f.name !== d.name) : props.onChange([...props.fields, field(d.name, d.type, { list: d.list })]))}>{d.name}<small>{d.sample}</small></button>
        )}</For></div>
      </Show>
      <Show when={props.fields.length} fallback={<p class="api__warn">{tr("api-no-fields")}</p>}>
        <p class="api__chosen">{tr("api-chosen")}</p>
        <For each={props.fields}>{(f) => (
          <div class="api__field">
            <input aria-label={tr("api-field-name")} value={f.name} onChange={(e) => edit(f.id, { name: e.currentTarget.value.replace(/[.{}:[\]|]/g, "") })} />
            <select aria-label={tr("api-field-type")} value={f.type} onChange={(e) => edit(f.id, { type: e.currentTarget.value as FieldType })}>
              <For each={TYPES}>{([type, label]) => <option value={type} selected={type === f.type}>{tr(label)}</option>}</For>
            </select>
            <label><input type="checkbox" checked={f.list} onChange={(e) => edit(f.id, { list: e.currentTarget.checked })} />{tr("api-field-list")}</label>
            <button type="button" aria-label={tr("remove")} onClick={() => without((x) => x.id !== f.id)}>×</button>
          </div>
        )}</For>
      </Show>
      <button type="button" class="api__add" onClick={() => props.onChange([...props.fields, field(`${tr("api-field-name")} ${props.fields.length + 1}`, "string")])}>+ {tr("api-field-add")}</button>
    </>
  );
}
