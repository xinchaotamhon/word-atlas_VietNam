import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ARENA_ANIMALS,
  ARENA_P2P_RELAY_COUNT,
  type ArenaIdentity,
  type ArenaPacket,
  type ArenaWirePacket,
  attachTrysteroRoomSession,
  buildRoomCode,
  classifyTrysteroError,
  createArenaIdentity,
  deriveP2pRoomTopic,
  isValidArenaWirePacket,
  normalizeRelayWsUrl,
  parseArenaIdentity,
  type P2pHelloPayload,
  type P2pRoomSessionHandles,
  resolveArenaRole,
} from "./arena";

test("createArenaIdentity assigns a valid cute animal mascot and tag", () => {
  const me = createArenaIdentity();
  assert.ok(ARENA_ANIMALS.some((a) => a.id === me.animal));
  assert.match(me.name, /#\d{2}$/);
  assert.ok(me.id.length >= 6);
});

test("normalizeRelayWsUrl converts https/bare domains cleanly to wss /ws endpoint", () => {
  assert.equal(normalizeRelayWsUrl("https://relay.example.workers.dev/"), "wss://relay.example.workers.dev/ws");
  assert.equal(normalizeRelayWsUrl("http://localhost:8787"), "ws://localhost:8787/ws");
  assert.equal(normalizeRelayWsUrl("   "), null);
});

test("buildRoomCode generates unambiguous 5-char uppercase room codes", () => {
  const code = buildRoomCode();
  assert.match(code, /^[A-Z0-9]{5}$/);
});

test("deriveP2pRoomTopic derives private room and random queue topics", () => {
  assert.equal(deriveP2pRoomTopic({ roomCode: " ab29k ", topic: "travel", mode: "daily" }), "room-AB29K");
  assert.equal(deriveP2pRoomTopic({ roomCode: "", topic: "", mode: "word" }), "queue-all-word");
  assert.equal(deriveP2pRoomTopic({ roomCode: "", topic: "health", mode: "daily" }), "queue-health-daily");
  assert.ok(ARENA_P2P_RELAY_COUNT > 0);
});

test("resolveArenaRole breaks ties deterministically between both peers", () => {
  assert.equal(resolveArenaRole("aaa", "bbb"), "host");
  assert.equal(resolveArenaRole("bbb", "aaa"), "guest");
  assert.equal(resolveArenaRole("same", "same", "peer-1", "peer-2"), "host");
  assert.equal(resolveArenaRole("same", "same", "peer-2", "peer-1"), "guest");
});

test("parseArenaIdentity and isValidArenaWirePacket reject malformed P2P payloads", () => {
  assert.deepEqual(parseArenaIdentity({ id: "abc123", name: "Thỏ Nâu #12", animal: "cat" }), {
    id: "abc123",
    name: "Thỏ Nâu #12",
    animal: "cat",
  });
  assert.deepEqual(parseArenaIdentity({ id: "abc123", name: "Stranger", animal: "dragon" }), {
    id: "abc123",
    name: "Stranger",
    animal: "rabbit",
  });
  assert.equal(parseArenaIdentity({ id: "", name: "No ID", animal: "cat" }), null);
  assert.equal(parseArenaIdentity(null), null);

  assert.equal(
    isValidArenaWirePacket({
      type: "deck",
      roundId: "r1",
      items: [{ id: "w1", word: "apple", target: "apple", audioKind: "uk" }],
    }),
    true,
  );
  assert.equal(isValidArenaWirePacket({ type: "progress", roundId: "r1", doneCount: 3, finishedAt: null }), true);
  assert.equal(isValidArenaWirePacket({ type: "progress", roundId: "r1", doneCount: -1, finishedAt: null }), false);
  assert.equal(isValidArenaWirePacket({ type: "matched" }), false);
});

test("classifyTrysteroError filters transient peer noise and surfaces fatal errors", () => {
  assert.match(classifyTrysteroError({ code: "relay-failed", message: "down" }, { hasMatched: false, roomCode: "" }) ?? "", /Nostr relay/);
  assert.match(classifyTrysteroError({ code: "room-full", message: "full" }, { hasMatched: false, roomCode: "ab12c" }) ?? "", /AB12C/);
  assert.equal(classifyTrysteroError({ code: "room-full", message: "full" }, { hasMatched: true, roomCode: "AB12C" }), null);
  assert.equal(classifyTrysteroError({ code: "peer-connect-failed", message: "ice" }, { hasMatched: false, roomCode: "" }), null);
  assert.equal(classifyTrysteroError({ code: "handshake-failed", message: "hs" }, { hasMatched: true, roomCode: "" }), null);
});

function createMockP2pHandles(selfPeerId = "peer-self") {
  const peers: Record<string, unknown> = {};
  const sentHellos: Array<{ data: P2pHelloPayload; target?: string | string[] | null }> = [];
  const sentPackets: Array<{ data: ArenaWirePacket; target?: string | string[] | null }> = [];
  let helloHandler: ((data: P2pHelloPayload, ctx: { peerId: string }) => unknown) | null = null;
  let packetHandler: ((data: ArenaWirePacket, ctx: { peerId: string }) => unknown) | null = null;
  let joinHandler: Parameters<P2pRoomSessionHandles["room"]["onPeerJoin"]>[0] | null = null;
  let leaveHandler: Parameters<P2pRoomSessionHandles["room"]["onPeerLeave"]>[0] | null = null;
  let errorHandler: Parameters<P2pRoomSessionHandles["room"]["onError"]>[0] | null = null;
  let leaveCalls = 0;

  const handles: P2pRoomSessionHandles = {
    hello: {
      async send(data, options) {
        sentHellos.push({ data, target: options?.target });
      },
      onMessage(fn) {
        helloHandler = fn;
        return () => {
          if (helloHandler === fn) helloHandler = null;
        };
      },
    },
    packet: {
      async send(data, options) {
        sentPackets.push({ data, target: options?.target });
      },
      onMessage(fn) {
        packetHandler = fn;
        return () => {
          if (packetHandler === fn) packetHandler = null;
        };
      },
    },
    room: {
      getSelf: async () => ({ peerId: selfPeerId }) as Awaited<ReturnType<P2pRoomSessionHandles["room"]["getSelf"]>>,
      getPeers: () => peers as ReturnType<P2pRoomSessionHandles["room"]["getPeers"]>,
      onPeerJoin(fn) {
        joinHandler = fn;
        return () => {
          if (joinHandler === fn) joinHandler = null;
        };
      },
      onPeerLeave(fn) {
        leaveHandler = fn;
        return () => {
          if (leaveHandler === fn) leaveHandler = null;
        };
      },
      onError(fn) {
        errorHandler = fn;
        return () => {
          if (errorHandler === fn) errorHandler = null;
        };
      },
      async leave() {
        leaveCalls += 1;
      },
    },
  };

  return {
    handles,
    peers,
    sentHellos,
    sentPackets,
    getLeaveCalls: () => leaveCalls,
    hasActiveListeners: () => Boolean(helloHandler || packetHandler || joinHandler || leaveHandler || errorHandler),
    triggerJoin: (peerId: string) => {
      peers[peerId] = {};
      joinHandler?.({ peerId, userId: peerId, roles: [] });
    },
    triggerHello: (peerId: string, data: P2pHelloPayload) => helloHandler?.(data, { peerId }),
    triggerPacket: (peerId: string, data: ArenaWirePacket) => packetHandler?.(data, { peerId }),
    triggerLeave: (peerId: string) => {
      delete peers[peerId];
      leaveHandler?.({ peerId, userId: peerId });
    },
    triggerError: (err: Parameters<NonNullable<typeof errorHandler>>[0]) => errorHandler?.(err),
  };
}

test("attachTrysteroRoomSession pairs 1-to-1, rejects 3rd peer politely, and cleans up on close", () => {
  const me: ArenaIdentity = { id: "aaa-me", name: "Thỏ Nâu #10", animal: "rabbit" };
  const peerB: ArenaIdentity = { id: "bbb-opp", name: "Mèo Mướp #20", animal: "cat" };
  const peerC: ArenaIdentity = { id: "ccc-late", name: "Cún Vàng #30", animal: "dog" };
  const events: ArenaPacket[] = [];
  const mock = createMockP2pHandles("peer-a");

  const conn = attachTrysteroRoomSession(mock.handles, {
    me,
    roomCode: "",
    onEvent: (pkt) => events.push(pkt),
  });

  // Peer B joins -> we announce ourselves to B
  mock.triggerJoin("peer-b");
  assert.deepEqual(mock.sentHellos, [{ data: { me }, target: "peer-b" }]);

  // Peer B sends hello -> we pair with B as host (aaa-me < bbb-opp)
  mock.triggerHello("peer-b", { me: peerB });
  assert.deepEqual(events, [{ type: "matched", role: "host", peer: peerB }]);

  // Sending game packets targets only peer-b
  conn.send({ type: "progress", roundId: "r1", doneCount: 1, finishedAt: null });
  assert.deepEqual(mock.sentPackets, [
    { data: { type: "progress", roundId: "r1", doneCount: 1, finishedAt: null }, target: "peer-b" },
  ]);

  // Late 3rd peer C joins -> politely reject with { busy: true } and ignore C's hello/packets
  mock.triggerJoin("peer-c");
  mock.triggerHello("peer-c", { me: peerC });
  mock.triggerPacket("peer-c", { type: "progress", roundId: "r1", doneCount: 5, finishedAt: 100 });
  assert.deepEqual(
    mock.sentHellos.filter((h) => h.target === "peer-c"),
    [
      { data: { busy: true }, target: "peer-c" },
      { data: { busy: true }, target: "peer-c" },
    ],
  );
  assert.equal(events.length, 1);

  // Unpaired peer C leaving does not affect the match; paired peer B leaving emits peer_left once
  mock.triggerLeave("peer-c");
  assert.equal(events.length, 1);
  mock.triggerLeave("peer-b");
  mock.triggerLeave("peer-b");
  assert.deepEqual(events, [
    { type: "matched", role: "host", peer: peerB },
    { type: "peer_left" },
  ]);

  // Idempotent close unsubscribes all handlers and calls room.leave() once
  conn.close();
  conn.close();
  assert.equal(mock.getLeaveCalls(), 1);
  assert.equal(mock.hasActiveListeners(), false);
});

test("attachTrysteroRoomSession ignores busy from unpaired peers and notifies peer_left if paired peer rejects", () => {
  const me: ArenaIdentity = { id: "zzz-me", name: "Sóc Nâu #55", animal: "squirrel" };
  const peerD: ArenaIdentity = { id: "ddd-free", name: "Cá Vàng #44", animal: "fish" };
  const events: ArenaPacket[] = [];
  const mock = createMockP2pHandles("peer-c");

  const conn = attachTrysteroRoomSession(mock.handles, {
    me,
    roomCode: "AB12C",
    onEvent: (pkt) => events.push(pkt),
  });

  // Busy peer A rejects us before we match anyone -> keep waiting cleanly
  mock.triggerJoin("peer-a");
  mock.triggerHello("peer-a", { busy: true });
  assert.equal(events.length, 0);

  // Free peer D greets us -> match succeeds cleanly
  mock.triggerJoin("peer-d");
  mock.triggerHello("peer-d", { me: peerD });
  assert.deepEqual(events, [{ type: "matched", role: "guest", peer: peerD }]);

  // If peer D subsequently reports busy (simultaneous collision), emit peer_left once
  mock.triggerHello("peer-d", { busy: true });
  assert.deepEqual(events, [
    { type: "matched", role: "guest", peer: peerD },
    { type: "peer_left" },
  ]);

  // Transient peer errors stay silent; relay-failed propagates
  mock.triggerError({ code: "peer-connect-failed", message: "ice failed", appId: "a", roomId: "r", peerId: "peer-d", turnConfigured: false });
  assert.equal(events.length, 2);
  mock.triggerError({ code: "relay-failed", message: "all down", appId: "a", roomId: "r" });
  assert.equal(events.length, 3);
  assert.equal(events[2]?.type, "error");

  conn.close();
});

