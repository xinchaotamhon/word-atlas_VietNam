import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Atlas, Entry, WordRef } from "../atlas/types";
import { emptyProgress, defaultSettings, type Progress } from "../store/store";
import { GRAMMAR_CATEGORIES, type GrammarCategoryId } from "./grammar";
import {
  GRAMMAR_FRAME_SPECS,
  buildWordCueFromEntry,
  evaluateSentenceSubmission,
  getFrameSpec,
  pickRandomFrameId,
  selectDrillTargets,
  type WordMatchCue,
} from "./sentenceBuilder";

interface FixtureExpect {
  passed: boolean;
  grammarOk?: boolean;
  mechanicsOk?: boolean;
  oldWordsOk?: boolean;
  newWordsOk?: boolean;
  collocationsUsed?: string[];
}

interface FixtureCase {
  id: string;
  kind: "positive" | "hard_negative";
  frameId: GrammarCategoryId;
  sentence: string;
  newWords: WordMatchCue[];
  oldWords: WordMatchCue[];
  expect: FixtureExpect;
}

interface FixtureFile {
  version: number;
  cases: FixtureCase[];
}

function loadFixture(): FixtureFile {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const fixturePath = path.resolve(here, "../../tests/sentence-checker.hard-negatives.json");
  return JSON.parse(fs.readFileSync(fixturePath, "utf8")) as FixtureFile;
}

function makeTestAtlas(): { atlas: Atlas; fetchedIds: string[] } {
  const words: WordRef[] = [
    { id: "library", word: "library", zh: "n. Thư viện", ipa: "/ˈlaɪbrəri/", cefr: 0, topic: 0, media: 31, order: 0, pos: ["n."] },
    { id: "borrow", word: "borrow", zh: "v. Mượn", ipa: "/ˈbɒrəʊ/", cefr: 0, topic: 0, media: 31, order: 1, pos: ["v."] },
    { id: "remember", word: "remember", zh: "v. Nhớ", ipa: "/rɪˈmembə/", cefr: 1, topic: 1, media: 31, order: 2, pos: ["v."] },
    { id: "adapt", word: "adapt", zh: "v. Thích nghi", ipa: "/əˈdæpt/", cefr: 3, topic: 1, media: 31, order: 3, pos: ["v."] },
  ];
  const entries = new Map<string, Entry>([
    [
      "library",
      {
        id: "library",
        w: "library",
        uk: "/ˈlaɪbrəri/",
        us: "/ˈlaɪbreri/",
        senses: [{ pos: "n.", zh: "Thư viện", en: "A place with books" }],
        ex: [{ en: "I borrowed three books from the library.", zh: "Tôi mượn ba cuốn sách." }],
        col: ["public library｜thư viện công cộng", "library card｜thẻ thư viện"],
        fam: ["librarian (n.)"],
        syn: [],
        ant: [],
        tip: "Mượn sách",
        cefr: "A1",
        topic: "education",
        m: 31,
      },
    ],
    [
      "borrow",
      {
        id: "borrow",
        w: "borrow",
        uk: "/ˈbɒrəʊ/",
        us: "/ˈbɑːroʊ/",
        senses: [{ pos: "v.", zh: "Mượn", en: "Take temporarily" }],
        ex: [{ en: "Can I borrow your pen?", zh: "Cho tôi mượn bút được không?" }],
        col: ["borrow a book｜mượn sách"],
        fam: ["borrower (n.)"],
        syn: [],
        ant: [],
        tip: "Mượn",
        cefr: "A1",
        topic: "education",
        m: 31,
      },
    ],
    [
      "remember",
      {
        id: "remember",
        w: "remember",
        uk: "/rɪˈmembə/",
        us: "/rɪˈmembər/",
        senses: [{ pos: "v.", zh: "Nhớ", en: "Recall" }],
        ex: [{ en: "I still remember it.", zh: "Tôi vẫn nhớ." }],
        col: ["remember clearly｜nhớ rõ"],
        fam: ["remembrance (n.)"],
        syn: [],
        ant: [],
        tip: "Nhớ",
        cefr: "A2",
        topic: "thinking",
        m: 31,
      },
    ],
    [
      "adapt",
      {
        id: "adapt",
        w: "adapt",
        uk: "/əˈdæpt/",
        us: "/əˈdæpt/",
        senses: [{ pos: "v.", zh: "Thích nghi", en: "Adjust to new conditions" }],
        ex: [{ en: "Students adapt quickly to new routines.", zh: "Học sinh thích nghi nhanh." }],
        col: ["adapt quickly｜thích nghi nhanh"],
        fam: ["adaptation (n.)", "adaptable (adj.)"],
        syn: [],
        ant: [],
        tip: "Thích nghi",
        cefr: "B2",
        topic: "thinking",
        m: 31,
      },
    ],
  ]);
  const fetchedIds: string[] = [];
  const atlas: Atlas = {
    id: "test-atlas",
    name: "Test Atlas",
    kind: "open",
    count: words.length,
    examples: words.length,
    illustrated: words.length,
    topics: [
      ["education", "Giáo dục"],
      ["thinking", "Tư duy"],
    ],
    cefr: ["A1", "A2", "B1", "B2", "C1", "C2"],
    words,
    byId: new Map(words.map((w) => [w.id, w])),
    peek: (id) => entries.get(id),
    entry: async (id) => {
      fetchedIds.push(id);
      const found = entries.get(id);
      if (!found) throw new Error(`Missing ${id}`);
      return found;
    },
    img: () => null,
    audio: () => null,
  };
  return { atlas, fetchedIds };
}

