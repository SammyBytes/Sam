// Which of the person's keys an agent uses. Shown only when there is something to choose, or something missing.
import { For, Show } from "solid-js";
import { change, flow } from "../../state/store";
import { keychain } from "../../state/keys";
import { tr } from "../../i18n";

export function ProfilePick(props: { id: string }) {
  const step = () => flow().steps[props.id]!;
  const own = () => keychain()?.profiles(step().provider) ?? { names: [], usual: undefined };
  const picked = () => (step().profile?.of === step().provider ? step().profile!.name : "");
  const absent = () => picked() !== "" && !own().names.includes(picked());
  const pick = (name: string) =>
    change((f) => {
      const { profile: _, ...rest } = f.steps[props.id]!;
      return { ...f, steps: { ...f.steps, [props.id]: name ? { ...rest, profile: { of: rest.provider, name } } : rest } };
    });
  return (
    <Show when={own().names.length > 1 || absent()}>
      <div class="profiles" role="group" aria-label={tr("key-used")}>
        <span>{tr("key")}</span>
        <button type="button" aria-pressed={picked() ? "false" : "true"} onClick={() => pick("")}>{tr("usual-key")}{own().usual ? ` (${own().usual})` : ""}</button>
        <For each={own().names}>{(name) => <button type="button" aria-pressed={picked() === name ? "true" : "false"} onClick={() => pick(name)}>{name}</button>}</For>
        <Show when={absent()}><small>{tr("key-absent", { name: picked()! })}</small></Show>
      </div>
    </Show>
  );
}
