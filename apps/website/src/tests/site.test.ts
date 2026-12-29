import { fileURLToPath } from "node:url";
import { studio } from "../data/releases";
import { describe, expect, test } from "bun:test";
import { Glob } from "bun";
import { problem } from "../scripts/check";

const read = (path: string) => Bun.file(`${import.meta.dir}/../${path}`).text();
const keys = async (lang: string) => (await read(`i18n/${lang}.ftl`)).split("\n").flatMap((line) => /^([a-z0-9-]+) = .+/.exec(line)?.[1] ?? []);

describe("website", () => {
  test("both languages have the same messages", async () => {
    expect(await keys("es")).toEqual(await keys("en"));
  });

  test("every playground example reads as valid Sam", async () => {
    const files = [...new Glob("cases/*/*.sb").scanSync(`${import.meta.dir}/..`)];
    expect(files.length).toBe(6);
    for (const file of files) expect({ file, problem: problem(await read(file)) }).toEqual({ file, problem: null });
  });

  test("a broken program is reported", () => {
    expect(problem("flow x( {")).not.toBeNull();
  });
});

test("the install script installs the version the download page offers", async () => {
  const script = await Bun.file(new URL("../../public/install.sh", import.meta.url)).text();
  expect(script).toContain(`\nVERSION=${studio.version}\n`);
  expect(script).toMatch(/\nSHA256=[0-9a-f]{64}\n/);
});

test("the built site serves the update on offer and the icon, at the address the app asks", async () => {
  const website = new URL("../../", import.meta.url);
  expect(Bun.spawnSync(["bun", "scripts/studio.ts"], { cwd: fileURLToPath(website) }).exitCode).toBe(0);
  const served = await Bun.file(new URL("public/studio/latest.json", website)).json();
  expect(served.version).toBe(studio.version);
  expect(await Bun.file(new URL("public/studio/icon.png", website)).exists()).toBe(true);
  const conf = await Bun.file(new URL("../studio/src-tauri/tauri.conf.json", website)).json();
  expect(conf.plugins.updater.endpoints).toEqual(["https://sammybytes.github.io/Sam/studio/latest.json"]);
});
