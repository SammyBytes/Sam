// `bun shots.ts`: receives each director's mock-up from topbar.sb, saves it in shots/ and takes its screenshot.
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const OUT = join(import.meta.dir, "shots");
const NUMBER: Record<string, number> = { calma: 1, pestanas: 2, flotante: 3, centro: 4, dock: 5 };
// kit.html owns the look; a director only composes the navigation. Its CSP stops the model output from running
// anything or reaching the network.
const KIT = await Bun.file(join(import.meta.dir, "kit.html")).text();
const FONT = Buffer.from(await Bun.file(join(import.meta.dir, "../../node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2")).arrayBuffer()).toString("base64");
mkdirSync(OUT, { recursive: true });

export async function shoot(file: string, png: string): Promise<void> {
  const script = `${png}.json`;
  await Bun.write(script, JSON.stringify([["shot", "1"]]));
  const drive = Bun.spawn(["bun", join(import.meta.dir, "../../critic/drive.ts"), script, png, "1280", "800"], { env: { ...process.env, URL: `file://${file}` } });
  await drive.exited;
  await Bun.write(`${png}.png`, Bun.file(`${png}-1.png`));
  await Promise.all([Bun.file(script).delete(), Bun.file(`${png}-1.png`).delete()]);
}

Bun.serve({
  hostname: "localhost",
  port: 4777,
  idleTimeout: 60,
  async fetch(request) {
    const name = new URL(request.url).pathname.replace("/shots/", "");
    if (request.method !== "POST" || !NUMBER[name]) return new Response("not found", { status: 404 });
    const design = (await request.json()) as { direction: string; changes: string[]; css: string; chrome: string };
    const id = `${NUMBER[name]}-${name}`;
    const safe = (text: string) => text.replace(/<meta[^>]*>/gi, "");
    const parts: Record<string, string> = { FONT, CSS: safe(design.css), CHROME: safe(design.chrome) };
    const html = KIT.replace(/\{\{(FONT|CSS|CHROME)\}\}/g, (_, key: string) => parts[key]!);
    const file = join(OUT, `${id}.html`);
    await Bun.write(file, html);
    await Bun.write(join(OUT, `${id}.md`), `# ${id}\n\n${design.direction}\n\n${design.changes.map((c) => `- ${c}`).join("\n")}\n`);
    await shoot(file, join(OUT, id));
    console.log(`captured ${id}`);
    return Response.json({ id });
  },
});
console.log("waiting for mock-ups on http://localhost:4777");
