import type { WordRef } from "../atlas/types";
import { lookupIrregularVerb } from "./irregularVerbs";

export const ALL_POS_HINT = "Hiện tất cả từ loại.";

export const POS_DESCRIPTIONS: Record<string, string> = {
  v: "Động từ (thường & bất quy tắc): các từ có nghĩa chính trên thẻ là hành động hoặc trạng thái (go, look, arrive, cut…).",
  n: "Danh từ: các từ có nghĩa chính trên thẻ chỉ người, sự vật, địa điểm hoặc ý niệm (book, wind, city, idea).",
  adj: "Tính từ: các từ có nghĩa chính trên thẻ miêu tả tính chất, đặc điểm (clear, warm, quiet, awake).",
  adv: "Trạng từ: bổ nghĩa cho động từ, tính từ hoặc cả câu (quickly, very, often).",
  prep: "Giới từ: nối danh từ để chỉ nơi chốn, thời gian, hướng (in, on, through).",
  conj: "Liên từ: nối từ, cụm từ hoặc mệnh đề (and, but, because, although).",
  pron: "Đại từ: thay thế cho danh từ đã nhắc (he, they, this, someone).",
  other: "Nhóm khác: mạo từ, thán từ, từ hạn định, số từ… (the, oh, many).",
};

export const POS_FILTERS: readonly [string, string][] = [
  ["v", "Động từ (V)"],
  ["n", "Danh từ (N)"],
  ["adj", "Tính từ (Adj)"],
  ["adv", "Trạng từ (Adv)"],
  ["prep", "Giới từ"],
  ["conj", "Liên từ"],
  ["pron", "Đại từ"],
  ["other", "Khác"],
] as const;

const PRIMARY_POS = new Set(["v", "n", "adj", "adv", "prep", "conj", "pron"]);

/** Extract normalized lowercase POS codes (e.g. `["n", "v"]` from `["n. v."]`). */
function extractPosCodes(pos: readonly string[] | undefined): string[] {
  if (!pos || pos.length === 0) return [];
  const out: string[] = [];
  for (const item of pos) {
    for (const part of item.toLowerCase().split(/[\s.,/]+/)) {
      if (part && !out.includes(part)) out.push(part);
    }
  }
  return out;
}

/** Return the primary POS bucket (`pos[0]`, aligned with the card's illustration, meaning, and daily sentence). */
export function primaryPosCode(w: WordRef): string | null {
  const codes = extractPosCodes(w.pos);
  if (codes.length === 0) return null;
  return PRIMARY_POS.has(codes[0]) ? codes[0] : "other";
}

/** Whether a card's primary meaning and usage is a verb (excluding noun/adj homographs like `wind` = gió or `spring` = mùa xuân). */
export function isPrimaryVerb(w: WordRef): boolean {
  return primaryPosCode(w) === "v";
}

/** Look up V1–V2–V3 irregular forms ONLY when the card itself represents a primary verb sense. */
export function lookupCardIrregularVerb(w: WordRef) {
  return isPrimaryVerb(w) ? lookupIrregularVerb(w.word) : undefined;
}

/** Check whether a word entry truly possesses a given POS tag (used by quizzes so secondary tags never become fake distractors). */
export function wordHasPos(w: WordRef, filter: string): boolean {
  const codes = extractPosCodes(w.pos);
  if (filter === "other") return codes.some((c) => !PRIMARY_POS.has(c));
  return codes.includes(filter);
}

/** Check whether a word entry belongs to a selected POS filter chip by its primary POS (`pos[0]`). */
export function wordMatchesPosFilter(w: WordRef, filter: string): boolean {
  return primaryPosCode(w) === filter;
}

function stablePosHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

/** Build a deterministic 3-choice POS quiz anchored to the card's primary POS + 2 non-matching distractors. */
export function buildPosQuiz(
  w: WordRef,
): { answerCode: string; choices: readonly [string, string][] } | null {
  const primary = primaryPosCode(w);
  if (!primary) return null;
  const answer = POS_FILTERS.find(([code]) => code === primary);
  if (!answer) return null;
  const seed = stablePosHash(w.id || w.word);
  const nonMatching = POS_FILTERS.filter(([code]) => !wordHasPos(w, code));
  if (nonMatching.length < 2) {
    return { answerCode: answer[0], choices: [answer] };
  }
  const start = (seed >>> 5) % nonMatching.length;
  const d1 = nonMatching[start];
  const stride = 1 + ((seed >>> 11) % (nonMatching.length - 1));
  const d2 = nonMatching[(start + stride) % nonMatching.length];
  const items: [string, string][] = [[answer[0], answer[1]], [d1[0], d1[1]], [d2[0], d2[1]]];
  const rot = (seed >>> 17) % items.length;
  const rotated = items.map((_, idx) => items[(idx + rot) % items.length]);
  return { answerCode: answer[0], choices: rotated };
}
