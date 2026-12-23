import { addAfter, select } from "../actions/navigate";
import { drop, duplicate } from "../actions/steps";
import { tidy } from "../core/geometry";
import { connections, hideConnections } from "./providers/Connections";
import { move, setMove } from "./providers/move";
import { play } from "./topbar/TopBar";
import { fit } from "../state/camera";
import { run, stopRun } from "../state/rehearsal";
import { change, list, now, open, redo, selected, setOpen, setSelected, undo } from "../state/store";
import { asking, menu, palette, say, setAsking, setMenu, setPalette, setSheet, sheet } from "../state/ui";
import { tr } from "../i18n";

function nearest(dir: string): void {
  const at = now().steps[selected() ?? "start"]!;
  if (!selected()) return select(at.id);
  const score = (s: { x: number; y: number }) => {
    const dx = s.x - at.x, dy = s.y - at.y;
    const main = dir === "ArrowRight" ? dx : dir === "ArrowLeft" ? -dx : dir === "ArrowDown" ? dy : -dy;
    const cross = dir === "ArrowRight" || dir === "ArrowLeft" ? Math.abs(dy) : Math.abs(dx);
    return main > 0 ? main + cross * 2 : Infinity;
  };
  const best = Object.values(now().steps).filter((s) => s.id !== at.id).sort((a, b) => score(a) - score(b))[0];
  if (best && score(best) < Infinity) select(best.id);
}

window.addEventListener("keydown", (e) => {
  // anything you can write in owns its keys
  const typing = (e.target as HTMLElement).closest("input, textarea, select, [contenteditable]");
  if (e.defaultPrevented) return;
  if (e.key === "Escape") {
    if (connections()) hideConnections();
    else if (move()) setMove(null);
    else if (sheet()) setSheet(null);
    else if (asking()) setAsking(null);
    else if (palette()) setPalette(null);
    else if (typing) (typing as HTMLElement).blur();
    else if (run().on) stopRun();
    else if (menu()) setMenu(false);
    else if (open()) setOpen(false);
    else setSelected(null);
    return;
  }
  if (typing || palette() || sheet() || asking()) return;
  const id = selected();
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (mod && key === "z") { e.preventDefault(); if (e.shiftKey ? !redo() : !undo()) say(tr("nothing-to-undo")); }
  else if (mod && key === "y") { e.preventDefault(); redo(); }
  else if (mod && key === "d" && id) { e.preventDefault(); duplicate(id); }
  else if (mod) return;
  else if (key === "a" && !run().on) { e.preventDefault(); addAfter(id ?? "start"); }
  else if (e.key === "Enter" && id && !(e.target as HTMLElement).closest("button")) { e.preventDefault(); select(id, true); }
  else if ((e.key === "Delete" || e.key === "Backspace") && id && !run().on) { e.preventDefault(); drop(id); }
  else if (e.key.startsWith("Arrow")) { e.preventDefault(); nearest(e.key); }
  else if (key === "f") fit();
  else if (key === "t") { change(tidy); setTimeout(fit, 30); }
  else if (key === "r" && list().length > 1) play();
  else if (e.key === "?") setSheet("help");
});
