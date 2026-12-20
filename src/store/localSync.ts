import { useSyncExternalStore } from "react";
import { idbGet, idbSet } from "./idb";
import {
  buildSyncCode,
  chunkSyncString,
  decodeSyncPayload,
  encodeSyncPayload,
  fnv1aHex,
  isProgressEmpty,
  isValidSyncWirePacket,
  progressSignature,
  reassembleSyncChunks,
  sanitizeSyncCode,
  type DailyProgressSummary,
  type SyncAckPacket,
  type SyncWirePacket,
} from "./progressSync";
import { exportBackup, exportBackupObject, mergeBackup, sanitizeProgress, sanitizeSettings, store, subscribeDatasetLoaded, subscribeFlush } from "./store";

export interface SyncStatusState {
  localAutoSync: "unknown" | "active" | "unavailable";
  initialSyncDone: boolean;
  lastLocalSyncAt: number | null;
  localSyncError: string | null;
  linkedFileName: string | null;
  linkedFilePermitted: boolean;
  lastFileSyncAt: number | null;
  linkedFileError: string | null;
}

const SYNC_FILE_HANDLE_KEY = "word-atlas:sync-file-handle";
const DISABLE_LOCAL_SYNC_KEY = "word-atlas:disable-local-sync";
const RELAY_STORAGE_KEY = "word-atlas:arena-relay";
const DEFAULT_RELAY_URL = (
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_ARENA_RELAY_URL ||
  "https://word-atlas-arena-relay.xinchao-tamhon.workers.dev"
).trim();
const LOCAL_PULL_COOLDOWN_MS = 5000;
const RELAY_CHUNK_DELAY_MS = 350;

function readRelayUrl(): string {
  try {
    const saved = localStorage.getItem(RELAY_STORAGE_KEY)?.trim();
    return saved || DEFAULT_RELAY_URL;
  } catch {
    return DEFAULT_RELAY_URL;
  }
}

function normalizeRelayWsUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed.startsWith("ws") ? trimmed : trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
    u.protocol = u.protocol === "http:" || u.protocol === "ws:" ? "ws:" : "wss:";
    u.pathname = "/ws";
    u.search = "";
    return u.toString();
  } catch {
    return null;
  }
}

function isLoopbackHostEarly(): boolean {
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
}

function isLocalSyncDisabledBySession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(DISABLE_LOCAL_SYNC_KEY) === "1";
  } catch {
    return false;
  }
}

let syncStatus: SyncStatusState = {
  localAutoSync: "unknown",
  initialSyncDone: !isLoopbackHostEarly() || isLocalSyncDisabledBySession(),
  lastLocalSyncAt: null,
  localSyncError: null,
  linkedFileName: null,
  linkedFilePermitted: false,
  lastFileSyncAt: null,
  linkedFileError: null,
};

const statusListeners = new Set<() => void>();

function updateSyncStatus(patch: Partial<SyncStatusState>) {
  syncStatus = { ...syncStatus, ...patch };
  statusListeners.forEach((l) => l());
}

export function useSyncStatus(): SyncStatusState {
  return useSyncExternalStore(
    (l) => {
      statusListeners.add(l);
      return () => statusListeners.delete(l);
    },
    () => syncStatus,
    () => syncStatus,
  );
}

/* ---------- Browser File System Access handle types ---------- */

interface WritableFileStreamLike {
  write: (data: string) => Promise<void>;
  close: () => Promise<void>;
}

interface FileHandleLike {
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<WritableFileStreamLike>;
  queryPermission?: (desc: { mode: "read" | "readwrite" }) => Promise<"granted" | "denied" | "prompt">;
  requestPermission?: (desc: { mode: "read" | "readwrite" }) => Promise<"granted" | "denied" | "prompt">;
}

