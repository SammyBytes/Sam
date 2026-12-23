import { t } from "./i18n";
import { pin, forget, projects, say, setRowMenu } from "./state";

/** Pin, show or forget a project. Arrows move, Escape and choosing go back to where it was opened from. */
export function RowMenu(props: { id: string; x: number; y: number; back: HTMLElement }) {
  const close = () => { setRowMenu(null); setTimeout(() => props.back.isConnected && props.back.focus(), 0); };
  const keys = (e: KeyboardEvent) => {
    const items = [...(e.currentTarget as HTMLElement).querySelectorAll("button")];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]!.focus(); }
    else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); close(); }
  };
  return (
    <ul class="popup" role="menu" style={{ left: `${props.x}px`, top: `${props.y}px` }} onKeyDown={keys}>
      <li role="none"><button type="button" role="menuitem" ref={(el) => setTimeout(() => el.focus(), 0)} onClick={() => { pin(props.id); close(); }}>{projects().find((p) => p.id === props.id)?.pinned ? t("unpin") : t("pin")}</button></li>
      <li role="none"><button type="button" role="menuitem" onClick={() => { say(t("cannot-show", { path: props.id })); close(); }}>{t("show-folder")}</button></li>
      <li role="none"><button type="button" role="menuitem" onClick={() => forget(props.id)}>{t("remove-list")}</button></li>
    </ul>
  );
}
