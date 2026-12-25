// The tree that grows: draws data/grow.ts, tweens from one moment to the next, and lets you move around it.
import { branch, foliage, outline, type Blade, type Point } from "../data/bark";
import { narrow, scene, steps, trunkAt, type Item, type Scene } from "../data/grow";

type Words = Record<string, { name: string; text: string; url?: string }>;
type At = { x: number; y: number; fromX: number; fromY: number; on: number };

const root = document.getElementById("grow")!;
const svg = root.querySelector("svg")!;
const words: Words = JSON.parse(root.querySelector("script")!.textContent!);
const moments: string[] = JSON.parse(root.dataset.moments!);
const button = (name: string) => root.querySelector<HTMLButtonElement>(`[data-${name}]`)!;
const play = button("play");
const whole = button("whole");
const range = root.querySelector<HTMLInputElement>("input")!;
const caption = root.querySelector("output")!;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const firstPlan = steps - 2;

const make = <K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string> = {}, parent: Element = svg): SVGElementTagNameMap[K] => {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  parent.append(el);
  return el;
};

const soil = make("path", { class: "soil" });
const rootWood = make("g");
const hope = make("path", { class: "wood hope" });
const limbs = make("g");
const trunk = make("path", { class: "wood" });
const grain = make("path", { class: "grain" });
const fork = make("path", { class: "wood" });
const things = make("g");

type Drawn = { g: SVGGElement; wood: SVGPathElement | null; now: At; item: Item };
const drawn = new Map<string, Drawn>();

const LEAF_SHAPE = "M0 0C4-7 13-7 18 0C13 7 4 7 0 0Z";
const leaves = (g: Element, blades: Blade[], shift: number) => {
  const tuft = make("g", { class: "tuft" }, g);
  // each tuft moves to its own time, so the crown never sways as one
  tuft.style.animationDelay = `${-Math.random() * 6}s`;
  for (const b of blades)
    make("path", { class: "blade", d: LEAF_SHAPE, transform: `translate(${b.x + shift} ${b.y}) rotate(${b.turn}) scale(${b.size})` }, tuft);
};

/** The mark and the foliage of a thing, on the side it now hangs from, then its words. */
const dress = (item: Item, d: Drawn) => {
  const { name, text, url } = words[item.id]!;
  d.g.replaceChildren();
  const holder = url ? make("a", { href: url }, d.g) : d.g;
  make("title", {}, holder).textContent = `${name} · ${text}`;
  const s = item.side;
  const small = narrow(svg.clientWidth);
  const pill = item.kind === "version" || item.kind === "stable" || item.kind === "now";
  if (item.kind === "release") {
    // two tufts, one deeper than the other, make a full bough
    leaves(holder, foliage(`${item.id}-back`, small ? 8 : 22, small ? 16 : 46, small ? 15 : 22), -s * (small ? 16 : 44));
    leaves(holder, foliage(item.id, small ? 6 : 16, small ? 12 : 30, small ? 12 : 17), -s * (small ? 12 : 30));
    make("circle", { class: "dot", r: "6" }, holder);
  } else if (item.kind === "pre" || item.kind === "studio") {
    leaves(holder, foliage(item.id, item.kind === "pre" ? 5 : 8, 13, 10), -s * 20);
    make("circle", { class: "dot", r: "4" }, holder);
  } else if (item.kind === "leaf") {
    leaves(holder, foliage(item.id, 3, 12, 9), -s * 6);
    const big = make("g", { transform: `scale(${s * 1.35},1.35)` }, holder);
    make("path", { class: "blade big", d: LEAF_SHAPE }, big);
    make("path", { class: "vein", d: "M1 0H15" }, big);
  } else if (item.kind === "root") make("circle", { class: "tip", r: "3" }, holder);

  const rect = pill ? make("rect", { class: "pill", y: "-13", height: "26", rx: "13" }, holder) : null;
  const gap = item.kind === "leaf" ? 31 : item.kind === "root" ? 10 : 13;
  const t = make("text", { x: pill ? "0" : String(s * gap), y: "4.5", "text-anchor": pill ? "middle" : s === 1 ? "start" : "end" }, holder);
  if (item.kind === "studio") t.textContent = small ? name.replace("studio ", "") : `${name} · ${text}`;
  else if (item.kind === "now") t.textContent = text;
  else if (pill) t.textContent = name;
  else if (item.kind === "leaf" || item.kind === "root") t.textContent = text;
  else {
    make("tspan", { class: "v" }, t).textContent = name;
    make("tspan", { class: "s", dx: "8" }, t).textContent = text;
  }
  if (rect) {
    const w = Math.max(100, t.getComputedTextLength() + 26);
    rect.setAttribute("x", String(-w / 2));
    rect.setAttribute("width", String(w));
  }
};

