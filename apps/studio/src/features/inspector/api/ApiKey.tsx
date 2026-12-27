// The key of a card: the person only pastes it. Its name goes in the flow, its value only to the system keychain.
import { createEffect, createSignal, Show } from "solid-js";
import { keyFor, serviceOf } from "../../../core/api/keyname";
import { saveEnv } from "../../../state/env";
import { keychain } from "../../../state/keys";
import { tr } from "../../../i18n";

export function ApiKey(props: { url: string; name: string; header: string; onName: (name: string) => void; onHeader: (header: string) => void }) {
  const [value, setValue] = createSignal("");
  const [failed, setFailed] = createSignal("");
  const [saved, setSaved] = createSignal(false);
  const name = () => props.name || keyFor(props.url) || "";
  const check = async (of: string) => {
    const found = (await keychain()?.saved([of]).catch(() => [])) ?? [];
    setSaved(found.includes(of));
  };
  createEffect(() => name(), (of) => { if (of) void check(of); });
  const save = async () => {
    props.onName(name());
    setFailed(await saveEnv(name(), value()));
    setValue("");
    void check(name());
  };

  return (
    <Show when={name()} fallback={<p class="api__warn">{tr("api-key-url-first")}</p>}>
      <Show when={saved()}><p class="api__ok">{tr("api-key-saved", { service: serviceOf(props.url) })}</p></Show>
      <label class="api__row">{saved() ? tr("api-key-replace") : tr("api-key-value")}<input type="password" autocomplete="off" value={value()} onInput={(e) => setValue(e.currentTarget.value)} /></label>
      <button type="button" class="api__add" disabled={!value()} onClick={save}>{tr("api-key-save")}</button>
      <Show when={failed()}><p class="api__warn">{failed()}</p></Show>
      <details class="api__key">
        <summary>{tr("api-header-ask")}</summary>
        <p class="help">{tr("api-header-help")}</p>
        <label class="api__row">{tr("api-header")}<input placeholder="Authorization" value={props.header} onChange={(e) => props.onHeader(e.currentTarget.value.trim())} /></label>
      </details>
    </Show>
  );
}
