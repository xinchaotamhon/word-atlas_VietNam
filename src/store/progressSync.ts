import type { Atlas } from "../atlas/types";
import type { CardMemory } from "./cardMemory";
import { isMastered, type CardState } from "./srs";
import type { DayStat, Progress, Settings, TypingRound } from "./store";

export interface DailyProgressSummary {
  date: string;
  newCount: number;
  newGoal: number;
  reviewCount: number;
  correctCount: number;
  dueRemaining: number;
  streak: number;
  totalLearned: number;
  mastered: number;
  studySeconds: number;
  studyMinutes: number;
  goalMode: "words" | "time";
  dailyMinutesGoal: number;
  atlasCardsLearned: number;
  atlasDueRemaining: number;
  composeToday: number;
  dailyTargetMet: boolean;
}

export interface BackupEnvelope {
  app: "word-atlas";
  version: 2;
  exported: string;
  progress: Progress;
  settings: Settings;
}

export interface SyncMetaPacket {
  type: "sync_meta";
  transferId: string;
  totalChunks: number;
  totalBytes: number;
  checksum: string;
}

export interface SyncChunkPacket {
  type: "sync_chunk";
  transferId: string;
  index: number;
  data: string;
}

export interface SyncAckPacket {
  type: "sync_ack";
  transferId: string;
  ok: boolean;
  message?: string;
}

export type SyncWirePacket = SyncMetaPacket | SyncChunkPacket | SyncAckPacket;

const SYNC_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const SYNC_CHUNK_CHARS = 8000;
export const SYNC_MAX_CHUNKS = 256;

export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function isStudyDayActive(stat: { r?: number; t?: number } | undefined): boolean {
  if (!stat) return false;
  return (stat.r ?? 0) > 0 || (stat.t ?? 0) > 0;
}

/** Collect calendar day keys where the learner genuinely passed at least one Atlas card. */
export function atlasActiveDayKeys(atlasMemory?: Record<string, CardMemory>): Set<string> {
  const out = new Set<string>();
  if (!atlasMemory) return out;
  for (const mem of Object.values(atlasMemory)) {
    if (mem.reps > 0 && mem.last > 0) {
      out.add(dayKey(new Date(mem.last)));
    }
  }
  return out;
}

export function streakOf(
  days: Record<string, { r: number; t?: number }>,
  nowMs?: number,
  atlasMemory?: Record<string, CardMemory>,
): number {
  let n = 0;
  const atlasDays = atlasActiveDayKeys(atlasMemory);
  const isActive = (k: string) => isStudyDayActive(days[k]) || atlasDays.has(k);
  const d = nowMs !== undefined ? new Date(nowMs) : new Date();
  if (!isActive(dayKey(d))) d.setDate(d.getDate() - 1);
  while (isActive(dayKey(d))) {
    n += 1;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

function pickNewerCard(a: CardState, b: CardState): CardState {
  const aTime = a.last ?? a.seen;
  const bTime = b.last ?? b.seen;
  if (bTime !== aTime) return bTime > aTime ? b : a;
  if (b.reps !== a.reps) return b.reps > a.reps ? b : a;
  return b.seen > a.seen ? b : a;
}

function pickNewerCardMemory(a: CardMemory, b: CardMemory): CardMemory {
  if (b.last !== a.last) return b.last > a.last ? b : a;
  if (b.reps !== a.reps) return b.reps > a.reps ? b : a;
  return b.stage > a.stage ? b : a;
}

function dedupeStrings(items: string[], maxLen: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
      if (out.length >= maxLen) break;
    }
  }
  return out;
}

