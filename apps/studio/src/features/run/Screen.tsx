// What a running agent is doing, as it happens. Only to look at: nothing typed here reaches the agent.
import { For, createEffect } from "solid-js";
import { type Activity } from "../../core/events";
import { tr } from "../../i18n";

const MARK = { tool: "▸", thinking: "…", text: "" } as const;

export function Screen(props: { lines: Activity[] }) {
  let box!: HTMLDivElement;
  let pinned = true;
  // follows the newest line, unless the person scrolled up to read
  createEffect(() => props.lines.length, () => queueMicrotask(() => { if (pinned && box) box.scrollTop = box.scrollHeight; }));
  return (
    <div class="screen" role="log" aria-label={tr("screen-label")} ref={(el) => (box = el)} onScroll={() => (pinned = box.scrollHeight - box.scrollTop - box.clientHeight < 24)}>
      <For each={props.lines}>{(line) => <p data-kind={line.kind}><span aria-hidden="true">{MARK[line.kind]}</span>{line.text}</p>}</For>
    </div>
  );
}
