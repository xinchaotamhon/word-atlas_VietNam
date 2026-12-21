import { useSyncExternalStore } from "react";
import type { Accent } from "../atlas/types";
import type { CardState, Grade } from "./srs";
import {
  type CardMemory,
  MAX_CARD_STAGE,
  clampPace,
  clampStage,
  missCardMemory,
  passCardMemory,
  setCardStage,
  tuneCardMemory,
} from "./cardMemory";
import { idbGet, idbSet } from "./idb";
import {
  dayKey,
  isProgressEmpty,
  mergeProgress,
  progressSignature,
  type BackupEnvelope,
} from "./progressSync";

export { dayKey };

export type QuizKind = "meaning" | "picture" | "listen" | "spell";
export type Step = { id: string; kind: "intro" } | { id: string; kind: QuizKind; retry?: boolean; options?: string[] };

export interface ActiveSession {
  id: string;
  started: number;
  steps: Step[];
  index: number;
  /** First-attempt grade per word; retries never change it. */
  graded: Record<string, Grade>;
  newIds: string[];
  reviewIds: string[];
  /** Answer shown but not yet continued; survives reload without double counting. */
  pending?: { correct: boolean; value: string };
  finished?: number;
}

export interface DayStat {
  n: number; // new words met
  r: number; // graded reviews (first attempts)
  c: number; // correct first attempts
  t: number; // active seconds
}

export interface TypingRound {
  at: number;
  mode: "word" | "sentence" | "dictation" | "compose";
  items: number;
  wpm: number;
  accuracy: number;
}

export interface Progress {
  version: 2;
  datasetId: string;
  cards: Record<string, CardState>;
  /** Per-card spaced memory (6h -> 1 -> 2 -> 4 -> 7 -> 15 -> 30 days) for Atlas cards. */
  atlasMemory: Record<string, CardMemory>;
  bookmarks: string[];
  days: Record<string, DayStat>;
  typing: TypingRound[];
  session: ActiveSession | null;
  /** Rolling list of recent mistakes, newest first. */
  mistakes: string[];
}

export interface Settings {
  accent: Accent;
  autoplay: boolean;
  dailyNew: number;
  goalMode: "words" | "time";
  dailyMinutes: number;
  retention: number;
  theme: "system" | "light" | "dark";
  sfx: boolean;
  spell: boolean;
  startLevel: number;
  onboarded: boolean;
  dataset: "open" | "private";
  ambience: "off" | "stars" | "rain" | "sea" | "forest" | "fire" | "voyage" | "cafe";
  ambienceVolume: number;
  /** Asked once, ever: the learner agreed that the voice goes to the browser's speech service. */
  sayConsent: boolean;
  /** Hide every illustration, so a card can be recalled with no picture as a cue. */
  hideArt: boolean;
}

export const defaultSettings: Settings = {
  accent: "uk",
  autoplay: true,
  dailyNew: 10,
  goalMode: "words",
  dailyMinutes: 30,
  retention: 0.9,
  theme: "light",
  sfx: true,
  spell: true,
  startLevel: 0,
  onboarded: false,
  dataset: "open",
  ambience: "stars",
  ambienceVolume: 0.45,
  hideArt: false,
  sayConsent: false,
};

export const emptyProgress = (datasetId: string): Progress => ({
  version: 2,
  datasetId,
  cards: {},
  atlasMemory: {},
  bookmarks: [],
  days: {},
  typing: [],
  session: null,
  mistakes: [],
});

const SETTINGS_KEY = "word-atlas:settings";
const progressKey = (id: string) => `word-atlas:v2:${id}`;

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/* ---------- validation (backups and stored data are untrusted) ---------- */

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown, lo = -Infinity, hi = Infinity) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

function validCard(v: unknown): v is CardState {
  return (
    isObj(v) &&
    num(v.due, 0) &&
    num(v.s, 0) &&
    num(v.d, 0, 11) &&
    num(v.el, 0) &&
    num(v.sd, 0) &&
    num(v.ls, 0) &&
    num(v.reps, 0) &&
    num(v.lapses, 0) &&
    [0, 1, 2, 3].includes(v.st as number) &&
    (v.last === undefined || num(v.last, 0)) &&
    num(v.seen, 0)
  );
}

function validCardMemory(v: unknown): v is CardMemory {
  return (
    isObj(v) &&
    num(v.stage, 0, MAX_CARD_STAGE) &&
    num(v.due, 0) &&
    num(v.pace, 0.25, 2) &&
    num(v.misses, 0, 10) &&
    num(v.reps, 0) &&
    num(v.last, 0)
  );
}