/** Merge two sanitized Progress trees monotonically without losing newer reviews or daily stats. */
export function mergeProgress(local: Progress, incoming: Progress): Progress {
  const cards: Record<string, CardState> = { ...local.cards };
  for (const [id, incCard] of Object.entries(incoming.cards)) {
    const cur = cards[id];
    cards[id] = cur ? pickNewerCard(cur, incCard) : incCard;
  }

  const atlasMemory: Record<string, CardMemory> = { ...local.atlasMemory };
  for (const [id, incMem] of Object.entries(incoming.atlasMemory)) {
    const cur = atlasMemory[id];
    atlasMemory[id] = cur ? pickNewerCardMemory(cur, incMem) : incMem;
  }

  const days: Record<string, DayStat> = { ...local.days };
  for (const [k, incDay] of Object.entries(incoming.days)) {
    const cur = days[k];
    if (!cur) {
      days[k] = { ...incDay };
    } else {
      days[k] = {
        n: Math.max(cur.n, incDay.n),
        r: Math.max(cur.r, incDay.r),
        c: Math.max(cur.c, incDay.c),
        t: Math.max(cur.t, incDay.t),
      };
    }
  }

  const bookmarks = dedupeStrings([...local.bookmarks, ...incoming.bookmarks], 20000);
  const mistakes = dedupeStrings([...local.mistakes, ...incoming.mistakes], 300);

  const typingSeen = new Set<string>();
  const typingMerged: TypingRound[] = [];
  for (const t of [...local.typing, ...incoming.typing]) {
    const sig = `${t.at}|${t.mode}|${t.items}|${t.wpm}|${t.accuracy}`;
    if (!typingSeen.has(sig)) {
      typingSeen.add(sig);
      typingMerged.push(t);
    }
  }
  typingMerged.sort((a, b) => a.at - b.at);

  return {
    version: 2,
    datasetId: local.datasetId,
    cards,
    atlasMemory,
    bookmarks,
    days,
    typing: typingMerged.slice(-500),
    session: local.session && !local.session.finished ? local.session : null,
    mistakes,
  };
}

export function isProgressEmpty(p: Progress): boolean {
  return (
    Object.keys(p.cards).length === 0 &&
    Object.keys(p.atlasMemory).length === 0 &&
    p.bookmarks.length === 0 &&
    Object.keys(p.days).length === 0 &&
    p.typing.length === 0
  );
}

/** Deterministic fingerprint of durable study state (ignores volatile active session / export timestamp). */
export function progressSignature(p: Progress, s: Settings): string {
  const cardEntries = Object.entries(p.cards)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([k, c]) => [k, c.due, c.reps, c.lapses, c.last ?? c.seen]);
  const memEntries = Object.entries(p.atlasMemory)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([k, m]) => [k, m.stage, m.due, m.reps, m.misses, m.last]);
  const dayEntries = Object.entries(p.days)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([k, d]) => [k, d.n, d.r, d.c, d.t]);
  return JSON.stringify({
    d: p.datasetId,
    c: cardEntries,
    m: memEntries,
    y: dayEntries,
    b: p.bookmarks,
    k: p.mistakes,
    t: p.typing,
    s,
  });
}

/** Compute non-secret daily progress snapshot for visible UI and ARIA/DOM verification. */
export function buildDailyProgressSummary(
  atlas: Atlas,
  progress: Progress,
  settings: Settings,
  nowMs = Date.now(),
): DailyProgressSummary {
  const date = dayKey(new Date(nowMs));
  const today = progress.days[date];
  const newCount = today?.n ?? 0;
  const reviewCount = today?.r ?? 0;
  const correctCount = today?.c ?? 0;
  const studySeconds = today?.t ?? 0;
  const studyMinutes = Math.floor(studySeconds / 60);

  let dueRemaining = 0;
  let mastered = 0;
  for (const [id, card] of Object.entries(progress.cards)) {
    if (card.due <= nowMs && atlas.byId.has(id)) dueRemaining += 1;
    if (isMastered(card)) mastered += 1;
  }

  let atlasDueRemaining = 0;
  const atlasCards = Object.values(progress.atlasMemory);
  for (const mem of atlasCards) {
    if (mem.due <= nowMs) atlasDueRemaining += 1;
  }

  let composeToday = 0;
  for (const round of progress.typing) {
    if (round.mode === "compose" && dayKey(new Date(round.at)) === date) {
      composeToday += 1;
    }
  }

  const streak = streakOf(progress.days, nowMs, progress.atlasMemory);
  const totalLearned = Object.keys(progress.cards).length;
  const wordsMet =
    newCount >= settings.dailyNew &&
    dueRemaining === 0 &&
    (settings.dailyNew > 0 || reviewCount > 0 || totalLearned > 0);
  const dailyTargetMet =
    settings.goalMode === "time" ? studySeconds >= settings.dailyMinutes * 60 : wordsMet;

  return {
    date,
    newCount,
    newGoal: settings.dailyNew,
    reviewCount,
    correctCount,
    dueRemaining,
    streak,
    totalLearned,
    mastered,
    studySeconds,
    studyMinutes,
    goalMode: settings.goalMode,
    dailyMinutesGoal: settings.dailyMinutes,
    atlasCardsLearned: atlasCards.length,
    atlasDueRemaining,
    composeToday,
    dailyTargetMet,
  };
}

