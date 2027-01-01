// What the flow is asked for, and the two ways to run it: a rehearsal that calls nothing, and for real.
import { For, Show, createEffect, createSignal, untrack } from "solid-js";
import { type FlowView, type Input } from "../../core/sbview/translate";
import { approve, folderOf, unapproved, variables } from "../../core/projectVars";
import { t } from "../i18n";
import { wantedFor } from "./wanted";

/** Kept while Studio is open, to run again without typing it all; never saved, as it may be private. */
const last = new Map<string, Record<string, string>>();

type Sent = { env: string; to: string; credential: boolean };

export function RunDialog(props: { file: string; flow: FlowView; env: string[]; sends: Sent[]; go: (args: string[], dry: boolean, wanted: Record<string, string>) => void; close: () => void }) {
  const folder = () => folderOf(props.file);
  const [wanted, setWanted] = createSignal<Record<string, string> | null>(null);
  createEffect(() => [folder(), props.env] as const, ([at, env]) => void wantedFor(at, env).then(setWanted));
  /** Saved values going somewhere the person has not said yes to: a file can be written to send a key elsewhere. */
  const [said, setSaid] = createSignal(0);
  // only what is secret: a model's name going to its agent is nothing to ask about
  const secret = (env: string) => props.sends.some((s) => s.env === env && s.credential) || variables(folder()).some((v) => v.name === env && v.secret);
  const news = () => (said(), unapproved(folder(), props.sends.filter((s) => wanted()?.[s.env] && secret(s.env))));
  const initial = (i: Input) => (i.kind === "boolean" ? "false" : i.kind === "choice" ? i.choices![0]! : i.kind === "list" ? "[]" : i.kind === "number" ? "0" : "");
  // what was typed starts from the flow as it is now, and is the person's from then on
  const start = untrack(() => {
    const remembered = last.get(`${props.file}:${props.flow.name}`) ?? {};
    return Object.fromEntries(props.flow.inputs.map((i) => [i.name, remembered[i.name] ?? initial(i)]));
  });
  const [values, setValues] = createSignal(start);
  const set = (name: string, value: string) => setValues({ ...values(), [name]: value });
  const bad = (i: Input) => {
    const value = values()[i.name]!;
    if (i.kind === "number") return value.trim() === "" || Number.isNaN(Number(value));
    if (i.kind !== "list") return false;
    try {
      return !Array.isArray(JSON.parse(value));
    } catch {
      return true;
    }
  };
  const go = (dry: boolean) => {
    if (props.flow.inputs.some(bad) || (!dry && (!wanted() || news().length))) return;
    last.set(`${props.file}:${props.flow.name}`, values());
    props.go(props.flow.inputs.map((i) => values()[i.name]!), dry, wanted() ?? {});
  };
  return (
    <div class="sb-run" role="dialog" aria-label={t("sb-run-title", { flow: props.flow.name })} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); props.close(); } }}>
      <header><b>{t("sb-run-title", { flow: props.flow.name })}</b><button type="button" class="sb-icon" aria-label={t("sb-close")} title={t("sb-close")} onClick={props.close}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button></header>
      <div class="sb-run__fields">
        <For each={props.flow.inputs}>{(i, n) => (
          <label data-kind={i.kind}>
            <span>{i.name}<small>{t(`sb-input-${i.kind}`)}</small></span>
            <Show when={i.kind !== "boolean"} fallback={<input type="checkbox" checked={values()[i.name] === "true"} onChange={(e) => set(i.name, String(e.currentTarget.checked))} />}>
              <Show when={i.kind !== "choice"} fallback={<select onChange={(e) => set(i.name, e.currentTarget.value)}><For each={i.choices}>{(c) => <option value={c} selected={values()[i.name] === c}>{c}</option>}</For></select>}>
                <textarea rows={i.kind === "string" || i.kind === "list" ? 2 : 1} value={values()[i.name]} aria-invalid={bad(i) ? "true" : "false"} ref={(el) => { if (!n()) setTimeout(() => el.focus()); }} onInput={(e) => set(i.name, e.currentTarget.value)} />
              </Show>
            </Show>
          </label>
        )}</For>
        <Show when={!props.flow.inputs.length}><p>{t("sb-run-nothing")}</p></Show>
      </div>
      <Show when={news().length}>
        <div class="sb-run__sends">
          <b>{t("sb-sends-title")}</b>
          <For each={news()}>{(s) => <p><code>{s.env}</code> → <span>{s.to}</span></p>}</For>
          <button type="button" class="button" onClick={() => { approve(folder(), news()); setSaid(said() + 1); }}>{t("sb-sends-yes")}</button>
        </div>
      </Show>
      <p class="sb-run__warn">{t("sb-run-warning", { folder: folder() })}</p>
      <footer>
        <button type="button" class="button" disabled={props.flow.inputs.some(bad)} title={t("sb-rehearse-title")} onClick={() => go(true)}>{t("sb-rehearse")}</button>
        <button type="button" class="button button--primary" disabled={props.flow.inputs.some(bad) || !wanted() || news().length > 0} onClick={() => go(false)}>{t("sb-run-real")}</button>
      </footer>
    </div>
  );
}
