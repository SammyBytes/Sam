// What a real run is about to do and what it can cost, before doing it.
import { For, Show, createEffect, createSignal, untrack } from "solid-js";
import { quotaLines, spendingCap } from "../../core/events";
import { everyAgent } from "../../core/limits";
import { providerOf, runnable, useInstalled, type Installed } from "../../core/providers";
import { keysNeeded, type Needed } from "../../core/sb";
import { execute, setConfirming } from "../../state/execution";
import { draft, keepDraft } from "../../state/draft";
import { readPast } from "../../core/past";
import { lookForGit, runner } from "../../state/runner";
import { disk, flowName, type FolderInfo } from "../../state/disk";
import { change, flow as live, now, project, workFolder } from "../../state/store";
import { Mark } from "../../ui/Mark";
import { tr } from "../../i18n";
import { Layer } from "../../ui/layers";
import { WorkFolder } from "../inspector/WorkFolder";
import { Composer } from "./Composer";
import { giveInput, inputReaches } from "../../core/input";
import { advice, textAsksForFile } from "../../core/advice";
import { Advices } from "../inspector/Advices";
import { coaching } from "../guide/lessons";

const LIMIT = "sam-studio:token-limit";
const AT_LIMIT = "sam-studio:at-token-limit";

export function ExecuteAsk() {
  // read once: the sheet is made when it opens
  const flow = now();
  const agents = everyAgent(flow);
  const cap = spendingCap(flow);
  const paid = [...new Set(agents.map((a) => a.provider))].filter((p) => p !== "claude" && p !== "antigravity" && p !== "ollama");
  const [input, show] = createSignal(untrack(draft));
  const setInput = (text: string) => { show(text); keepDraft(text); };
  // what was asked the other times, to say it again without writing it
  const [before, setBefore] = createSignal<string[]>([]);
  void disk()?.runs(project!, flowName).then((records) => setBefore([...new Set(records.flatMap((r) => readPast(r)?.input || []))].slice(0, 3)));
  const [lacking, setLacking] = createSignal<Needed[]>([]);
  void runner()!.lacking(keysNeeded(flow)).then(setLacking);
  // a model the tool does not have would fail after starting: say so here
  const [have, setHave] = createSignal<Installed>({});
  void runner()!.models().then((found) => { useInstalled(found); setHave((all) => ({ ...all, ...found })); });
  void runner()!.antigravityModels().then((antigravity) => { useInstalled({ antigravity }); setHave((all) => ({ ...all, antigravity })); });
  const gone = () => agents.filter((s) => !runnable(s.provider, s.model, have()));
  const absent = () => [...new Set(gone().map((s) => `${s.model} (${providerOf(s.provider).title})`))];
  const swap = () => {
    const ids = new Set(gone().map((s) => s.id));
    const first = (p: Parameters<typeof providerOf>[0]) => providerOf(p).models[0]!.id;
    change((f) => ({ ...f, steps: Object.fromEntries(Object.entries(f.steps).map(([k, s]) => [k, { ...s, ...(ids.has(s.id) ? { model: first(s.provider) } : {}), ...(ids.has(`${s.id}~in`) ? { standIn: { ...s.standIn!, model: first(s.standIn!.provider) } } : {}) }])) }));
    again();
  };
  // changes are made in a copy kept apart: say it before anything is spent
  const writes = agents.filter((a) => providerOf(a.provider).canWrite && a.writes);
  // which kind of copy depends on whether the folder has a git history; the folder can be changed right here
  const [git, setGit] = createSignal<boolean>();
  const [info, setInfo] = createSignal<FolderInfo>();
  createEffect(workFolder, (folder) => {
    if (!folder) return;
    if (writes.length) void lookForGit(folder).then(setGit);
    void disk()?.folderInfo(folder).then(setInfo, () => setInfo(undefined));
  });
  // Antigravity has no spending cap of its own: what is left of the quota, and a ceiling for this run
  const [quota, setQuota] = createSignal<string[]>([]);
  if (agents.some((a) => a.provider === "antigravity")) void runner()!.quota().then((text) => setQuota(quotaLines(text)));
  const [limit, setLimit] = createSignal(localStorage.getItem(LIMIT) ?? "");
  const tokens = () => (Number(limit()) > 0 ? Math.round(Number(limit()) * 1000) : undefined);
  // the person's choice for the whole run's ceiling: stop there, or say so and go on
  const [warn, setWarn] = createSignal(localStorage.getItem(AT_LIMIT) === "warn");
  // the sheet is read once: after a fix it is made again
  const again = () => {
    keepDraft(input());
    setConfirming(false);
    queueMicrotask(() => setConfirming(true));
  };
  const go = () => {
    if (lacking().length || absent().length) return;
    setConfirming(false);
    localStorage.setItem(LIMIT, limit());
    localStorage.setItem(AT_LIMIT, warn() ? "warn" : "stop");
    void execute(project!, now(), input(), tokens(), tokens() && warn() ? "warn" : undefined);
  };
  return (
    <div class="scrim" onClick={() => setConfirming(false)}>
      <Layer close={() => setConfirming(false)} modal />
      <div class="sheet ask" role="dialog" aria-label={tr("run-flow")} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) go(); }}>
        <h2>{tr("run-real")}</h2>
        {/* the tutorial explains this sheet from inside it: a note beside it would cover it */}
        <Show when={coaching()}>
          <ul class="ask__learn">
            <For each={["text", "cost", "limit", "go"]}>{(part) => <li>{tr(`coach-ask-${part}`)}</li>}</For>
          </ul>
        </Show>
        <Advices list={advice(flow)} onFixed={again} />
        <p class="ask__label">{tr("input-text")}</p>
        <Composer label={tr("input-text")} value={input()} onInput={setInput} />
        <Show when={before().filter((text) => text !== input()).length}>
          <div class="ask__before" role="group" aria-label={tr("used-before")}>
            <small>{tr("used-before")}</small>
            <For each={before().filter((text) => text !== input())}>{(text) => <button type="button" title={text} onClick={() => setInput(text)}>{text}</button>}</For>
          </div>
        </Show>
        <Show when={textAsksForFile(live(), input())}>
          <p class="ask__lacks" role="note">{tr("input-no-file")}</p>
        </Show>
        <Show when={!inputReaches(live())}>
          <p class="ask__lacks">{tr("input-unused")} <Show when={agents.length}><button type="button" class="ask__swap" onClick={() => { change(giveInput); again(); }}>{tr("input-give", { who: agents[0]!.name })}</button></Show></p>
        </Show>
        <WorkFolder />
        <Show when={!live().textOnly && writes.length && git() && info()?.unsaved}><p class="ask__lacks">{tr("work-unsaved", { n: info()!.unsaved })}</p></Show>
        <ul class="ask__who">
          <For each={agents}>{(a) => <li><Mark id={a.provider} /><b>{a.id.endsWith("~in") ? tr("stand-in-of", { who: a.name }) : a.name}</b><span>{providerOf(a.provider).title} · {a.model}</span></li>}</For>
        </ul>
        <p class="ask__cost">
          <Show when={cap.usd > 0}>{tr("claude-at-most")} <b>{cap.usd.toFixed(2)} USD</b>{cap.open ? tr("per-item") : ""}. </Show>
          <Show when={paid.length}>{tr("no-cap", { who: paid.map((p) => providerOf(p).title).join(", ") })} </Show>
          <Show when={agents.some((a) => a.provider === "antigravity")}>{tr("quota-no-cap")} </Show>
          <Show when={agents.every((a) => a.provider === "ollama")}>{tr("runs-free")} </Show>
        </p>
        <Show when={lacking().length}><p class="ask__lacks">{tr("key-lacking", { who: [...new Set(lacking().map((n) => (n.provider ? providerOf(n.provider).title : n.variable)))].join(", ") })}</p></Show>
        <Show when={absent().length}>
          <p class="ask__lacks">{tr("unavailable", { what: absent().join(", ") })} <button type="button" class="ask__swap" onClick={swap}>{tr("use-available")}</button></p>
        </Show>
        <Show when={writes.length && git() !== undefined}><p class="ask__cost">{tr(git() ? "works-on-branch" : "works-on-folder", { who: [...new Set(writes.map((a) => a.name))].join(", ") })}</p></Show>
        <For each={quota()}>{(line) => <p class="ask__cost">{tr("quota-left", { what: line })}</p>}</For>
        <label>{tr("token-limit")}<input type="number" min="1" step="10" placeholder={tr("token-limit-none")} value={limit()} onInput={(e) => setLimit(e.currentTarget.value)} /></label>
        <Show when={tokens()}>
          <div class="ask__at">
            <div class="seg" role="group" aria-label={tr("at-limit")}>
              <button type="button" aria-pressed={warn() ? "false" : "true"} onClick={() => setWarn(false)}>{tr("at-stop")}</button>
              <button type="button" aria-pressed={warn() ? "true" : "false"} onClick={() => setWarn(true)}>{tr("at-warn")}</button>
            </div>
            <p>{tr(warn() ? "at-run-warn-note" : "at-run-stop-note")}</p>
          </div>
        </Show>
        <footer>
          <button type="button" class="top__button" onClick={() => setConfirming(false)}>{tr("cancel")}</button>
          <button type="button" class="top__run" disabled={lacking().length > 0 || absent().length > 0} onClick={go}>{tr("run")} <kbd>Ctrl Enter</kbd></button>
        </footer>
      </div>
    </div>
  );
}
