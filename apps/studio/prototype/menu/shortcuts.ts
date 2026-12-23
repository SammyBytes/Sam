// The menu's keyboard. Also given to the editor's frame, which would otherwise keep the keys to itself.
import { focusSearch } from "./search";
import { LAYOUTS, closeDialog, collapsed, creating, searching, setCollapsed, setCreating, setLayout, setRowMenu, setSearching, variant } from "./state";

export function shortcut(e: KeyboardEvent): void {
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  // by the physical key: with Shift the digit row writes symbols that differ between keyboards
  const layout = mod && e.shiftKey ? LAYOUTS[Number(e.code.replace("Digit", "")) - 1] : undefined;
  if (layout) { e.preventDefault(); setLayout(layout); }
  else if (mod && key === "b") { e.preventDefault(); setCollapsed(!collapsed()); }
  else if (mod && key === "n") { e.preventDefault(); setCreating(true); }
  else if (mod && key === "k") {
    e.preventDefault();
    if (variant() === "switcher") setSearching(!searching());
    else { setCollapsed(false); focusSearch(); }
  } else if (e.key === "Escape") { if (creating()) closeDialog(); setSearching(false); setRowMenu(null); }
}