test("GRAMMAR_FRAME_SPECS covers all 17 categories and every example passes its own frame", () => {
  assert.equal(GRAMMAR_FRAME_SPECS.length, 17);
  const specIds = new Set(GRAMMAR_FRAME_SPECS.map((s) => s.id));
  assert.equal(specIds.size, 17);
  for (const cat of GRAMMAR_CATEGORIES) {
    assert.ok(specIds.has(cat.id), `Missing frame spec for ${cat.id}`);
    const spec = getFrameSpec(cat.id);
    assert.ok(spec.formula.length > 0);
    assert.ok(spec.promptEn.length > 0);
    assert.ok(spec.promptVi.length > 0);
    assert.ok(spec.starter.length > 0);
    const verdict = evaluateSentenceSubmission({
      sentence: spec.example,
      frameId: spec.id,
      newWords: [],
      oldWords: [],
    });
    assert.equal(
      verdict.passed,
      true,
      `Frame example failed for ${spec.id}: ${verdict.summaryMessage} (detected=${verdict.detectedGrammarId})`,
    );
    assert.equal(verdict.detectedGrammarId, spec.id);
  }
});

test("pickRandomFrameId is deterministic and respects excludeId", () => {
  const first = pickRandomFrameId(42);
  const again = pickRandomFrameId(42);
  assert.equal(first, again);
  for (const spec of GRAMMAR_FRAME_SPECS) {
    const picked = pickRandomFrameId(12345, spec.id);
    assert.notEqual(picked, spec.id);
  }
});

test("buildWordCueFromEntry parses splitPair collocations and strips POS tags from family", () => {
  const { atlas } = makeTestAtlas();
  const ref = atlas.byId.get("library")!;
  const entry = atlas.peek("library");
  const cue = buildWordCueFromEntry(ref, entry, "new");
  assert.equal(cue.id, "library");
  assert.equal(cue.word, "library");
  assert.equal(cue.role, "new");
  assert.deepEqual(cue.collocations, [
    { en: "public library", vi: "thư viện công cộng" },
    { en: "library card", vi: "thẻ thư viện" },
  ]);
  assert.deepEqual(cue.family, ["librarian"]);
  assert.equal(cue.exampleEn, "I borrowed three books from the library.");

  const noEntryCue = buildWordCueFromEntry(ref, undefined, "old");
  assert.equal(noEntryCue.role, "old");
  assert.deepEqual(noEntryCue.collocations, []);
  assert.deepEqual(noEntryCue.family, []);
});

