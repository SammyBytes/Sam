// The key of a card: its name goes in the flow, its value only to the system keychain.
import { createEffect, createSignal, Show } from "solid-js";
import { saveEnv } from "../../../state/env";
import { keychain } from "../../../state/keys";
import { tr } from "../../../i18n";

const PREFIX = "STUDIO_API_";

export function ApiKey(props: { name: string; header: string; onName: (name: string) => void; onHeader: (header: string) => void }) {
  const [value, setValue] = createSignal("");
  const [failed, setFailed] = createSignal("");
  const [saved, setSaved] = createSignal(false);
  const check = async (name: string) => {
    const found = (await keychain()?.saved([name]).catch(() => [])) ?? [];
    setSaved(found.includes(name));
  };
  createEffect(() => props.name, (name) => { void check(name); });
  const typed = (text: string) => {
    const clean = text.toUpperCase().replace(/[^A-Z0-9_]/g, "");
    props.onName(clean ? `${PREFIX}${clean}` : "");
  };
  const save = async () => {
    setFailed(await saveEnv(props.name, value()));
    setValue("");
    void check(props.name);
  };

  return (
    <>
      <label class="api__row">{tr("api-key-name")}<span>{PREFIX}<input value={props.name.replace(PREFIX, "")} onChange={(e) => typed(e.currentTarget.value)} /></span></label>
      <Show when={props.name}>
        <label class="api__row">{tr("api-key-value")}<input type="password" autocomplete="off" value={value()} onInput={(e) => setValue(e.currentTarget.value)} /></label>
        <button type="button" disabled={!value()} onClick={save}>{tr("api-key-save")}</button>
        <small>{failed() || tr(saved() ? "api-key-saved" : "api-key-missing")}</small>
        <label class="api__row">{tr("api-header")}<input placeholder="Authorization" value={props.header} onChange={(e) => props.onHeader(e.currentTarget.value.trim())} /></label>
      </Show>
    </>
  );
}
