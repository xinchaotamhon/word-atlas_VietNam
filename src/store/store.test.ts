import assert from "node:assert/strict";
import { test } from "node:test";
import type { CardState } from "./srs";
import { dayKey, defaultSettings, exportBackup, mergeBackup, missAtlasCard, passAtlasCard, recordStudySeconds, resetProgress, sanitizeProgress, sanitizeSettings, setAtlasCardStage, store } from "./store";

const card: CardState = { due: 1, s: 2, d: 5, el: 0, sd: 1, ls: 0, reps: 1, lapses: 0, st: 2, seen: 1 };

test("keeps valid progress and drops malformed records", () => {
  const p = sanitizeProgress(
    {
      version: 2,
      cards: { ok: card, bad: { ...card, d: 99 }, worse: "x" },
      bookmarks: ["ok", 3],
      days: { "2026-10-25": { n: 1, r: 2, c: 1, t: 30 }, nope: { n: 1, r: 1, c: 1, t: 1 } },
      typing: [
        { at: 1, mode: "word", items: 10, wpm: 40, accuracy: 98 },
        { at: 2, mode: "compose", items: 5, wpm: 25, accuracy: 95 },
        { at: 1, mode: "hack", items: 1, wpm: 1, accuracy: 1 },
      ],
      atlasMemory: {
        good: { stage: 2, due: 1000, pace: 1.25, misses: 1, reps: 3, last: 500 },
        badStage: { stage: 99, due: -5, pace: 99, misses: -1, reps: 0, last: 0 },
        broken: "bad",
      },
    },
    "word-atlas-open",
  );
  assert.deepEqual(Object.keys(p.cards), ["ok"]);
  assert.deepEqual(p.bookmarks, ["ok"]);
  assert.deepEqual(Object.keys(p.days), ["2026-10-25"]);
  assert.equal(p.typing.length, 2);
  assert.deepEqual(
    p.typing.map((t) => t.mode),
    ["word", "compose"],
  );
  assert.deepEqual(p.atlasMemory.good, { stage: 2, due: 1000, pace: 1.25, misses: 1, reps: 3, last: 500 });
  assert.equal(p.atlasMemory.badStage, undefined);
  assert.equal(p.atlasMemory.broken, undefined);
});

test("rejects other versions and unknown settings", () => {
  assert.deepEqual(sanitizeProgress({ version: 1, cards: { ok: card } }, "x").cards, {});
  const s = sanitizeSettings({ accent: "fr", dailyNew: 1e9, theme: "dark", retention: 0.5 });
  assert.equal(s.accent, "uk");
  assert.equal(s.dailyNew, 10);
  assert.equal(s.theme, "dark");
  assert.equal(s.retention, 0.9);
  assert.equal(s.goalMode, "words");
  assert.equal(s.dailyMinutes, 30);
});

test("defaults theme to light and sanitizes goalMode and dailyMinutes cleanly", () => {
  assert.equal(defaultSettings.theme, "light");
  assert.equal(defaultSettings.goalMode, "words");
  assert.equal(defaultSettings.dailyMinutes, 30);

  const legacy = sanitizeSettings({ accent: "us", dailyNew: 15 });
  assert.equal(legacy.theme, "light");
  assert.equal(legacy.goalMode, "words");
  assert.equal(legacy.dailyMinutes, 30);
  assert.equal(legacy.accent, "us");

  const darkSaved = sanitizeSettings({ theme: "dark", goalMode: "time", dailyMinutes: 45.4 });
  assert.equal(darkSaved.theme, "dark");
  assert.equal(darkSaved.goalMode, "time");
  assert.equal(darkSaved.dailyMinutes, 45);

  const sysSaved = sanitizeSettings({ theme: "system", goalMode: "invalid", dailyMinutes: 5 });
  assert.equal(sysSaved.theme, "system");
  assert.equal(sysSaved.goalMode, "words");
  assert.equal(sysSaved.dailyMinutes, 30);

  const tooHigh = sanitizeSettings({ theme: "light", dailyMinutes: 241 });
  assert.equal(tooHigh.theme, "light");
  assert.equal(tooHigh.dailyMinutes, 30);

  const bounds = sanitizeSettings({ dailyMinutes: 10 });
  assert.equal(bounds.dailyMinutes, 10);
  assert.equal(sanitizeSettings({ dailyMinutes: 240 }).dailyMinutes, 240);
});

test("passAtlasCard syncs today DayStat while missAtlasCard and slider stage do not inflate counts", () => {
  resetProgress();
  const key = dayKey();
  missAtlasCard("w-atlas-1");
  setAtlasCardStage("w-atlas-2", 5);
  assert.equal(store.get().progress.days[key], undefined);

  passAtlasCard("w-atlas-1");
  assert.deepEqual(store.get().progress.days[key], { n: 1, r: 1, c: 1, t: 0 });

  passAtlasCard("w-atlas-1");
  assert.deepEqual(store.get().progress.days[key], { n: 1, r: 2, c: 2, t: 0 });
  resetProgress();
});

test("recordStudySeconds clamps to 0..90 per call and accumulates on today's DayStat", () => {
  resetProgress();
  const key = dayKey();
  recordStudySeconds(24.6);
  recordStudySeconds(200);
  recordStudySeconds(-15);
  recordStudySeconds(Number.NaN);
  assert.equal(store.get().progress.days[key]?.t, 115);
  resetProgress();
});

test("mergeBackup preserves existing local progress while adopting newer external records", () => {
  resetProgress();
  store.progress((p) => ({
    ...p,
    cards: { localWord: { ...card, seen: 500, last: 2000 } },
    days: { "2026-12-16": { n: 3, r: 4, c: 4, t: 120 } },
  }));

  const incomingPayload = JSON.stringify({
    app: "word-atlas",
    version: 2,
    exported: new Date().toISOString(),
    progress: {
      version: 2,
      datasetId: "word-atlas-open",
      cards: {
        localWord: { ...card, seen: 500, last: 1000 },
        remoteWord: { ...card, seen: 1500, last: 3000 },
      },
      atlasMemory: {
        remoteMem: { stage: 2, due: 9000, pace: 1, misses: 0, reps: 2, last: 3000 },
      },
      bookmarks: ["remoteWord"],
      days: { "2026-12-16": { n: 10, r: 11, c: 10, t: 90 } },
      typing: [],
      session: null,
      mistakes: [],
    },
    settings: { ...defaultSettings, onboarded: true },
  });

  const merged = mergeBackup(incomingPayload);
  assert.equal(merged.ok, true);
  if (merged.ok) {
    assert.equal(merged.cards, 2);
    assert.equal(merged.addedCards, 1);
    assert.equal(merged.addedAtlas, 1);
  }
  const cur = store.get().progress;
  assert.equal(cur.cards.localWord.last, 2000);
  assert.equal(cur.cards.remoteWord.last, 3000);
  assert.deepEqual(cur.days["2026-12-16"], { n: 10, r: 11, c: 10, t: 120 });

  const sameAgain = mergeBackup(exportBackup());
  assert.equal(sameAgain.ok, true);
  if (sameAgain.ok) assert.equal(sameAgain.changed, false);
  resetProgress();
});
