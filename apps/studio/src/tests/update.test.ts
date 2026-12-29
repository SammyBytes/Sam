import { expect, test } from "bun:test";
import { flush } from "solid-js";
import { backend } from "../menu/backend";
import { setBusy } from "../menu/running";
import { downloaded, update } from "../menu/update";

test("a run that starts during the download is not cut off", async () => {
  const did: string[] = [];
  backend.downloadUpdate = async () => {
    did.push("download");
    setBusy(["a run"]);
    flush();
  };
  backend.installUpdate = async () => void did.push("install");

  await update();
  flush();
  expect(did).toEqual(["download"]);
  expect(downloaded()).toBe(true);

  // once it is over, the same button installs without downloading again
  setBusy([]);
  flush();
  await update();
  expect(did).toEqual(["download", "install"]);
});
