#!/usr/bin/env node
/**
 * Answer the question the owner had to answer twice with a screenshot: does the inline
 * typing card ever print the answer, and does everything still fit inside the card?
 *
 * It drives a real Chrome against a served build (default `ban_do_tieng_anh.cmd`, i.e.
 * http://localhost:5188) and checks the promise the feature makes:
 *
 *   1. opening the card shows length and punctuation only, never a letter of the target;
 *   2. a wrong keystroke shows the learner's own letter, not the expected one;
 *   3. finishing the sentence does NOT paint the answer across the card;
 *   4. "Xem câu" / "Đáp án" is the one deliberate way to print the target;
 *   5. nothing the card draws is outside the card, and the "Chính xác" tick is visible.
 *
 * Usage: node scripts/ui-check.mjs [--url <url>] [--browser chrome|msedge] [--quiet]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const require = createRequire(`${root}/package.json`);
const { chromium } = require("playwright");

const argv = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const url = argOf("--url", "http://localhost:5188");
const channel = argOf("--browser", "chrome");
const quiet = argv.includes("--quiet");

const SENTENCES = JSON.parse(
  fs.readFileSync(path.join(root, "public/atlas/sentences-daily.json"), "utf8"),
);
const SENTENCE_WORD = "cathedral";
const SENTENCE = SENTENCES[SENTENCE_WORD][0];
const SENTENCE_VI = SENTENCES[SENTENCE_WORD][1];
const WORD = "library";

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  if (!quiet) console.log(`${ok ? "ok  " : "FAIL"}  ${name}${detail ? `  - ${detail}` : ""}`);
};

/** Letters of the target that the card must not be showing. */
const lettersOf = (text) => new Set(text.toLowerCase().match(/[a-z]/g) ?? []);

const maskedOnly = (promptText, target) => {
  // Everything the prompt may show before the learner has typed: masks, spaces, punctuation.
  if (/[A-Za-z0-9]/.test(promptText)) return false;
  const allowed = new Set(["·", " ", "'", "’", ",", ".", "?", "!", "-", ":"]);
  return [...promptText].every((ch) => allowed.has(ch)) && promptText.length >= target.length - 2;
};

/** The element that visually holds the card: a grid tile or a list row. */
const CARD = ".tile, .row";

const cardText = (page) =>
  page.evaluate((sel) => document.querySelector(sel)?.textContent ?? "", CARD);

