import { createSignal } from "solid-js";
import { carrySpots, type Cell } from "../domain/carry";
import type { Direction } from "../domain/direction";
import { draftsFor, emptyLayout, parseLayout, pathsOf, serializeLayout, spotsFor, withDrafts, withSpots, type Draft, type LayoutFile, type Spot, type Spots } from "../domain/layout-file";
import type { NewStep } from "../domain/rewrite/insert";
import type { Plan } from "../domain/plan";
import type { SamHost } from "../host";

/** Moving the cards: whether the person is arranging, and where the cards they moved are, kept next to the flow. */
export function createArrangeSession(host: SamHost, cell: Cell = (col, row, direction) => (direction === "right" ? { x: col, y: row } : { x: row, y: col })) {
  const [editing, setEditing] = createSignal(false);
  const [layout, setLayout] = createSignal<LayoutFile>(emptyLayout());
  // Writes to a signal show up after the current batch, so a change made right after another one (two drafts dropped
  // one after the other, or a file change followed by removing the draft) must start from the newest layout, not the
  // one the signal still shows. `latest` is that newest layout; `layout()` stays for what is drawn.
  let latest = emptyLayout();
  let path: string | null = null;
  /** Counts the times the cards were put back, so a drawn canvas knows to do it too. */
  const [resets, setResets] = createSignal(0);

  /** Where the next new card should go (set just before a step is added), for one direction. */
  let expected: { direction: Direction; spot: Spot } | null = null;

  /** Saving is a courtesy: if the folder cannot be written, the cards still move for this session. */
  const save = (next: LayoutFile) => {
    latest = next;
    setLayout(next);
    if (path) void host.writeLayout(path, serializeLayout(next)).catch(() => {});
  };

  return {
    editing,
    resets,
    /** The file whose positions are loaded. */
    file: (): string | null => path,
    toggleEditing: () => setEditing(!editing()),
    /** Reads the saved positions of a file; call before showing its flow. */
    async load(file: string): Promise<void> {
      path = file;
      latest = parseLayout(await host.readLayout(file).catch(() => null));
      setLayout(latest);
    },
    forget(): void {
      path = null;
      latest = emptyLayout();
      setLayout(latest);
      setEditing(false);
    },
    /** The positions chosen for this drawing of the flow, by card id (cards never moved are absent). */
    spotsById(plan: Plan, direction: Direction): Record<string, Spot> {
      const spots = spotsFor(layout(), plan.flow, direction);
      const out: Record<string, Spot> = {};
      for (const [id, key] of pathsOf(plan)) if (spots[key]) out[id] = spots[key]!;
      return out;
    },
    /** Remembers where the cards are now (every card of the drawing, by id). */
    place(plan: Plan, direction: Direction, byId: Record<string, Spot>): void {
      const spots: Spots = {};
      for (const [id, key] of pathsOf(plan)) if (byId[id]) spots[key] = { x: Math.round(byId[id]!.x), y: Math.round(byId[id]!.y) };
      save(withSpots(latest, plan.flow, direction, spots));
    },
    /** The steps put on the canvas of this flow that are not tied to it yet. */
    drafts: (flow: string): Draft[] => draftsFor(layout(), flow),
    /** Puts a new step on the canvas, loose, where the person dropped it. Returns its id. */
    addDraft(flow: string, step: NewStep, spot: Spot): string {
      const id = `d${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
      save(withDrafts(latest, flow, [...draftsFor(latest, flow), { id, step, x: Math.round(spot.x), y: Math.round(spot.y) }]));
      return id;
    },
    moveDraft(flow: string, id: string, spot: Spot): void {
      save(withDrafts(latest, flow, draftsFor(latest, flow).map((d) => (d.id === id ? { ...d, x: Math.round(spot.x), y: Math.round(spot.y) } : d))));
    },
    removeDraft(flow: string, id: string): void {
      save(withDrafts(latest, flow, draftsFor(latest, flow).filter((d) => d.id !== id)));
    },
    /** The next card to appear should go here (the spot the person pointed at). */
    expect(direction: Direction, spot: Spot | null): void {
      expected = spot ? { direction, spot } : null;
    },
    /**
     * The flow changed shape (a step added, removed, wrapped, undone): every card keeps where it is, so nothing jumps
     * to the automatic layout, and a new card goes where it was asked or next to the card before it.
     */
    carry(oldPlan: Plan, newPlan: Plan): void {
      let next = latest;
      let changed = false;
      for (const direction of ["down", "right"] as const) {
        const spots = carrySpots({ oldPlan, newPlan, spots: spotsFor(next, newPlan.flow, direction), direction, cell, expected: expected?.direction === direction ? expected.spot : null });
        if (spots) { next = withSpots(next, newPlan.flow, direction, spots); changed = true; }
      }
      expected = null;
      if (changed) save(next);
    },
    /** Puts the cards back where the automatic layout wants them. */
    reset(plan: Plan, direction: Direction): void {
      save(withSpots(latest, plan.flow, direction, {}));
      setResets(resets() + 1);
    },
    /** Whether this drawing has cards the person moved. */
    moved: (plan: Plan, direction: Direction): boolean => Object.keys(spotsFor(layout(), plan.flow, direction)).length > 0,
  };
}

export type ArrangeSession = ReturnType<typeof createArrangeSession>;
