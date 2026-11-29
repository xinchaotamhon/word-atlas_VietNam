import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CUSTOM_MUSIC_DB_NAME,
  CUSTOM_MUSIC_DUCK_FACTOR,
  cleanTrackTitle,
  computeNextTrackId,
  createCustomMusicPlayer,
  createIndexedDbStorage,
  effectiveCustomVolume,
  isSupportedAudioFile,
  validateMusicUrl,
  type AudioElementLike,
  type CustomMusicSettings,
  type CustomMusicStorage,
  type CustomMusicTrack,
} from "./customMusic";
import { duck, isDucked, onDuckChange } from "./sound";

class FakeAudioElement implements AudioElementLike {
  src = "";
  volume = 1;
  muted = false;
  loop = false;
  currentTime = 0;
  preload = "auto";
  error: { code: number } | null = null;
  playCalls = 0;
  pauseCalls = 0;
  playRejectWith: Error | null = null;
  private listeners = new Map<"ended" | "error", Set<() => void>>();

  async play(): Promise<void> {
    this.playCalls++;
    if (this.playRejectWith) throw this.playRejectWith;
  }

  pause(): void {
    this.pauseCalls++;
  }

  addEventListener(type: "ended" | "error", listener: () => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: "ended" | "error", listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  emitEvent(type: "ended" | "error"): void {
    this.listeners.get(type)?.forEach((fn) => fn());
  }

  removeAttribute(name: string): void {
    if (name === "src") this.src = "";
  }
}

function createMemoryStorage(initial?: {
  tracks?: CustomMusicTrack[];
  settings?: Partial<CustomMusicSettings>;
  blobs?: Record<string, Blob>;
}): CustomMusicStorage {
  const tracks = new Map<string, CustomMusicTrack>((initial?.tracks ?? []).map((t) => [t.id, { ...t }]));
  const blobs = new Map<string, Blob>(Object.entries(initial?.blobs ?? {}));
  let settings: CustomMusicSettings = {
    activeTrackId: null,
    loopMode: "playlist",
    volume: 0.5,
    muted: false,
    ...initial?.settings,
  };
  return {
    async load() {
      return {
        tracks: [...tracks.values()].sort((a, b) => a.addedAt - b.addedAt),
        settings: { ...settings },
        blobs: new Map(blobs),
      };
    },
    async saveTrack(track, blob) {
      tracks.set(track.id, { ...track });
      if (blob) blobs.set(track.id, blob);
    },
    async updateTrack(track) {
      tracks.set(track.id, { ...track });
    },
    async deleteTrack(id) {
      tracks.delete(id);
      blobs.delete(id);
    },
    async saveSettings(next) {
      settings = { ...next };
    },
    async getBlob(id) {
      return blobs.get(id) ?? null;
    },
  };
}

/** Minimal in-memory IDBFactory shim to verify word-atlas-music schema & transactions. */
function createFakeIndexedDb(): { factory: IDBFactory; openedNames: string[] } {
  const databases = new Map<string, Map<string, { keyPath: string | null; data: Map<IDBValidKey, unknown> }>>();
  const openedNames: string[] = [];

  const makeRequest = <T,>() => {
    const req: {
      result: T;
      error: Error | null;
      onsuccess: ((ev: Event) => void) | null;
      onerror: ((ev: Event) => void) | null;
      onupgradeneeded: ((ev: Event) => void) | null;
    } = {
      result: undefined as unknown as T,
      error: null,
      onsuccess: null,
      onerror: null,
      onupgradeneeded: null,
    };
    return req;
  };

  const factory = {
    open(name: string) {
      openedNames.push(name);
      const req = makeRequest<IDBDatabase>();
      queueMicrotask(() => {
        let isNew = false;
        let stores = databases.get(name);
        if (!stores) {
          stores = new Map();
          databases.set(name, stores);
          isNew = true;
        }
        const storeMap = stores;
        const db = {
          get objectStoreNames() {
            const names = [...storeMap.keys()];
            return {
              contains: (s: string) => storeMap.has(s),
              length: names.length,
              item: (i: number) => names[i] ?? null,
              [Symbol.iterator]: () => names[Symbol.iterator](),
            } as unknown as DOMStringList;
          },
          createObjectStore(storeName: string, opts?: IDBObjectStoreParameters) {
            const created = { keyPath: (opts?.keyPath as string) ?? null, data: new Map<IDBValidKey, unknown>() };
            storeMap.set(storeName, created);
            return {} as IDBObjectStore;
          },
          transaction(names: string | string[]) {
            void names;
            const tx: {
              oncomplete: ((ev: Event) => void) | null;
              onerror: ((ev: Event) => void) | null;
              onabort: ((ev: Event) => void) | null;
              objectStore: (storeName: string) => IDBObjectStore;
            } = {
              oncomplete: null,
              onerror: null,
              onabort: null,
              objectStore(storeName: string) {
                const entry = storeMap.get(storeName);
                if (!entry) throw new Error(`Missing store ${storeName}`);
                return {
                  put(val: unknown, key?: IDBValidKey) {
                    const k = entry.keyPath ? ((val as Record<string, IDBValidKey>)[entry.keyPath] as IDBValidKey) : key!;
                    entry.data.set(k, val);
                    const r = makeRequest<IDBValidKey>();
                    r.result = k;
                    queueMicrotask(() => r.onsuccess?.(new Event("success")));
                    return r as unknown as IDBRequest<IDBValidKey>;
                  },
                  get(key: IDBValidKey) {
                    const r = makeRequest<unknown>();
                    r.result = entry.data.get(key);
                    queueMicrotask(() => r.onsuccess?.(new Event("success")));
                    return r as unknown as IDBRequest<unknown>;
                  },
                  getAll() {
                    const r = makeRequest<unknown[]>();
                    r.result = [...entry.data.values()];
                    queueMicrotask(() => r.onsuccess?.(new Event("success")));
                    return r as unknown as IDBRequest<unknown[]>;
                  },
                  getAllKeys() {
                    const r = makeRequest<IDBValidKey[]>();
                    r.result = [...entry.data.keys()];
                    queueMicrotask(() => r.onsuccess?.(new Event("success")));
                    return r as unknown as IDBRequest<IDBValidKey[]>;
                  },
                  delete(key: IDBValidKey) {
                    entry.data.delete(key);
                    const r = makeRequest<undefined>();
                    queueMicrotask(() => r.onsuccess?.(new Event("success")));
                    return r as unknown as IDBRequest<undefined>;
                  },
                } as unknown as IDBObjectStore;
              },
            };
            queueMicrotask(() => tx.oncomplete?.(new Event("complete")));
            return tx as unknown as IDBTransaction;
          },
          close() {},
        } as unknown as IDBDatabase;
        req.result = db;
        if (isNew) req.onupgradeneeded?.(new Event("upgradeneeded"));
        req.onsuccess?.(new Event("success"));
      });
      return req as unknown as IDBOpenDBRequest;
    },
  } as unknown as IDBFactory;

  return { factory, openedNames };
}

test("cleanTrackTitle strips audio extensions and underscores cleanly", () => {
  assert.equal(cleanTrackTitle("01_Rainy-Study_LoFi.mp3"), "01 Rainy-Study LoFi");
  assert.equal(cleanTrackTitle("  Night_Piano.FLAC "), "Night Piano");
  assert.equal(cleanTrackTitle(".mp3"), "Bản nhạc không tên");
  assert.equal(cleanTrackTitle("   "), "Bản nhạc không tên");
});

test("validateMusicUrl accepts HTTP(S) audio/stream URLs and rejects unsafe schemes", () => {
  const okMp3 = validateMusicUrl(" https://cdn.example.com/music/Rainy%20Day.mp3 ");
  assert.equal(okMp3.ok, true);
  if (okMp3.ok) {
    assert.equal(okMp3.url, "https://cdn.example.com/music/Rainy%20Day.mp3");
    assert.equal(okMp3.suggestedTitle, "Rainy Day");
  }

  const okStream = validateMusicUrl("http://localhost:8080/lofi-stream");
  assert.equal(okStream.ok, true);
  if (okStream.ok) {
    assert.equal(okStream.suggestedTitle, "lofi-stream");
  }

  assert.equal(validateMusicUrl("").ok, false);
  assert.equal(validateMusicUrl("not a url").ok, false);
  assert.equal(validateMusicUrl("javascript:alert(1)").ok, false);
  assert.equal(validateMusicUrl("data:audio/mp3;base64,AAAA").ok, false);
  assert.equal(validateMusicUrl("file:///D:/song.mp3").ok, false);
  assert.equal(validateMusicUrl("ftp://files.example.com/song.mp3").ok, false);
});

test("isSupportedAudioFile validates MIME type, extension fallback, and non-empty size", () => {
  assert.equal(isSupportedAudioFile({ name: "study.mp3", type: "audio/mpeg", size: 1024 }), true);
  assert.equal(isSupportedAudioFile({ name: "lossless.flac", type: "", size: 2048 }), true);
  assert.equal(isSupportedAudioFile({ name: "voice.m4a", type: "", size: 512 }), true);
  assert.equal(isSupportedAudioFile({ name: "empty.mp3", type: "audio/mpeg", size: 0 }), false);
  assert.equal(isSupportedAudioFile({ name: "cover.png", type: "image/png", size: 1024 }), false);
  assert.equal(isSupportedAudioFile({ name: "notes.txt", type: "text/plain", size: 200 }), false);
});

test("computeNextTrackId cycles forward and backward across playlist", () => {
  const list: CustomMusicTrack[] = [
    { id: "a", title: "A", sourceType: "url", url: "https://e.com/a.mp3", sizeBytes: 0, addedAt: 1 },
    { id: "b", title: "B", sourceType: "url", url: "https://e.com/b.mp3", sizeBytes: 0, addedAt: 2 },
    { id: "c", title: "C", sourceType: "url", url: "https://e.com/c.mp3", sizeBytes: 0, addedAt: 3 },
  ];
  assert.equal(computeNextTrackId([], "a", 1), null);
  assert.equal(computeNextTrackId(list, null, 1), "a");
  assert.equal(computeNextTrackId(list, null, -1), "c");
  assert.equal(computeNextTrackId(list, "a", 1), "b");
  assert.equal(computeNextTrackId(list, "c", 1), "a");
  assert.equal(computeNextTrackId(list, "a", -1), "c");
});

test("effectiveCustomVolume respects mute, clamp, and ~0.28x ducking", () => {
  assert.equal(effectiveCustomVolume(0.5, false, false), 0.5);
  assert.ok(Math.abs(effectiveCustomVolume(0.5, false, true) - 0.5 * CUSTOM_MUSIC_DUCK_FACTOR) < 1e-6);
  assert.equal(effectiveCustomVolume(0.5, true, false), 0);
  assert.equal(effectiveCustomVolume(0.5, true, true), 0);
  assert.equal(effectiveCustomVolume(2, false, false), 1);
  assert.equal(effectiveCustomVolume(-0.2, false, false), 0);
});

test("IndexedDB word-atlas-music persists tracks, blobs, and settings across reloads", async () => {
  const { factory, openedNames } = createFakeIndexedDb();
  const s1 = createIndexedDbStorage(CUSTOM_MUSIC_DB_NAME, factory);
  const track: CustomMusicTrack = {
    id: "trk-1",
    title: "Warm Rain",
    sourceType: "file",
    url: "",
    sizeBytes: 4,
    addedAt: 1000,
    mimeType: "audio/mpeg",
  };
  const blob = new Blob(["test"], { type: "audio/mpeg" });

  await s1.saveTrack(track, blob);
  await s1.saveSettings({ activeTrackId: "trk-1", loopMode: "single", volume: 0.7, muted: true });

  // Second storage handle simulates fresh page load against the same IDBFactory
  const s2 = createIndexedDbStorage(CUSTOM_MUSIC_DB_NAME, factory);
  const loaded = await s2.load();
  assert.equal(openedNames[0], "word-atlas-music");
  assert.equal(loaded.tracks.length, 1);
  assert.equal(loaded.tracks[0].title, "Warm Rain");
  assert.equal(loaded.blobs.get("trk-1")?.size, 4);
  assert.deepEqual(loaded.settings, { activeTrackId: "trk-1", loopMode: "single", volume: 0.7, muted: true });

  await s2.deleteTrack("trk-1");
  const afterDelete = await s2.load();
  assert.equal(afterDelete.tracks.length, 0);
  assert.equal(afterDelete.blobs.get("trk-1"), undefined);
  assert.equal(afterDelete.settings.activeTrackId, null);
});

test("player adds files/URLs, renames, deletes with URL.revokeObjectURL, and enforces mutual exclusivity", async () => {
  const audio = new FakeAudioElement();
  const createdUrls: string[] = [];
  const revokedUrls: string[] = [];
  let builtinStopped = 0;
  let seq = 0;

  const player = createCustomMusicPlayer({
    storage: createMemoryStorage(),
    createAudio: () => audio,
    createObjectUrl: () => {
      const u = `blob:track-${++seq}`;
      createdUrls.push(u);
      return u;
    },
    revokeObjectUrl: (u) => revokedUrls.push(u),
    onActivateCustomMusic: () => {
      builtinStopped++;
    },
    rampMs: 0,
  });

  await player.init();
  const file1 = new File(["aaa"], "01_Focus_Beat.mp3", { type: "audio/mpeg" });
  const badFile = new File([], "empty.mp3", { type: "audio/mpeg" });
  const fileRes = await player.addFiles([file1, badFile]);

  assert.equal(fileRes.added.length, 1);
  assert.equal(fileRes.rejected.length, 1);
  assert.equal(fileRes.added[0].title, "01 Focus Beat");
  assert.equal(createdUrls.length, 1);

  const urlRes = await player.addUrl("https://audio.example.com/study_piano.ogg");
  assert.equal(urlRes.ok, true);
  assert.equal(player.getSnapshot().tracks.length, 2);

  // Select and play file track -> triggers mutual exclusivity callback
  const played = await player.playTrack(fileRes.added[0].id);
  assert.equal(played, true);
  assert.equal(builtinStopped, 1);
  assert.equal(audio.src, createdUrls[0]);
  assert.equal(audio.playCalls, 1);
  assert.equal(player.getSnapshot().playing, true);

  // Pause keeps activeTrackId and pauses audio
  player.pause();
  assert.equal(audio.pauseCalls, 1);
  assert.equal(player.getSnapshot().playing, false);
  assert.equal(player.getSnapshot().activeTrackId, fileRes.added[0].id);

  // Resume does not overwrite currentTime / src
  audio.currentTime = 42;
  await player.playTrack(fileRes.added[0].id);
  assert.equal(audio.currentTime, 42);
  assert.equal(audio.playCalls, 2);

  // Rename track
  assert.equal(await player.renameTrack(fileRes.added[0].id, "  Evening Rain  "), true);
  assert.equal(player.getSnapshot().tracks[0].title, "Evening Rain");
  assert.equal(await player.renameTrack(fileRes.added[0].id, "   "), false);

  // Delete active file track -> stops playback and revokes object URL
  await player.deleteTrack(fileRes.added[0].id);
  assert.deepEqual(revokedUrls, [createdUrls[0]]);
  assert.equal(player.getSnapshot().activeTrackId, null);
  assert.equal(player.getSnapshot().playing, false);
  assert.equal(player.getSnapshot().tracks.length, 1);
});

test("player cycles tracks in playlist mode, loops in single mode, and ducks via sound.ts", async () => {
  const audio = new FakeAudioElement();
  const storage = createMemoryStorage({
    tracks: [
      { id: "t1", title: "One", sourceType: "url", url: "https://example.com/1.mp3", sizeBytes: 0, addedAt: 10 },
      { id: "t2", title: "Two", sourceType: "url", url: "https://example.com/2.mp3", sizeBytes: 0, addedAt: 20 },
    ],
    settings: { activeTrackId: null, loopMode: "playlist", volume: 0.8, muted: false },
  });

  const player = createCustomMusicPlayer({
    storage,
    createAudio: () => audio,
    rampMs: 0,
  });
  const unsubDuck = onDuckChange((on) => player.setDucked(on));

  try {
    await player.init();
    await player.playTrack("t1");
    assert.equal(audio.loop, false);
    assert.equal(audio.volume, 0.8);

    // Ducking via sound.duck(true/false) lowers volume to ~0.28x and restores
    duck(true);
    assert.equal(isDucked(), true);
    assert.ok(Math.abs(audio.volume - 0.8 * CUSTOM_MUSIC_DUCK_FACTOR) < 1e-6);

    duck(false);
    assert.equal(isDucked(), false);
    assert.ok(Math.abs(audio.volume - 0.8) < 1e-6);

    // Mute and unmute
    await player.setMuted(true);
    assert.equal(audio.muted, true);
    assert.equal(audio.volume, 0);
    await player.setMuted(false);
    assert.equal(audio.muted, false);
    assert.ok(Math.abs(audio.volume - 0.8) < 1e-6);

    // Track end in playlist mode advances to t2, then wraps to t1
    audio.emitEvent("ended");
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(player.getSnapshot().activeTrackId, "t2");
    assert.equal(audio.src, "https://example.com/2.mp3");

    await player.prevTrack();
    assert.equal(player.getSnapshot().activeTrackId, "t1");

    // Switch to single loop mode
    await player.setLoopMode("single");
    assert.equal(audio.loop, true);

    // Stop clears playback and activeTrackId
    await player.stop();
    assert.equal(player.getSnapshot().activeTrackId, null);
    assert.equal(player.getSnapshot().playing, false);
    assert.equal(audio.src, "");
  } finally {
    unsubDuck();
    duck(false);
    player.dispose();
  }
});

test("player smoothly ramps ducking volume and handles playback errors cleanly", async () => {
  const audio = new FakeAudioElement();
  const storage = createMemoryStorage({
    tracks: [{ id: "t1", title: "Smooth", sourceType: "url", url: "https://example.com/ok.mp3", sizeBytes: 0, addedAt: 1 }],
    settings: { volume: 1, muted: false, loopMode: "playlist", activeTrackId: null },
  });
  const player = createCustomMusicPlayer({
    storage,
    createAudio: () => audio,
    rampMs: { down: 45, up: 45 },
  });
  await player.init();
  assert.equal(await player.playTrack("t1"), true);
  assert.equal(audio.volume, 1);

  player.setDucked(true);
  await new Promise((r) => setTimeout(r, 90));
  assert.ok(Math.abs(audio.volume - CUSTOM_MUSIC_DUCK_FACTOR) < 1e-6);

  player.setDucked(false);
  await new Promise((r) => setTimeout(r, 90));
  assert.ok(Math.abs(audio.volume - 1) < 1e-6);

  audio.playRejectWith = Object.assign(new Error("Blocked"), { name: "NotAllowedError" });
  player.pause();
  const ok = await player.playTrack("t1");
  assert.equal(ok, false);
  assert.equal(player.getSnapshot().playing, false);
  assert.ok(player.getSnapshot().error);

  audio.playRejectWith = null;
  assert.equal(await player.playTrack("t1"), true);
  audio.error = { code: 4 };
  audio.emitEvent("error");
  assert.equal(player.getSnapshot().playing, false);
  assert.ok(player.getSnapshot().error);
  player.dispose();
});
