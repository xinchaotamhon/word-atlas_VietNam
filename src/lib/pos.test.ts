import assert from "node:assert/strict";
import test from "node:test";
import type { WordRef } from "../atlas/types";
import { buildPosQuiz, wordHasPos, wordMatchesPosFilter } from "./pos.ts";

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

test("buildPosQuiz returns 3 distinct choices with exactly 1 matching answer and 2 distractors", () => {
  const samples = [
    makeWord("swim", ["v. n."]),
    makeWord("another", ["det. pron."]),
    makeWord("library", ["n."]),
    makeWord("quick", ["adj."]),
    makeWord("often", ["adv."]),
    makeWord("because", ["conj."]),
    makeWord("through", ["prep."]),
  ];
  for (const w of samples) {
    const quiz = buildPosQuiz(w);
    assert.ok(quiz, `Expected quiz for ${w.id}`);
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

test("wordMatchesPosFilter for v keeps only pure verbs and irregular verbs functioning as verbs without breaking buildPosQuiz", () => {
  assert.equal(wordMatchesPosFilter(makeWord("arrive", ["v."]), "v"), true);
  assert.equal(wordMatchesPosFilter(makeWord("cut", ["v.", "n."]), "v"), true);
  assert.equal(wordMatchesPosFilter(makeWord("make", ["v.", "n."]), "v"), true);
  assert.equal(wordMatchesPosFilter(makeWord("paint", ["n.", "v."]), "v"), false);
  assert.equal(wordMatchesPosFilter(makeWord("present", ["adj.", "v.", "n."]), "v"), false);
  assert.equal(wordMatchesPosFilter(makeWord("spring", ["n."]), "v"), false);
  // True linguistic membership stays intact for quizzes so `v` is never used as a fake wrong choice for `paint`.
  assert.equal(wordHasPos(makeWord("paint", ["n.", "v."]), "v"), true);
  assert.equal(wordMatchesPosFilter(makeWord("paint", ["n.", "v."]), "n"), true);
});
