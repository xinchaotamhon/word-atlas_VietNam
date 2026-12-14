import assert from "node:assert/strict";
import { test } from "node:test";
import type { Entry } from "../atlas/types";
import { buildWordPronounceItems, typingHelpMessage } from "./practiceHelpers";

const SAMPLE_ENTRY: Entry = {
  id: "library",
  w: "library",
  uk: "/ˈlaɪbrəri/",
  us: "/ˈlaɪbreri/",
  senses: [{ pos: "n.", zh: "Thư viện", en: "A room or building containing books" }],
  ex: [{ en: "I borrowed three books from the library.", zh: "Tôi mượn ba cuốn sách từ thư viện." }],
  col: [],
  fam: [],
  syn: [],
  ant: [],
  tip: "",
  cefr: "A1",
  topic: "education",
  m: 31,
};

test("typingHelpMessage distinguishes word completion reveal from sentence grammar gating", () => {
  assert.equal(typingHelpMessage(false, false, "word").includes("IPA"), true);
  assert.equal(typingHelpMessage(true, false, "word").includes("Enter"), true);
  assert.equal(typingHelpMessage(true, false, "sentence").includes("6 kiểu ngữ pháp"), true);
  assert.equal(typingHelpMessage(true, true, "dictation").includes("Enter"), true);
});

test("buildWordPronounceItems returns both UK and US IPA specs prioritized by accent", () => {
  const ukFirst = buildWordPronounceItems(SAMPLE_ENTRY, "uk");
  assert.deepEqual(
    ukFirst.map((i) => i.accent),
    ["uk", "us"],
  );
  assert.equal(ukFirst[0].ipa, "/ˈlaɪbrəri/");
  assert.equal(ukFirst[1].ipa, "/ˈlaɪbreri/");

  const usFirst = buildWordPronounceItems(SAMPLE_ENTRY, "us");
  assert.deepEqual(
    usFirst.map((i) => i.accent),
    ["us", "uk"],
  );

  const ukOnly = buildWordPronounceItems({ ...SAMPLE_ENTRY, us: "" }, "us");
  assert.deepEqual(ukOnly, [{ accent: "uk", label: "UK", ipa: "/ˈlaɪbrəri/" }]);

  const noIpa = buildWordPronounceItems({ ...SAMPLE_ENTRY, uk: "", us: "" }, "uk");
  assert.deepEqual(noIpa, [{ accent: "uk", label: "UK", ipa: "" }]);
});
