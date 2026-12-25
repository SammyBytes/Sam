// The tree that grows: draws data/grow.ts and tweens from one moment to the next.
import { scene, steps, type Item, type Kind, type Scene } from "../data/grow";

type Words = Record<string, { name: string; text: string; url?: string }>;
type At = { x: number; y: number; fromX: number; fromY: number; on: number };

const root = document.getElementById("grow")!;
const svg = root.querySelector("svg")!;
const words: Words = JSON.parse(root.querySelector("script")!.textContent!);
const moments: string[] = JSON.parse(root.dataset.moments!);
const play = root.querySelector<HTMLButtonElement>("[data-play]")!;
const whole = root.querySelector<HTMLButtonElement>("[data-whole]")!;
const range = root.querySelector<HTMLInputElement>("input")!;
const caption = root.querySelector("output")!;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

const make = <K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string> = {}, parent: Element = svg): SVGElementTagNameMap[K] => {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  parent.append(el);
  return el;
};

const wood = make("path", { class: "wood" });
const hope = make("path", { class: "wood hope" });
const fork = make("path", { class: "wood fork" });
const twigs = make("g");
const things = make("g");

type Drawn = { g: SVGGElement; twig: SVGPathElement; now: At; side: 1 | -1 };
const drawn = new Map<string, Drawn>();

const create = (item: Item): Drawn => {
  const { name, text, url } = words[item.id]!;
  const twig = make("path", { class: `twig ${item.kind}`, pathLength: "1" }, twigs);
  const g = make("g", { class: `thing ${item.kind} ${item.state ?? ""}` }, things);
  const inner = url ? make("a", { href: url }, g) : g;
  make("title", {}, inner).textContent = `${name} · ${text}`;
  shape(item.kind, inner);
  return { g, twig, side: item.side, now: { x: item.fromX, y: item.fromY, fromX: item.fromX, fromY: item.fromY, on: 0 } };
};

const shape = (kind: Kind, g: Element) => {
  if (kind === "leaf") make("path", { class: "blade", d: "M0 0C5-9 17-9 22 0C17 9 5 9 0 0Z" }, g);
  else if (kind === "version" || kind === "stable") make("rect", { class: "pill", x: "-50", y: "-13", width: "100", height: "26", rx: "13" }, g);
  else make("circle", { class: "dot", r: kind === "release" ? "7" : "4.5" }, g);
};

/** The words beside a mark; rewritten when a leaf changes side. */
const label = (item: Item, d: Drawn) => {
  const { name, text } = words[item.id]!;
  const holder = d.g.querySelector("a") ?? d.g;
  holder.querySelector("text")?.remove();
  const blade = holder.querySelector(".blade");
  if (blade) blade.setAttribute("transform", `scale(${item.side},1)`);
  const centred = item.kind === "version" || item.kind === "stable";
  const small = svg.clientWidth < 720;
  const t = make("text", { x: centred ? "0" : String(item.side * (item.kind === "leaf" ? 28 : 13)), y: "4.5", "text-anchor": centred ? "middle" : item.side === 1 ? "start" : "end" }, holder);
  if (item.kind === "studio") t.textContent = small ? name.replace("studio ", "") : `${name} · ${text}`;
  else if (centred) t.textContent = name;
  else if (item.kind === "leaf") t.textContent = text;
  else {
    make("tspan", { class: "v" }, t).textContent = name;
    make("tspan", { class: "s", dx: "8" }, t).textContent = text;
  }
  d.side = item.side;
};

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const view = { y: -400, h: 460, trunk: 0, planned: 0, studioFrom: 0, studioTo: 0, studioOn: 0 };
let step = 0, overview = false, frame = 0, width = 0;