export function sanitizeProgress(v: unknown, datasetId: string): Progress {
  const out = emptyProgress(datasetId);
  if (!isObj(v) || (v.version !== 2 && v.version !== 3)) return out;
  if (isObj(v.cards)) for (const [k, c] of Object.entries(v.cards)) if (validCard(c)) out.cards[k] = c;
  if (isObj(v.atlasMemory))
    for (const [k, m] of Object.entries(v.atlasMemory))
      if (validCardMemory(m))
        out.atlasMemory[k] = {
          stage: clampStage(m.stage),
          due: m.due,
          pace: clampPace(m.pace),
          misses: Math.round(m.misses),
          reps: Math.round(m.reps),
          last: m.last,
        };
  if (Array.isArray(v.bookmarks)) out.bookmarks = v.bookmarks.filter((x): x is string => typeof x === "string").slice(0, 20000);
  if (Array.isArray(v.mistakes)) out.mistakes = v.mistakes.filter((x): x is string => typeof x === "string").slice(0, 300);
  if (isObj(v.days))
    for (const [k, d] of Object.entries(v.days))
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && isObj(d) && num(d.n, 0) && num(d.r, 0) && num(d.c, 0) && num(d.t, 0))
        out.days[k] = { n: d.n as number, r: d.r as number, c: d.c as number, t: d.t as number };
  if (Array.isArray(v.typing))
    out.typing = v.typing
      .filter(
        (t): t is TypingRound =>
          isObj(t) && num(t.at, 0) && ["word", "sentence", "dictation", "compose"].includes(t.mode as string) && num(t.items, 0) && num(t.wpm, 0, 400) && num(t.accuracy, 0, 100),
      )
      .slice(-500);
  const s = v.session;
  if (isObj(s) && typeof s.id === "string" && Array.isArray(s.steps) && num(s.index, 0) && isObj(s.graded))
    out.session = s as unknown as ActiveSession;
  return out;
}

export function sanitizeSettings(v: unknown): Settings {
  const s = { ...defaultSettings };
  if (!isObj(v)) return s;
  if (v.accent === "uk" || v.accent === "us") s.accent = v.accent;
  if (typeof v.autoplay === "boolean") s.autoplay = v.autoplay;
  if (num(v.dailyNew, 0, 100)) s.dailyNew = Math.round(v.dailyNew as number);
  if (v.goalMode === "words" || v.goalMode === "time") s.goalMode = v.goalMode;
  if (num(v.dailyMinutes, 10, 240)) s.dailyMinutes = Math.round(v.dailyMinutes as number);
  if (num(v.retention, 0.7, 0.97)) s.retention = v.retention as number;
  if (v.theme === "system" || v.theme === "light" || v.theme === "dark") s.theme = v.theme;
  if (typeof v.sfx === "boolean") s.sfx = v.sfx;
  if (typeof v.spell === "boolean") s.spell = v.spell;
  if (num(v.startLevel, 0, 5)) s.startLevel = Math.round(v.startLevel as number);
  if (typeof v.onboarded === "boolean") s.onboarded = v.onboarded;
  if (v.dataset === "open" || v.dataset === "private") s.dataset = v.dataset;
  if (["off", "stars", "rain", "sea", "forest", "fire", "voyage", "cafe"].includes(v.ambience as string)) s.ambience = v.ambience as Settings["ambience"];
  if (num(v.ambienceVolume, 0, 1)) s.ambienceVolume = v.ambienceVolume as number;
  if (typeof v.hideArt === "boolean") s.hideArt = v.hideArt;
  if (typeof v.sayConsent === "boolean") s.sayConsent = v.sayConsent;
  return s;
}

/* ---------- store ---------- */

export type FlushReason = "save" | "import" | "reset";

interface State {
  progress: Progress;
  settings: Settings;
  saveError: boolean;
}

let state: State = {
  progress: emptyProgress("word-atlas-open"),
  settings: sanitizeSettings(read(SETTINGS_KEY)),
  saveError: false,
};
const listeners = new Set<() => void>();
const flushListeners = new Set<(reason: FlushReason, snapshot: State) => void>();
const datasetListeners = new Set<(datasetId: string) => void>();
let saveTimer: number | undefined;
/** Only write when this tab changed something, so idle tabs never clobber newer data. */
let dirty = false;
/** Progress is written only after it has been read from storage for this dataset. */
let loadedId: string | null = null;

function emit() {
  listeners.forEach((l) => l());
}

export function subscribeFlush(l: (reason: FlushReason, snapshot: State) => void): () => void {
  flushListeners.add(l);
  return () => {
    flushListeners.delete(l);
  };
}

export function subscribeDatasetLoaded(l: (datasetId: string) => void): () => void {
  datasetListeners.add(l);
  return () => {
    datasetListeners.delete(l);
  };
}

function scheduleSave() {
  dirty = true;
  if (typeof window === "undefined") return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => flush("save"), 250);
}