test("selectDrillTargets handles empty old pool, startLevel fallback, and prioritizes due/learned words", async () => {
  const { atlas, fetchedIds } = makeTestAtlas();
  const emptyProg = emptyProgress("test-atlas");
  const highStartSettings = { ...defaultSettings, startLevel: 3 };

  const freshPrompt = await selectDrillTargets(atlas, emptyProg, highStartSettings, "conditional", 7);
  assert.equal(freshPrompt.hasOldPool, false);
  assert.equal(freshPrompt.oldWords.length, 0);
  assert.equal(freshPrompt.newWords.length, 1);
  assert.equal(freshPrompt.newWords[0].id, "adapt");

  // When no unseen word exists >= startLevel (e.g., level 5 C2), fall back cleanly to lower CEFR.
  const fallbackSettings = { ...defaultSettings, startLevel: 5 };
  const fallbackPrompt = await selectDrillTargets(atlas, emptyProg, fallbackSettings, "conditional", 7);
  assert.equal(fallbackPrompt.newWords.length, 1);

  const now = Date.now();
  const withLearned: Progress = {
    ...emptyProg,
    cards: {
      library: { due: now - 1000, s: 2, d: 5, el: 1, sd: 1, ls: 0, reps: 2, lapses: 0, st: 2, last: now - 5000, seen: now - 10000 },
    },
    atlasMemory: {
      remember: { stage: 1, due: now + 86_400_000, pace: 1, misses: 0, reps: 1, last: now - 2000 },
    },
  };
  fetchedIds.length = 0;
  const mixedPrompt = await selectDrillTargets(atlas, withLearned, { ...defaultSettings, startLevel: 0 }, "past_simple", 11);
  assert.equal(mixedPrompt.hasOldPool, true);
  assert.equal(mixedPrompt.oldWords.length, 1);
  assert.equal(mixedPrompt.newWords.length, 1);
  assert.notEqual(mixedPrompt.oldWords[0].id, mixedPrompt.newWords[0].id);
  assert.ok(fetchedIds.includes(mixedPrompt.oldWords[0].id));
  assert.ok(fetchedIds.includes(mixedPrompt.newWords[0].id));
});

test("golden fixture suite (>=25 cases) passes all positives and rejects all hard negatives", () => {
  const fixture = loadFixture();
  assert.ok(fixture.cases.length >= 25, `Expected >=25 cases, got ${fixture.cases.length}`);
  for (const tc of fixture.cases) {
    const res = evaluateSentenceSubmission({
      sentence: tc.sentence,
      frameId: tc.frameId,
      newWords: tc.newWords,
      oldWords: tc.oldWords,
    });
    assert.equal(res.passed, tc.expect.passed, `[${tc.id}] passed mismatch: ${res.summaryMessage}`);
    if (tc.expect.grammarOk !== undefined) {
      assert.equal(res.grammarOk, tc.expect.grammarOk, `[${tc.id}] grammarOk mismatch: ${res.grammarMessage}`);
    }
    if (tc.expect.mechanicsOk !== undefined) {
      assert.equal(res.mechanicsOk, tc.expect.mechanicsOk, `[${tc.id}] mechanicsOk mismatch: ${res.mechanicsNotes.join("; ")}`);
    }
    if (tc.expect.oldWordsOk !== undefined) {
      assert.equal(res.oldWordsOk, tc.expect.oldWordsOk, `[${tc.id}] oldWordsOk mismatch`);
    }
    if (tc.expect.newWordsOk !== undefined) {
      assert.equal(res.newWordsOk, tc.expect.newWordsOk, `[${tc.id}] newWordsOk mismatch`);
    }
    if (tc.expect.collocationsUsed !== undefined) {
      assert.deepEqual(
        [...res.collocationsUsed].sort(),
        [...tc.expect.collocationsUsed].sort(),
        `[${tc.id}] collocationsUsed mismatch`,
      );
    }
  }
});

test("Safari/WebKit compliance: zero regex lookbehind syntax in sentenceBuilder.ts and store.ts", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const files = [
    path.resolve(here, "./sentenceBuilder.ts"),
    path.resolve(here, "../store/store.ts"),
  ];
  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    assert.equal(content.includes("(?<!"), false, `Forbidden negative lookbehind in ${file}`);
    assert.equal(content.includes("(?<="), false, `Forbidden positive lookbehind in ${file}`);
  }
});
