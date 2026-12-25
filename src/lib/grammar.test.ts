import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  GRAMMAR_CATEGORIES,
  GRAMMAR_DAILY_SAMPLES,
  GRAMMAR_GROUPS,
  GRAMMAR_GROUP_OF,
  buildGrammarQuiz,
  classifyDailyGrammar,
  drawBalancedGrammarSentence,
  groupSentencesByGrammar,
  isGrammarCategoryId,
  sanitizeGrammarDeck,
  type GrammarDeckState,
} from "./grammar.ts";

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
  assert.equal(classifyDailyGrammar("We used a compass for navigation during our hike.").id, "past_simple");
  assert.equal(classifyDailyGrammar("We tied the boat to a post with rope.").id, "past_simple");
  assert.equal(classifyDailyGrammar("I didn't mean to leave you waiting outside.").id, "past_simple");
  assert.equal(classifyDailyGrammar("This cupboard is used solely for cleaning supplies.").id, "passive");
  assert.equal(classifyDailyGrammar("This spice is commonly used in soups and stews.").id, "passive");
  assert.equal(classifyDailyGrammar("This used car has surprisingly low mileage for its age.").id, "present_simple");
  assert.equal(classifyDailyGrammar("The museum displays agricultural tools used by local farmers.").id, "present_simple");
  assert.equal(classifyDailyGrammar("The swimming class welcomes children aged six and above.").id, "present_simple");
  assert.equal(classifyDailyGrammar("She cut the apple into slices for her brother.").id, "past_simple");
  assert.equal(classifyDailyGrammar("The storm cut off electricity to our entire street.").id, "past_simple");
  assert.equal(classifyDailyGrammar("The repair cost nearly a thousand dollars in total.").id, "past_simple");
  assert.equal(classifyDailyGrammar("The total cost includes breakfast and a bus ticket.").id, "present_simple");
  assert.equal(classifyDailyGrammar("The gift set comprises soap, lotion, and a towel.").id, "present_simple");
  assert.equal(classifyDailyGrammar("The owner of the bakery greets us every morning.").id, "present_simple");
  // Regression checks: as soon as time clause, temporal since, possessive 's + -ing, stative -ing/-ed adjectives, rather than
  const asSoonAs = classifyDailyGrammar("His phony smile disappeared as soon as we left.");
  assert.equal(asSoonAs.id, "time_clause");
  assert.equal(asSoonAs.hint.includes("as soon as"), true);
  assert.equal(classifyDailyGrammar("I have lived in this neighbourhood since childhood.").id, "perfect");
  assert.equal(classifyDailyGrammar("Life feels quieter since we moved to the countryside.").id, "time_clause");
  assert.equal(classifyDailyGrammar("My cooking has improved since I started practising daily.").id, "time_clause");
  assert.equal(classifyDailyGrammar("Since it was raining, we stayed inside.").id, "cause_purpose");
  assert.equal(classifyDailyGrammar("I found the museum's opening hours on its website.").id, "past_simple");
  assert.equal(classifyDailyGrammar("The manager asked her deputy to lead today's meeting.").id, "past_simple");
  assert.equal(classifyDailyGrammar("Leaving your car here violates the building's parking rules.").id, "present_simple");
  assert.equal(classifyDailyGrammar("The climb was tiring; nevertheless, we enjoyed the view.").id, "past_simple");
  assert.equal(classifyDailyGrammar("I'm willing to help you move this weekend.").id, "present_simple");
  assert.equal(classifyDailyGrammar("Lina was delighted to find her missing bracelet.").id, "past_simple");
  assert.equal(classifyDailyGrammar("I was shocked to find water flooding the kitchen.").id, "past_simple");
  assert.equal(classifyDailyGrammar("The film's predictable ending made us laugh rather than cry.").id, "past_simple");
  assert.equal(classifyDailyGrammar("Our art teacher encourages creativity rather than strict conformity.").id, "present_simple");
});

test("buildGrammarQuiz defaults to 3 distinct options including the answer", () => {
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
    assert.equal(quiz.choices.length, 3);
    const ids = new Set(quiz.choices.map((c) => c.id));
    assert.equal(ids.size, 3);
    assert.equal(ids.has(quiz.answer.id), true);

    const quiz6 = buildGrammarQuiz(s, 6);
    assert.equal(quiz6.choices.length, 6);
    assert.equal(new Set(quiz6.choices.map((c) => c.id)).size, 6);
  }
  assert.ok(GRAMMAR_CATEGORIES.every((c) => c.id !== ("question" as string)));
});

