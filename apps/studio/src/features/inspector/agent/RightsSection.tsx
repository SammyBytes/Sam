// What the step may do: how far it is trusted, the web apart, and in short what that lets it do and what it does not.

import { For, Show } from "solid-js";
import { grantsOf } from "../../../core/grants";
import { providerOf } from "../../../core/providers";
import { flow } from "../../../state/store";
import { wantsToChange } from "../../../core/rules";
import { useStep, type Can } from "../shared";
import type { Locks } from "../../../core/sbview/rights";
import { tr } from "../../../i18n";
import { Permission } from "./GrantsSection";

const ICONS = [
  "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z",
  "M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3",
  "M5 7l5 5-5 5M12 18h7",
];
const LEVELS = ["read", "write", "run"] as const;

export function RightsSection(props: { id: string; can?: Can; locks?: Locks }) {
  const { step, set } = useStep(() => props.id);
  const provider = () => providerOf(step().provider);
  const writable = () => Boolean(provider().canWrite);
  const writes = () => writable() && step().writes !== "";
  const granted = () => grantsOf(flow(), step());
  const level = () => (granted().commands ? 2 : writes() ? 1 : 0);
  /** Commands and the web are switches of their own only for a local agent of a flow with an edition. */
  const switches = () => provider().local && Boolean(flow().edition);
  const held = (i: number) => (i > 0 && !writable()) || (i === 2 && !switches()) || (level() !== i && Boolean(props.locks?.[LEVELS[i]!]));
  const webLock = () => props.locks?.[granted().web ? "noweb" : "web"];
  const why = () => [...new Set([...LEVELS.filter((_, i) => i !== level()).map((name) => props.locks?.[name]), webLock()])].filter(Boolean) as ("tools" | "fallback")[];
  const pick = (i: number) => set(i === 0 ? { writes: "", commands: false } : { writes: step().writes || "**", commands: i === 2 });
  const note = () => (!writable() ? tr("only-answers-note") : !flow().edition ? tr("grant-old-flow-note") : granted().commands ? tr("may-commands-note") : writes() ? tr("may-copy-note") : wantsToChange(step()) ? tr("may-choose-note") : tr("may-read-note"));
  const can = () => [tr("can-read"), writes() && tr("can-write"), granted().commands && tr("can-run"), granted().web && tr("can-web")].filter(Boolean) as string[];
  const cannot = () => [!writes() && tr("cannot-write"), !granted().commands && tr("cannot-run"), !granted().web && tr("cannot-web"), writes() && tr("cannot-unasked")].filter(Boolean) as string[];
  const warn = () => (granted().commands && granted().web ? tr("rights-warn-both") : granted().commands ? tr("rights-warn-run") : granted().web ? tr("rights-warn-web") : "");

  return (
    <section class="rights" inert={Boolean(props.can && !props.can.has("rights"))}>
      <div class="rights__main">
        <h3>{tr("may-do")}</h3>
        <Show when={props.can && !props.can.has("rights")}><p class="help help--warn">{tr("rights-in-file")}</p></Show>
        <div class="may" data-warn={wantsToChange(step()) ? "" : undefined}>
        <div class="rights__levels" role="radiogroup" aria-label={tr("may-do")}>
          <For each={LEVELS}>{(name, i) => (
            <button type="button" role="radio" aria-checked={level() === i() ? "true" : "false"} disabled={held(i())} onClick={() => pick(i())}>
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[i()]} /></svg>
              <b>{tr(`rights-${name}`)}</b>
              <em data-risk={i() === 2 ? "high" : undefined}>{tr(`rights-${name}-risk`)}</em>
              <small>{tr(`rights-${name}-note`)}</small>
            </button>
          )}</For>
        </div>
        </div>
        <p class="help">{note()}</p>
        <For each={why()}>{(reason) => <p class="help">{tr(`rights-held-${reason}`)}</p>}</For>
        <Show when={writes() && step().writes !== "**"}><p class="help">{tr("rights-only-in", { paths: step().writes })}</p></Show>
        <Show when={switches()} fallback={<Show when={!provider().local}><p class="help">{tr("grant-online-note")}</p></Show>}>
          <div inert={Boolean(webLock())} data-held={webLock() ? "" : undefined}><Permission title={tr("grant-use-web")} text={tr("grant-web-note")} on={granted().web} onChange={(web) => set({ web })} /></div>
        </Show>
      </div>
      <aside class="rights__sum" aria-label={tr("rights-short")}>
        <h3>{tr("rights-short")}</h3>
        <h4>{tr("rights-can")}</h4>
        <ul data-can=""><For each={can()}>{(x) => <li><span>{x}</span></li>}</For></ul>
        <h4>{tr("rights-cannot")}</h4>
        <ul><For each={cannot()}>{(x) => <li><span>{x}</span></li>}</For></ul>
        <Show when={warn()}><p class="help help--warn">{warn()}</p></Show>
      </aside>
    </section>
  );
}
