import { For, Show } from "solid-js";
import { Layer } from "../ui/layers";
import { t } from "./i18n";
import { type News, RELEASES, seen, setTrying, showing, trying, version } from "./news";
import { picture } from "./pictures";
import { go, openExample } from "./state";

async function tryIt(item: News): Promise<void> {
  seen();
  setTrying(item);
  await openExample(item.try!);
}

function Change(props: { item: News }) {
  return (
    <article class="news">
      <Show when={picture(props.item.id)}>{(src) => <img src={src()} alt="" />}</Show>
      <div>
        <h3>{t(`news-${props.item.id}`)}</h3>
        <p>{t(`news-${props.item.id}-text`)}</p>
        <Show when={props.item.try}><button type="button" class="button button--primary" data-try={props.item.id} onClick={() => void tryIt(props.item)}>{t("news-try")}</button></Show>
      </div>
    </article>
  );
}

/** After an update that brought something to try. */
export function NewsDialog() {
  return (
    <Show when={showing().length}>
      <div class="scrim">
        <Layer close={seen} modal />
        <div class="dialog dialog--news" role="dialog" aria-modal="true" aria-label={t("news")}>
          <h2>{t("news-title", { version: version() ?? "" })}</h2>
          <For each={showing()}>{(item) => <Change item={item} />}</For>
          <footer>
            <button type="button" class="button" onClick={() => { seen(); go("news"); }}>{t("news-all")}</button>
            <button type="button" class="button" onClick={seen}>{t("news-close")}</button>
          </footer>
        </div>
      </div>
    </Show>
  );
}

/** Every version, newest first; the ones newer than this app are not out for it yet. */
export function NewsPage() {
  const releases = () => RELEASES.slice(Math.max(0, RELEASES.findIndex((r) => r.version === version())));
  return (
    <div class="page page--narrow">
      <header class="page__head"><h1>{t("news")}</h1></header>
      <For each={releases()}>
        {(release) => (
          <section class="provider">
            <h2>{release.version}<Show when={release.version === version()}><small> · {t("news-installed")}</small></Show></h2>
            <For each={release.items}>{(item) => <Change item={item} />}</For>
          </section>
        )}
      </For>
    </div>
  );
}

export function TryHint() {
  return (
    <Show when={trying()}>
      {(item) => (
        <aside class="try" role="status">
          <b>{t(`news-${item().id}`)}</b>
          <p>{t(`news-${item().id}-try`)}</p>
          <button type="button" class="link" onClick={() => setTrying(null)}>{t("news-got-it")}</button>
        </aside>
      )}
    </Show>
  );
}