/** Format a concise human- and ARIA-readable summary of today's progress without secret fields. */
export function formatDailySummaryText(summary: DailyProgressSummary): string {
  const goalPart =
    summary.goalMode === "time"
      ? `${summary.studyMinutes}/${summary.dailyMinutesGoal} phút`
      : `${summary.newCount}/${summary.newGoal} từ mới`;
  const parts = [
    `Hôm nay (${summary.date}): ${goalPart}`,
    `${summary.reviewCount} lượt ôn`,
    `còn ${summary.dueRemaining} đến hạn`,
    `chuỗi ${summary.streak} ngày`,
    `tổng ${summary.totalLearned} từ`,
  ];
  if (summary.atlasCardsLearned > 0 || summary.composeToday > 0) {
    parts.push(`${summary.atlasCardsLearned} thẻ Từ điển`);
    parts.push(`${summary.composeToday} câu tự đặt`);
  }
  return parts.join(" · ");
}

export function sanitizeSyncCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 12);
}

export function buildSyncCode(length = 8): string {
  const bytes = new Uint8Array(length);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += SYNC_CODE_ALPHABET[bytes[i] % SYNC_CODE_ALPHABET.length];
  }
  return out;
}

export function fnv1aHex(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const slice = 8192;
  for (let i = 0; i < bytes.length; i += slice) {
    const part = bytes.subarray(i, i + slice);
    binary += String.fromCharCode(...part);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function readStreamBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const step = await reader.read();
    if (step.done) break;
    chunks.push(step.value);
    total += step.value.length;
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return merged;
}

/** Compress a JSON string with gzip when browser CompressionStream is available and smaller. */
export async function encodeSyncPayload(jsonText: string): Promise<string> {
  if (typeof CompressionStream !== "undefined") {
    try {
      const encoded = new TextEncoder().encode(jsonText);
      const stream = new Blob([encoded]).stream().pipeThrough(new CompressionStream("gzip"));
      const compressed = await readStreamBytes(stream);
      const b64 = `gz:${bytesToBase64(compressed)}`;
      if (b64.length < jsonText.length + 5) return b64;
    } catch {
      /* fallback to raw json */
    }
  }
  return `json:${jsonText}`;
}

export async function decodeSyncPayload(payload: string): Promise<string | null> {
  if (payload.startsWith("json:")) {
    return payload.slice(5);
  }
  if (payload.startsWith("gz:")) {
    if (typeof DecompressionStream === "undefined") return null;
    try {
      const bytes = base64ToBytes(payload.slice(3));
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("gzip"));
      const raw = await readStreamBytes(stream);
      return new TextDecoder().decode(raw);
    } catch {
      return null;
    }
  }
  return null;
}

export function chunkSyncString(encoded: string, chunkChars = SYNC_CHUNK_CHARS): string[] {
  if (!encoded) return [""];
  const out: string[] = [];
  for (let i = 0; i < encoded.length; i += chunkChars) {
    out.push(encoded.slice(i, i + chunkChars));
  }
  return out;
}

export function reassembleSyncChunks(
  chunks: Array<string | undefined>,
  expectedCount: number,
  expectedChecksum: string,
): string | null {
  if (expectedCount <= 0 || expectedCount > SYNC_MAX_CHUNKS || chunks.length !== expectedCount) {
    return null;
  }
  let joined = "";
  for (let i = 0; i < expectedCount; i += 1) {
    const part = chunks[i];
    if (typeof part !== "string") return null;
    joined += part;
  }
  return fnv1aHex(joined) === expectedChecksum ? joined : null;
}

export function isValidSyncWirePacket(raw: unknown): raw is SyncWirePacket {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.transferId !== "string" || !obj.transferId || obj.transferId.length > 64) {
    return false;
  }
  if (obj.type === "sync_meta") {
    return (
      typeof obj.totalChunks === "number" &&
      Number.isInteger(obj.totalChunks) &&
      obj.totalChunks > 0 &&
      obj.totalChunks <= SYNC_MAX_CHUNKS &&
      typeof obj.totalBytes === "number" &&
      Number.isFinite(obj.totalBytes) &&
      obj.totalBytes >= 0 &&
      typeof obj.checksum === "string" &&
      obj.checksum.length <= 32
    );
  }
  if (obj.type === "sync_chunk") {
    return (
      typeof obj.index === "number" &&
      Number.isInteger(obj.index) &&
      obj.index >= 0 &&
      obj.index < SYNC_MAX_CHUNKS &&
      typeof obj.data === "string" &&
      obj.data.length <= SYNC_CHUNK_CHARS + 256
    );
  }
  if (obj.type === "sync_ack") {
    return typeof obj.ok === "boolean";
  }
  return false;
}
