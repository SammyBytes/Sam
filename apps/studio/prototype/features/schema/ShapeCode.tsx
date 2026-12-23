import { Show, createSignal } from "solid-js";
import { type Field, Pascal, schemaBlocks } from "../../core/schema";
import { tr } from "../../i18n";

/** The same shape as Sam writes it. */
export function ShapeCode(props: { name: string; fields: Field[] }) {
  const [shown, setShown] = createSignal(false);
  return (
    <Show when={props.fields.length > 0}>
      <button type="button" class="fold" aria-expanded={shown() ? "true" : "false"} onClick={() => setShown(!shown())}><span>{tr("see-code")}</span></button>
      <Show when={shown()}><pre class="shape__code">{schemaBlocks(`${Pascal(props.name)}Answer`, props.fields).join("\n").trim()}</pre></Show>
    </Show>
  );
}
