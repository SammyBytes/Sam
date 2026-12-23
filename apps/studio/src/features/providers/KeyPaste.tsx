import { Show, createSignal } from "solid-js";
import { type ProviderId, providerOf } from "../../core/providers";
import { envState, saveEnv } from "../../state/env";
import { tr } from "../../i18n";

/** Paste the key where it is missed; it is saved on the spot. */
export function KeyPaste(props: { id: ProviderId }) {
  const [error, setError] = createSignal("");
  const [saved, setSaved] = createSignal(false);
  const need = () => providerOf(props.id).env.find((v) => v.secret && !v.optional && !envState().set[v.name]);
  const save = async (value: string) => { const name = need()?.name; if (!name || !value.trim()) return; const problem = await saveEnv(name, value.trim()); setError(problem); setSaved(!problem); };
  return (
    <>
      <Show when={need()}>
        <div class="paste">
          <input type="password" autocomplete="off" placeholder={props.id === "custom" ? tr("paste-server-key") : tr("paste-key-of", { who: providerOf(props.id).title })} aria-label={`Clave de ${providerOf(props.id).title}`} onPaste={(e) => { e.preventDefault(); void save(e.clipboardData?.getData("text/plain") ?? ""); }} onKeyDown={(e) => { if (e.key === "Enter") void save(e.currentTarget.value); }} />
          <a href={providerOf(props.id).keys} target="_blank" rel="noreferrer">{tr("get-one")}</a>
          <Show when={error()}><p class="help help--warn">{error()}</p></Show>
        </div>
      </Show>
      <Show when={saved() && !need()}><p class="paste__ok">{tr("key-saved")}</p></Show>
    </>
  );
}
