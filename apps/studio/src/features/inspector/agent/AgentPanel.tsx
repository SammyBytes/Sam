// The panel of an agent: who it is, what it does and what it answers.

import { For, Show } from "solid-js";
import { setTab, tab, TABS } from "../../../state/tabs";
import { tr } from "../../../i18n";
import { useStep, type Can } from "../shared";
import type { JSX } from "@solidjs/web";
import { AdvancedSection } from "./AdvancedSection";
import { AnswerSection } from "./AnswerSection";
import { LimitSection } from "./LimitSection";
import { RightsSection, TaskSection } from "./TaskSection";
import { WhoSection } from "./WhoSection";

export function AgentPanel(props: { id: string; rename: (name: string) => void; can?: Can; limits?: JSX.Element }) {
  const { step } = useStep(() => props.id);
  return (
    <>
      <WhoSection id={props.id} can={props.can} />
      {/* the sections after it are shown or hidden by the tab it names, in inspector.css */}
      <nav class="tabs" role="tablist" data-tab={tab()}>
        <For each={TABS}>{(name) => <button type="button" role="tab" aria-selected={tab() === name ? "true" : "false"} onClick={() => { setTab(name); }}>{tr(`tab-${name}`)}</button>}</For>
      </nav>
      <TaskSection id={props.id} rename={props.rename} can={props.can} />
      <AnswerSection id={props.id} can={props.can} />
      <RightsSection id={props.id} can={props.can} />
      <LimitSection id={props.id} can={props.can} more={props.limits} />
      <Show when={step().provider === "claude"}>
        <AdvancedSection id={props.id} can={props.can} />
      </Show>
    </>
  );
}
