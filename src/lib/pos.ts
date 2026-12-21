import type { WordRef } from "../atlas/types";

export const ALL_POS_HINT = "Hiện tất cả từ loại.";

export const POS_DESCRIPTIONS: Record<string, string> = {
  v: "Động từ: chỉ hành động hoặc trạng thái (go, think, grip).",
  n: "Danh từ: chỉ người, sự vật, địa điểm hoặc ý niệm (book, city, idea).",
  adj: "Tính từ: miêu tả tính chất, đặc điểm của danh từ (clear, warm, quiet).",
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

/** Check whether a word entry matches a selected POS filter chip. */
export function wordHasPos(w: WordRef, filter: string): boolean {
  const codes = extractPosCodes(w.pos);
  if (filter === "other") return codes.some((c) => !PRIMARY_POS.has(c));
  return codes.includes(filter);
}
