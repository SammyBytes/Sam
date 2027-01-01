import type { Shaped } from "../shared";
// The panel of an agent: who it is, what it does and what it answers.

import { For, Show } from "solid-js";
import { setTab, tab, TAB_ICON, TABS, type Tab } from "../../../state/tabs";
import { grantsOf } from "../../../core/grants";
import { providerOf } from "../../../core/providers";
import { flow } from "../../../state/store";
import { shortTokens } from "../../../core/events";
import type { Locks } from "../../../core/sbview/rights";
import { tr } from "../../../i18n";
import { useStep, type Can } from "../shared";
import type { JSX } from "@solidjs/web";
import { AdvancedSection } from "./AdvancedSection";
import { AnswerSection } from "./AnswerSection";
import { LimitSection } from "./LimitSection";
import { RightsSection } from "./RightsSection";
import { TaskSection } from "./TaskSection";
import { WhoSection } from "./WhoSection";

export function AgentPanel(props: { id: string; rename: (name: string) => void; can?: Can; limits?: JSX.Element; message?: JSX.Element; shape?: Shaped; locks?: Locks }) {
  const { step } = useStep(() => props.id);
  return (
    <>
      <Summary id={props.id} />
      <div class="pane">
        {/* the sections beside it are shown or hidden by the tab it names, in inspector.css */}
        <nav class="tabs" role="tablist" aria-orientation="vertical" data-tab={tab()}>
          <For each={TABS}>{(name) => <button type="button" role="tab" aria-selected={tab() === name ? "true" : "false"} onClick={() => { setTab(name); }}><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={TAB_ICON[name]} /></svg><span>{tr(`tab-${name}`)}</span></button>}</For>
        </nav>
        <div class="pane__body">
          <WhoSection id={props.id} can={props.can} />
          <TaskSection id={props.id} rename={props.rename} can={props.can} message={props.message} />
          <AnswerSection id={props.id} can={props.can} shape={props.shape} />
          <RightsSection id={props.id} can={props.can} locks={props.locks} />
          <LimitSection id={props.id} can={props.can} more={props.limits} />
          <Show when={step().provider === "claude"}>
            <AdvancedSection id={props.id} can={props.can} />
          </Show>
        </div>
      </div>
    </>
  );
}

/** Who does it, what it may touch and how much it may spend: in sight from every tab, and a press goes there. */
function Summary(props: { id: string }) {
  const { step } = useStep(() => props.id);
  const model = () => {
    const found = providerOf(step().provider).models.find((m) => m.id === step().model);
    return [providerOf(step().provider).title, found?.short ?? step().model].filter(Boolean).join(" · ");
  };
  const may = () => (grantsOf(flow(), step()).commands ? tr("may-short-run") : providerOf(step().provider).canWrite && step().writes !== "" ? tr("may-short-write") : tr("may-short-read"));
  const chip = (to: Tab, text: () => string) => <button type="button" title={tr(`tab-${to}`)} onClick={() => { setTab(to); }}><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={TAB_ICON[to]} /></svg><span>{text()}</span></button>;
  return (
    <div class="summary">
      {chip("model", model)}
      {chip("rights", may)}
      {chip("settings", () => (step().tokenLimit ? tr("limit-short", { n: shortTokens(step().tokenLimit!) }) : tr("token-limit-none")))}
    </div>
  );
}