const draw = () => {
  const x = width < 720 ? 74 : Math.round(width / 2);
  const studioX = width < 720 ? 30 : x - 250;
  svg.setAttribute("viewBox", `0 ${view.y} ${width} ${view.h}`);
  wood.setAttribute("d", `M${x} 0V${view.trunk}`);
  hope.setAttribute("d", `M${x} ${view.trunk}V${view.planned}`);
  const s = view.studioFrom;
  fork.setAttribute("d", `M${x} ${s}C${x} ${s - 28} ${studioX} ${s - 4} ${studioX} ${s - 36}V${Math.min(view.studioTo, s - 36)}`);
  fork.style.opacity = String(view.studioOn);
  for (const { g, twig, now } of drawn.values()) {
    g.setAttribute("transform", `translate(${now.x} ${now.y}) scale(${0.4 + 0.6 * now.on})`);
    g.style.opacity = String(now.on);
    g.style.display = now.on < 0.01 ? "none" : "";
    twig.setAttribute("d", `M${now.fromX} ${now.fromY}C${now.fromX} ${now.y} ${mix(now.fromX, now.x, 0.5)} ${now.y} ${now.x} ${now.y}`);
    twig.style.strokeDashoffset = String(1 - now.on);
    twig.style.display = g.style.display;
  }
};

/** Where the camera looks: the whole tree, or close to whatever grew last. */
const camera = (target: Scene) => {
  const height = svg.clientHeight;
  const all = -target.top + 80;
  if (overview) {
    const h = Math.max(all, height);
    return { y: 30 - h, h };
  }
  const tip = step >= firstPlan ? target.items.find((i) => i.id === "b-0.15.0")?.y ?? target.top : Math.min(target.trunk, target.studio?.to ?? 0);
  return { y: Math.min(30 - height, tip - height * (step >= firstPlan ? 0.55 : 0.25)), h: height };
};
const firstPlan = steps - 2;

const go = (to: number, duration = 600) => {
  step = to;
  width = svg.clientWidth;
  const target = scene(width, step);
  const present = new Map(target.items.map((i) => [i.id, i]));
  for (const item of target.items) {
    let d = drawn.get(item.id);
    if (!d) drawn.set(item.id, (d = create(item)));
    if (!d.g.querySelector("text") || d.side !== item.side) label(item, d);
  }
  const eye = camera(target);
  const start = performance.now();
  const before = { ...view };
  const studio = target.studio;
  if (studio && !view.studioOn) Object.assign(before, { studioFrom: studio.from, studioTo: studio.from });
  const from = new Map([...drawn].map(([id, d]) => [id, { ...d.now }]));
  cancelAnimationFrame(frame);
  const tick = (time: number) => {
    const t = still || !duration ? 1 : Math.min(1, (time - start) / duration);
    const k = 1 - (1 - t) ** 3;
    view.y = mix(before.y, eye.y, k);
    view.h = mix(before.h, eye.h, k);
    view.trunk = mix(before.trunk, target.trunk, k);
    view.planned = mix(before.planned, target.planned, k);
    view.studioFrom = studio?.from ?? before.studioFrom;
    view.studioTo = mix(before.studioTo, studio?.to ?? before.studioTo, k);
    view.studioOn = mix(before.studioOn, studio ? 1 : 0, k);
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
const zoom = (on: boolean) => {
  overview = on;
  whole.setAttribute("aria-pressed", String(on));
};
const advance = () => {
  if (step === steps - 1) {
    playing(false);
    // the reward for watching: step back and see all of it
    zoom(true);
    go(step, 1200);
    return;
  }
  go(step + 1);
  // the plan deserves a longer look than a release
  timer = window.setTimeout(advance, step >= firstPlan ? 2600 : 650);
};
const start = () => {
  zoom(false);
  playing(true);
  if (step === steps - 1) go(0);
  timer = window.setTimeout(advance, 650);
};

play.addEventListener("click", () => (timer ? playing(false) : start()));
whole.addEventListener("click", () => { zoom(!overview); go(step); });
range.addEventListener("input", () => { playing(false); zoom(false); go(Number(range.value), 350); });
new ResizeObserver(() => { if (svg.clientWidth !== width) go(step, 0); }).observe(svg);

if (still) {
  zoom(true);
  go(steps - 1, 0);
} else {
  go(0, 0);
  const seen = new IntersectionObserver(([entry]) => { if (entry!.isIntersecting) { seen.disconnect(); start(); } }, { threshold: 0.6 });
  seen.observe(svg);
}