interface PickerWindowLike {
  showOpenFilePicker?: (opts?: {
    multiple?: boolean;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<FileHandleLike[]>;
  showSaveFilePicker?: (opts?: {
    suggestedName?: string;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<FileHandleLike>;
}

let cachedFileHandle: FileHandleLike | null = null;
let fileWriteChain: Promise<void> = Promise.resolve();

export function isFileSyncSupported(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as PickerWindowLike;
  return typeof w.showOpenFilePicker === "function" && typeof w.showSaveFilePicker === "function";
}

async function queryReadWriteGranted(handle: FileHandleLike): Promise<boolean> {
  if (!handle.queryPermission) return true;
  try {
    return (await handle.queryPermission({ mode: "readwrite" })) === "granted";
  } catch {
    return false;
  }
}

async function ensureReadWritePermission(handle: FileHandleLike): Promise<boolean> {
  if (await queryReadWriteGranted(handle)) return true;
  if (!handle.requestPermission) return false;
  try {
    return (await handle.requestPermission({ mode: "readwrite" })) === "granted";
  } catch {
    return false;
  }
}

async function readAndMergeFileHandle(handle: FileHandleLike): Promise<{ ok: true; addedCards: number; addedAtlas: number } | { ok: false; error: string }> {
  try {
    const file = await handle.getFile();
    if (file.size > 30 * 1024 * 1024) {
      return { ok: false, error: "Tệp liên kết quá lớn (>30 MB)." };
    }
    const text = (await file.text()).trim();
    if (!text) return { ok: true, addedCards: 0, addedAtlas: 0 };
    const res = mergeBackup(text);
    if (!res.ok) return res;
    return { ok: true, addedCards: res.addedCards, addedAtlas: res.addedAtlas };
  } catch {
    return { ok: false, error: "Không đọc được tệp đồng bộ đã chọn." };
  }
}

async function writeHandleSerialized(handle: FileHandleLike): Promise<boolean> {
  const payload = exportBackup();
  let ok = false;
  fileWriteChain = fileWriteChain
    .catch(() => undefined)
    .then(async () => {
      try {
        const writable = await handle.createWritable();
        await writable.write(payload);
        await writable.close();
        ok = true;
      } catch {
        ok = false;
      }
    });
  await fileWriteChain;
  return ok;
}

export async function initLinkedFileStatus(): Promise<void> {
  if (!isFileSyncSupported()) return;
  try {
    const stored = await idbGet<FileHandleLike>(SYNC_FILE_HANDLE_KEY);
    if (!stored || typeof stored.name !== "string" || typeof stored.getFile !== "function") return;
    cachedFileHandle = stored;
    const permitted = await queryReadWriteGranted(stored);
    updateSyncStatus({
      linkedFileName: stored.name,
      linkedFilePermitted: permitted,
      linkedFileError: null,
    });
    if (permitted) {
      await readAndMergeFileHandle(stored);
      if (await writeHandleSerialized(stored)) {
        updateSyncStatus({ lastFileSyncAt: Date.now(), linkedFileError: null });
      }
    }
  } catch {
    /* optional browser file handle */
  }
}

export async function linkSyncFile(mode: "open" | "create"): Promise<{
  ok: boolean;
  fileName?: string;
  addedCards?: number;
  addedAtlas?: number;
  error?: string;
}> {
  if (!isFileSyncSupported()) {
    return { ok: false, error: "Trình duyệt này chưa hỗ trợ File System Access API." };
  }
  const w = window as PickerWindowLike;
  const types = [{ description: "Tự học Ngoại ngữ JSON", accept: { "application/json": [".json"] } }];
  let handle: FileHandleLike | undefined;
  try {
    if (mode === "open" && w.showOpenFilePicker) {
      const picked = await w.showOpenFilePicker({ multiple: false, types });
      handle = picked[0];
    } else if (w.showSaveFilePicker) {
      handle = await w.showSaveFilePicker({ suggestedName: "tu-hoc-ngoai-ngu-sync.json", types });
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return { ok: false };
    }
    return { ok: false, error: "Không mở được hộp thoại chọn tệp." };
  }
  if (!handle) return { ok: false };

  const permitted = await ensureReadWritePermission(handle);
  if (!permitted) {
    return { ok: false, error: "Trình duyệt chưa cấp quyền đọc/ghi cho tệp này." };
  }

  cachedFileHandle = handle;
  await idbSet(SYNC_FILE_HANDLE_KEY, handle);
  const merged = await readAndMergeFileHandle(handle);
  if (!merged.ok) {
    updateSyncStatus({ linkedFileName: handle.name, linkedFilePermitted: true, linkedFileError: merged.error });
    return { ok: false, error: merged.error };
  }
  const wrote = await writeHandleSerialized(handle);
  updateSyncStatus({
    linkedFileName: handle.name,
    linkedFilePermitted: true,
    lastFileSyncAt: wrote ? Date.now() : syncStatus.lastFileSyncAt,
    linkedFileError: wrote ? null : "Không ghi được vào tệp đã liên kết.",
  });
  return {
    ok: wrote,
    fileName: handle.name,
    addedCards: merged.addedCards,
    addedAtlas: merged.addedAtlas,
    error: wrote ? undefined : "Không ghi được vào tệp đã liên kết.",
  };
}

export async function syncLinkedFileNow(): Promise<{ ok: boolean; addedCards?: number; addedAtlas?: number; error?: string }> {
  const handle = cachedFileHandle ?? (await idbGet<FileHandleLike>(SYNC_FILE_HANDLE_KEY));
  if (!handle) return { ok: false, error: "Chưa liên kết tệp đồng bộ." };
  cachedFileHandle = handle;
  const permitted = await ensureReadWritePermission(handle);
  if (!permitted) {
    updateSyncStatus({ linkedFilePermitted: false, linkedFileError: "Cần cấp lại quyền đọc/ghi tệp." });
    return { ok: false, error: "Cần cấp lại quyền đọc/ghi tệp." };
  }
  const merged = await readAndMergeFileHandle(handle);
  if (!merged.ok) {
    updateSyncStatus({ linkedFilePermitted: true, linkedFileError: merged.error });
    return { ok: false, error: merged.error };
  }
  const wrote = await writeHandleSerialized(handle);
  updateSyncStatus({
    linkedFileName: handle.name,
    linkedFilePermitted: true,
    lastFileSyncAt: wrote ? Date.now() : syncStatus.lastFileSyncAt,
    linkedFileError: wrote ? null : "Không ghi được tệp.",
  });
  return { ok: wrote, addedCards: merged.addedCards, addedAtlas: merged.addedAtlas };
}

export async function unlinkSyncFile(): Promise<void> {
  cachedFileHandle = null;
  await idbSet(SYNC_FILE_HANDLE_KEY, null);
  updateSyncStatus({
    linkedFileName: null,
    linkedFilePermitted: false,
    lastFileSyncAt: null,
    linkedFileError: null,
  });
}

async function flushLinkedFileIfPermitted(): Promise<void> {
  if (!cachedFileHandle) return;
  const permitted = await queryReadWriteGranted(cachedFileHandle);
  if (!permitted) {
    updateSyncStatus({ linkedFilePermitted: false });
    return;
  }
  const wrote = await writeHandleSerialized(cachedFileHandle);
  if (wrote) {
    updateSyncStatus({ lastFileSyncAt: Date.now(), linkedFileError: null });
  }
}

/* ---------- Automatic Localhost Vite Middleware Sync (.local/word-atlas-*.json) ---------- */

let localSyncInitialized = false;
let localSyncActive = false;
let localSummaryProvider: (() => DailyProgressSummary | null) | null = null;
let localPushTimer: number | undefined;
let lastPullAt = 0;

function basePrefix(): string {
  return import.meta.env.BASE_URL.replace(/\/$/, "");
}

function isLoopbackHost(): boolean {
  return isLoopbackHostEarly();
}

interface LocalSyncGetResponse {
  ok?: boolean;
  hasData?: boolean;
  backup?: unknown;
}

async function pullLocalHostSync(): Promise<void> {
  if (!localSyncActive) return;
  const now = Date.now();
  if (now - lastPullAt < LOCAL_PULL_COOLDOWN_MS) {
    if (!syncStatus.initialSyncDone) updateSyncStatus({ initialSyncDone: true });
    return;
  }
  lastPullAt = now;
  const datasetId = store.get().progress.datasetId;
  try {
    const res = await fetch(`${basePrefix()}/__word_atlas_sync?datasetId=${encodeURIComponent(datasetId)}`, {
      cache: "no-store",
    });
    if (!res.ok) {
      updateSyncStatus({ localSyncError: `HTTP ${res.status}`, initialSyncDone: true });
      return;
    }
    const data = (await res.json()) as LocalSyncGetResponse;
    let shouldWriteBack = false;
    if (data.hasData && data.backup) {
      const serverObj = data.backup as { progress?: unknown; settings?: unknown };
      const merged = mergeBackup(JSON.stringify(data.backup));
      if (!merged.ok) {
        updateSyncStatus({ localSyncError: merged.error, initialSyncDone: true });
        return;
      }
      const curState = store.get();
      const serverProg = sanitizeProgress(serverObj.progress, datasetId);
      const serverSet = sanitizeSettings(serverObj.settings);
      shouldWriteBack =
        progressSignature(curState.progress, curState.settings) !==
        progressSignature(serverProg, serverSet);
    } else if (!isProgressEmpty(store.get().progress) || store.get().settings.onboarded) {
      shouldWriteBack = true;
    }
    if (shouldWriteBack || !data.hasData) {
      await pushLocalHostSync("merge", false);
      updateSyncStatus({ initialSyncDone: true });
    } else {
      updateSyncStatus({ lastLocalSyncAt: Date.now(), localSyncError: null, initialSyncDone: true });
    }
  } catch {
    updateSyncStatus({ localSyncError: "Không kết nối được đồng bộ cục bộ.", initialSyncDone: true });
  }
}

function sendLocalSyncBeacon(): void {
  if (!localSyncActive) return;
  const backup = exportBackupObject();
  const summary = localSummaryProvider ? localSummaryProvider() : null;
  const payload = JSON.stringify({ mode: "merge", backup, summary });
  const endpoint = `${basePrefix()}/__word_atlas_sync`;
  if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
    try {
      if (navigator.sendBeacon(endpoint, new Blob([payload], { type: "application/json" }))) {
        return;
      }
    } catch {
      /* fallback to fetch keepalive */
    }
  }
  void pushLocalHostSync("merge", true);
}

async function pushLocalHostSync(mode: "merge" | "replace", keepalive: boolean): Promise<void> {
  if (!localSyncActive) return;
  const backup = exportBackupObject();
  const summary = localSummaryProvider ? localSummaryProvider() : null;
  try {
    const res = await fetch(`${basePrefix()}/__word_atlas_sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, backup, summary }),
      keepalive,
    });
    if (!res.ok) {
      updateSyncStatus({ localSyncError: `HTTP ${res.status}` });
      return;
    }
    updateSyncStatus({ lastLocalSyncAt: Date.now(), localSyncError: null });
  } catch {
    updateSyncStatus({ localSyncError: "Không ghi được đồng bộ cục bộ." });
  }
}

function scheduleLocalPush(mode: "merge" | "replace"): void {
  if (!localSyncActive || typeof window === "undefined") return;
  window.clearTimeout(localPushTimer);
  if (mode === "replace") {
    void pushLocalHostSync("replace", false);
    return;
  }
  localPushTimer = window.setTimeout(() => {
    void pushLocalHostSync("merge", false);
  }, 300);
}

/** Enable automatic local `.local/` sync when running on localhost Vite dev/preview (`localSync: true` in `version.json`). */
export function initLocalHostSync(summaryProvider: () => DailyProgressSummary | null): () => void {
  localSummaryProvider = summaryProvider;
  if (localSyncInitialized || typeof window === "undefined") {
    return () => {};
  }
  localSyncInitialized = true;

  const unsubFlush = subscribeFlush((reason) => {
    scheduleLocalPush(reason === "reset" ? "replace" : "merge");
    void flushLinkedFileIfPermitted();
  });

  const unsubDataset = subscribeDatasetLoaded(() => {
    if (localSyncActive) void pullLocalHostSync();
  });

  const onVis = () => {
    if (document.visibilityState === "visible" && localSyncActive) {
      void pullLocalHostSync();
    } else if (document.visibilityState === "hidden" && localSyncActive) {
      sendLocalSyncBeacon();
    }
  };
  const onPageHide = () => {
    sendLocalSyncBeacon();
  };

  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("pagehide", onPageHide);

  let initSafetyTimer: number | undefined;

  if (!isLoopbackHost() || isLocalSyncDisabledBySession()) {
    updateSyncStatus({ localAutoSync: "unavailable", initialSyncDone: true });
  } else {
    initSafetyTimer = window.setTimeout(() => {
      if (!syncStatus.initialSyncDone) {
        updateSyncStatus({ initialSyncDone: true });
      }
    }, 1500);
    void fetch(`${basePrefix()}/version.json?t=${Date.now()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((info: { localSync?: boolean } | null) => {
        if (info && info.localSync === true) {
          localSyncActive = true;
          updateSyncStatus({ localAutoSync: "active", localSyncError: null });
          void pullLocalHostSync();
        } else {
          updateSyncStatus({ localAutoSync: "unavailable", initialSyncDone: true });
        }
      })
      .catch(() => {
        updateSyncStatus({ localAutoSync: "unavailable", initialSyncDone: true });
      });
  }

  return () => {
    unsubFlush();
    unsubDataset();
    document.removeEventListener("visibilitychange", onVis);
    window.removeEventListener("pagehide", onPageHide);
    window.clearTimeout(localPushTimer);
    window.clearTimeout(initSafetyTimer);
    localSyncInitialized = false;
    localSyncActive = false;
  };
}

/* ---------- Ephemeral 2-Device Relay Sync (RoomDO WebSocket, zero server persistence) ---------- */

export interface RelaySyncHandle {
  code: string;
  cancel: () => void;
}

export interface RelaySyncSenderOptions {
  onStatus: (msg: string) => void;
  onComplete: () => void;
  onError: (err: string) => void;
}

export interface RelaySyncReceiverOptions {
  code: string;
  onStatus: (msg: string) => void;
  onComplete: (result: { cards: number; addedCards: number; addedAtlas: number }) => void;
  onError: (err: string) => void;
}

function buildSyncRoomWsUrl(code: string, roleTag: string): string | null {
  const baseWs = normalizeRelayWsUrl(readRelayUrl());
  if (!baseWs) return null;
  const u = new URL(baseWs);
  u.searchParams.set("room", `SYNC-${code}`);
  u.searchParams.set("pid", `${roleTag}-${buildSyncCode(6)}`);
  u.searchParams.set("name", roleTag);
  u.searchParams.set("animal", "rabbit");
  return u.toString();
}

export function startRelaySyncSender(opts: RelaySyncSenderOptions): RelaySyncHandle | null {
  const code = buildSyncCode(8);
  const wsUrl = buildSyncRoomWsUrl(code, "sync-send");
  if (!wsUrl) {
    opts.onError("Chưa có địa chỉ Edge Relay khả dụng để đồng bộ trực tuyến.");
    return null;
  }

  let closed = false;
  let startedSend = false;
  let completed = false;
  let sendTimer: number | undefined;
  let timeoutTimer: number | undefined;
  const ws = new WebSocket(wsUrl);
  const transferId = buildSyncCode(10);

  const cleanup = () => {
    closed = true;
    window.clearTimeout(sendTimer);
    window.clearTimeout(timeoutTimer);
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      ws.close(1000, "done");
    }
  };

  timeoutTimer = window.setTimeout(() => {
    if (!closed && !completed) {
      cleanup();
      opts.onError("Hết thời gian chờ (3 phút). Hãy tạo mã mới khi thiết bị kia sẵn sàng.");
    }
  }, 180_000);

  const sendChunks = async () => {
    const raw = exportBackup();
    const encoded = await encodeSyncPayload(raw);
    const chunks = chunkSyncString(encoded);
    const meta: SyncWirePacket = {
      type: "sync_meta",
      transferId,
      totalChunks: chunks.length,
      totalBytes: raw.length,
      checksum: fnv1aHex(encoded),
    };
    if (closed || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify(meta));
    opts.onStatus(`Đang gửi ${chunks.length} gói dữ liệu...`);

    let idx = 0;
    const sendNext = () => {
      if (closed || ws.readyState !== WebSocket.OPEN) return;
      if (idx >= chunks.length) {
        opts.onStatus("Đã gửi xong, đang chờ thiết bị nhận xác nhận...");
        return;
      }
      const pkt: SyncWirePacket = {
        type: "sync_chunk",
        transferId,
        index: idx,
        data: chunks[idx],
      };
      ws.send(JSON.stringify(pkt));
      idx += 1;
      sendTimer = window.setTimeout(sendNext, RELAY_CHUNK_DELAY_MS);
    };
    sendTimer = window.setTimeout(sendNext, RELAY_CHUNK_DELAY_MS);
  };

  ws.onmessage = (ev) => {
    if (closed) return;
    try {
      const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      if (msg.type === "waiting") {
        opts.onStatus(`Đang chờ thiết bị nhận nhập mã ${code}...`);
        return;
      }
      if (msg.type === "matched" && !startedSend) {
        startedSend = true;
        opts.onStatus("Đã kết nối 2 thiết bị, đang chuẩn bị dữ liệu...");
        void sendChunks();
        return;
      }
      if (msg.type === "error") {
        const text = typeof msg.message === "string" ? msg.message : "Lỗi máy chủ relay.";
        cleanup();
        opts.onError(text);
        return;
      }
      if (msg.type === "peer_left" && !completed) {
        cleanup();
        opts.onError("Thiết bị kia đã ngắt kết nối trước khi nhận xong.");
        return;
      }
      if (isValidSyncWirePacket(msg) && msg.type === "sync_ack" && msg.transferId === transferId) {
        completed = true;
        cleanup();
        if (msg.ok) opts.onComplete();
        else opts.onError(msg.message || "Thiết bị nhận báo lỗi khi gộp dữ liệu.");
      }
    } catch {
      /* ignore invalid relay packet */
    }
  };

  ws.onerror = () => {
    if (!closed && !completed) {
      cleanup();
      opts.onError("Không kết nối được tới máy chủ đồng bộ Edge Relay.");
    }
  };

  return { code, cancel: cleanup };
}

export function receiveRelaySyncOnce(opts: RelaySyncReceiverOptions): { cancel: () => void } | null {
  const cleanCode = sanitizeSyncCode(opts.code);
  if (cleanCode.length < 4) {
    opts.onError("Mã đồng bộ chưa hợp lệ.");
    return null;
  }
  const wsUrl = buildSyncRoomWsUrl(cleanCode, "sync-recv");
  if (!wsUrl) {
    opts.onError("Chưa có địa chỉ Edge Relay khả dụng.");
    return null;
  }

  let closed = false;
  let completed = false;
  let activeTransferId: string | null = null;
  let totalChunks = 0;
  let checksum = "";
  let chunks: Array<string | undefined> = [];
  let receivedCount = 0;
  const ws = new WebSocket(wsUrl);

  const cleanup = () => {
    closed = true;
    window.clearTimeout(timeoutTimer);
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      ws.close(1000, "done");
    }
  };

  const timeoutTimer = window.setTimeout(() => {
    if (!closed && !completed) {
      cleanup();
      opts.onError("Hết thời gian chờ kết nối mã đồng bộ.");
    }
  }, 60_000);

  const tryFinalize = async () => {
    if (!activeTransferId || receivedCount < totalChunks) return;
    const joined = reassembleSyncChunks(chunks, totalChunks, checksum);
    if (!joined) {
      const ack: SyncAckPacket = { type: "sync_ack", transferId: activeTransferId, ok: false, message: "Kiểm tra toàn vẹn dữ liệu thất bại." };
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(ack));
      cleanup();
      opts.onError("Dữ liệu nhận bị thiếu hoặc lỗi kiểm tra, vui lòng thử lại.");
      return;
    }
    const decoded = await decodeSyncPayload(joined);
    if (!decoded) {
      const ack: SyncAckPacket = { type: "sync_ack", transferId: activeTransferId, ok: false, message: "Không giải mã được gói đồng bộ." };
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(ack));
      cleanup();
      opts.onError("Không giải mã được gói dữ liệu đồng bộ.");
      return;
    }
    const merged = mergeBackup(decoded);
    const ack: SyncAckPacket = {
      type: "sync_ack",
      transferId: activeTransferId,
      ok: merged.ok,
      message: merged.ok ? undefined : merged.error,
    };
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(ack));
    completed = true;
    cleanup();
    if (!merged.ok) {
      opts.onError(merged.error);
    } else {
      opts.onComplete({ cards: merged.cards, addedCards: merged.addedCards, addedAtlas: merged.addedAtlas });
    }
  };

