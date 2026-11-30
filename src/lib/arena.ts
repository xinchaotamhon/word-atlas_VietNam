import { joinRoom, type Room, type RoomError } from "trystero";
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

const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
/** Built-in Edge Relay URL injected via `VITE_ARENA_RELAY_URL` or defaulting to the deployed Cloudflare Worker. */
export const DEFAULT_ARENA_RELAY_URL = (
  viteEnv?.VITE_ARENA_RELAY_URL || "https://word-atlas-arena-relay.xinchao-tamhon.workers.dev"
).trim();

/** Read the active Edge Relay URL, falling back to `DEFAULT_ARENA_RELAY_URL`. */
export function readRelayUrl(): string {
  try {
    const saved = localStorage.getItem(RELAY_STORAGE_KEY)?.trim();
    return saved || DEFAULT_ARENA_RELAY_URL;
  } catch {
    return DEFAULT_ARENA_RELAY_URL;
  }
}

/** Persist a custom Edge Relay URL or clear storage when blank to restore the default. */
export function saveRelayUrl(url: string) {
  try {
    const trimmed = url.trim();
    if (!trimmed) localStorage.removeItem(RELAY_STORAGE_KEY);
    else localStorage.setItem(RELAY_STORAGE_KEY, trimmed);
  } catch {
    /* optional */
  }
}

/** Extract a sanitized `#/arena?room=CODE` invite code from a hash URL, if present. */
export function parseArenaInviteFromHash(hash: string): { roomCode: string } | null {
  const qIdx = hash.indexOf("?");
  if (qIdx < 0) return null;
  const params = new URLSearchParams(hash.slice(qIdx + 1));
  const raw = (params.get("room") || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
    .slice(0, 8);
  return raw ? { roomCode: raw } : null;
}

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
      message: "Chưa có máy chủ Edge Relay khả dụng. Hãy chọn P2P Trực tiếp hoặc nhập địa chỉ máy chủ riêng.",
    });
    return { send: () => {}, close: () => {} };
  }

  let closed = false;
  let roomMatched = false;
  let activeWs: WebSocket | null = null;
  const pendingPackets: Array<Exclude<ArenaPacket, { type: "matched" } | { type: "peer_left" } | { type: "error" }>> = [];

  const openRoomSocket = (room: string) => {
    const u = new URL(baseWs);
    u.searchParams.set("room", room);
    u.searchParams.set("pid", opts.me.id);
    u.searchParams.set("name", opts.me.name);
    u.searchParams.set("animal", opts.me.animal);
    const ws = new WebSocket(u.toString());
    let errored = false;
    roomMatched = false;
    activeWs = ws;

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as ArenaPacket | { type: "waiting"; room?: string };
        if (msg.type === "waiting") return;
        if (msg.type === "matched") {
          roomMatched = true;
          opts.onEvent(msg);
          while (pendingPackets.length > 0 && ws.readyState === WebSocket.OPEN) {
            const pkt = pendingPackets.shift();
            if (pkt) ws.send(JSON.stringify(pkt));
          }
          return;
        }
        opts.onEvent(msg);
      } catch {
        /* ignore invalid relay message */
      }
    };
    ws.onerror = () => {
      errored = true;
      if (!closed) opts.onEvent({ type: "error", message: "Không kết nối được tới máy chủ Edge Relay." });
    };
    ws.onclose = () => {
      if (!closed && !errored && activeWs === ws) opts.onEvent({ type: "peer_left" });
    };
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
    let paired = false;
    let errored = false;
    activeWs = qws;

    qws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as {
          type?: string;
          roomCode?: string;
        };
        if (msg.type === "paired" && msg.roomCode) {
          paired = true;
          qws.close(1000, "paired");
          openRoomSocket(msg.roomCode);
        }
      } catch {
        /* ignore invalid queue message */
      }
    };
    qws.onerror = () => {
      errored = true;
      if (!closed) opts.onEvent({ type: "error", message: "Lỗi kết nối hàng chờ Edge Relay." });
    };
    qws.onclose = () => {
      if (!closed && !paired && !errored && activeWs === qws) {
        opts.onEvent({ type: "error", message: "Mất kết nối tới hàng chờ Edge Relay." });
      }
    };
  }

  return {
    send(packet) {
      if (roomMatched && activeWs && activeWs.readyState === WebSocket.OPEN) {
        activeWs.send(JSON.stringify(packet));
      } else if (!closed) {
        if (pendingPackets.length >= 16) pendingPackets.shift();
        pendingPackets.push(packet);
      }
    },
    close() {
      closed = true;
      pendingPackets.length = 0;
      activeWs?.close();
      activeWs = null;
    },
  };
}

