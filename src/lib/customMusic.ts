import { store } from "../store/store";
import { isDucked, onAmbienceStart, onDuckChange, setAmbience } from "./sound";

export const CUSTOM_MUSIC_DB_NAME = "word-atlas-music";
export const CUSTOM_MUSIC_DB_VERSION = 1;
export const CUSTOM_MUSIC_DUCK_FACTOR = 0.28;

export type CustomMusicSourceType = "file" | "url";
export type LoopMode = "single" | "playlist";

export interface CustomMusicTrack {
  id: string;
  title: string;
  sourceType: CustomMusicSourceType;
  url: string;
  sizeBytes: number;
  addedAt: number;
  mimeType?: string;
}

export interface CustomMusicSettings {
  activeTrackId: string | null;
  loopMode: LoopMode;
  volume: number;
  muted: boolean;
}

export interface CustomMusicSnapshot {
  tracks: CustomMusicTrack[];
  activeTrackId: string | null;
  loopMode: LoopMode;
  volume: number;
  muted: boolean;
  playing: boolean;
  loading: boolean;
  error: string | null;
  ready: boolean;
}

export interface AudioElementLike {
  src: string;
  volume: number;
  muted: boolean;
  loop: boolean;
  currentTime: number;
  preload: string;
  error: { code: number } | null;
  play(): Promise<void>;
  pause(): void;
  addEventListener(type: "ended" | "error", listener: () => void): void;
  removeEventListener(type: "ended" | "error", listener: () => void): void;
  removeAttribute?(name: string): void;
}

export interface CustomMusicStorage {
  load(): Promise<{ tracks: CustomMusicTrack[]; settings: CustomMusicSettings; blobs: Map<string, Blob> }>;
  saveTrack(track: CustomMusicTrack, blob?: Blob): Promise<void>;
  updateTrack(track: CustomMusicTrack): Promise<void>;
  deleteTrack(id: string): Promise<void>;
  saveSettings(settings: CustomMusicSettings): Promise<void>;
  getBlob(id: string): Promise<Blob | null>;
}

const DEFAULT_SETTINGS: CustomMusicSettings = {
  activeTrackId: null,
  loopMode: "playlist",
  volume: 0.45,
  muted: false,
};

const AUDIO_EXTENSIONS = [".mp3", ".m4a", ".wav", ".ogg", ".flac", ".aac", ".opus", ".webm", ".mp4"];
const STRIP_EXTENSION_RX = /\.(mp3|m4a|wav|ogg|flac|aac|opus|webm|mp4)$/i;
const STORES = {
  tracks: "tracks",
  blobs: "blobs",
  state: "state",
} as const;
const SETTINGS_KEY = "settings";

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SETTINGS.volume;
  return Math.max(0, Math.min(1, value));
}

export function effectiveCustomVolume(volume: number, muted: boolean, ducked: boolean): number {
  const base = clampVolume(volume);
  if (muted || base <= 0) return 0;
  return clampVolume(base * (ducked ? CUSTOM_MUSIC_DUCK_FACTOR : 1));
}

export function cleanTrackTitle(raw: string): string {
  const trimmed = raw.trim();
  const withoutExt = trimmed.replace(STRIP_EXTENSION_RX, "");
  const normalized = withoutExt.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  return normalized || "Bản nhạc không tên";
}

export function isSupportedAudioFile(file: { name: string; type?: string; size?: number }): boolean {
  if (typeof file.size === "number" && file.size <= 0) return false;
  if (file.type && file.type.toLowerCase().startsWith("audio/")) return true;
  const lowerName = file.name.trim().toLowerCase();
  return AUDIO_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
}