const create = (item: Item): Drawn => {
  const branched = item.kind === "release" || item.kind === "pre" || item.kind === "leaf" || item.kind === "root";
  const wood = branched ? make("path", { class: `wood ${item.kind} ${item.state ?? ""}` }, item.kind === "root" ? rootWood : limbs) : null;
  const g = make("g", { class: `thing ${item.kind} ${item.state ?? ""}` }, things);
  return { g, wood, item, now: { x: item.fromX, y: item.fromY, fromX: item.fromX, fromY: item.fromY, on: 0 } };
};

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** The camera: the point in the middle of the window, and how close it is. */
const view = { cx: 0, cy: 0, z: 1 };
const shape = { trunk: -60, planned: -60, studioFrom: 0, studioTo: 0, studioOn: 0 };
let step = 0, overview = false, free = false, frame = 0, width = 0;

const curve = (kind: Item["kind"], a: At, side: number): [Point, Point, Point, Point] => {
  const from = { x: a.fromX, y: a.fromY }, to = { x: a.x, y: a.y };
  if (kind === "root") return [from, { x: a.fromX + side * 4, y: a.y * 0.7 }, { x: mix(a.fromX, a.x, 0.35), y: a.y }, to];
  return [from, { x: a.fromX + side * 8, y: mix(a.fromY, a.y, 0.75) }, { x: mix(a.fromX, a.x, 0.45), y: a.y + 6 }, to];
};
const thickness: Partial<Record<Item["kind"], [number, number]>> = { release: [5, 1.2], pre: [2.5, 0.8], leaf: [2.6, 0.6], root: [8, 0.8] };

const spine = (from: number, to: number, pieces = 40): Point[] =>
  Array.from({ length: pieces + 1 }, (_, i) => {
    const y = mix(from, to, i / pieces);
    return { x: trunkAt(width, y), y };
  });

const frameIt = () => {
  const w = svg.clientWidth / view.z, h = svg.clientHeight / view.z;
  svg.setAttribute("viewBox", `${view.cx - w / 2} ${view.cy - h / 2} ${w} ${h}`);
};

const draw = () => {
  frameIt();
  const x = trunkAt(width, 0);
  // the older the tree, the thicker its foot
  const foot = Math.min(narrow(width) ? 13 : 24, 5 - shape.trunk / 34);
  trunk.setAttribute("d", outline(spine(6, shape.trunk), (k) => 2.5 + (foot - 2.5) * (1 - k) ** 1.4 + 12 * Math.max(0, 1 - k / 0.1) ** 2));
  grain.setAttribute("d", [-0.45, 0.1, 0.5].map((at) => `M${spine(0, shape.trunk * (0.5 + Math.abs(at) / 2), 14).map((p, i) => `${p.x + at * foot * (1 - i / 15)} ${p.y}`).join("L")}`).join(""));
  hope.setAttribute("d", shape.planned < shape.trunk ? outline(spine(shape.trunk, shape.planned), (k) => 3.5 - 2.5 * k) : "");
  soil.setAttribute("d", `M${x - 600} 8Q${x - 140} 2 ${x} -6Q${x + 140} 2 ${x + 600} 8`);
  const s = shape.studioFrom, studioX = target.studio?.x ?? 0, sx = trunkAt(width, s + 20);
  const limb = branch([{ x: sx, y: s + 20 }, { x: sx, y: s - 28 }, { x: studioX, y: s }, { x: studioX, y: s - 36 }], 7, 3);
  const rise = Math.min(shape.studioTo, s - 36);
  fork.setAttribute("d", `${limb}M${studioX - 3} ${s - 36}L${studioX - 1} ${rise}L${studioX + 1} ${rise}L${studioX + 3} ${s - 36}Z`);
  fork.style.opacity = String(shape.studioOn);
  for (const { g, wood, now, item } of drawn.values()) {
    const shown = now.on > 0.01;
    g.setAttribute("transform", `translate(${now.x} ${now.y}) scale(${0.3 + 0.7 * now.on})`);
    g.style.opacity = String(now.on);
    g.style.display = shown ? "" : "none";
    if (!wood) continue;
    const [from, to] = thickness[item.kind]!;
    wood.setAttribute("d", shown ? branch(curve(item.kind, now, item.side), from, to, now.on) : "");
  }
};

