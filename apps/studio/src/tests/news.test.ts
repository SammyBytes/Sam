import { expect, test } from "bun:test";
import conf from "../../src-tauri/tauri.conf.json";
import { starter } from "../core/compose";
import { problems } from "../core/rules";
import { bundles } from "../menu/i18n";
import { RELEASES, unseen } from "../menu/news";

const ids = (...args: Parameters<typeof unseen>) => unseen(...args).map((item) => item.id);

test("shows only what the person has not seen and can try", () => {
  // a first install has nothing to catch up on
  expect(ids("0.1.0-alpha.6", null, false)).toEqual([]);
  // someone from before this existed sees the version they are on
  expect(ids("0.1.0-alpha.6", null, true)).toEqual(["keep"]);
  // skipping versions shows everything in between
  expect(ids("0.1.0-alpha.6", "0.1.0-alpha.3", true)).toEqual(["keep", "attach", "api"]);
  // once seen, after going back a version, or for an unlisted one: nothing
  expect(ids("0.1.0-alpha.6", "0.1.0-alpha.6", true)).toEqual([]);
  expect(ids("0.1.0-alpha.5", "0.1.0-alpha.6", true)).toEqual([]);
  expect(ids("9.0.0", "0.1.0-alpha.6", true)).toEqual([]);
});

test("every change has its words in both languages, and every example it offers is a flow with nothing missing", () => {
  for (const item of RELEASES.flatMap((r) => r.items)) {
    for (const bundle of Object.values(bundles)) {
      for (const key of [`news-${item.id}`, `news-${item.id}-text`, ...(item.try ? [`news-${item.id}-try`] : [])]) expect(bundle.hasMessage(key)).toBe(true);
    }
    if (item.try) expect(problems(starter(item.try))).toEqual([]);
  }
});

test("the version being built says what it brings", () => {
  expect(RELEASES.map((r) => r.version)).toContain(conf.version);
});
