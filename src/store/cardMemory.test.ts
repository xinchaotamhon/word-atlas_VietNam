import test from "node:test";
import assert from "node:assert/strict";
import {
  CARD_STAGE_MS,
  formatCardStageBadge,
  isCardHidden,
  missCardMemory,
  passCardMemory,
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

test("three misses automatically demote back one stage and reset miss counter", () => {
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
  assert.equal(r3.demoted, true);
  assert.equal(r3.memory.stage, 1);
  assert.equal(r3.memory.misses, 0);
  assert.equal(isCardHidden(r3.memory, t0 + 30), false);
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