export const TRYSTERO_APP_ID = "word-atlas-arena-v1";
/** Healthy public Nostr relays verified live across multi-pass WebSocket roundtrips. */
export const ARENA_P2P_RELAYS: readonly string[] = [
  "wss://nostr-01.yakihonne.com",
  "wss://nostr.azzamo.net",
  "wss://nostrelay.circum.space",
  "wss://nostr.sathoarder.com",
  "wss://fanfares.nostr1.com",
  "wss://nostr.hifish.org",
  "wss://relay.angor.io",
  "wss://relay.nostr.com",
] as const;
export const ARENA_P2P_RELAY_COUNT = ARENA_P2P_RELAYS.length;

export type ArenaWirePacket = Exclude<ArenaPacket, { type: "matched" } | { type: "peer_left" } | { type: "error" }>;

export interface P2pHelloPayload {
  kind?: "hello" | "pair_offer" | "pair_accept" | "busy";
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

export interface P2pRoomSessionOptions {
  iceWatchdogMs?: number;
  proposalTimeoutMs?: number;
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

/** Map Trystero RoomError events to user-facing errors, surfacing private-room or repeated ICE failures. */
export function classifyTrysteroError(
  err: Pick<RoomError, "code" | "message">,
  opts: { hasMatched: boolean; roomCode: string; peerFailureCount?: number },
): string | null {
  switch (err.code) {
    case "relay-failed":
      return "Không kết nối được tới các Nostr relay công cộng cho P2P. Kiểm tra mạng hoặc chuyển sang Edge Relay.";
    case "room-full":
      if (opts.hasMatched) return null;
      return `Phòng riêng ${opts.roomCode.trim().toUpperCase()} đã đủ 2 người chơi. Hãy tạo mã phòng khác.`;
    case "identity-failed":
    case "plugin-failed":
    case "banned":
      return `Không thể khởi tạo phiên P2P (${err.code}).`;
    case "peer-connect-failed":
    case "handshake-failed":
      if (opts.hasMatched) return null;
      if (opts.roomCode.trim()) {
        return "Không thể kết nối trực tiếp P2P qua WebRTC/NAT giữa hai thiết bị. Hãy chuyển sang Edge Relay.";
      }
      if ((opts.peerFailureCount ?? 1) >= 2) {
        return "Kết nối P2P đang bị mạng hoặc NAT chặn (WebRTC thất bại). Hãy chuyển sang Edge Relay.";
      }
      return null;
    case "peer-error":
    case "decrypt-failed":
      return null;
  }
}

const DEFAULT_ICE_WATCHDOG_MS = 15_000;
const DEFAULT_PROPOSAL_TIMEOUT_MS = 2_500;
const MAX_PENDING_PACKETS = 16;

/** Bind deterministic 1-to-1 offer/accept Arena matchmaking, pre-match packet buffering, and ICE watchdogs onto a Trystero room. */
export function attachTrysteroRoomSession(
  handles: P2pRoomSessionHandles,
  opts: Pick<ConnectOpts, "me" | "roomCode" | "onEvent">,
  sessionOpts: P2pRoomSessionOptions = {},
): ArenaConnection {
  const { hello, packet: packetAction, room } = handles;
  const trimmedCode = opts.roomCode.trim().toUpperCase();
  const iceWatchdogMs = sessionOpts.iceWatchdogMs ?? DEFAULT_ICE_WATCHDOG_MS;
  const proposalTimeoutMs = sessionOpts.proposalTimeoutMs ?? DEFAULT_PROPOSAL_TIMEOUT_MS;

  type SessionPhase = "searching" | "proposing" | "matched" | "closed";
  let phase: SessionPhase = "searching";
  let selfPeerId: string | undefined;
  let proposedPeerId: string | null = null;
  let pairedPeerId: string | null = null;
  let leftNotified = false;
  let peerFailureCount = 0;

  let proposalTimer: ReturnType<typeof setTimeout> | null = null;
  let iceWatchdogTimer: ReturnType<typeof setTimeout> | null = null;

  const candidates = new Map<string, ArenaIdentity>();
  const pendingInboundOffers = new Map<string, ArenaIdentity>();
  const pendingPackets: Array<{ peerId: string; packet: ArenaWirePacket }> = [];

  const clearTimers = () => {
    if (proposalTimer !== null) {
      clearTimeout(proposalTimer);
      proposalTimer = null;
    }
    if (iceWatchdogTimer !== null) {
      clearTimeout(iceWatchdogTimer);
      iceWatchdogTimer = null;
    }
  };

  const clearProposalTimer = () => {
    if (proposalTimer !== null) {
      clearTimeout(proposalTimer);
      proposalTimer = null;
    }
  };

  void room
    .getSelf()
    .then((self) => {
      if (phase !== "closed") selfPeerId = self.peerId;
    })
    .catch(() => {});

  const isClosed = () => phase === "closed";

  const commitMatch = (peerId: string, other: ArenaIdentity, sendAccept: boolean) => {
    if (phase === "closed" || phase === "matched") return;
    clearTimers();
    phase = "matched";
    proposedPeerId = null;
    pairedPeerId = peerId;

    if (sendAccept) {
      void hello.send({ kind: "pair_accept", me: opts.me }, { target: peerId }).catch(() => {});
    }

    const notifyBusy = new Set<string>([
      ...Object.keys(room.getPeers()),
      ...candidates.keys(),
      ...pendingInboundOffers.keys(),
    ]);
    for (const otherId of notifyBusy) {
      if (otherId !== peerId) {
        void hello.send({ kind: "busy", busy: true }, { target: otherId }).catch(() => {});
      }
    }

    candidates.clear();
    pendingInboundOffers.clear();

    const role = resolveArenaRole(opts.me.id, other.id, selfPeerId, peerId);
    opts.onEvent({ type: "matched", role, peer: other });

    // Flush any wire packets (e.g. deck) that arrived before matched state completed.
    const buffered = pendingPackets.splice(0, pendingPackets.length);
    for (const item of buffered) {
      if (isClosed()) break;
      if (item.peerId === peerId) {
        opts.onEvent(item.packet);
      }
    }
  };

  const tryAdvancePairing = () => {
    if (phase !== "searching") return;

    const firstInbound = pendingInboundOffers.entries().next();
    if (!firstInbound.done) {
      const [candId, candMe] = firstInbound.value;
      commitMatch(candId, candMe, true);
      return;
    }

    const sortedCandidates = [...candidates.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    for (const [candId, candMe] of sortedCandidates) {
      if (resolveArenaRole(opts.me.id, candMe.id, selfPeerId, candId) === "host") {
        phase = "proposing";
        proposedPeerId = candId;
        clearProposalTimer();
        proposalTimer = setTimeout(() => {
          proposalTimer = null;
          if (phase === "proposing" && proposedPeerId === candId) {
            phase = "searching";
            proposedPeerId = null;
            candidates.delete(candId);
            tryAdvancePairing();
          }
        }, proposalTimeoutMs);
        void hello.send({ kind: "pair_offer", me: opts.me }, { target: candId }).catch(() => {});
        return;
      }
    }
  };

  const resetProposalAndAdvance = (peerId: string) => {
    if (phase === "proposing" && proposedPeerId === peerId) {
      clearProposalTimer();
      phase = "searching";
      proposedPeerId = null;
      tryAdvancePairing();
    }
  };

  const unsubHello = hello.onMessage((data, ctx) => {
    if (phase === "closed" || !data || typeof data !== "object") return;

    if (data.busy === true || data.kind === "busy") {
      candidates.delete(ctx.peerId);
      pendingInboundOffers.delete(ctx.peerId);
      if (phase === "matched" && pairedPeerId === ctx.peerId && !leftNotified) {
        leftNotified = true;
        opts.onEvent({ type: "peer_left" });
        return;
      }
      resetProposalAndAdvance(ctx.peerId);
      return;
    }

    const other = parseArenaIdentity(data.me);
    if (!other) return;

    if (phase === "matched") {
      if (pairedPeerId !== ctx.peerId) {
        void hello.send({ kind: "busy", busy: true }, { target: ctx.peerId }).catch(() => {});
      }
      return;
    }

    const msgKind = data.kind ?? "hello";
    if (msgKind === "pair_accept") {
      if (phase === "searching" || (phase === "proposing" && proposedPeerId === ctx.peerId)) {
        commitMatch(ctx.peerId, other, false);
      } else {
        void hello.send({ kind: "busy", busy: true }, { target: ctx.peerId }).catch(() => {});
      }
      return;
    }

    if (msgKind === "pair_offer") {
      candidates.set(ctx.peerId, other);
      if (phase === "searching" || (phase === "proposing" && proposedPeerId === ctx.peerId)) {
        commitMatch(ctx.peerId, other, true);
      } else {
        pendingInboundOffers.set(ctx.peerId, other);
      }
      return;
    }

    candidates.set(ctx.peerId, other);
    tryAdvancePairing();
  });

  const unsubPacket = packetAction.onMessage((pkt, ctx) => {
    if (phase === "closed" || !isValidArenaWirePacket(pkt)) return;
    if (phase !== "matched") {
      if (pendingPackets.length < MAX_PENDING_PACKETS) {
        pendingPackets.push({ peerId: ctx.peerId, packet: pkt });
      }
      return;
    }
    if (ctx.peerId !== pairedPeerId) return;
    opts.onEvent(pkt);
  });

  const unsubJoin = room.onPeerJoin(({ peerId }) => {
    if (phase === "closed") return;
    if (phase === "matched") {
      if (pairedPeerId !== peerId) {
        void hello.send({ kind: "busy", busy: true }, { target: peerId }).catch(() => {});
      }
      return;
    }
    void hello.send({ kind: "hello", me: opts.me }, { target: peerId }).catch(() => {});
  });

  const unsubLeave = room.onPeerLeave(({ peerId }) => {
    if (phase === "closed") return;
    candidates.delete(peerId);
    pendingInboundOffers.delete(peerId);
    for (let i = pendingPackets.length - 1; i >= 0; i -= 1) {
      if (pendingPackets[i].peerId === peerId) pendingPackets.splice(i, 1);
    }
    if (phase === "proposing" && proposedPeerId === peerId) {
      resetProposalAndAdvance(peerId);
      return;
    }
    if (phase !== "matched" || peerId !== pairedPeerId || leftNotified) return;
    leftNotified = true;
    opts.onEvent({ type: "peer_left" });
  });

  const unsubError = room.onError((err) => {
    if (phase === "closed") return;
    if ((err.code === "peer-connect-failed" || err.code === "handshake-failed") && phase !== "matched") {
      peerFailureCount += 1;
      if (!trimmedCode && iceWatchdogTimer === null && peerFailureCount === 1) {
        iceWatchdogTimer = setTimeout(() => {
          iceWatchdogTimer = null;
          if (phase !== "matched" && phase !== "closed") {
            const msg = classifyTrysteroError(
              { code: err.code, message: err.message },
              { hasMatched: false, roomCode: "", peerFailureCount: 2 },
            );
            if (msg) {
              clearTimers();
              opts.onEvent({ type: "error", message: msg });
            }
          }
        }, iceWatchdogMs);
      }
    }
    const fatalMsg = classifyTrysteroError(err, {
      hasMatched: phase === "matched",
      roomCode: trimmedCode,
      peerFailureCount,
    });
    if (fatalMsg) {
      clearTimers();
      opts.onEvent({ type: "error", message: fatalMsg });
    }
  });

  return {
    send(packet) {
      if (phase === "closed" || !pairedPeerId) return;
      void packetAction.send(packet, { target: pairedPeerId }).catch(() => {});
    },
    close() {
      if (phase === "closed") return;
      phase = "closed";
      clearTimers();
      candidates.clear();
      pendingInboundOffers.clear();
      pendingPackets.length = 0;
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
  if (ARENA_P2P_RELAYS.length === 0) {
    opts.onEvent({ type: "error", message: "Không tìm thấy danh sách Nostr relay cho P2P." });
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
        relayConfig: {
          urls: [...ARENA_P2P_RELAYS],
          redundancy: 6,
        },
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

