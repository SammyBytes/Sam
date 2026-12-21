import { createSignal, onCleanup } from "solid-js";
import { type CardAction, isStepCard } from "../../graph/add-context";
import { copyStep, pasteStep, type Clip } from "../../domain/rewrite/duplicate";
import type { FlowSession } from "../../state/flow";

export type CardMenuAt = { id: string; x: number; y: number };

/** What the editor lends the card actions. */
type Around = {
  session: FlowSession;
  flow: () => string | null;
  /** The one card the person has picked, if any. */
  current: () => string | null;
  /** The kind of step behind a card. */
  kindOf: (id: string) => string | undefined;
  open: (id: string) => void;
  remove: (ids: string[]) => void;
  wrap: (id: string, x: number, y: number) => void;
  tidy: () => void;
  say: (message: string | null) => void;
};

/** Actions on a step's card (toolbar, menu and keyboard): open, rename, duplicate, copy, paste, put inside, tidy, delete. */
export function createCardActions(around: Around) {
  const [menu, setMenu] = createSignal<CardMenuAt | null>(null);
  const [clip, setClip] = createSignal<Clip | null>(null);
  const editing = () => around.session.editing;

  async function paste(after: string, from: Clip): Promise<void> {
    const name = around.flow();
    if (!name) return;
    around.say(await editing().edit((text, ast) => pasteStep(text, ast as never, name, after, from)));
  }

  /** The step's lines as they are now, or null (saying why). */
  async function copyOf(id: string): Promise<Clip | null> {
    const name = around.flow();
    await editing().ensureAst();
    const ast = editing().ast();
    if (!name || !ast) return null;
    try {
      return copyStep(around.session.source(), ast as never, name, id);
    } catch (error) {
      around.say(error instanceof Error ? error.message : String(error));
      return null;
    }
  }

  async function act(id: string, action: CardAction, at = { x: 0, y: 0 }): Promise<void> {
    setMenu(null);
    if (!around.session.arrange.editing() || !isStepCard(id)) return;
    around.say(null);
    if (action === "open") around.open(id);
    else if (action === "rename") {
      if (around.kindOf(id) !== "agent") return;
      around.open(id);
      // The panel is drawn after this: its name box takes the focus then.
      setTimeout(() => document.querySelector<HTMLInputElement>('input[id^="agent-name-"]')?.select(), 80);
    } else if (action === "delete") around.remove([id]);
    else if (action === "wrap") around.wrap(id, at.x, at.y);
    else if (action === "tidy") around.tidy();
    else if (action === "paste") {
      const from = clip();
      if (from) await paste(id, from);
    } else {
      const copied = await copyOf(id);
      if (!copied) return;
      if (action === "copy") setClip(copied);
      else await paste(id, copied);
    }
  }

  const KEYS: Record<string, CardAction> = { Enter: "open", " ": "rename", "mod+d": "duplicate", "mod+c": "copy", "mod+v": "paste" };
  const onKey = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null;
    // Keys typed in a box, on a button or in a menu or question belong to that control.
    if (event.defaultPrevented || event.altKey || event.shiftKey || target?.closest("input, textarea, select, button, [contenteditable], [role=menu], [role=alertdialog], [role=dialog]")) return;
    const key = event.ctrlKey || event.metaKey ? `mod+${event.key.toLowerCase()}` : event.key;
    const action = KEYS[key];
    const id = around.current();
    if (!action || !id || !around.session.arrange.editing()) return;
    // Text marked with the mouse is what Ctrl+C is for.
    if (action === "copy" && window.getSelection()?.toString()) return;
    event.preventDefault();
    void act(id, action);
  };
  // There is no window in tests of the actions alone.
  if (typeof window !== "undefined") {
    window.addEventListener("keydown", onKey);
    onCleanup(() => window.removeEventListener("keydown", onKey));
  }

  return { menu, open: (id: string, x: number, y: number) => setMenu({ id, x, y }), close: () => setMenu(null), act, canPaste: () => clip() !== null };
}
