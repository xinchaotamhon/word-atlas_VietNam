import type { WordRef } from "../atlas/types";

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
export function extractPosCodes(pos: readonly string[] | undefined): string[] {
  if (!pos || pos.length === 0) return [];
  const out: string[] = [];
  for (const item of pos) {
    for (const part of item.toLowerCase().split(/[\s.,/]+/)) {
      if (part && !out.includes(part)) out.push(part);
    }
  }
  return out;
}

/** Check whether a word entry matches a selected POS filter chip. */
export function wordHasPos(w: WordRef, filter: string): boolean {
  const codes = extractPosCodes(w.pos);
  if (filter === "other") return codes.some((c) => !PRIMARY_POS.has(c));
  return codes.includes(filter);
}
