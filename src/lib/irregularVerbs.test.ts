import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  IRREGULAR_PATTERNS,
  IRREGULAR_VERBS,
  countIrregularPatterns,
  filterIrregularVerbs,
  lookupIrregularVerb,
  matchesVerbForm,
  primaryVerbForm,
} from "./irregularVerbs";

test("IRREGULAR_VERBS has >= 140 unique verbs with valid forms and patterns", () => {
  assert.ok(IRREGULAR_VERBS.length >= 140, `Expected >= 140 irregular verbs, got ${IRREGULAR_VERBS.length}`);
  const seen = new Set<string>();
  for (const verb of IRREGULAR_VERBS) {
    assert.ok(verb.v1.length > 0);
    assert.ok(verb.v2.length > 0);
    assert.ok(verb.v3.length > 0);
    assert.ok(verb.vi.length > 0);
    assert.equal(seen.has(verb.v1), false, `Duplicate base verb: ${verb.v1}`);
    seen.add(verb.v1);

    const p1 = verb.v1;
    const p2 = primaryVerbForm(verb.v2);
    const p3 = primaryVerbForm(verb.v3);
    if (verb.pattern === "AAA") {
      assert.ok(p1 === p2 && p2 === p3, `Expected AAA for ${verb.v1}, got ${p1}/${p2}/${p3}`);
    } else if (verb.pattern === "ABA") {
      assert.ok(p1 === p3 && p1 !== p2, `Expected ABA for ${verb.v1}, got ${p1}/${p2}/${p3}`);
    } else if (verb.pattern === "ABB") {
      assert.ok(p1 !== p2 && p2 === p3, `Expected ABB for ${verb.v1}, got ${p1}/${p2}/${p3}`);
    } else {
      assert.ok(p1 !== p3 && p2 !== p3, `Expected ABC for ${verb.v1}, got ${p1}/${p2}/${p3}`);
    }
  }
});

test("IRREGULAR_VERBS covers every past and past-participle form used by grammar.ts", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const grammarSrc = fs.readFileSync(path.resolve(here, "./grammar.ts"), "utf8");
  const pastMatch = grammarSrc.match(/const IRREG_PAST = new Set\(\s*"([^"]+)"/);
  const ppMatch = grammarSrc.match(/const PAST_PARTICIPLE_LIST =\s*"([^"]+)"/);
  assert.ok(pastMatch && ppMatch);

  const allForms = new Set<string>();
  for (const v of IRREGULAR_VERBS) {
    for (const part of [v.v1, ...v.v2.split("/"), ...v.v3.split("/")]) {
      allForms.add(part.trim().toLowerCase());
    }
  }

  for (const form of pastMatch[1].split(" ")) {
    assert.equal(allForms.has(form), true, `Missing IRREG_PAST form '${form}' in IRREGULAR_VERBS`);
  }
  for (const form of ppMatch[1].split(" ")) {
    assert.equal(allForms.has(form), true, `Missing PAST_PARTICIPLE_LIST form '${form}' in IRREGULAR_VERBS`);
  }
});

test("filterIrregularVerbs searches V1/V2/V3/Vietnamese (diacritics-tolerant) and pattern groups", () => {
  const counts = countIrregularPatterns(IRREGULAR_VERBS);
  const sum = IRREGULAR_PATTERNS.reduce((acc, p) => acc + counts[p.id], 0);
  assert.equal(sum, IRREGULAR_VERBS.length);

  assert.equal(filterIrregularVerbs(IRREGULAR_VERBS, "went").some((v) => v.v1 === "go"), true);
  assert.equal(filterIrregularVerbs(IRREGULAR_VERBS, "written").some((v) => v.v1 === "write"), true);
  assert.equal(filterIrregularVerbs(IRREGULAR_VERBS, "uong").some((v) => v.v1 === "drink"), true);
  assert.equal(filterIrregularVerbs(IRREGULAR_VERBS, "thức dậy").some((v) => v.v1 === "wake"), true);

  const onlyAba = filterIrregularVerbs(IRREGULAR_VERBS, "", "ABA");
  assert.ok(onlyAba.length >= 3);
  assert.equal(onlyAba.every((v) => v.pattern === "ABA"), true);
});

test("lookupIrregularVerb and matchesVerbForm handle case and slash variants", () => {
  const be = lookupIrregularVerb("Be");
  assert.ok(be);
  assert.equal(matchesVerbForm("was", be.v2), true);
  assert.equal(matchesVerbForm("WERE", be.v2), true);
  assert.equal(matchesVerbForm("was / were", be.v2), true);
  assert.equal(matchesVerbForm("is", be.v2), false);
  assert.equal(matchesVerbForm("been", be.v3), true);
  const get = lookupIrregularVerb("get");
  assert.ok(get);
  assert.equal(matchesVerbForm("got", get.v3), true);
  assert.equal(matchesVerbForm("gotten", get.v3), true);
  assert.equal(matchesVerbForm("", get.v2), false);
  assert.equal(lookupIrregularVerb("library"), undefined);
});

test("Safari/WebKit compliance: zero regex lookbehind in irregularVerbs.ts", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const content = fs.readFileSync(path.resolve(here, "./irregularVerbs.ts"), "utf8");
  assert.equal(content.includes("(?<!"), false);
  assert.equal(content.includes("(?<="), false);
});
