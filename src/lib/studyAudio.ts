import type { Atlas, WordRef } from "../atlas/types";

export type StudyMode = "word" | "daily" | "ielts";

export interface StudyAudioTarget {
  url: string | null;
  text: string;
  accent: "uk" | "us";
  kind: "ex" | "ex2" | "word";
}

export function resolveStudyAudio(
  atlas: Pick<Atlas, "audio">,
  studyMode: StudyMode,
  w: WordRef,
  sentenceEn: string,
  accent: "uk" | "us",
): StudyAudioTarget {
  if (studyMode === "word") {
    return { url: atlas.audio(w, accent), text: w.word, accent, kind: "word" };
  }
  if (studyMode === "ielts") {
    return { url: atlas.audio(w, "ex2"), text: sentenceEn || w.word, accent: "uk", kind: "ex2" };
  }
  const dailyUrl = atlas.audio(w, "ex");
  if (dailyUrl) {
    return { url: dailyUrl, text: sentenceEn || w.word, accent: "uk", kind: "ex" };
  }
  return { url: atlas.audio(w, accent), text: w.word, accent, kind: "word" };
}

