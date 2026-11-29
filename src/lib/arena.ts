import { defaultRelayUrls, joinRoom, type Room, type RoomError } from "trystero";
import type { Atlas, WordRef } from "../atlas/types";
import { shuffle } from "./text";

export type ArenaAnimalId =
  | "rabbit"
  | "cat"
  | "dog"
  | "bird"
  | "fish"
  | "turtle"
  | "squirrel"
  | "snail";

export interface ArenaAnimal {
  id: ArenaAnimalId;
  label: string;
  tint: string;
}

export const ARENA_ANIMALS: readonly ArenaAnimal[] = [
  { id: "rabbit", label: "Thỏ Nâu", tint: "terra" },
  { id: "cat", label: "Mèo Mướp", tint: "ochre" },
  { id: "dog", label: "Cún Vàng", tint: "sage" },
  { id: "bird", label: "Chim Sẻ", tint: "sky" },
  { id: "fish", label: "Cá Vàng", tint: "terra" },
  { id: "turtle", label: "Rùa Xanh", tint: "sage" },
  { id: "squirrel", label: "Sóc Nâu", tint: "ochre" },
  { id: "snail", label: "Ốc Sên", tint: "sky" },
] as const;

export interface ArenaIdentity {
  id: string;
  name: string;
  animal: ArenaAnimalId;
}

export type ArenaMode = "word" | "daily";
export type ArenaTransportKind = "local" | "edge" | "p2p";

export interface ArenaDeckItem {
  id: string;
  word: string;
  target: string;
  audioKind: "uk" | "ex";
}

export type ArenaPacket =
  | { type: "matched"; role: "host" | "guest"; peer: ArenaIdentity }
  | { type: "deck"; roundId: string; items: ArenaDeckItem[] }
  | { type: "progress"; roundId: string; doneCount: number; finishedAt: number | null }
  | { type: "peer_left" }
  | { type: "error"; message: string };

export interface ArenaConnection {
  send: (packet: Exclude<ArenaPacket, { type: "matched" } | { type: "peer_left" } | { type: "error" }>) => void;
  close: () => void;
}

const IDENTITY_KEY = "word-atlas:arena-me";
const RELAY_STORAGE_KEY = "word-atlas:arena-relay";
export const ARENA_ROUND_SIZE = 5;

function makeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().slice(0, 12);
  }
  return `${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

export function createArenaIdentity(): ArenaIdentity {
  const animal = ARENA_ANIMALS[Math.floor(Math.random() * ARENA_ANIMALS.length)];
  const tag = String(Math.floor(10 + Math.random() * 89));
  return {
    id: makeId(),
    name: `${animal.label} #${tag}`,
    animal: animal.id,
  };
}

export function loadOrCreateArenaIdentity(): ArenaIdentity {
  try {
    const raw = sessionStorage.getItem(IDENTITY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ArenaIdentity>;
      if (parsed?.id && parsed?.name && parsed?.animal) {
        return {
          id: String(parsed.id),
          name: String(parsed.name),
          animal: ARENA_ANIMALS.some((a) => a.id === parsed.animal) ? (parsed.animal as ArenaAnimalId) : "rabbit",
        };
      }
    }
  } catch {
    /* ignore storage limits */
  }
  const fresh = createArenaIdentity();
  saveArenaIdentity(fresh);
  return fresh;
}

export function saveArenaIdentity(me: ArenaIdentity) {
  try {
    sessionStorage.setItem(IDENTITY_KEY, JSON.stringify(me));
  } catch {
    /* optional */
  }
}

