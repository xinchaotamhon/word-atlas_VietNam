import assert from "node:assert/strict";
import test from "node:test";
import type { Atlas, WordRef } from "../atlas/types";
import { MEDIA } from "../atlas/types";
import { resolveStudyAudio } from "./studyAudio";

const SAMPLE_WORD: WordRef = {
  id: "wind",
  word: "wind",
  zh: "n. gió",
  ipa: "/wɪnd/",
  cefr: 0,
  topic: 13,
  media: MEDIA.img | MEDIA.uk | MEDIA.us | MEDIA.ex | MEDIA.ex2,
  pos: ["n.", "v."],
  order: 0,
};

const FAKE_ATLAS: Pick<Atlas, "audio"> = {
  audio(ref, kind) {
    const m = "m" in ref ? ref.m : ref.media;
    return m & MEDIA[kind] ? `/atlas/audio/${kind}/${ref.id}.mp3` : null;
  },
};

test("word mode always resolves to the word's own pronunciation in the selected accent", () => {
  const uk = resolveStudyAudio(FAKE_ATLAS, "word", SAMPLE_WORD, "The wind blew softly.", "uk");
  assert.deepEqual(uk, {
    url: "/atlas/audio/uk/wind.mp3",
    text: "wind",
    accent: "uk",
    kind: "word",
  });

  const us = resolveStudyAudio(FAKE_ATLAS, "word", SAMPLE_WORD, "The wind blew softly.", "us");
  assert.deepEqual(us, {
    url: "/atlas/audio/us/wind.mp3",
    text: "wind",
    accent: "us",
    kind: "word",
  });
});

test("daily mode resolves to daily sentence audio (ex) and falls back to word audio when ex is absent", () => {
  const daily = resolveStudyAudio(FAKE_ATLAS, "daily", SAMPLE_WORD, "The wind blew softly.", "us");
  assert.deepEqual(daily, {
    url: "/atlas/audio/ex/wind.mp3",
    text: "The wind blew softly.",
    accent: "uk",
    kind: "ex",
  });

  const noExWord: WordRef = { ...SAMPLE_WORD, media: MEDIA.img | MEDIA.uk | MEDIA.us };
  const fallback = resolveStudyAudio(FAKE_ATLAS, "daily", noExWord, "The wind blew softly.", "us");
  assert.deepEqual(fallback, {
    url: "/atlas/audio/us/wind.mp3",
    text: "wind",
    accent: "us",
    kind: "word",
  });
});

test("ielts mode resolves to IELTS sentence audio (ex2) with sentence text fallback", () => {
  const ielts = resolveStudyAudio(FAKE_ATLAS, "ielts", SAMPLE_WORD, "Strong coastal winds erode cliffs.", "us");
  assert.deepEqual(ielts, {
    url: "/atlas/audio/ex2/wind.mp3",
    text: "Strong coastal winds erode cliffs.",
    accent: "uk",
    kind: "ex2",
  });

  const noEx2Word: WordRef = { ...SAMPLE_WORD, media: MEDIA.img | MEDIA.uk | MEDIA.us | MEDIA.ex };
  const synth = resolveStudyAudio(FAKE_ATLAS, "ielts", noEx2Word, "Strong coastal winds erode cliffs.", "uk");
  assert.deepEqual(synth, {
    url: null,
    text: "Strong coastal winds erode cliffs.",
    accent: "uk",
    kind: "ex2",
  });
});