async function run(browser, { width, height, view, mode, query }, checks) {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  const params = new URLSearchParams();
  if (mode) params.set("mode", mode);
  if (query) params.set("q", query);
  if (view) params.set("view", view);
  await page.goto(`${url}/#/atlas?${params.toString()}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.waitForSelector(`${CARD}, .onboard`, { timeout: 90_000 });
  if (await page.locator(".onboard").count()) await page.locator(".onboard .btn-xl").click();
  await page.waitForSelector(CARD, { timeout: 90_000 });
  await page.waitForSelector(`${CARD}[data-sentences-ready="1"]`, { timeout: 90_000 });
  await page.locator('[aria-label^="Luyện gõ"]').first().click();
  await page.waitForSelector(".tile-typing-header, .row-typing-hint", { timeout: 30_000 });
  await page.waitForTimeout(200);
  await checks(page, pageErrors);
  await context.close();
}

const promptText = (page) =>
  page.evaluate(
    () => document.querySelector(".tile-typing-prompt, .row-typing-prompt")?.textContent ?? null,
  );

const overflow = (page) =>
  page.evaluate((sel) => {
    const card = document.querySelector(sel);
    if (!card) return null;
    const bottom = card.getBoundingClientRect().bottom;
    let worst = -Infinity;
    let worstName = "";
    for (const s of [".tile-typing-hint", ".tile-typing-done", ".tile-typing-prompt",
      ".tile-typing-done-line", ".tile-typing-close", ".tile-typing-reveal",
      ".row-typing-hint", ".row-typing-done", ".row-typing-prompt",
      ".row-typing-done-line", ".row-typing-reveal"]) {
      for (const el of document.querySelectorAll(s)) {
        const r = el.getBoundingClientRect();
        if (r.height <= 0) continue;
        if (r.bottom - bottom > worst) {
          worst = r.bottom - bottom;
          worstName = s;
        }
      }
    }
    return { overflow: Math.round(worst), worstName, cardH: Math.round(card.getBoundingClientRect().height) };
  }, CARD);

const tickInside = (page) =>
  page.evaluate((sel) => {
    const card = document.querySelector(sel);
    const tick = document.querySelector(".tile-typing-done, .row-typing-done");
    if (!card || !tick) return null;
    const c = card.getBoundingClientRect();
    const t = tick.getBoundingClientRect();
    return t.bottom <= c.bottom + 1 && t.top >= c.top - 1 && t.width > 0;
  }, CARD);

/** The same promises for a sentence card and for a one-word card. */
async function typingChecks(page, pageErrors, { target, forbiddenHint, expectGrammar, isList, label }) {
  const hintText = await page.evaluate(
    () => document.querySelector(".tile-typing-hint, .row-typing-hint")?.textContent?.trim() ?? "",
  );
  check(`${label}: opens with audio button only (no translated hint)`, hintText.includes("Nghe") && (!forbiddenHint || !hintText.includes(forbiddenHint.slice(0, 12))), JSON.stringify(hintText));

  const opened = await promptText(page);
  check(`${label}: opens masked`, maskedOnly(opened, target), JSON.stringify(opened?.slice(0, 24)));
  check(`${label}: opens with no target letter`, ![...lettersOf(target)].some((c) => opened?.toLowerCase().includes(c)));

  const fitOpen = await overflow(page);
  check(`${label}: open state fits the card`, fitOpen !== null && fitOpen.overflow <= 1, JSON.stringify(fitOpen));

  // A deliberately wrong first character immediately clears to start + hides target.
  await page.locator("input.tile-typing-input, input.row-typing-input").first().focus();
  await page.keyboard.type("q");
  await page.waitForTimeout(200);
  const afterWrongVal = await page.locator("input.tile-typing-input, input.row-typing-input").first().inputValue();
  const promptAfterWrong = await promptText(page);
  const errBanner = (await page.locator(".tile-typing-error, .row-typing-error").first().textContent()) ?? "";
  check(`${label}: wrong keystroke clears input back to start`, afterWrongVal === "" && maskedOnly(promptAfterWrong, target), JSON.stringify({ afterWrongVal, errBanner }));
  check(
    `${label}: wrong notice names own letter and keeps target hidden`,
    errBanner.includes("'q'") && !lettersOf(target).has(errBanner.toLowerCase()),
  );

  // Finish it.
  await page.evaluate(() => {
    const input = document.querySelector("input.tile-typing-input, input.row-typing-input");
    input?.blur();
  });
  await page.locator("input.tile-typing-input, input.row-typing-input").first().fill(target);
  await page.waitForTimeout(400);
  const text = await cardText(page);
  check(`${label}: finishing does not print the target on the card`, !text.includes(target), text.replace(/\s+/g, " ").slice(0, 60));
  check(`${label}: finishing announces itself`, (await tickInside(page)) === true);
  check(`${label}: the tick is not clipped`, await page.locator(".tile-typing-done, .row-typing-done").first().isVisible());
  if (expectGrammar) {
    const grammarBtns = await page.locator(".tile-grammar-btn").count();
    check(`${label}: shows 6 daily grammar choices`, grammarBtns === 6, `count=${grammarBtns}`);
    if (!isList) {
      const grammarFit = await page.evaluate(() => {
        const card = document.querySelector(".tile");
        const box = document.querySelector(".tile-grammar-box");
        if (!card || !box) return null;
        return Math.round(box.getBoundingClientRect().bottom - card.getBoundingClientRect().bottom);
      });
      check(`${label}: daily grammar quiz fits inside card`, grammarFit !== null && grammarFit <= 1, `delta=${grammarFit}`);
    }
  }
  const fitDone = await overflow(page);
  check(`${label}: finished state fits the card`, fitDone !== null && fitDone.overflow <= 1, JSON.stringify(fitDone));

  // The explicit route still prints it.
  const reveal = page.locator(".tile-typing-reveal, .row-typing-reveal").first();
  await reveal.click();
  await page.waitForTimeout(300);
  const shown = await promptText(page);
  const norm = (s) => (s ?? "").replace(/\s+/g, " ").trim();
  check(`${label}: "Xem câu" prints the target on request`, norm(shown) === norm(target), JSON.stringify(shown?.slice(0, 30)));

  check(`${label}: no page errors`, pageErrors.length === 0, pageErrors.slice(0, 2).join(" | "));
}

let browser;
let server = null;

/** Is the app already being served? Then --serve has nothing to do. */
async function reachable(u, timeoutMs = 1500) {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(u, { signal: ctrl.signal });
    clearTimeout(t);
    return res.ok;
  } catch {
    return false;
  }
}

if (argv.includes("--serve") && !(await reachable(url))) {
  if (!fs.existsSync(path.join(root, "dist/index.html"))) {
    console.error("[ui-check] no built app. Run: dan_chu\\ban_do_tieng_anh.cmd -Build");
    process.exit(2);
  }
  server = spawn(
    process.execPath,
    [path.join(root, "node_modules/vite/bin/vite.js"), "preview", "--port", "5188", "--strictPort"],
    { cwd: root, stdio: "ignore" },
  );
  const deadline = Date.now() + 40_000;
  let up = false;
  while (Date.now() < deadline) {
    if (await reachable(url)) {
      up = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  if (!up) {
    console.error("[ui-check] the preview server did not come up");
    server.kill();
    process.exit(2);
  }
}

try {
  browser = await chromium.launch({ channel });
} catch (err) {
  console.error(`[ui-check] cannot launch ${channel}: ${err.message.split("\n")[0]}`);
  server?.kill();
  process.exit(2);
}

try {
  await run(browser, { width: 390, height: 844, mode: "daily", query: SENTENCE_WORD }, (page, errs) =>
    typingChecks(page, errs, { target: SENTENCE, forbiddenHint: SENTENCE_VI, expectGrammar: true, isList: false, label: "sentence 390px" }));
  await run(browser, { width: 1280, height: 900, mode: "daily", query: SENTENCE_WORD }, (page, errs) =>
    typingChecks(page, errs, { target: SENTENCE, forbiddenHint: SENTENCE_VI, expectGrammar: true, isList: false, label: "sentence 1280px" }));
  await run(browser, { width: 1280, height: 900, view: "list", mode: "daily", query: SENTENCE_WORD }, (page, errs) =>
    typingChecks(page, errs, { target: SENTENCE, forbiddenHint: SENTENCE_VI, expectGrammar: true, isList: true, label: "sentence list" }));
  await run(browser, { width: 1280, height: 900, query: WORD }, (page, errs) =>
    typingChecks(page, errs, { target: WORD, forbiddenHint: "", expectGrammar: false, isList: false, label: "word" }));

  // Verify mode=daily persists across topic/POS filters and Arena renders cleanly
  const navCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const navPage = await navCtx.newPage();
  const navErrors = [];
  navPage.on("pageerror", (e) => navErrors.push(e.message));
  await navPage.goto(`${url}/#/atlas?mode=daily`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await navPage.waitForSelector(`${CARD}, .onboard`, { timeout: 90_000 });
  if (await navPage.locator(".onboard").count()) await navPage.locator(".onboard .btn-xl").click();
  await navPage.waitForSelector('[aria-label="Chủ đề"] .chip-btn', { timeout: 30_000 });
  await navPage.locator('[aria-label="Chủ đề"] .chip-btn').nth(1).click();
  await navPage.waitForTimeout(200);
  check("mode=daily persists after topic change", navPage.url().includes("mode=daily"), navPage.url());
  await navPage.locator('[aria-label="Từ loại"] .chip-btn').nth(1).click();
  await navPage.waitForTimeout(200);
  check("POS filter appends pos=v and keeps mode=daily", navPage.url().includes("pos=v") && navPage.url().includes("mode=daily"), navPage.url());
  await navPage.locator('[aria-label="Từ loại"] .chip-btn').first().click();
  await navPage.locator('[aria-label="Chủ đề"] .chip-btn').first().click();
  await navPage.locator('[aria-label="Ngữ pháp"] .chip-btn').nth(1).click();
  await navPage.waitForTimeout(300);
  const gUrl = navPage.url();
  const gCountText = (await navPage.locator(".result-count").first().textContent()) || "";
  check("Grammar filter selects wh_question in mode=daily with matching daily cards", gUrl.includes("grammar=wh_question") && gUrl.includes("mode=daily") && !gCountText.startsWith("0 "), `${gUrl} | ${gCountText}`);

  // Verify X does NOT hide completed card (stays dimmed), grammar is unpenalized, wrong sentence clears & demotes on 4th miss, and draggable 0..7 bar works
  await navPage.goto(`${url}/#/atlas?q=${encodeURIComponent(WORD)}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await navPage.waitForSelector(".tile .card-freq-rail input[type='range']", { timeout: 30_000 });
  const barRange = navPage.locator(".tile .card-freq-rail input[type='range']").first();
  await barRange.fill("5"); // jump to stage 4 (7 ngay -> value 5)
  await barRange.dispatchEvent("change");
  await navPage.waitForTimeout(150);
  const afterBarLabel = await navPage.locator(".tile .card-freq-label").first().textContent();
  const staysDimmed = await navPage.locator(".tile.is-mem-done").count();
  check("Frequency bar 0..7 updates card schedule and keeps card dimmed inline", afterBarLabel?.includes("7 ngày") && staysDimmed >= 1, `${afterBarLabel} / dimmed=${staysDimmed}`);

  await navPage.locator('[aria-label^="Luyện gõ"]').first().click();
  await navPage.waitForSelector("input.tile-typing-input", { timeout: 10_000 });
  // Type valid prefix "lib", then wrong single char 'x' -> must wipe input to "" immediately (miss 1..3)
  for (let m = 1; m <= 3; m += 1) {
    await navPage.locator("input.tile-typing-input").first().focus();
    await navPage.keyboard.type("libx");
    await navPage.waitForTimeout(80);
  }
  const err3 = await navPage.locator(".tile-typing-error").first().textContent();
  const clearedAfterWrong = await navPage.locator("input.tile-typing-input").first().inputValue();
  const labelAfter3 = await navPage.locator(".tile .card-freq-label").first().textContent();
  await navPage.keyboard.type("x");
  await navPage.waitForTimeout(80);
  const err4 = await navPage.locator(".tile-typing-error").first().textContent();
  check("Wrong char wipes input to char 0 and demotes only on 4th miss", clearedAfterWrong === "" && !!err3?.includes("3/3") && !!labelAfter3?.includes("Sai 3/3") && !!err4?.includes("Sai quá 3 lần"), `${err3} -> ${err4}`);

  // Pass word and press X: card must remain visible & dimmed (not vanish)
  await navPage.locator("input.tile-typing-input").first().fill(WORD);
  await navPage.waitForTimeout(200);
  await navPage.locator(".tile-typing-close").first().click();
  await navPage.waitForTimeout(200);
  const countAfterClose = await navPage.locator(".tile").count();
  const dimmedAfterClose = await navPage.locator(".tile.is-mem-done").count();
  check("Clicking X keeps completed card visible in dimmed state", countAfterClose >= 1 && dimmedAfterClose >= 1, `tiles=${countAfterClose}, dimmed=${dimmedAfterClose}`);

  // Optional grammar on Câu Hàng ngày: picking wrong option does NOT penalize card misses
  await navPage.goto(`${url}/#/atlas?mode=daily&q=${encodeURIComponent(SENTENCE_WORD)}`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await navPage.waitForSelector('.tile[data-sentences-ready="1"]', { timeout: 30_000 });
  await navPage.locator('[aria-label^="Luyện gõ"]').first().click();
  await navPage.waitForSelector("input.tile-typing-input", { timeout: 10_000 });
  await navPage.locator("input.tile-typing-input").first().fill(SENTENCE);
  await navPage.waitForTimeout(200);
  const grammarChoices = await navPage.locator(".tile-grammar-btn").count();
  for (let i = 0; i < grammarChoices; i += 1) {
    const btnsNow = await navPage.locator(".tile-grammar-btn").count();
    if (btnsNow <= i) break;
    const cls = (await navPage.locator(".tile-grammar-btn").nth(i).getAttribute("class")) || "";
    if (!cls.includes("is-wrong")) {
      await navPage.locator(".tile-grammar-btn").nth(i).click();
      await navPage.waitForTimeout(80);
    }
  }
  const grammarBanner = await navPage.locator(".tile-grammar-box").first().textContent();
  const freqLabelDaily = await navPage.locator(".tile .card-freq-label").first().textContent();
  check("Daily grammar choices never record Sai misses on card memory", !grammarBanner?.includes("Sai ") && !freqLabelDaily?.includes("Sai "), `${grammarBanner} | ${freqLabelDaily}`);

  await navPage.goto(`${url}/#/arena`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await navPage.waitForSelector(".arena-page", { timeout: 30_000 });
  await navPage.locator('.arena-choice-card', { hasText: 'P2P Trực tiếp' }).click();
  await navPage.waitForTimeout(150);
  const p2pReady = !(await navPage.locator('.arena-warn-box').count());
  check("Arena P2P card active without placeholder warning", p2pReady);
  check("Arena route renders with animal badge and zero errors", (await navPage.locator(".arena-avatar").count()) >= 1 && navErrors.length === 0, navErrors.join(" | "));
  await navCtx.close();

  // Verify AmbiencePicker "Nhạc của bạn" opens, adds URL track cleanly, and fits on 390px mobile
  const ambCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const ambPage = await ambCtx.newPage();
  const ambErrors = [];
  ambPage.on("pageerror", (e) => ambErrors.push(e.message));
  await ambPage.goto(`${url}/#/`, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await ambPage.waitForSelector(".amb-btn, .onboard", { timeout: 30_000 });
  if (await ambPage.locator(".onboard").count()) await ambPage.locator(".onboard .btn-xl").click();
  await ambPage.locator(".amb-btn").click();
  await ambPage.waitForSelector('.amb-tabs [role="tab"]', { timeout: 10_000 });
  await ambPage.locator('.amb-tabs [role="tab"]').nth(1).click();
  await ambPage.waitForSelector(".amb-url-input", { timeout: 10_000 });
  await ambPage.locator(".amb-url-input").fill("https://example.com/study-lofi.mp3");
  await ambPage.locator(".amb-url-add").click();
  await ambPage.waitForSelector(".amb-track", { timeout: 10_000 });
  const popFit = await ambPage.evaluate(() => {
    const r = document.querySelector(".amb-pop")?.getBoundingClientRect();
    return r ? { left: Math.round(r.left), right: Math.round(r.right), vw: document.documentElement.clientWidth } : null;
  });
  check("Custom music tab adds track and fits 390px viewport", !!popFit && popFit.left >= 0 && popFit.right <= popFit.vw + 1 && ambErrors.length === 0, JSON.stringify(popFit));
  await ambCtx.close();
} finally {
  await browser.close();
  server?.kill();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  for (const f of failed) console.log(`  FAIL ${f.name}${f.detail ? ` - ${f.detail}` : ""}`);
  process.exit(1);
}
console.log("UI CHECK OK");
