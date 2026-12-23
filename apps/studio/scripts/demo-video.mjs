// Records the Sam Studio demo video (4:5, for WhatsApp and LinkedIn), captions in Spanish.
// The app is the real one in the browser demo host, so the run on screen is simulated.
//
//   bun run dev                                   # in another terminal
//   sam plan examples/studio_live.sb --json --full > plan.json
//   PLAYWRIGHT_CORE=/path/to/playwright-core/index.mjs bun scripts/demo-video.mjs plan.json out.mp4
//
// Needs ffmpeg and Chromium (CHROMIUM, default /usr/bin/chromium); playwright-core is not a repo dependency.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";

const { chromium } = await import(process.env.PLAYWRIGHT_CORE ?? "playwright-core");
const [planFile, outFile] = process.argv.slice(2);
if (!planFile || !outFile) throw new Error("usage: demo-video.mjs <plan.json> <out.mp4>");
const executablePath = process.env.CHROMIUM ?? "/usr/bin/chromium";
const SIZE = 1200; // the app window, in CSS pixels; captured at twice that
const FPS = 30;

// ---- 1. Record: screen frames, plus where the camera, cursor and captions are at each moment. ----

const browser = await chromium.launch({ executablePath, args: ["--force-device-scale-factor=2"] });
const context = await browser.newContext({ viewport: null, colorScheme: "dark" });
await context.addInitScript((plan) => localStorage.setItem("sam-demo-plan", plan), readFileSync(planFile, "utf8"));
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send("Emulation.setDeviceMetricsOverride", { width: SIZE, height: SIZE, deviceScaleFactor: 2, mobile: false });

const frames = [];
cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
  frames.push({ t: metadata.timestamp * 1000, data });
  cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
});

const cuts = []; // [start, end] of what goes into the video
const camera = [];
const cursor = [];
const captions = [];
const clicks = [];
const wait = (ms) => page.waitForTimeout(ms);
const now = () => Date.now();
const rec = () => cuts.push([now(), 0]);
const cut = () => { cuts.at(-1)[1] = now(); };
const look = (cx, cy, w, ms = 900) => camera.push({ t: now(), cx, cy, w, ms });
const say = (text) => captions.push({ t: now(), text });

let mouse = { x: 900, y: 900 };
async function move(x, y, ms = 650) {
  const from = mouse;
  const start = now();
  for (;;) {
    const p = Math.min(1, (now() - start) / ms);
    const e = p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
    mouse = { x: from.x + (x - from.x) * e, y: from.y + (y - from.y) * e };
    await page.mouse.move(mouse.x, mouse.y);
    cursor.push({ t: now(), ...mouse });
    if (p === 1) return;
    await wait(16);
  }
}
const center = async (locator) => {
  const box = await locator.boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
async function click(locator, ms) {
  const { x, y } = await center(locator);
  await move(x, y, ms);
  await wait(150);
  clicks.push({ t: now(), x, y });
  await page.mouse.click(x, y);
}
const button = (name) => page.getByRole("button", { name, exact: true });
/** The graph opens too close to fit; two steps out shows all of it. */
async function zoomOut() {
  for (let i = 0; i < 2; i++) {
    await page.locator('button[aria-label*="oom out" i], button[title*="oom out" i]').first().click();
    await wait(500);
  }
}

await page.goto(process.env.STUDIO_URL ?? "http://localhost:1420/");
await page.getByText("A live run").last().waitFor();
await wait(800);
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: SIZE * 2, maxHeight: SIZE * 2 });
await wait(400);

// Start screen: open an example.
look(600, 600, 1200, 0);
say("Tus automatizaciones de IA,\nahora se ven");
cursor.push({ t: now(), ...mouse });
rec();
await wait(1300);
look(712, 700, 760);
await click(page.getByText("A live run").last(), 900);
await wait(250);
cut();
await wait(900);
await zoomOut();

// The whole flow.
const GRAPH = { cx: 712, cy: 622, w: 860 };
look(GRAPH.cx, GRAPH.cy, GRAPH.w, 0);
say("Todo el flujo,\nde un vistazo");
rec();
await wait(2300);