  opts.onStatus(`Đang kết nối mã ${cleanCode}...`);

  ws.onmessage = (ev) => {
    if (closed) return;
    try {
      const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      if (msg.type === "waiting") {
        opts.onStatus(`Đang chờ thiết bị gửi (${cleanCode})...`);
        return;
      }
      if (msg.type === "matched") {
        opts.onStatus("Đã kết nối, đang nhận tiến độ...");
        return;
      }
      if (msg.type === "error") {
        const text = typeof msg.message === "string" ? msg.message : "Lỗi máy chủ relay.";
        cleanup();
        opts.onError(text);
        return;
      }
      if (msg.type === "peer_left" && !completed) {
        cleanup();
        opts.onError("Thiết bị gửi đã đóng kết nối.");
        return;
      }
      if (!isValidSyncWirePacket(msg)) return;
      if (msg.type === "sync_meta") {
        activeTransferId = msg.transferId;
        totalChunks = msg.totalChunks;
        checksum = msg.checksum;
        chunks = Array.from({ length: totalChunks }, () => undefined);
        receivedCount = 0;
        opts.onStatus(`Đang tải 0/${totalChunks} gói...`);
        return;
      }
      if (msg.type === "sync_chunk" && activeTransferId === msg.transferId && msg.index < totalChunks) {
        if (chunks[msg.index] === undefined) {
          chunks[msg.index] = msg.data;
          receivedCount += 1;
          opts.onStatus(`Đang tải ${receivedCount}/${totalChunks} gói...`);
        }
        if (receivedCount >= totalChunks) {
          void tryFinalize();
        }
      }
    } catch {
      /* ignore invalid relay packet */
    }
  };

  ws.onerror = () => {
    if (!closed && !completed) {
      cleanup();
      opts.onError("Không kết nối được tới máy chủ đồng bộ Edge Relay.");
    }
  };

  return { cancel: cleanup };
}
