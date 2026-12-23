import { For, Show } from "solid-js";
import { type FieldType, TYPES } from "../../core/schema";
import { tr } from "../../i18n";

/** How each kind looks, what it is good for and the name it starts with. */
export const KINDS: Record<FieldType, { icon: string; eg: string; name: string }> = {
  string: { icon: "Aa", get eg() { return tr("kind-a-summary"); }, get name() { return tr("field-answer"); } },
  number: { icon: "123", get eg() { return tr("eg-hours"); }, get name() { return tr("name-amount"); } },
  boolean: { icon: "✓✗", get eg() { return tr("eg-approved"); }, get name() { return tr("field-approved"); } },
  choice: { icon: "◉○", get eg() { return tr("eg-levels"); }, get name() { return tr("name-priority"); } },
  object: { icon: "{ }", get eg() { return tr("with-parts"); }, get name() { return tr("name-detail"); } },
};

/** The kinds as buttons: to add one, or to change the one a field has. */
export function Kinds(props: { on?: FieldType; small?: boolean; onPick: (type: FieldType) => void }) {
  return (
    <div class="kinds" data-small={props.small ? "" : undefined} role="group" aria-label={tr("field-type")}>
      <For each={TYPES}>
        {(t) => (
          <button type="button" data-add={t.id} data-type={t.id} aria-pressed={props.on === undefined ? undefined : props.on === t.id ? "true" : "false"} title={`${t.label}: por ejemplo, ${KINDS[t.id].eg}`} onClick={() => props.onPick(t.id)}>
            <i>{KINDS[t.id].icon}</i><b>{t.label}</b>
            <Show when={!props.small}><small>{KINDS[t.id].eg}</small></Show>
          </button>
        )}
      </For>
    </div>
  );
}
