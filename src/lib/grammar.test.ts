import test from "node:test";
import assert from "node:assert/strict";
import { buildGrammarQuiz, classifyDailyGrammar, GRAMMAR_CATEGORIES } from "./grammar.ts";

test("detects core daily grammar patterns accurately without vague question bucket", () => {
  assert.equal(classifyDailyGrammar("Although it was raining, we still walked home.").id, "concession");
  assert.equal(classifyDailyGrammar("If you leave early, you will catch the train.").id, "conditional");
  assert.equal(classifyDailyGrammar("I packed an extra sweater because the evenings get cold.").id, "cause_purpose");
  assert.equal(classifyDailyGrammar("The soup tasted so bad that I stopped eating.").id, "cause_purpose");
  assert.equal(classifyDailyGrammar("When the taxi arrived, we quickly packed our bags.").id, "time_clause");
  assert.equal(classifyDailyGrammar("My aunt works at a factory that makes bicycles.").id, "relative");
  assert.equal(classifyDailyGrammar("There are several vegetarian dishes on the menu.").id, "there_be");
  assert.equal(classifyDailyGrammar("Why are your shoes still wet this morning?").id, "wh_question");
  assert.equal(classifyDailyGrammar("Did you borrow three books from the library?").id, "yesno_question");
  assert.equal(classifyDailyGrammar("Could you lend me a pen for this form?").id, "modal_question");
  assert.equal(classifyDailyGrammar("The window was broken during the storm.").id, "passive");
  assert.equal(classifyDailyGrammar("She has lived in Hanoi for five years.").id, "perfect");
  assert.equal(classifyDailyGrammar("They are watching a film together.").id, "continuous");
  assert.equal(classifyDailyGrammar("You can detach the hood when the rain stops.").id, "time_clause");
  assert.equal(classifyDailyGrammar("Our local swimming pool will open again in October.").id, "future_modal");
  assert.equal(classifyDailyGrammar("This road is wider than the old path.").id, "comparative");
  assert.equal(classifyDailyGrammar("Handle this glass thermometer carefully.").id, "imperative");
  assert.equal(classifyDailyGrammar("She picked up a carrot with her fork.").id, "past_simple");
  assert.equal(classifyDailyGrammar("The owner of the bakery greets us every morning.").id, "present_simple");
});

test("buildGrammarQuiz always returns 6 distinct options including the answer", () => {
  const samples = [
    "Although it was raining, we still walked home.",
    "Why are your shoes still wet this morning?",
    "Did you borrow three books from the library?",
    "Could you lend me a pen for this form?",
    "There is one chocolate cookie left in the jar.",
    "When you arrive home safely, please let me know.",
    "The owner of the bakery greets us every morning.",
  ];
  for (const s of samples) {
    const quiz = buildGrammarQuiz(s);
    assert.equal(quiz.choices.length, 6);
    const ids = new Set(quiz.choices.map((c) => c.id));
    assert.equal(ids.size, 6);
    assert.equal(ids.has(quiz.answer.id), true);
  }
  assert.ok(GRAMMAR_CATEGORIES.every((c) => c.id !== ("question" as string)));
});