export function readRelayUrl(): string {
  try {
    return localStorage.getItem(RELAY_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function saveRelayUrl(url: string) {
  try {
    localStorage.setItem(RELAY_STORAGE_KEY, url.trim());
  } catch {
    /* optional */
  }
}

export function buildRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 5; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function normalizeRelayWsUrl(rawUrl: string): string | null {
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

/** Select random playable round items for the requested topic + mode (`word` or `daily`). */
export function pickArenaDeck(
  atlas: Atlas,
  topic: string,
  mode: ArenaMode,
  sentences: Record<string, [string, string]> | null,
  count = ARENA_ROUND_SIZE,
  seed = Date.now(),
): ArenaDeckItem[] {
  const ti = topic && topic !== "all" ? atlas.topics.findIndex(([k]) => k === topic) : -1;
  const pool: WordRef[] = atlas.words.filter((w) => {
    if (ti >= 0 && w.topic !== ti) return false;
    if (mode === "daily") return !!sentences?.[w.id]?.[0] && (w.media & 8) !== 0;
    return (w.media & 2) !== 0;
  });
  const picked = shuffle(pool.length > 0 ? pool : atlas.words, seed).slice(0, count);
  return picked.map((w) => ({
    id: w.id,
    word: w.word,
    target: mode === "daily" ? (sentences?.[w.id]?.[0] || w.word) : w.word,
    audioKind: mode === "daily" ? "ex" : "uk",
  }));
}

interface ConnectOpts {
  transport: ArenaTransportKind;
  me: ArenaIdentity;
  topic: string;
  mode: ArenaMode;
  roomCode: string; // empty string = random queue match
  relayUrl: string;
  onEvent: (pkt: ArenaPacket) => void;
}

/** Open a live 2-player session over Local BroadcastChannel, Edge WebSocket Relay, or Trystero Nostr P2P. */
export function connectArena(opts: ConnectOpts): ArenaConnection {
  if (opts.transport === "p2p") {
    return connectTrysteroP2p(opts);
  }

  if (opts.transport === "edge") {
    return connectEdgeWs(opts);
  }

  return connectLocalBroadcast(opts);
}

function connectLocalBroadcast(opts: ConnectOpts): ArenaConnection {
  if (typeof BroadcastChannel === "undefined") {
    opts.onEvent({ type: "error", message: "Trình duyệt không hỗ trợ BroadcastChannel." });
    return { send: () => {}, close: () => {} };
  }
  const ch = new BroadcastChannel("word-atlas-arena-v1");
  const channelBucket = opts.roomCode
    ? `room:${opts.roomCode.toUpperCase()}`
    : `queue:${opts.topic || "all"}:${opts.mode}`;
  let peerId: string | null = null;
  let closed = false;

  const post = (payload: Record<string, unknown>) => {
    if (!closed) ch.postMessage({ ...payload, bucket: channelBucket, sender: opts.me.id });
  };

  ch.onmessage = (ev) => {
    const msg = ev.data as Record<string, unknown> | null;
    if (!msg || msg.bucket !== channelBucket || msg.sender === opts.me.id) return;

    if (msg.kind === "hello" && !peerId && msg.peer) {
      const other = msg.peer as ArenaIdentity;
      peerId = other.id;
      const role = opts.me.id < other.id ? "host" : "guest";
      post({ kind: "ack", peer: opts.me, target: other.id });
      opts.onEvent({ type: "matched", role, peer: other });
      return;
    }

    if (msg.kind === "ack" && msg.target === opts.me.id && !peerId && msg.peer) {
      const other = msg.peer as ArenaIdentity;
      peerId = other.id;
      const role = opts.me.id < other.id ? "host" : "guest";
      opts.onEvent({ type: "matched", role, peer: other });
      return;
    }

    if (msg.kind === "bye") {
      opts.onEvent({ type: "peer_left" });
      return;
    }

    if (msg.kind === "packet" && msg.packet) {
      opts.onEvent(msg.packet as ArenaPacket);
    }
  };

  // Announce presence right away and ping periodically until matched
  post({ kind: "hello", peer: opts.me });
  const ping = window.setInterval(() => {
    if (!peerId && !closed) post({ kind: "hello", peer: opts.me });
  }, 900);

  return {
    send(packet) {
      post({ kind: "packet", packet });
    },
    close() {
      if (closed) return;
      closed = true;
      window.clearInterval(ping);
      if (peerId) {
        ch.postMessage({ kind: "bye", bucket: channelBucket, sender: opts.me.id });
      }
      ch.close();
    },
  };
}

function connectEdgeWs(opts: ConnectOpts): ArenaConnection {
  const baseWs = normalizeRelayWsUrl(opts.relayUrl);
  if (!baseWs) {
    opts.onEvent({
      type: "error",
      message: "Chưa có địa chỉ Edge Relay hợp lệ (ví dụ https://word-atlas-arena-relay.ten-cua-ban.workers.dev).",
    });
    return { send: () => {}, close: () => {} };
  }

  let closed = false;
  let activeWs: WebSocket | null = null;

  const openRoomSocket = (room: string, pairedInfo?: { role: "host" | "guest"; peer: ArenaIdentity }) => {
    const u = new URL(baseWs);
    u.searchParams.set("room", room);
    u.searchParams.set("pid", opts.me.id);
    u.searchParams.set("name", opts.me.name);
    u.searchParams.set("animal", opts.me.animal);
    const ws = new WebSocket(u.toString());
    activeWs = ws;

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as ArenaPacket & { type: string };
        if (msg.type === "matched" && pairedInfo) return;
        opts.onEvent(msg);
      } catch {
        /* ignore invalid relay message */
      }
    };
    ws.onerror = () => {
      if (!closed) opts.onEvent({ type: "error", message: "Không kết nối được tới máy chủ Edge Relay." });
    };
    ws.onclose = () => {
      if (!closed && activeWs === ws) opts.onEvent({ type: "peer_left" });
    };
    if (pairedInfo) {
      ws.onopen = () => {
        opts.onEvent({ type: "matched", role: pairedInfo.role, peer: pairedInfo.peer });
      };
    }
  };

  if (opts.roomCode) {
    openRoomSocket(opts.roomCode.toUpperCase());
  } else {
    const u = new URL(baseWs);
    u.searchParams.set("pid", opts.me.id);
    u.searchParams.set("name", opts.me.name);
    u.searchParams.set("animal", opts.me.animal);
    u.searchParams.set("topic", opts.topic || "all");
    u.searchParams.set("mode", opts.mode);
    const qws = new WebSocket(u.toString());
    activeWs = qws;

    qws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as {
          type?: string;
          roomCode?: string;
          role?: "host" | "guest";
          peer?: ArenaIdentity;
        };
        if (msg.type === "paired" && msg.roomCode && msg.role && msg.peer) {
          qws.close(1000, "paired");
          openRoomSocket(msg.roomCode, { role: msg.role, peer: msg.peer });
        }
      } catch {
        /* ignore invalid queue message */
      }
    };
    qws.onerror = () => {
      if (!closed) opts.onEvent({ type: "error", message: "Lỗi kết nối hàng chờ Edge Relay." });
    };
  }

  return {
    send(packet) {
      if (activeWs && activeWs.readyState === WebSocket.OPEN) {
        activeWs.send(JSON.stringify(packet));
      }
    },
    close() {
      closed = true;
      activeWs?.close();
      activeWs = null;
    },
  };
}

