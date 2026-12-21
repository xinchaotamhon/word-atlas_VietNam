import assert from "node:assert/strict";
import { test } from "node:test";
import type { Atlas, Entry, WordRef } from "../atlas/types";
import {
  buildDailyProgressSummary,
  buildSyncCode,
  chunkSyncString,
  dayKey,
  decodeSyncPayload,
  encodeSyncPayload,
  fnv1aHex,
  formatDailySummaryText,
  isValidSyncWirePacket,
  mergeProgress,
  progressSignature,
  reassembleSyncChunks,
  sanitizeSyncCode,
  streakOf,
} from "./progressSync";
import { defaultSettings, emptyProgress, type Progress } from "./store";

function makeWordRef(id: string, order: number): WordRef {
  return { id, word: id, cefr: 1, ipa: "", zh: id, pos: ["n."], topic: 0, order, media: 0 };
}

function makeAtlas(ids: string[]): Atlas {
  const words = ids.map((id, idx) => makeWordRef(id, idx));
  const emptyEntry = (id: string): Entry => ({
    id,
    w: id,
    uk: "",
    us: "",
    senses: [],
    ex: [],
    col: [],
    fam: [],
    syn: [],
    ant: [],
    tip: "",
    cefr: "A2",
    topic: "t0",
    m: 0,
  });
  return {
    id: "word-atlas-open",
    name: "Test Atlas",
    kind: "open",
    count: words.length,
    examples: 0,
    illustrated: 0,
    words,
    byId: new Map(words.map((w) => [w.id, w])),
    topics: [["t0", "Chủ đề 0"]],
    cefr: ["A1", "A2", "B1", "B2", "C1", "C2"],
    entry: async (id: string) => emptyEntry(id),
    peek: () => undefined,
    img: () => null,
    audio: () => null,
  };
}

test("mergeProgress keeps newer cards, newer atlasMemory, monotonic days, and deduped typing", () => {
  const local: Progress = {
    ...emptyProgress("word-atlas-open"),
    cards: {
      apple: { due: 100, s: 2, d: 5, el: 1, sd: 1, ls: 0, reps: 1, lapses: 0, st: 2, last: 1000, seen: 500 },
      pear: { due: 300, s: 4, d: 4, el: 2, sd: 2, ls: 0, reps: 3, lapses: 0, st: 2, last: 3000, seen: 900 },
    },
    atlasMemory: {
      apple: { stage: 1, due: 5000, pace: 1, misses: 0, reps: 2, last: 2000 },
    },
    bookmarks: ["apple", "pear"],
    mistakes: ["apple"],
    days: {
      "2026-12-15": { n: 5, r: 8, c: 7, t: 300 },
      "2026-12-16": { n: 4, r: 6, c: 5, t: 180 },
    },
    typing: [{ at: 100, mode: "compose", items: 1, wpm: 30, accuracy: 100 }],
  };

  const incoming: Progress = {
    ...emptyProgress("word-atlas-open"),
    cards: {
      apple: { due: 250, s: 5, d: 4, el: 2, sd: 3, ls: 0, reps: 4, lapses: 0, st: 2, last: 2500, seen: 500 },
      pear: { due: 150, s: 1, d: 5, el: 1, sd: 1, ls: 0, reps: 1, lapses: 0, st: 2, last: 1200, seen: 900 },
      mango: { due: 400, s: 2, d: 5, el: 0, sd: 1, ls: 0, reps: 1, lapses: 0, st: 2, last: 2200, seen: 2200 },
    },
    atlasMemory: {
      apple: { stage: 3, due: 9000, pace: 1, misses: 0, reps: 4, last: 4000 },
      mango: { stage: 0, due: 3000, pace: 1, misses: 0, reps: 1, last: 2200 },
    },
    bookmarks: ["pear", "mango"],
    mistakes: ["mango", "apple"],
    days: {
      "2026-12-16": { n: 10, r: 12, c: 11, t: 120 },
    },
    typing: [
      { at: 100, mode: "compose", items: 1, wpm: 30, accuracy: 100 },
      { at: 200, mode: "word", items: 10, wpm: 42, accuracy: 95 },
    ],
  };

  const merged = mergeProgress(local, incoming);
  assert.equal(merged.cards.apple.last, 2500);
  assert.equal(merged.cards.pear.last, 3000);
  assert.equal(merged.cards.mango.last, 2200);
  assert.equal(merged.atlasMemory.apple.stage, 3);
  assert.equal(merged.atlasMemory.mango.stage, 0);
  assert.deepEqual(merged.days["2026-12-16"], { n: 10, r: 12, c: 11, t: 180 });
  assert.deepEqual(merged.days["2026-12-15"], { n: 5, r: 8, c: 7, t: 300 });
  assert.deepEqual(merged.bookmarks, ["apple", "pear", "mango"]);
  assert.deepEqual(merged.mistakes, ["apple", "mango"]);
  assert.equal(merged.typing.length, 2);
});

