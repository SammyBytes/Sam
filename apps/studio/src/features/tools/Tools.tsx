// The gallery of services an agent can be connected to, and what each connected one offers.
import { createSignal, For, Show } from "solid-js";
import { CATALOG, type Entry } from "../../core/mcp/catalog";
import type { Offered } from "../../core/mcp/connect";
import type { McpServer } from "../../core/types";
import { change, flow } from "../../state/store";
import { Layer } from "../../ui/layers";
import { tr } from "../../i18n";
import { Connect } from "./Connect";
import { hideTools } from "./state";

type View = { at: "all" } | { at: "connect"; entry?: Entry } | { at: "one"; name: string; about?: Offered };

export function Tools() {
  const [view, setView] = createSignal<View>({ at: "all" });
  const servers = () => flow().servers ?? [];
  const server = () => servers().find((s) => { const v = view(); return v.at === "one" && s.name === v.name; });
  const titleOf = (s: McpServer) => CATALOG.find((e) => e.id === s.name)?.id;
  const label = (s: McpServer) => (titleOf(s) ? tr(`tools-${titleOf(s)!}`) : s.name);
  const done = (offered: Offered) => {
    change((f) => ({ ...f, servers: [...(f.servers ?? []).filter((s) => s.name !== offered.server.name), offered.server] }));
    setView({ at: "one", name: offered.server.name, about: offered });
  };
  const remove = (name: string) => {
    change((f) => ({
      ...f,
      servers: (f.servers ?? []).filter((s) => s.name !== name),
      steps: Object.fromEntries(Object.entries(f.steps).map(([id, s]) => [id, s.mcp ? { ...s, mcp: s.mcp.filter((g) => !g.startsWith(`${name}.`)) } : s])),
    }));
    setView({ at: "all" });
  };
  const about = (tool: string) => { const v = view(); return v.at === "one" ? (v.about?.about[tool] ?? "") : ""; };
  const skipped = () => { const v = view(); return v.at === "one" ? (v.about?.skipped ?? 0) : 0; };
  const list = (tools: string[]) => <ul class="tools__list"><For each={tools}>{(t) => <li><b>{t}</b><small>{about(t)}</small></li>}</For></ul>;

  return (
    <div class="scrim" onClick={hideTools}>
      <Layer close={hideTools} modal />
      <div class="sheet tools" role="dialog" aria-label={tr("tools")} onClick={(e) => e.stopPropagation()}>
        <h2>{tr("tools")}</h2>
        <Show when={view().at === "all"}>
          <p class="help">{tr("tools-what")}</p>
          <Show when={servers().length}>
            <h3>{tr("tools-connected")}</h3>
            <For each={servers()}>{(s) => (
              <button type="button" class="tools__card" data-on="" onClick={() => setView({ at: "one", name: s.name })}><b>{label(s)}</b><small>{tr("tools-count", { n: s.tools.length })}</small><i>{tr("tools-state-on")}</i></button>
            )}</For>
            <h3>{tr("tools-add")}</h3>
          </Show>
          <div class="tools__grid">
            <For each={CATALOG.filter((e) => !servers().some((s) => s.name === e.id))}>{(e) => (
              <button type="button" class="tools__card" onClick={() => setView({ at: "connect", entry: e })}><b>{tr(`tools-${e.id}`)}</b><small>{tr(`tools-${e.id}-text`)}</small><i>{tr("tools-connect")}</i></button>
            )}</For>
            <button type="button" class="tools__card" onClick={() => setView({ at: "connect" })}><b>{tr("tools-other")}</b><small>{tr("tools-other-text")}</small><i>{tr("tools-connect")}</i></button>
          </div>
          <p class="help">{tr("tools-google")}</p>
        </Show>
        <Show when={view().at === "connect"}>
          <Connect entry={(view() as { entry?: Entry }).entry} onDone={done} onBack={() => setView({ at: "all" })} />
        </Show>
        <Show when={server()} keyed>{(s) => (
          <div class="tools__connect">
            <button type="button" class="tools__back" onClick={() => setView({ at: "all" })}>← {tr("tools-back")}</button>
            <h3>✓ {label(s)}</h3>
            <p class="help">{tr("tools-next")}</p>
            <h4>{tr("tools-reads")}</h4>
            {list(s.tools.filter((t) => !s.mut?.includes(t)))}
            <Show when={s.mut?.length}>
              <details class="tools__mut"><summary>{tr("tools-changes", { n: s.mut!.length })}</summary><p class="help">{tr("tools-changes-note")}</p>{list(s.mut!)}</details>
            </Show>
            <Show when={skipped()}><p class="help">{tr("tools-skipped", { n: skipped() })}</p></Show>
            <button type="button" class="tools__remove" onClick={() => remove(s.name)}>{tr("tools-disconnect")}</button>
          </div>
        )}</Show>
        <footer><button type="button" class="top__run" onClick={hideTools}>{tr("done")}</button></footer>
      </div>
    </div>
  );
}