export const TRYSTERO_APP_ID = "word-atlas-arena-v1";
export const ARENA_P2P_RELAY_COUNT = defaultRelayUrls.length;

export type ArenaWirePacket = Exclude<ArenaPacket, { type: "matched" } | { type: "peer_left" } | { type: "error" }>;

export interface P2pHelloPayload {
  me?: ArenaIdentity;
  busy?: boolean;
}

export interface P2pActionLike<T> {
  send: (data: T, options?: { target?: string | string[] | null }) => Promise<void>;
  onMessage: (handler: (data: T, context: { peerId: string }) => unknown) => () => void;
}

export interface P2pRoomSessionHandles {
  hello: P2pActionLike<P2pHelloPayload>;
  packet: P2pActionLike<ArenaWirePacket>;
  room: Pick<Room, "getSelf" | "getPeers" | "onPeerJoin" | "onPeerLeave" | "onError" | "leave">;
}

/** Derive the Trystero room topic for either a private room code or a random topic+mode queue. */
export function deriveP2pRoomTopic(opts: { roomCode: string; topic: string; mode: ArenaMode }): string {
  const code = opts.roomCode.trim().toUpperCase();
  if (code) return `room-${code}`;
  const topicSlug = opts.topic.trim() || "all";
  return `queue-${topicSlug}-${opts.mode}`;
}