export function validateMusicUrl(raw: string): { ok: true; url: string; suggestedTitle: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Vui lòng nhập liên kết nhạc trực tiếp." };
  }
  if (/[\s\u0000-\u001f]/.test(trimmed)) {
    return { ok: false, error: "Liên kết không hợp lệ (chứa khoảng trắng hoặc ký tự điều khiển)." };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Liên kết không đúng định dạng URL (cần bắt đầu bằng https:// hoặc http://)." };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "Chỉ hỗ trợ liên kết trực tiếp bắt đầu bằng https:// hoặc http://." };
  }
  if (!parsed.hostname) {
    return { ok: false, error: "Liên kết thiếu tên miền hợp lệ." };
  }
  const segments = parsed.pathname.split("/").filter(Boolean);
  const rawLast = segments.length > 0 ? segments[segments.length - 1] : parsed.hostname;
  let decodedLast = rawLast;
  try {
    decodedLast = decodeURIComponent(rawLast);
  } catch {
    decodedLast = rawLast;
  }
  const suggestedTitle = cleanTrackTitle(decodedLast || parsed.hostname);
  return {
    ok: true,
    url: parsed.toString(),
    suggestedTitle: suggestedTitle === "Bản nhạc không tên" ? parsed.hostname : suggestedTitle,
  };
}