test("buildDailyProgressSummary and streakOf summarize daily new, reviews, due, and streak accurately", () => {
  const now = new Date(2026, 11, 16, 10, 30, 0).getTime();
  const today = dayKey(new Date(now));
  const yesterdayDate = new Date(now);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = dayKey(yesterdayDate);

  const atlas = makeAtlas(["w1", "w2", "w3"]);
  const p: Progress = {
    ...emptyProgress("word-atlas-open"),
    cards: {
      w1: { due: now + 86_400_000, s: 25, d: 4, el: 5, sd: 5, ls: 0, reps: 4, lapses: 0, st: 2, last: now - 1000, seen: now - 100000 },
      w2: { due: now - 1000, s: 2, d: 5, el: 1, sd: 1, ls: 0, reps: 1, lapses: 0, st: 2, last: now - 50000, seen: now - 100000 },
    },
    atlasMemory: {
      w3: { stage: 0, due: now - 500, pace: 1, misses: 0, reps: 1, last: now - 20000 },
    },
    days: {
      [yesterday]: { n: 0, r: 0, c: 0, t: 180 },
      [today]: { n: 10, r: 14, c: 13, t: 900 },
    },
    typing: [{ at: now - 5000, mode: "compose", items: 1, wpm: 28, accuracy: 100 }],
  };

  assert.equal(streakOf(p.days, now), 2);
  const atlasOnly: Progress = {
    ...emptyProgress("word-atlas-open"),
    atlasMemory: {
      a1: { stage: 0, due: now + 1000, pace: 1, misses: 0, reps: 1, last: now - 1000 },
      a2: { stage: 1, due: now + 1000, pace: 1, misses: 0, reps: 2, last: now - 86_400_000 },
    },
  };
  assert.equal(streakOf(atlasOnly.days, now), 0);
  assert.equal(streakOf(atlasOnly.days, now, atlasOnly.atlasMemory), 2);
  const summary = buildDailyProgressSummary(atlas, p, defaultSettings, now);
  assert.equal(summary.date, today);
  assert.equal(summary.newCount, 10);
  assert.equal(summary.newGoal, 10);
  assert.equal(summary.reviewCount, 14);
  assert.equal(summary.dueRemaining, 1);
  assert.equal(summary.streak, 2);
  assert.equal(summary.totalLearned, 2);
  assert.equal(summary.mastered, 1);
  assert.equal(summary.studyMinutes, 15);
  assert.equal(summary.atlasCardsLearned, 1);
  assert.equal(summary.atlasDueRemaining, 1);
  assert.equal(summary.composeToday, 1);
  assert.equal(summary.dailyTargetMet, false);

  const text = formatDailySummaryText(summary);
  assert.ok(text.includes(today));
  assert.ok(text.includes("10/10 từ mới"));
  assert.ok(text.includes("còn 1 đến hạn"));
  assert.ok(text.includes("chuỗi 2 ngày"));

  const allDoneProgress: Progress = {
    ...p,
    cards: {
      ...p.cards,
      w2: { ...p.cards.w2, due: now + 10_000 },
    },
  };
  assert.equal(buildDailyProgressSummary(atlas, allDoneProgress, defaultSettings, now).dailyTargetMet, true);
});

test("encodeSyncPayload, chunkSyncString, and reassembleSyncChunks round-trip cleanly", async () => {
  const sampleObj = {
    app: "word-atlas",
    version: 2,
    items: Array.from({ length: 400 }, (_, i) => ({ id: `word_${i}`, score: i * 3, note: "active recall review" })),
  };
  const raw = JSON.stringify(sampleObj);
  const encoded = await encodeSyncPayload(raw);
  const chunks = chunkSyncString(encoded, 512);
  assert.ok(chunks.length >= 2);
  const checksum = fnv1aHex(encoded);
  const joined = reassembleSyncChunks(chunks, chunks.length, checksum);
  assert.equal(joined, encoded);
  const decoded = joined ? await decodeSyncPayload(joined) : null;
  assert.equal(decoded, raw);

  assert.equal(reassembleSyncChunks(chunks, chunks.length, "badchecksum"), null);
  assert.equal(reassembleSyncChunks([chunks[0], undefined], 2, checksum), null);
});

test("sync wire validation, sync code sanitization, and progressSignature are strict", () => {
  const code = buildSyncCode(8);
  assert.equal(code.length, 8);
  assert.equal(sanitizeSyncCode("ab-12 cd$"), "AB12CD");
  assert.equal(isValidSyncWirePacket({ type: "sync_meta", transferId: "t1", totalChunks: 3, totalBytes: 1200, checksum: "abcd1234" }), true);
  assert.equal(isValidSyncWirePacket({ type: "sync_meta", transferId: "t1", totalChunks: 9999, totalBytes: 1200, checksum: "abcd1234" }), false);
  assert.equal(isValidSyncWirePacket({ type: "sync_chunk", transferId: "t1", index: 0, data: "hello" }), true);
  assert.equal(isValidSyncWirePacket({ type: "sync_ack", transferId: "t1", ok: true }), true);

  const p1 = emptyProgress("word-atlas-open");
  const p2 = { ...p1, session: { id: "s1", started: 1, steps: [], index: 0, graded: {}, newIds: [], reviewIds: [] } };
  assert.equal(progressSignature(p1, defaultSettings), progressSignature(p2, defaultSettings));
});
