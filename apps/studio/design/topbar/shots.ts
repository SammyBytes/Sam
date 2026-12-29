// `bun shots.ts`: receives each director's mock-up from topbar.sb, saves it in shots/ and takes its screenshot.
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const OUT = join(import.meta.dir, "shots");
const NUMBER: Record<string, number> = { zen: 1, comando: 2, islas: 3, cabina: 4, guia: 5 };
// The mock-up is model output: nothing in it may run or reach the network.
const CSP = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">`;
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
    const design = (await request.json()) as { direction: string; changes: string[]; tradeoff: string; html: string };
    const id = `${NUMBER[name]}-${name}`;
    const html = CSP + design.html.replace(/<meta[^>]*http-equiv[^>]*>/gi, "");
    const file = join(OUT, `${id}.html`);
    await Bun.write(file, html);
    await Bun.write(join(OUT, `${id}.md`), `# ${id}\n\n${design.direction}\n\n${design.changes.map((c) => `- ${c}`).join("\n")}\n\nCoste: ${design.tradeoff}\n`);
    await shoot(file, join(OUT, id));
    console.log(`captured ${id}`);
    return Response.json({ id });
  },
});
console.log("waiting for mock-ups on http://localhost:4777");
