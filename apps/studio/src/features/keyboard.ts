import { addAfter, select } from "../actions/navigate";
import { copy, drop, duplicate, paste } from "../actions/steps";
import { tidy } from "../core/geometry";
import { play } from "./topbar/TopBar";
import { fit } from "../state/camera";
import { run } from "../state/rehearsal";
import { save } from "../state/save";
import { runReport } from "../state/reports";
import { change, list, now, redo, selected, setSelected, undo } from "../state/store";
import { say, setSheet } from "../state/ui";
import { closeTop, modalOpen } from "../ui/layers";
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
  // the window's own "save page" keeps a screen without its style: what is saved is the run
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
    e.preventDefault();
    if (run().entries.length) void save(runReport(run()), "html");
    return;
  }
  if (e.key === "Escape") {
    // the guide closes itself
    if (document.body.classList.contains("driver-active")) return;
    if (closeTop()) return;
    if (typing) (typing as HTMLElement).blur();
    else setSelected(null);
    return;
  }
  if (typing || modalOpen()) return;
  const id = selected();
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (mod && key === "z") { e.preventDefault(); if (e.shiftKey ? !redo() : !undo()) say(tr("nothing-to-undo")); }
  else if (mod && key === "y") { e.preventDefault(); redo(); }
  else if (mod && key === "d" && id) { e.preventDefault(); duplicate(id); }
  else if (mod && key === "c" && id && !window.getSelection()?.toString()) { e.preventDefault(); copy(id); }
  else if (mod && key === "v" && !run().on) { e.preventDefault(); paste(); }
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

// the menu around the editor passes on an Escape that had nothing of its own to close
(window as unknown as { studioEscape?: () => void }).studioEscape = () => { if (!closeTop()) setSelected(null); };
