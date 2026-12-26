// The panel of a "Call an API" card.
import { For, Show } from "solid-js";
import { nearestData, pretty } from "../../../core/data";
import { patch } from "../../../core/graph";
import { field, type Field, type FieldType } from "../../../core/schema";
import type { ApiSettings } from "../../../core/types";
import { change, flow } from "../../../state/store";
import { useStep } from "../shared";
import { ApiKey } from "./ApiKey";
import { tr } from "../../../i18n";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const TYPES = [["string", "type-text"], ["number", "type-number"], ["boolean", "type-yesno"]] as const;

export function ApiPanel(props: { id: string }) {
  const { step } = useStep(() => props.id);
  const api = (): ApiSettings => step().api ?? { method: "GET", url: "" };
  const data = () => nearestData(flow(), props.id);
  const set = (more: Partial<ApiSettings>) => change((f) => patch(f, props.id, { api: { ...api(), ...more } }), `${props.id}-api`);
  const setFields = (fields: Field[]) => change((f) => patch(f, props.id, { fields }), `${props.id}-fields`);
  const edit = (id: string, more: Partial<Field>) => setFields(step().fields.map((f) => (f.id === id ? { ...f, ...more } : f)));
  const bodyKind = () => { const body = api().body; return !body ? "none" : "ref" in body ? "data" : "text"; };
  const setBody = (kind: string) => set({ body: kind === "text" ? { text: "" } : kind === "data" ? { ref: data()[0]?.ref ?? "" } : undefined });
  const bodyText = () => { const body = api().body; return body && "text" in body ? body.text : ""; };
  const bodyRef = () => { const body = api().body; return body && "ref" in body ? body.ref : ""; };

  return (
    <div class="api">
      <label class="api__row">{tr("api-method")}
        <select value={api().method} onChange={(e) => set({ method: e.currentTarget.value as ApiSettings["method"], ...(e.currentTarget.value === "GET" ? { body: undefined } : {}) })}>
          <For each={METHODS}>{(m) => <option value={m} selected={m === api().method}>{m}</option>}</For>
        </select>
      </label>
      <label class="api__row">{tr("api-url")}<input placeholder="https://" value={api().url} onChange={(e) => set({ url: e.currentTarget.value.trim() })} /></label>
      <label class="api__row">{tr("api-insert")}
        <select value="" onChange={(e) => { if (e.currentTarget.value) set({ url: `${api().url}{${e.currentTarget.value}}` }); e.currentTarget.value = ""; }}>
          <option value="">…</option>
          <For each={data()}>{(d) => <option value={d.ref}>{pretty(d.ref)}</option>}</For>
        </select>
      </label>
      <label class="api__row">{tr("api-body")}
        <select value={bodyKind()} disabled={api().method === "GET"} onChange={(e) => setBody(e.currentTarget.value)}>
          <option value="none">{tr("api-body-none")}</option>
          <option value="data" selected={bodyKind() === "data"}>{tr("api-body-data")}</option>
          <option value="text" selected={bodyKind() === "text"}>{tr("api-body-text")}</option>
        </select>
      </label>
      <Show when={bodyKind() === "data"}>
        <select aria-label={tr("api-body-data")} value={bodyRef()} onChange={(e) => set({ body: { ref: e.currentTarget.value } })}>
          <For each={data()}>{(d) => <option value={d.ref} selected={d.ref === bodyRef()}>{pretty(d.ref)}</option>}</For>
        </select>
      </Show>
      <Show when={bodyKind() === "text"}><textarea aria-label={tr("api-body-text")} value={bodyText()} onChange={(e) => set({ body: { text: e.currentTarget.value } })} /></Show>
      <ApiKey name={api().key ?? ""} header={api().header ?? ""} onName={(key) => set({ key: key || undefined, ...(key ? {} : { header: undefined }) })} onHeader={(header) => set({ header: header || undefined })} />
      <strong>{tr("api-answer")}</strong>
      <For each={step().fields}>{(f) => (
        <div class="api__field">
          <input aria-label={tr("api-field-name")} value={f.name} onChange={(e) => edit(f.id, { name: e.currentTarget.value.replace(/[.{}:[\]|]/g, "") })} />
          <select aria-label={tr("api-field-type")} value={f.type} onChange={(e) => edit(f.id, { type: e.currentTarget.value as FieldType })}>
            <For each={TYPES}>{([type, label]) => <option value={type} selected={type === f.type}>{tr(label)}</option>}</For>
          </select>
          <label><input type="checkbox" checked={f.list} onChange={(e) => edit(f.id, { list: e.currentTarget.checked })} />{tr("api-field-list")}</label>
          <button type="button" aria-label={tr("remove")} onClick={() => setFields(step().fields.filter((x) => x.id !== f.id))}>×</button>
        </div>
      )}</For>
      <button type="button" onClick={() => setFields([...step().fields, field(`${tr("api-field-name")} ${step().fields.length + 1}`, "string")])}>{tr("api-field-add")}</button>
      <Show when={!step().fields.length}><small>{tr("api-no-fields")}</small></Show>
      <small>{tr("api-limits")}</small>
    </div>
  );
}
