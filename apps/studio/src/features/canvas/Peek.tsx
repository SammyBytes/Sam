// A look at a step from the canvas while it runs, or after: the last lines, without opening anything.
import { For, Show, createMemo } from "solid-js";
import { run } from "../../state/rehearsal";
import { Screen } from "../run/Screen";
import { tr } from "../../i18n";

export function Peek(props: { id: string }) {
  const entry = createMemo(() => (run().on ? run().entries.findLast((e) => e.id === props.id) : undefined));
  const working = () => entry()?.state === "running" && entry()!.kind === "agent" && !!run().real;
  const lines = () => entry()?.activity ?? [];
  return (
    <Show when={entry() && (working() || lines().length > 0 || entry()!.answer.length > 0)}>
      <div class="peek" role="tooltip">
        <header class="peek__head"><b>{entry()!.name}</b><span>{tr(entry()!.state === "running" ? "peek-working" : "peek-done")}</span></header>
        <Show when={entry()!.answer.length === 0} fallback={<For each={entry()!.answer.slice(0, 3)}>{(a) => <p class="peek__answer"><b>{a.label}:</b> {a.value}</p>}</For>}>
          <Show when={lines().length > 0} fallback={<p class="peek__answer">{tr("screen-waiting")}</p>}>
            <Screen lines={lines().slice(-4)} />
          </Show>
        </Show>
      </div>
    </Show>
  );
}