// One card and what it does.
say("Toca un paso y mira\nquién lo hace");
const critic = await center(page.getByText("Critic", { exact: true }));
look(critic.x, critic.y, 460);
await click(page.getByText("Critic", { exact: true }), 900);
await wait(900);
look(930, 300, 560, 1000);
await wait(2500);
await click(page.locator('button[aria-label*="lose" i]').last(), 700);
await wait(300);

// Orientation.
look(600, 600, 1200);
say("Vertical u horizontal:\ncomo prefieras");
await wait(500);
await click(button("Read left to right"), 800);
look(712, 612, 990);
await wait(2200);
look(600, 600, 1200);
await click(button("Read top to bottom"), 500);
await wait(500);
cut();
await wait(1200);
await zoomOut();

// The run.
say("Escribe qué quieres\ny dale a Run");
look(940, 260, 600, 0);
rec();
await wait(300);
const input = page.getByPlaceholder("Input for the flow");
await click(input, 600);
await input.pressSequentially("Explica qué es Sam", { delay: 55 });
await wait(300);
await click(button("Run"), 600);
say("Cada paso se enciende\nmientras trabaja");
look(712, 600, 620, 1100);
await move(1050, 900, 900);
await page.getByText("Done", { exact: true }).waitFor({ timeout: 20000 });
await wait(500);
say("Tokens y costo,\nsiempre a la vista");
const done = await center(page.getByText("Done", { exact: true }));
look(done.x + 90, done.y + 150, 480);
await wait(2400);
look(600, 600, 1200);
await wait(1200);
cut();

await cdp.send("Page.stopScreencast");
await context.close();

// ---- 2. Compose: draw each output frame on a canvas and hand it to ffmpeg. ----

const studio = await browser.newContext({ viewport: { width: 1080, height: 1350 } });
const stage = await studio.newPage();
const font = readFileSync(new URL("../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2", import.meta.url)).toString("base64");
await stage.route("http://stage/**", (route) => {
  const match = route.request().url().match(/frame\/(\d+)/);
  return match
    ? route.fulfill({ contentType: "image/jpeg", body: Buffer.from(frames[+match[1]].data, "base64") })
    : route.fulfill({ contentType: "text/html", body: `<meta charset="utf-8"><style>@font-face{font-family:G;src:url(data:font/woff2;base64,${font});font-weight:100 900}</style><canvas width="1080" height="1350"></canvas>` });
});
await stage.goto("http://stage/");
await stage.evaluate(async () => {
  await document.fonts.load("600 64px G");
  const g = document.querySelector("canvas").getContext("2d");
  let loaded = { index: -1 };
  window.draw = async ({ index, view, text, alpha, pointer, ripple, end }) => {
    if (index !== loaded.index) {
      const image = new Image();
      image.src = `/frame/${index}`;
      await image.decode();
      loaded = { index, image };
    }
    g.fillStyle = "#08090d";
    g.fillRect(0, 0, 1080, 1350);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#f2f3f7";
    g.globalAlpha = alpha;
    g.font = "600 64px G";
    text.split("\n").forEach((line, i) => g.fillText(line, 540, 92 + i * 78));
    g.globalAlpha = 1;

    const box = { x: 30, y: 250, s: 1020 };
    const k = box.s / view.w;
    const left = view.cx - view.w / 2;
    const top = view.cy - view.w / 2;
    g.save();
    g.beginPath();
    g.roundRect(box.x, box.y, box.s, box.s, 28);
    g.clip();
    const px = loaded.image.width / 1200;
    g.drawImage(loaded.image, left * px, top * px, view.w * px, view.w * px, box.x, box.y, box.s, box.s);
    const at = (p) => [box.x + (p.x - left) * k, box.y + (p.y - top) * k];
    if (ripple) {
      const [x, y] = at(ripple);
      g.strokeStyle = `rgba(167,139,250,${1 - ripple.p})`;
      g.lineWidth = 6;
      g.beginPath();
      g.arc(x, y, 12 + 46 * ripple.p, 0, Math.PI * 2);
      g.stroke();
    }
    const [x, y] = at(pointer);
    g.translate(x, y);
    g.scale(2.1, 2.1);
    const arrow = new Path2D("M0 0 L0 19 L4.6 15 L7.8 22 L11.2 20.4 L8 13.8 L14 13.4 Z");
    g.fillStyle = "#fff";
    g.strokeStyle = "#111";
    g.lineWidth = 1.4;
    g.fill(arrow);
    g.stroke(arrow);
    g.restore();
    g.strokeStyle = "#262a36";
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(box.x, box.y, box.s, box.s, 28);
    g.stroke();
    g.fillStyle = "#6f7585";
    g.font = "400 26px G";
    g.fillText("Sam Studio · demostración con ejecución simulada", 540, 1312);

    if (end > 0) {
      g.globalAlpha = end;
      g.fillStyle = "#08090d";
      g.fillRect(0, 0, 1080, 1350);
      g.fillStyle = "#f2f3f7";
      g.font = "700 116px G";
      g.fillText("Sam Studio", 540, 590);
      g.fillStyle = "#a78bfa";
      g.font = "500 46px G";
      g.fillText("Automatizaciones con agentes de IA", 540, 700);
      g.fillStyle = "#9aa0ae";
      g.font = "400 36px G";
      g.fillText("github.com/SammyBytes/Sam", 540, 800);
      g.globalAlpha = 1;
    }
    return document.querySelector("canvas").toDataURL("image/jpeg", 0.95).slice(23);
  };
});

