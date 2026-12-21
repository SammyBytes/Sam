// Keeps what is on the canvas in step with a new drawing without rebuilding it: entries are updated in place, so the
// camera, the selection and every card that did not change stay as they are.

type Spot = { x: number; y: number };
type Placed = { id: string; type?: string; position: Spot; data: Record<string, unknown>; selected?: boolean };

const sameSpot = (a: Spot, b: Spot) => Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1;
const content = (data: Record<string, unknown>) => JSON.stringify({ ...data, fresh: undefined });

/**
 * Makes `list` hold `wanted` (ids matched; entries `mine` says are not ours are left alone). A card standing where no
 * card stood before is marked `fresh`, so only what is really new animates in (card ids move when lines are added).
 */
export function syncNodes<T extends Placed>(list: T[], wanted: T[], mine: (id: string) => boolean, isCard: (node: T) => boolean): void {
  const before = list.filter((n) => mine(n.id) && isCard(n)).map((n) => ({ ...n.position }));
  const byId = new Map(wanted.map((n) => [n.id, n]));
  for (let i = list.length - 1; i >= 0; i--) if (mine(list[i]!.id) && !byId.has(list[i]!.id)) list.splice(i, 1);
  const present = new Map(list.map((n) => [n.id, n]));
  for (const next of wanted) {
    const data = isCard(next) ? { ...next.data, fresh: !before.some((spot) => sameSpot(spot, next.position)) } : next.data;
    const old = present.get(next.id);
    if (!old) {
      list.push({ ...next, data });
      continue;
    }
    if (content(old.data) !== content(next.data)) {
      // Another step now goes by this id: a selection made on the old one must not carry over to it.
      if (old.data.title !== next.data.title || old.data.kind !== next.data.kind) old.selected = false;
      old.data = data;
    }
    if (!sameSpot(old.position, next.position)) old.position = next.position;
  }
}

/** Makes `list` hold `wanted`, keeping the entries that are the same as before. */
export function syncEdges<T extends { id: string }>(list: T[], wanted: T[]): void {
  const byId = new Map(wanted.map((e) => [e.id, e]));
  for (let i = list.length - 1; i >= 0; i--) {
    const next = byId.get(list[i]!.id);
    if (!next) list.splice(i, 1);
    else if (JSON.stringify(list[i]) !== JSON.stringify(next)) list[i] = next;
  }
  const present = new Set(list.map((e) => e.id));
  for (const next of wanted) if (!present.has(next.id)) list.push(next);
}
