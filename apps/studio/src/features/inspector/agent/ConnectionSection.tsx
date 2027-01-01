// What a model over HTTP needs from the person: its address, its name and its key, each written here or taken from a
// variable of the project. A key written here goes to the keychain; the file only names it.

import { For, Show, createEffect, createSignal } from "solid-js";
import { asName, declare, keychainName, usable, variables } from "../../../core/projectVars";
import { PROVIDERS, type ProviderId, providerOf } from "../../../core/providers";
import { useStep } from "../shared";
import { blockOf, choiceOf, choose, given } from "../../../state/connect";
import { keychain } from "../../../state/keys";
import { tr } from "../../../i18n";

/** Keys saved once for every project, from Connections. */
const SHARED = PROVIDERS.flatMap((p) => p.env.map((v) => v.name));
const NEW = "+";

export function ConnectionSection(props: { id: string; provider: ProviderId }) {
  const { step, set } = useStep(() => props.id);
  type Field = "url" | "key" | "model";
  /** Whether a variable or the key itself is being given; until said, what the file names decides it. */
  const [keyMode, setKeyMode] = createSignal<"write" | "var" | "">("");
  const [saved, setSaved] = createSignal<string[]>([]);
  const [adding, setAdding] = createSignal<"" | Field>("");
  const [name, setName] = createSignal("");
  const [value, setValue] = createSignal("");
  const [error, setError] = createSignal("");
  const [turn, setTurn] = createSignal(0);

  const choice = () => choiceOf(given()!, props.provider);
  const folder = () => given()!.folder;
  const urlEnv = () => { const url = choice().url; return "env" in url ? url.env : null; };
  /** The project's own, the shared keys that are saved, and whatever the file already names. */
  const named = () => [urlEnv(), choice().key, choice().modelEnv].filter(Boolean) as string[];
  /** The name a key written here is kept under. */
  const keyName = () => choice().key ?? `${asName(blockOf(given()!, props.provider))}_API_KEY`;
  const writing = () => (keyMode() || (!choice().key || choice().key === providerOf(props.provider).env.find((v) => v.secret)?.name ? "write" : "var")) === "write";
  const names = () => {
    turn();
    return [...new Set([...variables(folder()).map((v) => v.name), ...SHARED.filter((n) => saved().includes(n)), ...named()])].sort();
  };
  const asked = () => {
    turn();
    const mine = [...variables(folder()).map((v) => v.name), ...named(), keyName()].filter(usable);
    return [...new Set([...mine.map((n) => keychainName(folder(), n)), ...SHARED])];
  };
  createEffect(asked, (wanted) => {
    void keychain()?.saved(wanted).then((found) => setSaved(wanted.filter((a) => found.includes(a)))).catch(() => setSaved([]));
  });
  const has = (variable: string) => saved().includes(keychainName(folder(), variable)) || saved().includes(variable);

  const keep = async (variable: string, secret: boolean) => {
    const keys = keychain();
    if (!keys) return setError(tr("test-run-keys"));
    try {
      await keys.save(keychainName(folder(), variable), value());
    } catch (why) {
      return setError(String(why));
    }
    declare(folder(), { name: variable, secret });
    setValue(""); setError(""); setTurn(turn() + 1);
    return true;
  };
  const use = (field: Field, variable: string) => choose(props.provider, field === "key" ? { key: variable || null } : field === "url" ? { url: { env: variable } } : { modelEnv: variable });
  const write = async () => {
    const variable = keyName();
    if (!value().trim() || !(await keep(variable, true))) return;
    choose(props.provider, { key: variable });
  };
  const create = async () => {
    const field = adding(), variable = asName(name());
    if (!field) return;
    if (!usable(variable)) return setError(tr("conn-bad-name"));
    if (value() && !(await keep(variable, field === "key"))) return;
    if (!value()) declare(folder(), { name: variable, secret: field === "key" });
    use(field, variable);
    setAdding(""); setName(""); setTurn(turn() + 1);
  };

  const label = (field: Field) => tr(field === "url" ? "conn-address" : field === "model" ? "model" : "key");
  const Mode = (p: { name: string; variable: boolean; pick: (variable: boolean) => void }) => (
    <span class="who__tiers" role="group" aria-label={`${p.name}: ${tr("conn-from")}`}>
      <button type="button" aria-pressed={p.variable ? "false" : "true"} onClick={() => p.pick(false)}>{tr("conn-write")}</button>
      <button type="button" aria-pressed={p.variable ? "true" : "false"} onClick={() => p.pick(true)}>{tr("conn-variable")}</button>
    </span>
  );

  const Pick = (p: { field: Field; chosen: string | null; none: string }) => (
    <>
      <select aria-label={label(p.field)} onChange={(e) => {
        const picked = e.currentTarget.value;
        if (picked !== NEW) return use(p.field, picked);
        e.currentTarget.value = p.chosen ?? "";
        setAdding(p.field); setError("");
      }}>
        <option value="" selected={!p.chosen}>{p.none}</option>
        <For each={names()}>{(n) => <option value={n} selected={n === p.chosen}>{n}</option>}</For>
        <option value={NEW}>{tr("conn-new")}</option>
      </select>
      <Show when={p.chosen && usable(p.chosen) && !has(p.chosen)}>
        <div class="conn__row">
          <input type={p.field === "key" ? "password" : "text"} aria-label={tr("conn-value-of", { name: p.chosen! })} placeholder={tr("conn-value-of", { name: p.chosen! })} onInput={(e) => setValue(e.currentTarget.value)} />
          <button type="button" onClick={() => void keep(p.chosen!, p.field === "key")}>{tr("conn-save")}</button>
        </div>
      </Show>
    </>
  );

  const users = () => (given()!.blocks[blockOf(given()!, props.provider)]?.users ?? []).filter((u) => u !== given()!.agent);
  const turning = () => !given()!.current;

  return (
    <div class="conn">
      <h4>{tr("conn-title")}</h4>
      <div class="conn__field">
        <span><b>{tr("conn-address")}</b><Mode name={tr("conn-address")} variable={urlEnv() !== null} pick={(variable) => choose(props.provider, { url: variable ? { env: "" } : { text: providerOf(props.provider).url ?? "" } })} /></span>
        <Show when={urlEnv() === null} fallback={<Pick field="url" chosen={urlEnv() || null} none={tr("conn-choose")} />}>
          <input type="url" aria-label={tr("conn-address")} placeholder="https://…/v1" value={"text" in choice().url ? (choice().url as { text: string }).text : ""} onChange={(e) => choose(props.provider, { url: { text: e.currentTarget.value.trim() } })} />
        </Show>
      </div>
      <div class="conn__field">
        <span><b>{tr("model")}</b><Mode name={tr("model")} variable={choice().modelEnv !== null} pick={(variable) => choose(props.provider, { modelEnv: variable ? "" : null })} /></span>
        <Show when={choice().modelEnv === null} fallback={<Pick field="model" chosen={choice().modelEnv || null} none={tr("conn-choose")} />}>
          <input aria-label={tr("model")} placeholder={tr("conn-model-id")} value={step().model} onChange={(e) => set({ model: e.currentTarget.value.replace(/["\\\s]/g, "") })} />
        </Show>
      </div>
      <div class="conn__field">
        <span><b>{tr("key")}</b><Mode name={tr("key")} variable={!writing()} pick={(variable) => { setKeyMode(variable ? "var" : "write"); setError(""); }} /></span>
        <Show when={writing()} fallback={<Pick field="key" chosen={choice().key} none={tr("conn-no-key")} />}>
          <div class="conn__row">
            <input type="password" autocomplete="off" aria-label={tr("key")} placeholder={tr(has(keyName()) ? "conn-replace" : "conn-paste")} value={value()} onInput={(e) => setValue(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter") void write(); }} />
            <button type="button" onClick={() => void write()}>{tr("conn-save")}</button>
          </div>
        </Show>
        <small>{writing() && has(keyName()) ? tr("conn-saved", { name: keyName() }) : tr("conn-key-note")}</small>
      </div>
      <Show when={adding()}>
        <div class="conn__new">
          <input aria-label={tr("conn-name")} placeholder={tr("conn-name")} onInput={(e) => setName(e.currentTarget.value)} />
          <input type={adding() === "key" ? "password" : "text"} aria-label={tr("conn-value")} placeholder={tr("conn-value")} onInput={(e) => setValue(e.currentTarget.value)} />
          <button type="button" onClick={() => void create()}>{tr("conn-create")}</button>
        </div>
      </Show>
      <Show when={error()}><p class="help help--warn">{error()}</p></Show>
      <Show when={choice().modelEnv === "" || (choice().modelEnv === null && !step().model)}><p class="help help--warn">{tr("conn-needs-model")}</p></Show>
      <Show when={("text" in choice().url && !(choice().url as { text: string }).text) || urlEnv() === ""}><p class="help help--warn">{tr("conn-needs-address")}</p></Show>
      <Show when={turning() && given()!.gives.length}><p class="help help--warn">{tr("conn-gives-up", { list: given()!.gives.map((k) => tr(`conn-lose-${k}`)).join(", ") })}</p></Show>
      <Show when={users().length}><p class="help">{tr("conn-shared", { who: users().join(", ") })}</p></Show>
    </div>
  );
}
