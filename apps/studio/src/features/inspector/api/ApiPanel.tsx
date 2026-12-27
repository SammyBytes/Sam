// The panel of a "Call an API" card, asked the way a person would think of it.
import { createSignal, For, Show } from "solid-js";
import { EXAMPLES } from "../../../core/api/examples";
import { keyFor } from "../../../core/api/keyname";
import { nearestData, pretty } from "../../../core/data";
import { patch } from "../../../core/graph";
import type { Field } from "../../../core/schema";
import type { ApiSettings } from "../../../core/types";
import { change, flow } from "../../../state/store";
import { Words } from "../../canvas/shared";
import { useStep } from "../shared";
import { ApiKey } from "./ApiKey";
import { ApiReply } from "./ApiReply";
import { tr } from "../../../i18n";

const OTHER = ["PUT", "PATCH", "DELETE"] as const;

export function ApiPanel(props: { id: string }) {
  const { step } = useStep(() => props.id);
  const api = (): ApiSettings => step().api ?? { method: "GET", url: "" };
  const data = () => nearestData(flow(), props.id);
  const set = (more: Partial<ApiSettings>) => change((f) => patch(f, props.id, { api: { ...api(), ...more } }), `${props.id}-api`);
  const setFields = (fields: Field[]) => change((f) => patch(f, props.id, { fields }), `${props.id}-fields`);
  const setMethod = (method: ApiSettings["method"]) => set({ method, ...(method === "GET" ? { body: undefined } : {}) });
  /** A key named after one service never follows the card to another. */
  const setUrl = (url: string) => set({ url, ...(api().key === keyFor(api().url) && keyFor(url) !== api().key ? { key: undefined, header: undefined } : {}) });
  const bodyKind = () => { const body = api().body; return !body ? "none" : "ref" in body ? "data" : "text"; };
  const setBody = (kind: string) => set({ body: kind === "text" ? { text: "" } : kind === "data" ? { ref: data()[0]?.ref ?? "" } : undefined });
  const bodyText = () => { const body = api().body; return body && "text" in body ? body.text : ""; };
  const bodyRef = () => { const body = api().body; return body && "ref" in body ? body.ref : ""; };
  const [asks, setAsks] = createSignal(false);
  const keyed = () => asks() || Boolean(api().key);
  const use = (e: (typeof EXAMPLES)[number]) => change((f) => patch(f, props.id, { api: e.api, fields: e.fields() }), `${props.id}-api`);
  const choice = (method: "GET" | "POST", word: string) => (
    <button type="button" class="api__choice" aria-pressed={(method === "GET") === (api().method === "GET") ? "true" : "false"} onClick={() => setMethod(method)}><b>{tr(`api-${word}`)}</b><small>{tr(`api-${word}-help`)}</small></button>
  );

  return (
    <>
      <section class="api">
        <p class="api__what">{tr("api-what")}</p>
        <Show when={!api().url}>
          <p class="help">{tr("api-try")}</p>
          <div class="api__data"><For each={EXAMPLES}>{(e) => <button type="button" onClick={() => use(e)}>{tr(`api-example-${e.id}`)}</button>}</For></div>
        </Show>
      </section>

      <section class="api">
        <h3><i>1</i>{tr("api-step-ask")}</h3>
        <div class="api__choices">{choice("GET", "bring")}{choice("POST", "send")}</div>
        <Show when={api().method !== "GET"}>
          <details class="api__key"><summary>{tr("api-other")}</summary>
            <div class="api__methods"><For each={["POST", ...OTHER] as const}>{(m) => <button type="button" aria-pressed={m === api().method ? "true" : "false"} onClick={() => setMethod(m)}>{m}</button>}</For></div>
            <p class="api__means">{tr(`api-means-${api().method.toLowerCase()}`)}</p>
          </details>
        </Show>
        <label class="api__row">{tr("api-url")}<input placeholder="https://api.example.com/users" value={api().url} onChange={(e) => setUrl(e.currentTarget.value.trim())} /></label>
        <p class="api__means">{tr("api-url-help")}</p>
        <Show when={api().url.includes("{")}><p class="api__seen"><span>{tr("api-url-seen")}</span><Words text={api().url} /></p></Show>
        <Show when={data().length > 0}>
          <details class="api__key"><summary>{tr("api-insert")}</summary>
            <div class="api__data"><For each={data()}>{(d) => <button type="button" onClick={() => setUrl(`${api().url}{${d.ref}}`)}>{pretty(d.ref)}</button>}</For></div>
          </details>
        </Show>
        <Show when={api().method !== "GET"}>
          <p class="api__chosen">{tr("api-body")}</p>
          <div class="api__methods" role="group" aria-label={tr("api-body")}>
            <button type="button" aria-pressed={bodyKind() === "data" ? "true" : "false"} disabled={!data().length} onClick={() => setBody("data")}>{tr("api-body-data")}</button>
            <button type="button" aria-pressed={bodyKind() === "text" ? "true" : "false"} onClick={() => setBody("text")}>{tr("api-body-text")}</button>
            <button type="button" aria-pressed={bodyKind() === "none" ? "true" : "false"} onClick={() => setBody("none")}>{tr("api-body-none")}</button>
          </div>
          <Show when={bodyKind() === "data"}>
            <div class="api__data"><For each={data()}>{(d) => <button type="button" aria-pressed={d.ref === bodyRef() ? "true" : "false"} onClick={() => set({ body: { ref: d.ref } })}>{pretty(d.ref)}</button>}</For></div>
          </Show>
          <Show when={bodyKind() === "text"}><textarea rows="3" aria-label={tr("api-body-text")} value={bodyText()} onChange={(e) => set({ body: { text: e.currentTarget.value } })} /></Show>
        </Show>
      </section>

      <section class="api">
        <h3><i>2</i>{tr("api-needs-key")}</h3>
        <p class="help">{tr("api-key-help")}</p>
        <div class="api__methods">
          <button type="button" aria-pressed={keyed() ? "false" : "true"} onClick={() => { setAsks(false); set({ key: undefined, header: undefined }); }}>{tr("api-no")}</button>
          <button type="button" aria-pressed={keyed() ? "true" : "false"} onClick={() => setAsks(true)}>{tr("api-yes")}</button>
        </div>
        <Show when={keyed()}>
          <ApiKey url={api().url} name={api().key ?? ""} header={api().header ?? ""} onName={(key) => set({ key })} onHeader={(header) => set({ header: header || undefined })} />
        </Show>
      </section>

      <section class="api">
        <h3><i>3</i>{tr("api-answer")}</h3>
        <p class="help">{tr("api-answer-help")}</p>
        <ApiReply fields={step().fields} onChange={setFields} />
        <details class="api__key"><summary>{tr("api-fine-print")}</summary><p class="help">{tr("api-limits")}</p></details>
      </section>
    </>
  );
}
