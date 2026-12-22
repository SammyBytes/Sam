import { For, Show } from "solid-js";
import { type FieldType, TYPES } from "../../core/schema";

/** How each kind looks, what it is good for and the name it starts with. */
export const KINDS: Record<FieldType, { icon: string; eg: string; name: string }> = {
  string: { icon: "Aa", eg: "un resumen", name: "respuesta" },
  number: { icon: "123", eg: "horas", name: "cantidad" },
  boolean: { icon: "✓✗", eg: "¿aprobado?", name: "aprobado" },
  choice: { icon: "◉○", eg: "alta, baja", name: "prioridad" },
  object: { icon: "{ }", eg: "con partes", name: "detalle" },
};

/** The kinds as buttons: to add one, or to change the one a field has. */
export function Kinds(props: { on?: FieldType; small?: boolean; onPick: (type: FieldType) => void }) {
  return (
    <div class="kinds" data-small={props.small ? "" : undefined} role="group" aria-label="Tipo de campo">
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