const ffmpeg = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", outFile], { stdio: ["pipe", "inherit", "inherit"] });

const ease = (p) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
const last = (list, t) => list.findLast((item) => item.t <= t) ?? list[0];
/** Where the camera is at `t`: each move eases from wherever the previous one had got to. */
function viewAt(t) {
  let view = camera[0];
  for (let i = 1; i < camera.length && camera[i].t <= t; i++) {
    const move = camera[i];
    const until = Math.min(t, camera[i + 1]?.t ?? t);
    const p = move.ms ? ease(Math.min(1, (until - move.t) / move.ms)) : 1;
    view = { cx: view.cx + (move.cx - view.cx) * p, cy: view.cy + (move.cy - view.cy) * p, w: view.w + (move.w - view.w) * p };
  }
  // Never outside the window.
  const half = view.w / 2;
  const inside = (v) => Math.min(SIZE - half, Math.max(half, v));
  return { cx: inside(view.cx), cy: inside(view.cy), w: view.w };
}

const times = cuts.flatMap(([from, to]) => Array.from({ length: Math.ceil(((to - from) / 1000) * FPS) }, (_, i) => from + (i * 1000) / FPS));
const tail = Math.round(2.8 * FPS);
for (let n = 0; n < times.length + tail; n++) {
  const t = times[Math.min(n, times.length - 1)];
  const caption = last(captions, t);
  const press = clicks.findLast((c) => c.t <= t && t - c.t < 450);
  const jpeg = await stage.evaluate((frame) => window.draw(frame), {
    index: Math.max(0, frames.findLastIndex((f) => f.t <= t)),
    view: viewAt(t),
    text: caption.text,
    alpha: n === 0 ? 1 : Math.min(1, Math.max(0.05, (t - caption.t) / 300)),
    pointer: last(cursor, t),
    ripple: press ? { x: press.x, y: press.y, p: (t - press.t) / 450 } : null,
    end: n < times.length ? 0 : Math.min(1, (n - times.length) / (0.5 * FPS)),
  });
  if (!ffmpeg.stdin.write(Buffer.from(jpeg, "base64"))) await once(ffmpeg.stdin, "drain");
}
ffmpeg.stdin.end();
const [code] = await once(ffmpeg, "close");
await browser.close();
if (code !== 0) throw new Error(`ffmpeg failed (${code})`);
console.log(`${outFile}: ${((times.length + tail) / FPS).toFixed(1)} s, ${frames.length} captured frames`);
