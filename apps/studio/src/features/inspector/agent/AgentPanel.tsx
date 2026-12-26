// The panel of an agent: who it is, what it does and what it answers.

import { Show } from "solid-js";
import { useStep } from "../shared";
import { AdvancedSection } from "./AdvancedSection";
import { AnswerSection } from "./AnswerSection";
import { LimitSection } from "./LimitSection";
import { PreviewSection } from "./PreviewSection";
import { ReceivesSection } from "./ReceivesSection";
import { TaskSection } from "./TaskSection";
import { WhoSection } from "./WhoSection";

export function AgentPanel(props: { id: string; rename: (name: string) => void; shaping: boolean; onShaping: (on: boolean) => void }) {
  const { step } = useStep(() => props.id);
  return (
    <>
      <WhoSection id={props.id} />
      <TaskSection id={props.id} rename={props.rename} onClick={() => props.onShaping(false)} />
      <ReceivesSection id={props.id} />
      <AnswerSection id={props.id} onFocus={() => props.onShaping(true)} />
      <Show when={props.shaping}>
        <PreviewSection id={props.id} />
      </Show>
      <LimitSection id={props.id} />
      <Show when={step().provider === "claude"}>
        <AdvancedSection id={props.id} />
      </Show>
    </>
  );
}
