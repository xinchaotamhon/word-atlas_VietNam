/**
 * Per-card spaced memory for the Atlas view:
 *   6 hours -> 1 -> 2 -> 4 -> 7 -> 15 -> 30 days
 *
 * Independent of the original FSRS journey (`srs.ts`) so the author's daily loop
 * stays untouched while each Atlas card manages its own hide/review cadence:
 *   - passing advances one step and shows the card dimmed until `due` (optional hide toggle);
 *   - more than 3 mistakes (on the 4th miss) demote the card back one stage;
 *   - every card exposes a 7-stop draggable frequency bar (6h .. 30d, 0 to reset).
 */

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export const CARD_STAGE_MS = [
  6 * HOUR_MS,
  1 * DAY_MS,
  2 * DAY_MS,
  4 * DAY_MS,
  7 * DAY_MS,
  15 * DAY_MS,
  30 * DAY_MS,
] as const;

export const CARD_STAGE_LABELS = [
  "6 giờ",
  "1 ngày",
  "2 ngày",
  "4 ngày",
  "7 ngày",
  "15 ngày",
  "30 ngày",
] as const;

export const CARD_STAGE_SHORT = [
  "6h",
  "1d",
  "2d",
  "4d",
  "7d",
  "15d",
  "30d",
] as const;

export const MAX_CARD_STAGE = CARD_STAGE_MS.length - 1;
/** Demote only when errors exceed 3 (on the 4th miss). */
export const MISSES_TO_DEMOTE = 4;

export interface CardMemory {
  /** Stage index 0..6 corresponding to 6h, 1d, 2d, 4d, 7d, 15d, 30d. */
  stage: number;
  /** Epoch milliseconds when this card becomes visible/due again. */
  due: number;
  /** Learner-chosen cadence multiplier from the per-card slider (0.25..2.0, default 1.0). */
  pace: number;
  /** Consecutive errors at the current stage; at 3, demotes back one stage. */
  misses: number;
  /** Total completed checks on this card. */
  reps: number;
  /** Epoch milliseconds of the most recent interaction. */
  last: number;
}

export function clampPace(pace: number): number {
  if (!Number.isFinite(pace)) return 1;
  return Math.min(2, Math.max(0.25, Math.round(pace * 4) / 4));
}

export function clampStage(stage: number): number {
  if (!Number.isFinite(stage)) return 0;
  return Math.min(MAX_CARD_STAGE, Math.max(0, Math.round(stage)));
}

/** Exact interval in milliseconds for a stage and pace slider setting. */
export function stageIntervalMs(stage: number, pace = 1): number {
  return Math.round(CARD_STAGE_MS[clampStage(stage)] * clampPace(pace));
}

/** Advance a card on recall/completion and schedule its hidden `due` timestamp. */
export function passCardMemory(
  prev: CardMemory | undefined,
  now: number,
  customPace?: number,
): CardMemory {
  // Stay at initial 6h stage on first successful completion even if prior misses occurred
  const stage = prev && prev.reps > 0 ? Math.min(MAX_CARD_STAGE, clampStage(prev.stage) + 1) : 0;
  const pace = clampPace(customPace ?? prev?.pace ?? 1);
  return {
    stage,
    due: now + stageIntervalMs(stage, pace),
    pace,
    misses: 0,
    reps: (prev?.reps ?? 0) + 1,
    last: now,
  };
}

/** Record a mistake; after >3 mistakes (on the 4th miss), demote back one stage. */
export function missCardMemory(
  prev: CardMemory | undefined,
  now: number,
): { memory: CardMemory; demoted: boolean } {
  const pace = clampPace(prev?.pace ?? 1);
  const currentStage = prev ? clampStage(prev.stage) : 0;
  const nextMisses = (prev?.misses ?? 0) + 1;
  if (nextMisses >= MISSES_TO_DEMOTE) {
    const stage = Math.max(0, currentStage - 1);
    return {
      demoted: true,
      memory: {
        stage,
        due: now,
        pace,
        misses: 0,
        reps: prev?.reps ?? 0,
        last: now,
      },
    };
  }
  return {
    demoted: false,
    memory: {
      stage: currentStage,
      due: now,
      pace,
      misses: nextMisses,
      reps: prev?.reps ?? 0,
      last: now,
    },
  };
}

/** Clear or directly assign a card's stage on the 0..7 bar (0 resets; 1..7 = 6h..30d). */
export function setCardStage(
  prev: CardMemory | undefined,
  level: number,
  now: number,
): CardMemory | undefined {
  const cleanLevel = Number.isFinite(level) ? Math.min(7, Math.max(0, Math.round(level))) : 0;
  if (cleanLevel <= 0) return undefined;
  const stage = clampStage(cleanLevel - 1);
  const pace = clampPace(prev?.pace ?? 1);
  return {
    stage,
    due: now + stageIntervalMs(stage, pace),
    pace,
    misses: 0,
    reps: Math.max(1, prev?.reps ?? 0),
    last: now,
  };
}

/** 0..7 progress value rendered by the per-card frequency bar (0 = unlearned/reset). */
export function cardBarLevel(mem: CardMemory | undefined): number {
  if (!mem || (mem.reps <= 0 && mem.due <= mem.last)) return 0;
  return clampStage(mem.stage) + 1;
}

/** Adjust the per-card review pace slider (reschedules `due` if already learned). */
export function tuneCardMemory(
  prev: CardMemory | undefined,
  pace: number,
  now: number,
): CardMemory {
  const nextPace = clampPace(pace);
  const stage = prev ? clampStage(prev.stage) : 0;
  const baseTime = prev?.last || now;
  const due = prev ? baseTime + stageIntervalMs(stage, nextPace) : now + stageIntervalMs(0, nextPace);
  return {
    stage,
    due,
    pace: nextPace,
    misses: prev?.misses ?? 0,
    reps: prev?.reps ?? 0,
    last: prev?.last || now,
  };
}

/** Whether completing a card again in Atlas requires choosing the right grammar option to finish review. */
export function requiresGrammarOnReview(
  studyMode: string,
  mem: CardMemory | undefined,
): boolean {
  return studyMode === "daily" && (mem?.reps ?? 0) > 0;
}

/** Whether a card is currently hidden because its review time has not arrived yet. */
export function isCardHidden(mem: CardMemory | undefined, now: number): boolean {
  return !!mem && mem.due > now;
}

/** Human-readable Vietnamese duration (e.g. "6 giờ", "12 giờ", "2 ngày"). */
export function formatDurationVi(ms: number): string {
  const hours = Math.max(1, Math.round(ms / HOUR_MS));
  if (hours < 24) return `${hours} giờ`;
  const days = Math.round(hours / 24);
  return `${days} ngày`;
}

/** Compact stage badge shown on cards in the Atlas view. */
export function formatCardStageBadge(mem: CardMemory | undefined, now: number): string {
  if (!mem) return "";
  const stageLabel = CARD_STAGE_LABELS[clampStage(mem.stage)];
  if (mem.due <= now) {
    return mem.misses > 0 ? `Mốc ${stageLabel} · Sai ${mem.misses}/3` : `Mốc ${stageLabel} · Cần ôn`;
  }
  return `Mốc ${stageLabel} · Còn ${formatDurationVi(mem.due - now)}`;
}
