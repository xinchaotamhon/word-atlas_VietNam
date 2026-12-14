import type { Accent, Entry } from "../atlas/types";

export type TypingMode = "word" | "sentence" | "dictation";
export type PracticeMode = "compose" | TypingMode;

/** Build user-facing instruction copy below the Practice typing stage. */
export function typingHelpMessage(
  hasTypedMetrics: boolean,
  grammarSolved: boolean,
  mode: TypingMode,
): string {
  if (hasTypedMetrics) {
    if (mode === "word") {
      return "Nhấn Enter hoặc「Tiếp tục」để chuyển từ tiếp theo.";
    }
    return grammarSolved
      ? "Nhấn Enter hoặc nút phía trên để tiếp tục."
      : "Chọn 1 trong 6 kiểu ngữ pháp để hoàn thành câu ôn.";
  }
  if (mode === "dictation") return "Nếu nghe chưa rõ có thể nhấn「Nghe lại」.";
  if (mode === "word") return "Bắt đầu gõ trực tiếp; gõ xong sẽ hiện nghĩa, phiên âm IPA và phát âm.";
  return "Bắt đầu gõ trực tiếp; gõ xong sẽ chọn ngữ pháp rồi qua câu.";
}

export interface PronounceButtonSpec {
  accent: Accent;
  label: string;
  ipa: string;
}

/** Return UK/US pronunciation button descriptors for a completed word reveal card. */
export function buildWordPronounceItems(entry: Entry, fallbackAccent: Accent): PronounceButtonSpec[] {
  const uk = entry.uk.trim();
  const us = entry.us.trim();
  if (uk && us) {
    const items: PronounceButtonSpec[] = [
      { accent: "uk", label: "UK", ipa: uk },
      { accent: "us", label: "US", ipa: us },
    ];
    return fallbackAccent === "us" ? [items[1], items[0]] : items;
  }
  if (uk) return [{ accent: "uk", label: "UK", ipa: uk }];
  if (us) return [{ accent: "us", label: "US", ipa: us }];
  return [{ accent: fallbackAccent, label: fallbackAccent === "uk" ? "UK" : "US", ipa: "" }];
}
