import test from "node:test";
import assert from "node:assert/strict";
import { buildGrammarQuiz, classifyDailyGrammar } from "./grammar.ts";

test("detects core daily grammar patterns accurately", () => {
  assert.equal(classifyDailyGrammar("Although it was raining, we still walked home.").id, "concession");
  assert.equal(classifyDailyGrammar("If you leave early, you will catch the train.").id, "conditional");
  assert.equal(classifyDailyGrammar("I packed an extra sweater because the evenings get cold.").id, "cause_purpose");
  assert.equal(classifyDailyGrammar("Did you borrow three books from the library?").id, "question");
  assert.equal(classifyDailyGrammar("The window was broken during the storm.").id, "passive");
  assert.equal(classifyDailyGrammar("She has lived in Hanoi for five years.").id, "perfect");
  assert.equal(classifyDailyGrammar("They are watching a film together.").id, "continuous");
  assert.equal(classifyDailyGrammar("You can detach the hood when the rain stops.").id, "future_modal");
  assert.equal(classifyDailyGrammar("This road is wider than the old path.").id, "comparative");
  assert.equal(classifyDailyGrammar("Handle this glass thermometer carefully.").id, "imperative");
  assert.equal(classifyDailyGrammar("She picked up a carrot with her fork.").id, "past_simple");
  assert.equal(classifyDailyGrammar("The owner of the bakery greets us every morning.").id, "present_simple");
});

test("buildGrammarQuiz always returns 3 distinct options including the answer", () => {
  const quiz = buildGrammarQuiz("Although it was raining, we still walked home.");
  assert.equal(quiz.choices.length, 3);
  const ids = new Set(quiz.choices.map((c) => c.id));
  assert.equal(ids.size, 3);
  assert.equal(ids.has(quiz.answer.id), true);
});