/** Deterministically assign host vs guest roles between two matched Arena identities. */
export function resolveArenaRole(
  myId: string,
  otherId: string,
  myPeerId?: string,
  otherPeerId?: string,
): "host" | "guest" {
  if (myId !== otherId) return myId < otherId ? "host" : "guest";
  if (myPeerId && otherPeerId && myPeerId !== otherPeerId) {
    return myPeerId < otherPeerId ? "host" : "guest";
  }
  return "host";
}

/** Validate and normalize an incoming peer identity payload from an untrusted P2P channel. */
export function parseArenaIdentity(raw: unknown): ArenaIdentity | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === "string" ? obj.id.trim() : "";
  const name = typeof obj.name === "string" ? obj.name.trim() : "";
  if (!id || id.length > 64 || !name || name.length > 64) return null;
  const animal = ARENA_ANIMALS.some((a) => a.id === obj.animal) ? (obj.animal as ArenaAnimalId) : "rabbit";
  return { id, name, animal };
}

/** Validate an incoming deck or progress packet received over the P2P data channel. */
export function isValidArenaWirePacket(raw: unknown): raw is ArenaWirePacket {
  if (!raw || typeof raw !== "object") return false;
  const obj = raw as Record<string, unknown>;
  if (obj.type === "deck") {
    if (typeof obj.roundId !== "string" || !obj.roundId || !Array.isArray(obj.items)) return false;
    return obj.items.every((item) => {
      if (!item || typeof item !== "object") return false;
      const it = item as Record<string, unknown>;
      return (
        typeof it.id === "string" &&
        typeof it.word === "string" &&
        typeof it.target === "string" &&
        (it.audioKind === "uk" || it.audioKind === "ex")
      );
    });
  }
  if (obj.type === "progress") {
    return (
      typeof obj.roundId === "string" &&
      typeof obj.doneCount === "number" &&
      Number.isFinite(obj.doneCount) &&
      obj.doneCount >= 0 &&
      (obj.finishedAt === null ||
        (typeof obj.finishedAt === "number" && Number.isFinite(obj.finishedAt) && obj.finishedAt >= 0))
    );
  }
  return false;
}

/** Map Trystero RoomError events to user-facing errors, suppressing transient single-peer noise. */
export function classifyTrysteroError(
  err: Pick<RoomError, "code" | "message">,
  opts: { hasMatched: boolean; roomCode: string },
): string | null {
  switch (err.code) {
    case "relay-failed":
      return "Không kết nối được tới các Nostr relay công cộng cho P2P. Kiểm tra mạng hoặc chuyển sang Cloudflare Edge Relay.";
    case "room-full":
      if (opts.hasMatched) return null;
      return `Phòng riêng ${opts.roomCode.trim().toUpperCase()} đã đủ 2 người chơi. Hãy tạo mã phòng khác.`;
    case "identity-failed":
    case "plugin-failed":
    case "banned":
      return `Không thể khởi tạo phiên P2P (${err.code}).`;
    case "peer-connect-failed":
    case "handshake-failed":
    case "peer-error":
    case "decrypt-failed":
      // Transient single-peer WebRTC/ICE failures stay silent so queue search or active matches continue cleanly.
      return null;
  }
}

