// The panel of an agent: who it is, what it does and what it answers.

import { For, Show } from "solid-js";
import { setTab, tab, TABS } from "../../../state/tabs";
import { tr } from "../../../i18n";
import { useStep } from "../shared";
import { AdvancedSection } from "./AdvancedSection";
import { AnswerSection } from "./AnswerSection";
import { LimitSection } from "./LimitSection";
import { PreviewSection } from "./PreviewSection";
import { RightsSection, TaskSection } from "./TaskSection";
import { WhoSection } from "./WhoSection";

export function AgentPanel(props: { id: string; rename: (name: string) => void; shaping: boolean; onShaping: (on: boolean) => void }) {
  const { step } = useStep(() => props.id);
  return (
    <>
      <WhoSection id={props.id} />
      {/* the sections after it are shown or hidden by the tab it names, in inspector.css */}
      <nav class="tabs" role="tablist" data-tab={tab()}>
        <For each={TABS}>{(name) => <button type="button" role="tab" aria-selected={tab() === name ? "true" : "false"} onClick={() => { setTab(name); if (name !== "answer") props.onShaping(false); }}>{tr(`tab-${name}`)}</button>}</For>
      </nav>
      <TaskSection id={props.id} rename={props.rename} onClick={() => props.onShaping(false)} />
      <AnswerSection id={props.id} onFocus={() => props.onShaping(true)} />
      <Show when={props.shaping}>
        <PreviewSection id={props.id} />
      </Show>
      <RightsSection id={props.id} />
      <LimitSection id={props.id} />
      <Show when={step().provider === "claude"}>
        <AdvancedSection id={props.id} />
      </Show>
    </>
  );
}