async function hydrateFromIdb(datasetId: string) {
  if (typeof window === "undefined") return;
  const saved = await idbGet<unknown>(progressKey(datasetId));
  if (!saved || dirty || state.progress.datasetId !== datasetId || !isProgressEmpty(state.progress)) return;
  const restored = sanitizeProgress(saved, datasetId);
  if (isProgressEmpty(restored)) return;
  write(progressKey(datasetId), restored);
  state = { ...state, progress: restored };
  emit();
}

export function flush(reason: FlushReason = "save") {
  if (typeof window !== "undefined") window.clearTimeout(saveTimer);
  if (!dirty) return;
  dirty = false;
  const progressWritten = loadedId !== state.progress.datasetId || write(progressKey(state.progress.datasetId), state.progress);
  const settingsWritten = write(SETTINGS_KEY, state.settings);
  const ok = progressWritten && settingsWritten;
  if (loadedId === state.progress.datasetId) {
    void idbSet(progressKey(state.progress.datasetId), state.progress);
  }
  void idbSet(SETTINGS_KEY, state.settings);
  if (ok === state.saveError) {
    state = { ...state, saveError: !ok };
    emit();
  }
  const snapshot = state;
  flushListeners.forEach((l) => l(reason, snapshot));
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => flush("save"));
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush("save"));
  if (!read(SETTINGS_KEY)) {
    void idbGet<unknown>(SETTINGS_KEY).then((saved) => {
      if (!saved || dirty) return;
      const restored = sanitizeSettings(saved);
      write(SETTINGS_KEY, restored);
      state = { ...state, settings: restored };
      emit();
    });
  }
  // Another tab saved: adopt its data instead of keeping a stale copy.
  window.addEventListener("storage", (e) => {
    if (!e.newValue) return;
    try {
      if (e.key === SETTINGS_KEY) state = { ...state, settings: sanitizeSettings(JSON.parse(e.newValue)) };
      else if (e.key === progressKey(state.progress.datasetId))
        state = { ...state, progress: sanitizeProgress(JSON.parse(e.newValue), state.progress.datasetId) };
      else return;
      emit();
    } catch {
      /* ignore malformed writes */
    }
  });
}

export const store = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  useDataset(datasetId: string) {
    flush("save");
    state = { ...state, progress: sanitizeProgress(read(progressKey(datasetId)), datasetId) };
    loadedId = datasetId;
    emit();
    void hydrateFromIdb(datasetId).finally(() => {
      if (loadedId === datasetId) {
        datasetListeners.forEach((l) => l(datasetId));
      }
    });
  },
  progress(fn: (p: Progress) => Progress) {
    state = { ...state, progress: fn(state.progress) };
    emit();
    scheduleSave();
  },
  settings(patch: Partial<Settings>) {
    state = { ...state, settings: { ...state.settings, ...patch } };
    emit();
    scheduleSave();
  },
};

export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(store.subscribe, () => select(state), () => select(state));
}

export function bumpDay(p: Progress, patch: Partial<DayStat>): Progress {
  const k = dayKey();
  const d = p.days[k] ?? { n: 0, r: 0, c: 0, t: 0 };
  return {
    ...p,
    days: {
      ...p.days,
      [k]: { n: d.n + (patch.n ?? 0), r: d.r + (patch.r ?? 0), c: d.c + (patch.c ?? 0), t: d.t + (patch.t ?? 0) },
    },
  };
}

/** Record active study seconds into today's stats, clamped to 0..90 per step. */
export function recordStudySeconds(seconds: number): void {
  const clamped = Number.isFinite(seconds) ? Math.max(0, Math.min(90, Math.round(seconds))) : 0;
  store.progress((p) => bumpDay(p, { t: clamped }));
}

export function toggleBookmark(id: string) {
  store.progress((p) => ({
    ...p,
    bookmarks: p.bookmarks.includes(id) ? p.bookmarks.filter((x) => x !== id) : [id, ...p.bookmarks],
  }));
}

/** Advance a card's Atlas spaced-memory schedule and record the completed recall into today's DayStat/streak. */
export function passAtlasCard(id: string, customPace?: number): CardMemory {
  const now = Date.now();
  const prev = state.progress.atlasMemory[id];
  const isNewAtlas = !prev || prev.reps === 0;
  const next = passCardMemory(prev, now, customPace);
  store.progress((p) =>
    bumpDay(
      {
        ...p,
        atlasMemory: { ...p.atlasMemory, [id]: next },
      },
      { n: isNewAtlas ? 1 : 0, r: 1, c: 1 },
    ),
  );
  return next;
}

