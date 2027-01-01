// What the step does: the instructions and what it may touch.

import { For, Show, untrack } from "solid-js";
import type { JSX } from "@solidjs/web";
import { asRole } from "../../../core/compose";
import { freeName } from "../../../core/graph";
import { isDefaultName, providerOf } from "../../../core/providers";
import { roleFor, wantsToChange } from "../../../core/rules";
import { grantsOf } from "../../../core/grants";
import { change, flow, now } from "../../../state/store";
import { Editor } from "../../editor/PromptEditor";
import { useStep, type Can } from "../shared";
import { ReceivesSection } from "./ReceivesSection";
import { GrantsSection, Permission } from "./GrantsSection";
import { tr } from "../../../i18n";

export function TaskSection(props: { id: string; rename: (name: string) => void; can?: Can; /** What this call sends, shown before what the agent is told. */ message?: JSX.Element }) {
  const { step, data, set } = useStep(() => props.id);
  let insert = (_ref: string) => {};
  return (
      <section class="does">
        {props.message}
        {/* a file may hold the instructions elsewhere, and still let the message be written here */}
        {/* beside a message of its own, how the agent behaves is a second matter: shut until asked */}
        <Show when={props.message} fallback={told()}>
          <details class="does__aside"><summary>{tr("msg-instructions")}<small>{tr("msg-instructions-note")}</small></summary>{told()}</details>
        </Show>
      </section>
  );
  function told() {
    return (
        <div class="does__told" inert={Boolean(props.can && !props.can.has("prompt"))} ref={(el) => setTimeout(() => { if (!props.message && !untrack(() => step().prompt.trim())) el.querySelector<HTMLElement>(".editor__box")?.focus({ preventScroll: true }); }, 60)}>
        <Show when={!props.message}><h3>{tr("prompt-label")}</h3></Show>
        <Show when={!step().prompt.trim() && !props.can}>
          <div class="roles"><span>{tr("start-as")}</span><For each={[["review", tr("role-reviewer")], ["summary", tr("role-summary")], ["plan", tr("role-planner")]]}>{(r) => <button type="button" onClick={() => change((f) => asRole(f, props.id, r[0]!))}>{r[1]}</button>}</For></div>
        </Show>
        <div onFocusOut={(e) => { if (e.currentTarget.contains(e.relatedTarget as Node | null)) return; const s = now().steps[props.id]; const role = s && isDefaultName(s.name) ? roleFor(s.prompt) : undefined; if (role) props.rename(freeName(now(), role)); }}>
        <Editor value={step().prompt} data={data()} onChange={(prompt) => set({ prompt }, "prompt")} api={(add) => (insert = add)} />
        </div>
        {/* right under the instructions: what arrives is the other half of them */}
        {/* a file says what arrives in the call itself, not here */}
        <Show when={!props.can}><ReceivesSection id={props.id} add={(ref) => insert(ref)} /></Show>
        </div>
    );
  }
}

/** What the step may do on this computer. */
export function RightsSection(props: { id: string; can?: Can }) {
  const { step, set } = useStep(() => props.id);
  const writable = () => Boolean(providerOf(step().provider).canWrite);
  const writes = () => writable() && step().writes !== "";
  const note = () => {
    if (!writable()) return tr("only-answers-note");
    if (grantsOf(flow(), step()).commands) return tr("may-commands-note");
    if (writes()) return tr("may-copy-note");
    return wantsToChange(step()) ? tr("may-choose-note") : tr("may-change-note");
  };
  const can = () => [tr("can-read"), writes() && tr("can-write"), grantsOf(flow(), step()).commands && tr("can-run"), grantsOf(flow(), step()).web && tr("can-web")].filter(Boolean).join(", ");
  return (
      <section class="rights" inert={Boolean(props.can)}>
        <h3>{tr("may-do")}</h3>
        <p class="rights__sum">{flow().edition ? tr("may-sum", { what: can() }) : tr("may-sum-old")}</p>
        <Permission title={tr("permit-read")} text={tr("permit-read-note")} on disabled />
        <div class="may" data-warn={wantsToChange(step()) ? "" : undefined}>
          <Permission title={tr("changes-files")} text={note()} on={writes()} disabled={!writable()} onChange={(on) => (on ? set({ writes: "**" }) : set({ writes: "", commands: false }))} />
        </div>
        <GrantsSection id={props.id} />
      </section>
  );
}
