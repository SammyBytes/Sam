import { For } from "solid-js";
import { PROVIDERS, type ProviderId, providerOf } from "../../core/providers";
import { Mark } from "../../ui/Mark";
import { tr } from "../../i18n";

/** The providers as buttons with their logos. */
export function Destinations(props: { not?: ProviderId; on?: ProviderId | null; /** Each with its name under the logo. */ named?: boolean; onPick: (to: ProviderId) => void }) {
  return (
    <div class="dest" role="group" aria-label={tr("move-provider")}>
      <For each={PROVIDERS.filter((p) => p.id !== props.not).map((p) => p.id)}>
        {(id) => <button type="button" title={providerOf(id).title} aria-label={providerOf(id).title} aria-pressed={props.on === id ? "true" : "false"} onClick={() => props.onPick(id)}><Mark id={id} />{props.named ? <span>{providerOf(id).title}</span> : null}</button>}
      </For>
    </div>
  );
}
