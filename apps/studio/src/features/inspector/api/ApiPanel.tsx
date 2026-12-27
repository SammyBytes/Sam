// The panel of a "Call an API" card.
import { For, Show } from "solid-js";
import { nearestData, pretty } from "../../../core/data";
import { patch } from "../../../core/graph";
import { field, type Field, type FieldType } from "../../../core/schema";
import type { ApiSettings } from "../../../core/types";
import { change, flow } from "../../../state/store";
import { useStep } from "../shared";
import { Words } from "../../canvas/shared";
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

  const add = (ref: string) => set({ url: `${api().url}{${ref}}` });

  return (
    <>
      <section class="api">
        <h3><i>1</i>{tr("api-step-ask")}</h3>
        <p class="help">{tr("api-step-ask-help")}</p>
        <div class="api__methods" role="group" aria-label={tr("api-method")}>
          <For each={METHODS}>{(m) => <button type="button" aria-pressed={m === api().method ? "true" : "false"} onClick={() => set({ method: m, ...(m === "GET" ? { body: undefined } : {}) })}>{m}</button>}</For>
        </div>
        <p class="api__means">{tr(`api-means-${api().method.toLowerCase()}`)}</p>
        <label class="api__row">{tr("api-url")}<input placeholder="https://api.example.com/users" value={api().url} onChange={(e) => set({ url: e.currentTarget.value.trim() })} /></label>
        <Show when={api().url.includes("{")}><p class="api__seen"><span>{tr("api-url-seen")}</span><Words text={api().url} /></p></Show>
        <Show when={data().length > 0}>
          <div class="api__data"><span>{tr("api-insert")}</span><For each={data()}>{(d) => <button type="button" onClick={() => add(d.ref)}>{pretty(d.ref)}</button>}</For></div>
        </Show>
      </section>

      <section class="api">
        <h3><i>2</i>{tr("api-step-send")}</h3>
        <Show when={api().method !== "GET"} fallback={<p class="help">{tr("api-nothing-to-send")}</p>}>
          <div class="api__methods" role="group" aria-label={tr("api-body")}>
            <button type="button" aria-pressed={bodyKind() === "none" ? "true" : "false"} onClick={() => setBody("none")}>{tr("api-body-none")}</button>
            <button type="button" aria-pressed={bodyKind() === "data" ? "true" : "false"} disabled={!data().length} onClick={() => setBody("data")}>{tr("api-body-data")}</button>
            <button type="button" aria-pressed={bodyKind() === "text" ? "true" : "false"} onClick={() => setBody("text")}>{tr("api-body-text")}</button>
          </div>
          <Show when={bodyKind() === "data"}>
            <div class="api__data"><For each={data()}>{(d) => <button type="button" aria-pressed={d.ref === bodyRef() ? "true" : "false"} onClick={() => set({ body: { ref: d.ref } })}>{pretty(d.ref)}</button>}</For></div>
          </Show>
          <Show when={bodyKind() === "text"}><textarea rows="3" aria-label={tr("api-body-text")} value={bodyText()} onChange={(e) => set({ body: { text: e.currentTarget.value } })} /></Show>
        </Show>
        <details class="api__key" open={Boolean(api().key)}>
          <summary>{tr("api-needs-key")}</summary>
          <p class="help">{tr("api-key-help")}</p>
          <ApiKey name={api().key ?? ""} header={api().header ?? ""} onName={(key) => set({ key: key || undefined, ...(key ? {} : { header: undefined }) })} onHeader={(header) => set({ header: header || undefined })} />
        </details>
      </section>

      <section class="api">
        <h3><i>3</i>{tr("api-answer")}</h3>
        <p class="help">{tr("api-answer-help")}</p>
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
        <button type="button" class="api__add" onClick={() => setFields([...step().fields, field(`${tr("api-field-name")} ${step().fields.length + 1}`, "string")])}>+ {tr("api-field-add")}</button>
        <Show when={!step().fields.length}><p class="api__warn">{tr("api-no-fields")}</p></Show>
        <details class="api__key"><summary>{tr("api-fine-print")}</summary><p class="help">{tr("api-limits")}</p></details>
      </section>
    </>
  );
}