/** Record an Atlas card error; automatically demotes one stage after >3 misses (on the 4th miss). */
export function missAtlasCard(id: string): { memory: CardMemory; demoted: boolean } {
  const res = missCardMemory(state.progress.atlasMemory[id], Date.now());
  store.progress((p) => ({
    ...p,
    atlasMemory: { ...p.atlasMemory, [id]: res.memory },
  }));
  return res;
}

/** Directly set an individual card's spaced-review bar stop (0 = reset, 1..7 = 6h..30d). */
export function setAtlasCardStage(id: string, level: number): CardMemory | undefined {
  const next = setCardStage(state.progress.atlasMemory[id], level, Date.now());
  store.progress((p) => {
    const nextMemory = { ...p.atlasMemory };
    if (next) nextMemory[id] = next;
    else delete nextMemory[id];
    return { ...p, atlasMemory: nextMemory };
  });
  return next;
}

/** Adjust an individual card's spaced-review pace slider (0.25x .. 2.0x). */
export function tuneAtlasCard(id: string, pace: number): CardMemory {
  const next = tuneCardMemory(state.progress.atlasMemory[id], pace, Date.now());
  store.progress((p) => ({
    ...p,
    atlasMemory: { ...p.atlasMemory, [id]: next },
  }));
  return next;
}

/** Clear a card's hidden schedule so it immediately returns to the active deck. */
export function resetAtlasCard(id: string) {
  store.progress((p) => {
    if (!p.atlasMemory[id]) return p;
    const nextMemory = { ...p.atlasMemory };
    delete nextMemory[id];
    return { ...p, atlasMemory: nextMemory };
  });
}

/* ---------- backup ---------- */

export function exportBackupObject(): BackupEnvelope {
  flush("save");
  const { progress, settings } = state;
  return {
    app: "word-atlas",
    version: 2,
    exported: new Date().toISOString(),
    progress: { ...progress, session: null },
    settings,
  };
}

export function exportBackup() {
  return JSON.stringify(exportBackupObject(), null, 1);
}

function markDirty() {
  dirty = true;
}

function parseValidatedBackup(text: string): { ok: true; progress: Progress; settings: Settings } | { ok: false; error: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "Tập tin không phải định dạng JSON hợp lệ." };
  }
  if (!isObj(data) || data.app !== "word-atlas" || data.version !== 2 || !isObj(data.progress))
    return { ok: false, error: "Đây không phải bản sao lưu của Tự học Ngoại ngữ." };
  const id = state.progress.datasetId;
  if (data.progress.datasetId !== id) return { ok: false, error: "Bản sao lưu thuộc bộ từ vựng khác, vui lòng chuyển về đúng bộ từ vựng trước." };
  const progress = sanitizeProgress({ ...data.progress, session: null }, id);
  const settings = sanitizeSettings(data.settings);
  return { ok: true, progress, settings };
}

export function importBackup(text: string): { ok: true; cards: number } | { ok: false; error: string } {
  const parsed = parseValidatedBackup(text);
  if (!parsed.ok) return parsed;
  state = { ...state, progress: parsed.progress, settings: { ...parsed.settings, onboarded: true } };
  emit();
  markDirty();
  flush("import");
  return { ok: true, cards: Object.keys(parsed.progress.cards).length };
}

/** Non-destructively merge an external backup JSON into current state without discarding newer local reviews. */
export function mergeBackup(text: string): { ok: true; cards: number; addedCards: number; addedAtlas: number; changed: boolean } | { ok: false; error: string } {
  const parsed = parseValidatedBackup(text);
  if (!parsed.ok) return parsed;
  const localWasEmpty = isProgressEmpty(state.progress);
  const mergedProgress = mergeProgress(state.progress, parsed.progress);
  const baseSettings = localWasEmpty && !state.settings.onboarded ? parsed.settings : state.settings;
  const nextSettings: Settings = {
    ...baseSettings,
    onboarded: state.settings.onboarded || parsed.settings.onboarded || !isProgressEmpty(mergedProgress),
  };
  const changed = progressSignature(mergedProgress, nextSettings) !== progressSignature(state.progress, state.settings);
  const addedCards = Math.max(0, Object.keys(mergedProgress.cards).length - Object.keys(state.progress.cards).length);
  const addedAtlas = Math.max(0, Object.keys(mergedProgress.atlasMemory).length - Object.keys(state.progress.atlasMemory).length);
  if (!changed) {
    return { ok: true, cards: Object.keys(mergedProgress.cards).length, addedCards: 0, addedAtlas: 0, changed: false };
  }
  state = { ...state, progress: mergedProgress, settings: nextSettings };
  emit();
  markDirty();
  flush("import");
  return { ok: true, cards: Object.keys(mergedProgress.cards).length, addedCards, addedAtlas, changed: true };
}

export function resetProgress() {
  state = { ...state, progress: emptyProgress(state.progress.datasetId) };
  emit();
  markDirty();
  flush("reset");
}