/** Where the camera wants to be: close on a sapling, further back as it grows. */
const camera = (target: Scene) => {
  const w = svg.clientWidth, h = svg.clientHeight;
  const bottom = 175, top = target.top - 50;
  const middle = trunkAt(width, 0) + (narrow(width) ? w / 2 - 74 : 0);
  if (overview) {
    const z = Math.min(1, h / (bottom - top));
    return { cx: narrow(width) ? w / (2 * z) - 10 : middle, cy: (top + bottom) / 2, z };
  }
  const z = Math.max(1, Math.min(narrow(width) ? 1 : 1.5, h / (bottom - top)));
  const tip = step >= firstPlan ? target.items.find((i) => i.id === "now")!.y : Math.min(target.trunk, target.studio?.to ?? 0);
  // the ground stays at the foot of the window until the tree outgrows it
  const cy = Math.min(bottom - h / (2 * z), tip + (h / z) * (step >= firstPlan ? -0.1 : 0.22));
  return { cx: middle, cy, z };
};

let target: Scene;
const go = (to: number, duration = 700) => {
  step = to;
  width = svg.clientWidth;
  target = scene(width, step);
  const present = new Map(target.items.map((i) => [i.id, i]));
  for (const item of target.items) {
    let d = drawn.get(item.id);
    const redress = !d || d.item.side !== item.side || !d.g.childElementCount;
    if (!d) drawn.set(item.id, (d = create(item)));
    d.item = item;
    if (redress) dress(item, d);
  }
  const eye = camera(target);
  const start = performance.now();
  const camBefore = { ...view }, before = { ...shape };
  const studio = target.studio;
  if (studio && !shape.studioOn) Object.assign(before, { studioFrom: studio.from, studioTo: studio.from });
  const from = new Map([...drawn].map(([id, d]) => [id, { ...d.now }]));
  cancelAnimationFrame(frame);
  const tick = (time: number) => {
    const t = still || !duration ? 1 : Math.min(1, (time - start) / duration);
    const k = 1 - (1 - t) ** 3;
    // once someone takes hold of the tree, the camera stays where they put it
    if (!free) Object.assign(view, { cx: mix(camBefore.cx || eye.cx, eye.cx, k), cy: mix(camBefore.cy || eye.cy, eye.cy, k), z: mix(camBefore.z, eye.z, k) });
    shape.trunk = mix(before.trunk, Math.min(target.trunk, -60), k);
    shape.planned = mix(before.planned, target.planned < target.trunk ? target.planned : shape.trunk, k);
    shape.studioFrom = studio?.from ?? before.studioFrom;
    shape.studioTo = mix(before.studioTo, studio?.to ?? before.studioTo, k);
    shape.studioOn = mix(before.studioOn, studio ? 1 : 0, k);
    for (const [id, d] of drawn) {
      const a = from.get(id)!, b = present.get(id);
      for (const key of ["x", "y", "fromX", "fromY"] as const) d.now[key] = b ? mix(a[key], b[key], k) : a[key];
      d.now.on = mix(a.on, b ? 1 : 0, k);
    }
    draw();
    if (t < 1) frame = requestAnimationFrame(tick);
  };
  tick(start);
  range.value = String(step);
  caption.textContent = moments[step]!;
};

