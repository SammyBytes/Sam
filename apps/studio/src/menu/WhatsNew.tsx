import { For, Show } from "solid-js";
import { Layer } from "../ui/layers";
import { t } from "./i18n";
import { Icon } from "./parts";
import { type News, RELEASES, seen, setTrying, showing, trying, version } from "./news";
import { picture } from "./pictures";
import { go, openExample } from "./state";

async function tryIt(item: News): Promise<void> {
  seen();
  setTrying(item);
  await openExample(item.try!);
}

/** One change: a cover, its area, what it is, and the version that brought it. */
function Card(props: { item: News; release?: string; big?: boolean }) {
  return (
    <article class="news" data-big={props.big ? "" : undefined}>
      <div class="news__cover">
        <Show when={picture(props.item.id)} fallback={<Icon name={props.item.icon ?? "spark"} />}>{(src) => <img src={src()} alt="" />}</Show>
      </div>
      <span class="news__area">{t(`news-area-${props.item.area}`)}</span>
      <h3>{t(`news-${props.item.id}`)}</h3>
      <p>{t(`news-${props.item.id}-text`)}</p>
      <footer>
        <Show when={props.release}>{(release) => <span>{release()}<Show when={release() === version()}> · {t("news-installed")}</Show></span>}</Show>
        <Show when={props.item.try}><button type="button" class="news__try" data-try={props.item.id} onClick={() => void tryIt(props.item)}>{t("news-try")} →</button></Show>
      </footer>
    </article>
  );
}

/** After an update that brought something to try. */
export function NewsDialog() {
  return (
    <Show when={showing().length}>
      <div class="scrim">
        <Layer close={seen} modal />
        <div class="dialog dialog--news" data-count={Math.min(showing().length, 3)} role="dialog" aria-modal="true" aria-label={t("news")}>
          <h2>{t("news-title", { version: version() ?? "" })}</h2>
          <div class="bento"><For each={showing()}>{(item) => <Card item={item} />}</For></div>
          <footer>
            <button type="button" class="link" onClick={() => { seen(); go("news"); }}>{t("news-all")}</button>
            <button type="button" class="button" onClick={seen}>{t("news-close")}</button>
          </footer>
        </div>
      </div>
    </Show>
  );
}

/** Every change as a board of cards, two wide ones on top; versions newer than this app are not out for it yet. */
export function NewsPage() {
  // what can be tried goes first, each group newest first
  const cards = () => RELEASES.slice(Math.max(0, RELEASES.findIndex((r) => r.version === version()))).flatMap((r) => r.items.map((item) => ({ item, release: r.version })))
    .sort((a, b) => Number(!a.item.try) - Number(!b.item.try));
  return (
    <div class="page page--news">
      <header class="page__head"><h1>{t("news")}</h1></header>
      <div class="bento"><For each={cards()}>{(card, i) => <Card item={card.item} release={card.release} big={i() < 2 && !!card.item.try} />}</For></div>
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
