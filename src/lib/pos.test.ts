import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import type { WordRef } from "../atlas/types";
import {
  POS_FILTERS,
  buildPosQuiz,
  isPrimaryVerb,
  lookupCardIrregularVerb,
  primaryPosCode,
  wordHasPos,
  wordMatchesPosFilter,
} from "./pos.ts";

function makeWord(id: string, pos: string[]): WordRef {
  return {
    id,
    word: id,
    zh: "nghĩa mẫu",
    ipa: "/test/",
    cefr: 0,
    topic: 0,
    media: 0,
    pos,
    order: 0,
  };
}

test("buildPosQuiz always selects the card primary POS as the sole matching answer plus 2 distractors", () => {
  const samples: [WordRef, string][] = [
    [makeWord("swim", ["v. n."]), "v"],
    [makeWord("wind", ["n.", "v."]), "n"],
    [makeWord("coat", ["n.", "v."]), "n"],
    [makeWord("cut", ["v.", "n."]), "v"],
    [makeWord("another", ["det. pron."]), "other"],
    [makeWord("library", ["n."]), "n"],
    [makeWord("quick", ["adj."]), "adj"],
    [makeWord("often", ["adv."]), "adv"],
    [makeWord("because", ["conj."]), "conj"],
    [makeWord("through", ["prep."]), "prep"],
  ];
  for (const [w, expectedPrimary] of samples) {
    const quiz = buildPosQuiz(w);
    assert.ok(quiz, `Expected quiz for ${w.id}`);
    assert.equal(quiz.answerCode, expectedPrimary, `Expected primary POS '${expectedPrimary}' for ${w.id}`);
    assert.equal(quiz.choices.length, 3);
    const codes = quiz.choices.map(([code]) => code);
    assert.equal(new Set(codes).size, 3);
    assert.equal(codes.includes(quiz.answerCode), true);
    assert.equal(wordHasPos(w, quiz.answerCode), true);
    const matchingCount = codes.filter((c) => wordHasPos(w, c)).length;
    assert.equal(matchingCount, 1, `Expected 1 matching POS option for ${w.id}, got ${codes.join(",")}`);
  }
});

test("buildPosQuiz returns null when word has no POS metadata", () => {
  assert.equal(buildPosQuiz(makeWord("bare", [])), null);
});

test("wordMatchesPosFilter and lookupCardIrregularVerb anchor to primary POS so noun/adj homographs never leak into V", () => {
  const windNoun = makeWord("wind", ["n.", "v."]);
  const ringNoun = makeWord("ring", ["n.", "v."]);
  const springNoun = makeWord("spring", ["n."]);
  const awakeAdj = makeWord("awake", ["adj.", "v."]);
  const paintNoun = makeWord("paint", ["n.", "v."]);
  const presentAdj = makeWord("present", ["adj.", "v.", "n."]);
  const arriveVerb = makeWord("arrive", ["v."]);
  const cutVerb = makeWord("cut", ["v.", "n."]);
  const lookVerb = makeWord("look", ["v.", "n."]);

  assert.equal(primaryPosCode(windNoun), "n");
  assert.equal(wordMatchesPosFilter(windNoun, "v"), false);
  assert.equal(wordMatchesPosFilter(windNoun, "n"), true);
  assert.equal(lookupCardIrregularVerb(windNoun), undefined);

  assert.equal(wordMatchesPosFilter(ringNoun, "v"), false);
  assert.equal(lookupCardIrregularVerb(ringNoun), undefined);
  assert.equal(wordMatchesPosFilter(springNoun, "v"), false);
  assert.equal(lookupCardIrregularVerb(springNoun), undefined);
  assert.equal(wordMatchesPosFilter(awakeAdj, "v"), false);
  assert.equal(wordMatchesPosFilter(awakeAdj, "adj"), true);
  assert.equal(lookupCardIrregularVerb(awakeAdj), undefined);

  assert.equal(wordMatchesPosFilter(paintNoun, "v"), false);
  assert.equal(wordMatchesPosFilter(paintNoun, "n"), true);
  assert.equal(wordMatchesPosFilter(presentAdj, "v"), false);
  assert.equal(wordMatchesPosFilter(presentAdj, "adj"), true);

  assert.equal(wordMatchesPosFilter(arriveVerb, "v"), true);
  assert.equal(isPrimaryVerb(cutVerb), true);
  assert.equal(wordMatchesPosFilter(cutVerb, "v"), true);
  assert.equal(wordMatchesPosFilter(cutVerb, "n"), false);
  assert.equal(lookupCardIrregularVerb(cutVerb)?.v2, "cut");
  assert.equal(wordMatchesPosFilter(lookVerb, "v"), true);
  assert.equal(wordMatchesPosFilter(lookVerb, "n"), false);

  // Secondary POS tags remain recognized by wordHasPos so quizzes never offer them as fake distractors.
  assert.equal(wordHasPos(windNoun, "v"), true);
  assert.equal(wordHasPos(paintNoun, "v"), true);
  assert.equal(wordHasPos(lookVerb, "n"), true);
});

test("full-corpus invariant: all 7,298 Atlas words partition cleanly by primary POS with 0 quiz or irregular-verb drift", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const idx = JSON.parse(
    fs.readFileSync(path.resolve(here, "../../public/atlas/index.json"), "utf8"),
  ) as { words: [string, string, string, string, number, number, number, string?][] };

  let totalMatchedAcrossFilters = 0;
  for (const r of idx.words) {
    const rawPos = r[7] || (r[2].match(/^([a-z]+\.)/) ? r[2].match(/^([a-z]+\.)/)![1] : "");
    const w: WordRef = {
      id: r[0],
      word: r[1],
      zh: r[2],
      ipa: r[3],
      cefr: r[4],
      topic: r[5],
      media: r[6],
      pos: rawPos ? rawPos.split(/\s+/).filter(Boolean) : [],
      order: 0,
    };
    const primary = primaryPosCode(w);
    assert.ok(primary, `Missing primary POS for ${w.id}`);
    const matchedFilters = POS_FILTERS.filter(([code]) => wordMatchesPosFilter(w, code));
    assert.equal(matchedFilters.length, 1, `Expected exact 1 POS filter for ${w.id}, got ${matchedFilters.map(([c]) => c).join(",")}`);
    assert.equal(matchedFilters[0][0], primary);
    totalMatchedAcrossFilters += 1;

    const quiz = buildPosQuiz(w);
    assert.ok(quiz, `Missing POS quiz for ${w.id}`);
    assert.equal(quiz.answerCode, primary, `POS quiz mismatch on ${w.id}: got ${quiz.answerCode}, expected ${primary}`);

    if (lookupCardIrregularVerb(w)) {
      assert.equal(primary, "v", `Non-verb card '${w.id}' (${w.zh}) must not trigger irregular V1-V2-V3 drill`);
    }
  }
  assert.equal(totalMatchedAcrossFilters, idx.words.length);
});
