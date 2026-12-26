// What the step gets from earlier ones: press a property to put it in the instructions.

import { createMemo, For, Show } from "solid-js";
import { choose, type Group, receives, toggle, toggleAll } from "../../../core/receives";
import { flow } from "../../../state/store";
import { useStep } from "../shared";
import { tr } from "../../../i18n";

export function ReceivesSection(props: { id: string }) {
  const { step, set } = useStep(() => props.id);
  const seen = createMemo(() => receives(flow(), props.id));
  return (
    <section class="receives">
      <h3>{tr("receives-title")}</h3>
      <p class="help">{tr("receives-only")}</p>
      <Show when={seen().groups.length > 0} fallback={<p class="empty">{tr("receives-connect")}</p>}>
        {/* the groups are made again on every change: by position, the pressed button keeps the focus */}
        <For each={seen().groups} keyed={false}>{(group) => <Source group={group()} prompt={step().prompt} change={(prompt) => set({ prompt })} />}</For>
        <Gets groups={seen().groups} />
        <Show when={seen().unused}>
          <p class="help help--warn" role="note">{tr("receives-unused")}</p>
          <button type="button" class="receives__add" onClick={() => set({ prompt: choose(step().prompt, seen().first!.ref) })}>{tr("receives-add")}</button>
        </Show>
      </Show>
    </section>
  );
}

function Source(props: { group: Group; prompt: string; change: (prompt: string) => void }) {
  const refs = () => props.group.items.map((i) => i.ref);
  return (
    <div class="receives__source" role="group" aria-label={props.group.name}>
      <b>{props.group.name}</b>
      <For each={props.group.items} keyed={false}>
        {(item) => <button type="button" aria-pressed={item().chosen ? "true" : "false"} onClick={() => props.change(toggle(props.prompt, item().ref))}>{item().label}</button>}
      </For>
      <Show when={props.group.items.length > 1}>
        <button type="button" aria-pressed={props.group.items.every((i) => i.chosen) ? "true" : "false"} onClick={() => props.change(toggleAll(props.prompt, refs()))}>{tr("receives-all")}</button>
      </Show>
    </div>
  );
}

function Gets(props: { groups: Group[] }) {
  const chosen = () => props.groups.flatMap((g) => g.items.filter((i) => i.chosen));
  return (
    <Show when={chosen().length > 0}>
      <h4>{tr("receives-gets")}</h4>
      <p class="help">{tr("receives-example")}</p>
      <dl>
        <For each={chosen()}>{(i) => <><dt>{i.label}</dt><dd>{i.example}</dd></>}</For>
      </dl>
    </Show>
  );
}