/** Bind 1-to-1 Arena matchmaking, busy-peer rejection, and packet forwarding onto a Trystero room. */
export function attachTrysteroRoomSession(
  handles: P2pRoomSessionHandles,
  opts: Pick<ConnectOpts, "me" | "roomCode" | "onEvent">,
): ArenaConnection {
  const { hello, packet: packetAction, room } = handles;
  const trimmedCode = opts.roomCode.trim().toUpperCase();

  let closed = false;
  let selfPeerId: string | undefined;
  let pairedPeerId: string | null = null;
  let hasMatched = false;
  let leftNotified = false;

  void room
    .getSelf()
    .then((self) => {
      if (!closed) selfPeerId = self.peerId;
    })
    .catch(() => {});

  const unsubHello = hello.onMessage((data, ctx) => {
    if (closed || !data || typeof data !== "object") return;

    if (data.busy === true) {
      if (hasMatched && pairedPeerId === ctx.peerId && !leftNotified) {
        leftNotified = true;
        opts.onEvent({ type: "peer_left" });
      }
      return;
    }

    const other = parseArenaIdentity(data.me);
    if (!other) return;

    if (hasMatched) {
      if (pairedPeerId !== ctx.peerId) {
        void hello.send({ busy: true }, { target: ctx.peerId }).catch(() => {});
      }
      return;
    }

    hasMatched = true;
    pairedPeerId = ctx.peerId;

    // Tell any other peers already present in a shared queue room that this slot is taken.
    for (const otherId of Object.keys(room.getPeers())) {
      if (otherId !== ctx.peerId) {
        void hello.send({ busy: true }, { target: otherId }).catch(() => {});
      }
    }

    const role = resolveArenaRole(opts.me.id, other.id, selfPeerId, ctx.peerId);
    opts.onEvent({ type: "matched", role, peer: other });
  });

  const unsubPacket = packetAction.onMessage((pkt, ctx) => {
    if (closed || !hasMatched || ctx.peerId !== pairedPeerId) return;
    if (!isValidArenaWirePacket(pkt)) return;
    opts.onEvent(pkt);
  });

  const unsubJoin = room.onPeerJoin(({ peerId }) => {
    if (closed) return;
    if (hasMatched) {
      if (pairedPeerId !== peerId) {
        void hello.send({ busy: true }, { target: peerId }).catch(() => {});
      }
      return;
    }
    void hello.send({ me: opts.me }, { target: peerId }).catch(() => {});
  });

  const unsubLeave = room.onPeerLeave(({ peerId }) => {
    if (closed || !hasMatched || peerId !== pairedPeerId || leftNotified) return;
    leftNotified = true;
    opts.onEvent({ type: "peer_left" });
  });

  const unsubError = room.onError((err) => {
    if (closed) return;
    const fatalMsg = classifyTrysteroError(err, {
      hasMatched,
      roomCode: trimmedCode,
    });
    if (fatalMsg) {
      opts.onEvent({ type: "error", message: fatalMsg });
    }
  });

  return {
    send(packet) {
      if (closed || !pairedPeerId) return;
      void packetAction.send(packet, { target: pairedPeerId }).catch(() => {});
    },
    close() {
      if (closed) return;
      closed = true;
      unsubHello();
      unsubPacket();
      unsubJoin();
      unsubLeave();
      unsubError();
      void room.leave().catch(() => {});
    },
  };
}

function connectTrysteroP2p(opts: ConnectOpts): ArenaConnection {
  if (defaultRelayUrls.length === 0) {
    opts.onEvent({ type: "error", message: "Không tìm thấy danh sách Nostr relay mặc định cho P2P." });
    return { send: () => {}, close: () => {} };
  }

  const trimmedCode = opts.roomCode.trim().toUpperCase();
  const roomTopic = deriveP2pRoomTopic({
    roomCode: trimmedCode,
    topic: opts.topic,
    mode: opts.mode,
  });

  let room: Room;
  try {
    room = joinRoom(
      {
        appId: TRYSTERO_APP_ID,
        maxUsers: trimmedCode ? 2 : undefined,
      },
      roomTopic,
    );
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    opts.onEvent({ type: "error", message: `Không thể mở phòng P2P (${detail}).` });
    return { send: () => {}, close: () => {} };
  }

  const hello = room.makeAction<P2pHelloPayload>("hello");
  const packet = room.makeAction<ArenaWirePacket>("packet");

  return attachTrysteroRoomSession({ hello, packet, room }, opts);
}

