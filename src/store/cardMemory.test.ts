import test from "node:test";
import assert from "node:assert/strict";
import {
  CARD_STAGE_MS,
  cardBarLevel,
  formatCardStageBadge,
  isCardHidden,
  missCardMemory,
  passCardMemory,
  requiresGrammarOnReview,
  setCardStage,
  stageIntervalMs,
  tuneCardMemory,
} from "./cardMemory.ts";

test("card memory follows 6h -> 1d -> 2d -> 4d -> 7d -> 15d -> 30d and hides until due", () => {
  const t0 = 1_700_000_000_000;
  let m = passCardMemory(undefined, t0);
  assert.equal(m.stage, 0);
  assert.equal(m.due, t0 + CARD_STAGE_MS[0]);
  assert.equal(isCardHidden(m, t0 + 1000), true);
  assert.equal(isCardHidden(m, m.due), false);

  for (let expectedStage = 1; expectedStage < CARD_STAGE_MS.length; expectedStage += 1) {
    m = passCardMemory(m, m.due);
    assert.equal(m.stage, expectedStage);
    assert.equal(m.due, m.last + CARD_STAGE_MS[expectedStage]);
  }
  // Caps at 30 days
  m = passCardMemory(m, m.due);
  assert.equal(m.stage, 6);
});

test("demotes back one stage only when errors exceed 3 (on 4th miss)", () => {
  const t0 = 1_700_000_000_000;
  let m = passCardMemory(undefined, t0); // stage 0
  m = passCardMemory(m, t0 + 1); // stage 1 (1d)
  m = passCardMemory(m, t0 + 2); // stage 2 (2d)
  assert.equal(m.stage, 2);

  const r1 = missCardMemory(m, t0 + 10);
  assert.equal(r1.demoted, false);
  assert.equal(r1.memory.misses, 1);
  assert.equal(r1.memory.stage, 2);

  const r2 = missCardMemory(r1.memory, t0 + 20);
  assert.equal(r2.demoted, false);
  assert.equal(r2.memory.misses, 2);

  const r3 = missCardMemory(r2.memory, t0 + 30);
  assert.equal(r3.demoted, false);
  assert.equal(r3.memory.misses, 3);
  assert.equal(r3.memory.stage, 2);

  const r4 = missCardMemory(r3.memory, t0 + 40);
  assert.equal(r4.demoted, true);
  assert.equal(r4.memory.stage, 1);
  assert.equal(r4.memory.misses, 0);
  assert.equal(isCardHidden(r4.memory, t0 + 40), false);
});

test("draggable 0..7 bar sets card frequency stage directly and 0 resets it", () => {
  const t0 = 1_700_000_000_000;
  assert.equal(cardBarLevel(undefined), 0);

  const jump7d = setCardStage(undefined, 5, t0); // 1=6h,2=1d,3=2d,4=4d,5=7d
  assert.ok(jump7d);
  assert.equal(jump7d.stage, 4);
  assert.equal(jump7d.due, t0 + CARD_STAGE_MS[4]);
  assert.equal(cardBarLevel(jump7d), 5);

  const cleared = setCardStage(jump7d, 0, t0 + 100);
  assert.equal(cleared, undefined);
  assert.equal(cardBarLevel(cleared), 0);
});

test("per-card slider adjusts pace multiplier and reschedules due time", () => {
  const t0 = 1_700_000_000_000;
  const m = passCardMemory(undefined, t0); // 6h at 1.0x
  const slower = tuneCardMemory(m, 2, t0 + 5000);
  assert.equal(slower.pace, 2);
  assert.equal(slower.due, t0 + stageIntervalMs(0, 2));
  assert.match(formatCardStageBadge(slower, t0 + 1000), /Mốc 6 giờ/);
});

test("first successful pass after a miss still starts at stage 0 (6h) instead of skipping to 1d", () => {
  const t0 = 1_700_000_000_000;
  const missedOnce = missCardMemory(undefined, t0).memory;
  assert.equal(missedOnce.reps, 0);
  const firstPass = passCardMemory(missedOnce, t0 + 5000);
  assert.equal(firstPass.stage, 0);
  assert.equal(firstPass.reps, 1);
  assert.equal(firstPass.due, t0 + 5000 + CARD_STAGE_MS[0]);
});

test("requiresGrammarOnReview enforces grammar selection whenever reviewing a completed daily card again", () => {
  const t0 = 1_700_000_000_000;
  assert.equal(requiresGrammarOnReview("daily", undefined), false);
  const missedOnly = missCardMemory(undefined, t0).memory;
  assert.equal(requiresGrammarOnReview("daily", missedOnly), false);
  const learned = passCardMemory(undefined, t0);
  assert.equal(requiresGrammarOnReview("daily", learned), true);
  const staged = setCardStage(undefined, 3, t0);
  assert.equal(requiresGrammarOnReview("daily", staged), true);
  assert.equal(requiresGrammarOnReview("word", learned), false);
  assert.equal(requiresGrammarOnReview("ielts", learned), false);
});