let timer = 0;
const playing = (on: boolean) => {
  clearTimeout(timer);
  timer = 0;
  play.setAttribute("aria-pressed", String(on));
  play.textContent = on ? play.dataset.pause! : play.dataset.play!;
};
const look = (all: boolean) => {
  overview = all;
  free = false;
  whole.setAttribute("aria-pressed", String(all));
};
const advance = () => {
  if (step === steps - 1) {
    playing(false);
    // the reward for watching: step back and see all of it
    look(true);
    go(step, 1400);
    return;
  }
  go(step + 1);
  // the plan deserves a longer look than a release
  timer = window.setTimeout(advance, step >= firstPlan ? 2800 : 700);
};
const start = () => {
  look(false);
  playing(true);
  if (step === steps - 1) go(0);
  timer = window.setTimeout(advance, 700);
};

/** Zooms keeping what is under (px, py) where it is. */
const zoom = (factor: number, px = svg.clientWidth / 2, py = svg.clientHeight / 2) => {
  const z = Math.min(3, Math.max(0.3, view.z * factor));
  const dx = px - svg.clientWidth / 2, dy = py - svg.clientHeight / 2;
  view.cx += dx / view.z - dx / z;
  view.cy += dy / view.z - dy / z;
  view.z = z;
  free = true;
  frameIt();
};
const move = (dx: number, dy: number) => {
  view.cx -= dx / view.z;
  view.cy -= dy / view.z;
  free = true;
  frameIt();
};

let held: { x: number; y: number; moved: boolean } | null = null;
let dragged = false;
svg.addEventListener("pointerdown", (e) => { if (e.button === 0) held = { x: e.clientX, y: e.clientY, moved: false }; });
svg.addEventListener("pointermove", (e) => {
  if (!held) return;
  const dx = e.clientX - held.x, dy = e.clientY - held.y;
  // a few pixels of play, so that a click on a version is still a click
  if (!held.moved && Math.hypot(dx, dy) < 5) return;
  if (!held.moved) {
    svg.setPointerCapture(e.pointerId);
    svg.classList.add("holding");
    held.moved = true;
  }
  move(dx, dy);
  Object.assign(held, { x: e.clientX, y: e.clientY });
});
for (const end of ["pointerup", "pointercancel"] as const)
  svg.addEventListener(end, () => {
    dragged = !!held?.moved;
    held = null;
    svg.classList.remove("holding");
  });
svg.addEventListener("click", (e) => { if (dragged) e.preventDefault(); dragged = false; }, true);
svg.addEventListener("dragstart", (e) => e.preventDefault());
// the wheel alone scrolls the page; with Ctrl or ⌘, or pinching a trackpad, it zooms
svg.addEventListener("wheel", (e) => {
  if (!e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  const box = svg.getBoundingClientRect();
  zoom(Math.exp(-e.deltaY * 0.004), e.clientX - box.left, e.clientY - box.top);
}, { passive: false });
svg.addEventListener("keydown", (e) => {
  const arrows: Record<string, [number, number]> = { ArrowUp: [0, 60], ArrowDown: [0, -60], ArrowLeft: [60, 0], ArrowRight: [-60, 0] };
  if (arrows[e.key]) move(...arrows[e.key]!);
  else if (e.key === "+" || e.key === "=") zoom(1.25);
  else if (e.key === "-") zoom(0.8);
  else return;
  e.preventDefault();
});

play.addEventListener("click", () => (timer ? playing(false) : start()));
whole.addEventListener("click", () => { look(!overview); go(step); });
button("in").addEventListener("click", () => zoom(1.25));
button("out").addEventListener("click", () => zoom(0.8));
range.addEventListener("input", () => { playing(false); look(false); go(Number(range.value), 350); });
new ResizeObserver(() => { if (svg.clientWidth !== width) go(step, 0); }).observe(svg);

if (still) {
  look(true);
  go(steps - 1, 0);
} else {
  go(0, 0);
  const seen = new IntersectionObserver(([entry]) => { if (entry!.isIntersecting) { seen.disconnect(); start(); } }, { threshold: 0.6 });
  seen.observe(svg);
}
