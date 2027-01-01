import { For, Show, createMemo, createSignal } from "solid-js";
import { losses, modelFor, modelName } from "../../core/migrate";
import { providerOf } from "../../core/providers";
import { Destinations } from "./Destinations";
import { apply, move, setMove } from "./move";
import { flow } from "../../state/store";
import { Mark } from "../../ui/Mark";
import { tr } from "../../i18n";
import { Layer } from "../../ui/layers";

export function MoveSheet() {
  return (
    <Show when={move()}>
      {(m) => {
        const [every, setEvery] = createSignal(false);
        const agents = () => Object.values(flow().steps).filter((s) => s.kind === "agent");
        /** The others that are on the same provider as the one being moved. */
        const siblings = createMemo(() => (m().ids.length === 1 ? agents().filter((s) => s.provider === flow().steps[m().ids[0]!]?.provider).map((s) => s.id) : []));
        const ids = createMemo(() => (every() ? siblings() : m().ids).filter((id) => flow().steps[id]?.provider !== m().to));
        const lost = createMemo(() => (m().to ? losses(flow(), ids(), m().to!) : []));
        return (
          <div class="scrim" onClick={() => setMove(null)}>
            <Layer close={() => setMove(null)} modal />
            <div class="sheet move" role="dialog" aria-label={tr("change-provider")} onClick={(e) => e.stopPropagation()}>
              <h2>{m().to ? tr("move-to-who", { who: providerOf(m().to!).title }) : tr("which-provider")}</h2>
              <Destinations on={m().to} onPick={(to) => setMove({ ids: m().ids, to })} />
              <Show when={siblings().length > 1}>
                <div class="seg" role="group" aria-label={tr("which-ones")}>
                  <button type="button" aria-pressed={every() ? "false" : "true"} onClick={() => setEvery(false)}>{tr("only-one", { name: flow().steps[m().ids[0]!]?.name ?? "" })}</button>
                  <button type="button" aria-pressed={every() ? "true" : "false"} onClick={() => setEvery(true)}>{tr("all-of", { n: siblings().length, who: providerOf(flow().steps[m().ids[0]!]!.provider).title })}</button>
                </div>
              </Show>
              <Show when={m().to}>
                {(to) => (
                  <>
                    <ul class="move__who">
                      <For each={ids()}>
                        {(id) => <Show when={flow().steps[id]}>{(s) => <li><Mark id={s().provider} /><b>{s().name}</b><span>{modelName(s().provider, s().model)}</span><i>→</i><Mark id={to()} /><span>{modelName(to(), modelFor(s(), to()))}</span></li>}</Show>}
                      </For>
                    </ul>
                    <p class="move__keep">{tr("kept-on-move")}</p>
                    <Show when={lost().length > 0}>
                      <section class="move__lost">
                        <h3>{tr("cannot-move", { who: providerOf(to()).title })}</h3>
                        <For each={lost()}>{(l) => <p><b>{l.what}</b> <small>{l.who.join(", ")}</small><br />{l.why}</p>}</For>
                      </section>
                    </Show>
                  </>
                )}
              </Show>
              <footer>
                <button type="button" class="top__button" onClick={() => setMove(null)}>{tr("cancel")}</button>
                <button type="button" class="top__run" disabled={!m().to || !ids().length} onClick={() => apply(ids(), m().to!, m().model)}>{lost().length ? tr("change-anyway") : tr("change")}</button>
              </footer>
            </div>
          </div>
        );
      }}
    </Show>
  );
}
