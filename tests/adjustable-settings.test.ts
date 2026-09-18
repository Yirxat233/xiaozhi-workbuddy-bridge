import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { AdjustableSettingsStore } from "../src/adjustable-settings.js";

test("adjustable speech settings validate and persist", async () => {
  const directory = await mkdtemp(join(tmpdir(), "workbuddy-settings-"));
  const file = join(directory, "settings.json");
  try {
    const store = new AdjustableSettingsStore(file);
    assert.deepEqual(store.get(), {
      speechRate: 2,
      replyMaxChars: 48,
      projectNameMaxChars: 28,
      questionMaxChars: 60,
      errorMaxChars: 48,
    });

    const updated = store.update({ speechRate: 5, questionMaxChars: 72 });
    assert.equal(updated.speechRate, 5);
    assert.equal(updated.questionMaxChars, 72);
    assert.match(await readFile(file, "utf8"), /"speechRate": 5/);

    const restored = new AdjustableSettingsStore(file);
    assert.equal(restored.get().speechRate, 5);
    assert.equal(restored.get().questionMaxChars, 72);
    assert.throws(() => restored.update({ speechRate: 9 }), /speechRate/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