test("GRAMMAR_DAILY_SAMPLES matches real daily sentences with native audio for all 17 categories", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const daily = JSON.parse(
    fs.readFileSync(path.resolve(here, "../../public/atlas/sentences-daily.json"), "utf8"),
  ) as Record<string, [string, string]>;
  const idx = JSON.parse(
    fs.readFileSync(path.resolve(here, "../../public/atlas/index.json"), "utf8"),
  ) as { words: [string, string, string, string, number, number, number][] };
  const mediaById = new Map(idx.words.map((r) => [r[0], r[6]]));
  const validGroups = new Set(GRAMMAR_GROUPS.map((g) => g.id));

  for (const cat of GRAMMAR_CATEGORIES) {
    assert.equal(isGrammarCategoryId(cat.id), true);
    assert.equal(validGroups.has(GRAMMAR_GROUP_OF[cat.id]), true);
    const samples = GRAMMAR_DAILY_SAMPLES[cat.id];
    assert.ok(samples.length >= 2, `Missing daily samples for ${cat.id}`);
    for (const s of samples) {
      const pair = daily[s.wordId];
      assert.ok(pair, `Missing daily entry '${s.wordId}' in sentences-daily.json`);
      assert.equal(pair[0], s.en);
      assert.equal(pair[1], s.vi);
      assert.ok((mediaById.get(s.wordId) ?? 0) & 8, `Missing native sentence audio for ${s.wordId}`);
      assert.equal(classifyDailyGrammar(s.en).id, cat.id, `Sample '${s.en}' classified under wrong category`);
    }
  }
  assert.equal(isGrammarCategoryId("not_a_grammar"), false);
});

test("balanced grammar deck visits all 17 categories once per cycle without back-to-back repeats across boundaries", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const daily = JSON.parse(
    fs.readFileSync(path.resolve(here, "../../public/atlas/sentences-daily.json"), "utf8"),
  ) as Record<string, [string, string]>;
  const grouped = groupSentencesByGrammar(daily);
  assert.equal(grouped.size, 17);
  for (const cat of GRAMMAR_CATEGORIES) {
    assert.ok((grouped.get(cat.id)?.length ?? 0) > 0, `Empty bucket for ${cat.id}`);
  }

  let seed = 42;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  let deck: GrammarDeckState = sanitizeGrammarDeck({ bag: ["invalid", "relative", "relative"], last: "bad" });
  assert.deepEqual(deck, { bag: ["relative"] });
  deck = { bag: [] };

  const cycle1: string[] = [];
  for (let i = 0; i < 17; i += 1) {
    const res = drawBalancedGrammarSentence(grouped, deck, rand);
    cycle1.push(res.categoryId);
    assert.equal(classifyDailyGrammar(res.item.en).id, res.categoryId);
    deck = res.nextDeck;
  }
  assert.equal(new Set(cycle1).size, 17);

  const cycle2: string[] = [];
  for (let i = 0; i < 17; i += 1) {
    const res = drawBalancedGrammarSentence(grouped, deck, rand);
    cycle2.push(res.categoryId);
    deck = res.nextDeck;
  }
  assert.equal(new Set(cycle2).size, 17);
  assert.notEqual(cycle1[cycle1.length - 1], cycle2[0]);
});

test("full-corpus invariant: zero temporal-since, possessive-'s-ing, or rather-than false positives across all 7,298 daily sentences", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const daily = JSON.parse(
    fs.readFileSync(path.resolve(here, "../../public/atlas/sentences-daily.json"), "utf8"),
  ) as Record<string, [string, string]>;

  const failures: string[] = [];
  for (const [id, pair] of Object.entries(daily)) {
    const en = pair?.[0] || "";
    if (!en) continue;
    const cat = classifyDailyGrammar(en).id;
    if (
      cat === "cause_purpose" &&
      /\bsince\b/i.test(en) &&
      !/^\s*since\b/i.test(en) &&
      !/\b(?:because|so that|in order to|therefore|as a result)\b/i.test(en)
    ) {
      failures.push(`temporal-since->cause_purpose: ${id}: ${en}`);
    }
    if (
      cat === "continuous" &&
      /[a-z]'s\s+[a-z]+ing\b/i.test(en) &&
      !/\b(?:he|she|it|that|there|who|what)'s\s+/i.test(en)
    ) {
      failures.push(`possessive-'s->continuous: ${id}: ${en}`);
    }
    if (cat === "comparative" && /\b(?:rather|other)\s+than\b/i.test(en)) {
      failures.push(`rather/other-than->comparative: ${id}: ${en}`);
    }
  }
  assert.deepEqual(failures, []);
});