export function computeNextTrackId(
  tracks: readonly CustomMusicTrack[],
  currentId: string | null,
  direction: 1 | -1,
): string | null {
  if (tracks.length === 0) return null;
  if (!currentId) return direction === 1 ? tracks[0].id : tracks[tracks.length - 1].id;
  const idx = tracks.findIndex((t) => t.id === currentId);
  if (idx === -1) return tracks[0].id;
  return tracks[(idx + direction + tracks.length) % tracks.length].id;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function makeTrackId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `trk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function sanitizeTrack(raw: unknown): CustomMusicTrack | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id) return null;
  if (r.sourceType !== "file" && r.sourceType !== "url") return null;
  if (typeof r.title !== "string" || !r.title.trim()) return null;
  if (typeof r.url !== "string") return null;
  if (r.sourceType === "url") {
    const check = validateMusicUrl(r.url);
    if (!check.ok) return null;
  }
  const sizeBytes = typeof r.sizeBytes === "number" && Number.isFinite(r.sizeBytes) && r.sizeBytes >= 0 ? r.sizeBytes : 0;
  const addedAt = typeof r.addedAt === "number" && Number.isFinite(r.addedAt) ? r.addedAt : 0;
  const track: CustomMusicTrack = {
    id: r.id,
    title: r.title.trim(),
    sourceType: r.sourceType,
    url: r.sourceType === "url" ? r.url : "",
    sizeBytes,
    addedAt,
  };
  if (typeof r.mimeType === "string" && r.mimeType) track.mimeType = r.mimeType;
  return track;
}

function sanitizeSettings(raw: unknown, tracks: readonly CustomMusicTrack[]): CustomMusicSettings {
  const out: CustomMusicSettings = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  if (typeof r.activeTrackId === "string" && tracks.some((t) => t.id === r.activeTrackId)) {
    out.activeTrackId = r.activeTrackId;
  }
  if (r.loopMode === "single" || r.loopMode === "playlist") {
    out.loopMode = r.loopMode;
  }
  if (typeof r.volume === "number" && Number.isFinite(r.volume)) {
    out.volume = clampVolume(r.volume);
  }
  if (typeof r.muted === "boolean") {
    out.muted = r.muted;
  }
  return out;
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

export function createIndexedDbStorage(
  dbName = CUSTOM_MUSIC_DB_NAME,
  idbFactory: IDBFactory | undefined = typeof indexedDB !== "undefined" ? indexedDB : undefined,
): CustomMusicStorage {
  function openDb(): Promise<IDBDatabase | null> {
    if (!idbFactory) return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = idbFactory.open(dbName, CUSTOM_MUSIC_DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORES.tracks)) {
            db.createObjectStore(STORES.tracks, { keyPath: "id" });
          }
          if (!db.objectStoreNames.contains(STORES.blobs)) {
            db.createObjectStore(STORES.blobs);
          }
          if (!db.objectStoreNames.contains(STORES.state)) {
            db.createObjectStore(STORES.state);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  return {
    async load() {
      const db = await openDb();
      if (!db) {
        return { tracks: [], settings: { ...DEFAULT_SETTINGS }, blobs: new Map<string, Blob>() };
      }
      try {
        const tx = db.transaction([STORES.tracks, STORES.blobs, STORES.state], "readonly");
        const tracksRaw = await reqPromise<unknown[]>(tx.objectStore(STORES.tracks).getAll());
        const tracks = tracksRaw
          .map(sanitizeTrack)
          .filter((t): t is CustomMusicTrack => t !== null)
          .sort((a, b) => a.addedAt - b.addedAt || a.id.localeCompare(b.id));
        const settingsRaw = await reqPromise<unknown>(tx.objectStore(STORES.state).get(SETTINGS_KEY));
        const settings = sanitizeSettings(settingsRaw, tracks);
        const blobs = new Map<string, Blob>();
        const blobStore = tx.objectStore(STORES.blobs);
        for (const t of tracks) {
          if (t.sourceType !== "file") continue;
          const b = await reqPromise<unknown>(blobStore.get(t.id));
          if (b instanceof Blob) blobs.set(t.id, b);
        }
        return { tracks, settings, blobs };
      } catch {
        return { tracks: [], settings: { ...DEFAULT_SETTINGS }, blobs: new Map<string, Blob>() };
      } finally {
        db.close();
      }
    },

    async saveTrack(track, blob) {
      const db = await openDb();
      if (!db) throw new Error("Trình duyệt không hỗ trợ lưu trữ IndexedDB.");
      try {
        const storeNames = blob ? [STORES.tracks, STORES.blobs] : [STORES.tracks];
        const tx = db.transaction(storeNames, "readwrite");
        tx.objectStore(STORES.tracks).put(track);
        if (blob) tx.objectStore(STORES.blobs).put(blob, track.id);
        await txDone(tx);
      } finally {
        db.close();
      }
    },

    async updateTrack(track) {
      const db = await openDb();
      if (!db) return;
      try {
        const tx = db.transaction([STORES.tracks], "readwrite");
        tx.objectStore(STORES.tracks).put(track);
        await txDone(tx);
      } finally {
        db.close();
      }
    },

    async deleteTrack(id) {
      const db = await openDb();
      if (!db) return;
      try {
        const tx = db.transaction([STORES.tracks, STORES.blobs], "readwrite");
        tx.objectStore(STORES.tracks).delete(id);
        tx.objectStore(STORES.blobs).delete(id);
        await txDone(tx);
      } finally {
        db.close();
      }
    },

    async saveSettings(settings) {
      const db = await openDb();
      if (!db) return;
      try {
        const tx = db.transaction([STORES.state], "readwrite");
        tx.objectStore(STORES.state).put(settings, SETTINGS_KEY);
        await txDone(tx);
      } catch {
        /* ignore non-critical persistence failures */
      } finally {
        db.close();
      }
    },

    async getBlob(id) {
      const db = await openDb();
      if (!db) return null;
      try {
        const tx = db.transaction([STORES.blobs], "readonly");
        const res = await reqPromise<unknown>(tx.objectStore(STORES.blobs).get(id));
        return res instanceof Blob ? res : null;
      } catch {
        return null;
      } finally {
        db.close();
      }
    },
  };
}

export interface CustomMusicPlayerDeps {
  storage?: CustomMusicStorage;
  createAudio?: () => AudioElementLike;
  createObjectUrl?: (blob: Blob) => string;
  revokeObjectUrl?: (url: string) => void;
  onActivateCustomMusic?: () => void;
  initialDucked?: boolean;
  rampMs?: number | { down: number; up: number };
}

function mapMediaError(audio: AudioElementLike): string {
  const code = audio.error?.code ?? 0;
  if (code === 2) return "Không tải được bản nhạc do lỗi mạng hoặc liên kết không phản hồi.";
  if (code === 3 || code === 4) {
    return "Không thể phát tệp hoặc liên kết này (định dạng không hỗ trợ hoặc bị chặn truy cập trực tiếp).";
  }
  return "Không thể phát bản nhạc này. Vui lòng kiểm tra tệp hoặc liên kết.";
}

function mapPlayRejection(err: unknown): string {
  if (err && typeof err === "object" && "name" in err && (err as { name: string }).name === "NotAllowedError") {
    return "Trình duyệt cần bạn bấm trực tiếp để cho phép phát nhạc.";
  }
  return "Không thể phát bản nhạc này. Hãy thử liên kết âm thanh trực tiếp hoặc tải tệp từ thiết bị.";
}

export function createCustomMusicPlayer(deps: CustomMusicPlayerDeps = {}) {
  const storage = deps.storage ?? createIndexedDbStorage();
  const createAudio =
    deps.createAudio ??
    (() => {
      const el = new Audio();
      el.preload = "auto";
      return el;
    });
  const createObjectUrl =
    deps.createObjectUrl ??
    ((blob: Blob) => {
      if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
        return URL.createObjectURL(blob);
      }
      return "";
    });
  const revokeObjectUrl =
    deps.revokeObjectUrl ??
    ((url: string) => {
      if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
        URL.revokeObjectURL(url);
      }
    });
  const rampConfig =
    typeof deps.rampMs === "number"
      ? { down: deps.rampMs, up: deps.rampMs }
      : (deps.rampMs ?? { down: 150, up: 550 });

  let state: CustomMusicSnapshot = {
    tracks: [],
    activeTrackId: null,
    loopMode: DEFAULT_SETTINGS.loopMode,
    volume: DEFAULT_SETTINGS.volume,
    muted: DEFAULT_SETTINGS.muted,
    playing: false,
    loading: false,
    error: null,
    ready: false,
  };

  let ducked = deps.initialDucked ?? false;
  let audioEl: AudioElementLike | null = null;
  let loadedTrackId: string | null = null;
  let loadedSrc = "";
  let playToken = 0;
  let initPromise: Promise<CustomMusicSnapshot> | null = null;
  let rampTimer: ReturnType<typeof setInterval> | null = null;
  const objectUrls = new Map<string, string>();
  const listeners = new Set<() => void>();

  function emit() {
    listeners.forEach((fn) => fn());
  }

  function setState(patch: Partial<CustomMusicSnapshot>) {
    state = { ...state, ...patch };
    emit();
  }

  function currentSettings(): CustomMusicSettings {
    return {
      activeTrackId: state.activeTrackId,
      loopMode: state.loopMode,
      volume: state.volume,
      muted: state.muted,
    };
  }

  function cancelRamp() {
    if (rampTimer !== null) {
      clearInterval(rampTimer);
      rampTimer = null;
    }
  }

  function applyVolume(durationMs: number) {
    if (!audioEl) return;
    cancelRamp();
    const target = effectiveCustomVolume(state.volume, state.muted, ducked);
    audioEl.muted = state.muted || clampVolume(state.volume) <= 0;
    if (durationMs <= 0 || !state.playing) {
      audioEl.volume = target;
      return;
    }
    const start = clampVolume(audioEl.volume);
    if (Math.abs(start - target) < 0.005) {
      audioEl.volume = target;
      return;
    }
    const startedAt = Date.now();
    rampTimer = setInterval(() => {
      if (!audioEl) {
        cancelRamp();
        return;
      }
      const progress = Math.min(1, (Date.now() - startedAt) / durationMs);
      audioEl.volume = clampVolume(start + (target - start) * progress);
      if (progress >= 1) {
        audioEl.volume = target;
        cancelRamp();
      }
    }, 16);
  }

  const handleEnded = () => {
    if (state.loopMode === "single") {
      if (audioEl) {
        audioEl.currentTime = 0;
        void audioEl.play().catch(() => setState({ playing: false }));
      }
      return;
    }
    void nextTrack();
  };

  const handleError = () => {
    cancelRamp();
    const errText = audioEl ? mapMediaError(audioEl) : "Không thể phát bản nhạc này.";
    setState({ playing: false, loading: false, error: errText });
  };

  function ensureAudio(): AudioElementLike {
    if (audioEl) return audioEl;
    const el = createAudio();
    el.loop = state.loopMode === "single";
    el.muted = state.muted || clampVolume(state.volume) <= 0;
    el.volume = effectiveCustomVolume(state.volume, state.muted, ducked);
    el.addEventListener("ended", handleEnded);
    el.addEventListener("error", handleError);
    audioEl = el;
    return el;
  }

  function cacheBlobUrl(id: string, blob: Blob): string {
    const existing = objectUrls.get(id);
    if (existing) return existing;
    const url = createObjectUrl(blob);
    if (url) objectUrls.set(id, url);
    return url;
  }

  function revokeTrackUrl(id: string) {
    const existing = objectUrls.get(id);
    if (existing) {
      revokeObjectUrl(existing);
      objectUrls.delete(id);
    }
  }

  async function init(): Promise<CustomMusicSnapshot> {
    if (state.ready) return state;
    if (!initPromise) {
      initPromise = storage
        .load()
        .then(({ tracks, settings, blobs }) => {
          for (const [id, blob] of blobs) {
            cacheBlobUrl(id, blob);
          }
          setState({
            tracks,
            activeTrackId: settings.activeTrackId,
            loopMode: settings.loopMode,
            volume: settings.volume,
            muted: settings.muted,
            ready: true,
          });
          return state;
        })
        .catch(() => {
          setState({ ready: true });
          return state;
        });
    }
    return initPromise;
  }

  async function listTracks(): Promise<CustomMusicTrack[]> {
    await init();
    return state.tracks;
  }

  async function addFiles(fileList: FileList | readonly File[]): Promise<{ added: CustomMusicTrack[]; rejected: string[] }> {
    await init();
    const files = Array.from(fileList);
    const added: CustomMusicTrack[] = [];
    const rejected: string[] = [];
    let lastTs = state.tracks.reduce((max, t) => Math.max(max, t.addedAt), 0);

    for (const file of files) {
      if (!isSupportedAudioFile(file)) {
        rejected.push(file.name || "tệp không hợp lệ");
        continue;
      }
      const id = makeTrackId();
      lastTs = Math.max(Date.now(), lastTs + 1);
      const track: CustomMusicTrack = {
        id,
        title: cleanTrackTitle(file.name),
        sourceType: "file",
        url: "",
        sizeBytes: file.size,
        addedAt: lastTs,
      };
      if (file.type) track.mimeType = file.type;

      try {
        await storage.saveTrack(track, file);
        cacheBlobUrl(id, file);
        added.push(track);
      } catch (err) {
        const msg =
          err && typeof err === "object" && "name" in err && (err as { name: string }).name === "QuotaExceededError"
            ? "Bộ nhớ trình duyệt đã đầy, không thể lưu thêm tệp nhạc."
            : "Không thể lưu tệp nhạc vào bộ nhớ cục bộ.";
        setState({ error: msg });
        rejected.push(file.name);
      }
    }

    if (added.length > 0) {
      setState({
        tracks: [...state.tracks, ...added],
        error: rejected.length > 0 ? `Đã bỏ qua ${rejected.length} tệp không hỗ trợ hoặc rỗng.` : null,
      });
    } else if (rejected.length > 0 && !state.error) {
      setState({ error: "Không có tệp âm thanh hợp lệ nào được thêm." });
    }
    return { added, rejected };
  }

  async function addUrl(
    rawUrl: string,
    customTitle?: string,
  ): Promise<{ ok: true; track: CustomMusicTrack } | { ok: false; error: string }> {
    await init();
    const parsed = validateMusicUrl(rawUrl);
    if (!parsed.ok) {
      setState({ error: parsed.error });
      return parsed;
    }
    const lastTs = state.tracks.reduce((max, t) => Math.max(max, t.addedAt), 0);
    const title = customTitle?.trim() ? cleanTrackTitle(customTitle) : parsed.suggestedTitle;
    const track: CustomMusicTrack = {
      id: makeTrackId(),
      title,
      sourceType: "url",
      url: parsed.url,
      sizeBytes: 0,
      addedAt: Math.max(Date.now(), lastTs + 1),
    };
    try {
      await storage.saveTrack(track);
    } catch {
      const error = "Không thể lưu liên kết nhạc vào IndexedDB.";
      setState({ error });
      return { ok: false, error };
    }
    setState({ tracks: [...state.tracks, track], error: null });
    return { ok: true, track };
  }

  async function renameTrack(id: string, nextTitle: string): Promise<boolean> {
    await init();
    const cleaned = nextTitle.trim();
    if (!cleaned) return false;
    const existing = state.tracks.find((t) => t.id === id);
    if (!existing) return false;
    const updated: CustomMusicTrack = { ...existing, title: cleaned };
    await storage.updateTrack(updated);
    setState({
      tracks: state.tracks.map((t) => (t.id === id ? updated : t)),
    });
    return true;
  }

  async function deleteTrack(id: string): Promise<void> {
    await init();
    const wasActive = state.activeTrackId === id;
    if (wasActive) {
      playToken++;
      cancelRamp();
      if (audioEl) {
        audioEl.pause();
        audioEl.currentTime = 0;
        if (audioEl.removeAttribute) audioEl.removeAttribute("src");
        else audioEl.src = "";
      }
      loadedTrackId = null;
      loadedSrc = "";
    }
    revokeTrackUrl(id);
    await storage.deleteTrack(id);
    const nextTracks = state.tracks.filter((t) => t.id !== id);
    const nextActive = wasActive ? null : state.activeTrackId;
    setState({
      tracks: nextTracks,
      activeTrackId: nextActive,
      playing: wasActive ? false : state.playing,
      loading: wasActive ? false : state.loading,
      error: wasActive ? null : state.error,
    });
    if (wasActive) {
      await storage.saveSettings({ ...currentSettings(), activeTrackId: null });
    }
  }

  function resolveCachedPlayableUrl(track: CustomMusicTrack): string | null {
    if (track.sourceType === "url") return track.url;
    return objectUrls.get(track.id) ?? null;
  }

  async function playTrack(id?: string): Promise<boolean> {
    const targetId = id ?? state.activeTrackId ?? state.tracks[0]?.id ?? null;
    if (!targetId) return false;
    const track = state.tracks.find((t) => t.id === targetId);
    if (!track) return false;

    const mine = ++playToken;
    deps.onActivateCustomMusic?.();

    const audio = ensureAudio();
    audio.loop = state.loopMode === "single";
    applyVolume(0);

    let playUrl = resolveCachedPlayableUrl(track);
    if (!playUrl && track.sourceType === "file") {
      setState({ activeTrackId: track.id, loading: true, error: null });
      const blob = await storage.getBlob(track.id);
      if (mine !== playToken) return false;
      if (!blob) {
        setState({ playing: false, loading: false, error: "Không tìm thấy dữ liệu tệp nhạc đã lưu." });
        return false;
      }
      playUrl = cacheBlobUrl(track.id, blob);
    }

    if (!playUrl) {
      setState({ playing: false, loading: false, error: "Không thể tạo đường dẫn phát cho bản nhạc này." });
      return false;
    }

    const switchingTrack = loadedTrackId !== track.id || loadedSrc !== playUrl;
    if (switchingTrack) {
      audio.src = playUrl;
      audio.currentTime = 0;
      loadedTrackId = track.id;
      loadedSrc = playUrl;
    }

    setState({ activeTrackId: track.id, loading: true, error: null });
    void storage.saveSettings({ ...currentSettings(), activeTrackId: track.id });

    try {
      await audio.play();
      if (mine !== playToken) return false;
      setState({ playing: true, loading: false, error: null });
      applyVolume(0);
      return true;
    } catch (err) {
      if (mine !== playToken) return false;
      setState({ playing: false, loading: false, error: mapPlayRejection(err) });
      return false;
    }
  }

  function pause(): void {
    playToken++;
    cancelRamp();
    if (audioEl) audioEl.pause();
    setState({ playing: false, loading: false });
  }

  async function togglePlay(id?: string): Promise<boolean> {
    const targetId = id ?? state.activeTrackId;
    if (targetId && state.activeTrackId === targetId && state.playing) {
      pause();
      return false;
    }
    return playTrack(targetId ?? undefined);
  }

  async function stop(): Promise<void> {
    playToken++;
    cancelRamp();
    const hadActive = state.activeTrackId !== null || state.playing || loadedTrackId !== null;
    if (audioEl) {
      audioEl.pause();
      audioEl.currentTime = 0;
      if (audioEl.removeAttribute) audioEl.removeAttribute("src");
      else audioEl.src = "";
    }
    loadedTrackId = null;
    loadedSrc = "";
    if (!hadActive) return;
    setState({ activeTrackId: null, playing: false, loading: false, error: null });
    await storage.saveSettings({ ...currentSettings(), activeTrackId: null });
  }

  async function nextTrack(): Promise<boolean> {
    const nextId = computeNextTrackId(state.tracks, state.activeTrackId, 1);
    if (!nextId) return false;
    if (nextId === state.activeTrackId && audioEl) {
      audioEl.currentTime = 0;
    }
    return playTrack(nextId);
  }

  async function prevTrack(): Promise<boolean> {
    const prevId = computeNextTrackId(state.tracks, state.activeTrackId, -1);
    if (!prevId) return false;
    if (prevId === state.activeTrackId && audioEl) {
      audioEl.currentTime = 0;
    }
    return playTrack(prevId);
  }

  async function setLoopMode(loopMode: LoopMode): Promise<void> {
    if (audioEl) audioEl.loop = loopMode === "single";
    setState({ loopMode });
    await storage.saveSettings({ ...currentSettings(), loopMode });
  }

  async function setVolume(nextVol: number): Promise<void> {
    const volume = clampVolume(nextVol);
    const muted = volume > 0 ? false : state.muted;
    setState({ volume, muted });
    applyVolume(0);
    await storage.saveSettings({ ...currentSettings(), volume, muted });
  }

  async function setMuted(muted: boolean): Promise<void> {
    setState({ muted });
    applyVolume(0);
    await storage.saveSettings({ ...currentSettings(), muted });
  }

  async function toggleMuted(): Promise<void> {
    await setMuted(!state.muted);
  }

  function setDucked(on: boolean): void {
    if (ducked === on) return;
    ducked = on;
    applyVolume(on ? rampConfig.down : rampConfig.up);
  }

  function clearError(): void {
    if (state.error) setState({ error: null });
  }

  function subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getSnapshot(): CustomMusicSnapshot {
    return state;
  }

  function dispose(): void {
    playToken++;
    cancelRamp();
    if (audioEl) {
      audioEl.removeEventListener("ended", handleEnded);
      audioEl.removeEventListener("error", handleError);
      audioEl.pause();
      if (audioEl.removeAttribute) audioEl.removeAttribute("src");
      else audioEl.src = "";
      audioEl = null;
    }
    loadedTrackId = null;
    loadedSrc = "";
    for (const url of objectUrls.values()) {
      revokeObjectUrl(url);
    }
    objectUrls.clear();
  }

  return {
    init,
    listTracks,
    addFiles,
    addUrl,
    renameTrack,
    deleteTrack,
    selectTrack: playTrack,
    playTrack,
    pause,
    togglePlay,
    stop,
    nextTrack,
    prevTrack,
    setLoopMode,
    setVolume,
    setMuted,
    toggleMuted,
    setDucked,
    clearError,
    subscribe,
    getSnapshot,
    dispose,
  };
}

export const customMusic = createCustomMusicPlayer({
  onActivateCustomMusic: () => {
    void setAmbience(null);
    if (store.get().settings.ambience !== "off") {
      store.settings({ ambience: "off" });
    }
  },
  initialDucked: isDucked(),
});

onDuckChange((on) => {
  customMusic.setDucked(on);
});

onAmbienceStart(() => {
  void customMusic.stop();
});
