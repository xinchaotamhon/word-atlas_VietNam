import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ARENA_ANIMALS,
  ARENA_P2P_RELAYS,
  ARENA_P2P_RELAY_COUNT,
  type ArenaIdentity,
  type ArenaPacket,
  type ArenaWirePacket,
  attachTrysteroRoomSession,
  buildRoomCode,
  classifyTrysteroError,
  createArenaIdentity,
  DEFAULT_ARENA_RELAY_URL,
  deriveP2pRoomTopic,
  isValidArenaWirePacket,
  normalizeRelayWsUrl,
  parseArenaIdentity,
  parseArenaInviteFromHash,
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
  assert.match(DEFAULT_ARENA_RELAY_URL, /^https:\/\/word-atlas-arena-relay\..+\.workers\.dev$/);
  assert.equal(normalizeRelayWsUrl(DEFAULT_ARENA_RELAY_URL), `${DEFAULT_ARENA_RELAY_URL.replace(/^https:/, "wss:")}/ws`);
});

test("parseArenaInviteFromHash extracts and sanitizes room invite code", () => {
  assert.deepEqual(parseArenaInviteFromHash("#/arena?room=ab29k"), { roomCode: "AB29K" });
  assert.deepEqual(parseArenaInviteFromHash("#/arena?foo=1&room=a!b-123456789"), { roomCode: "AB-12345" });
  assert.equal(parseArenaInviteFromHash("#/arena"), null);
  assert.equal(parseArenaInviteFromHash("#/arena?room=   "), null);
  assert.equal(parseArenaInviteFromHash("#/atlas?mode=daily"), null);
});

test("buildRoomCode generates unambiguous 5-char uppercase room codes", () => {
  const code = buildRoomCode();
  assert.match(code, /^[A-Z0-9]{5}$/);
});

test("deriveP2pRoomTopic derives private room and random queue topics and uses vetted healthy relays", () => {
  assert.equal(deriveP2pRoomTopic({ roomCode: " ab29k ", topic: "travel", mode: "daily" }), "room-AB29K");
  assert.equal(deriveP2pRoomTopic({ roomCode: "", topic: "", mode: "word" }), "queue-all-word");
  assert.equal(deriveP2pRoomTopic({ roomCode: "", topic: "health", mode: "daily" }), "queue-health-daily");
  assert.ok(ARENA_P2P_RELAY_COUNT >= 6);
  assert.equal(ARENA_P2P_RELAYS.length, ARENA_P2P_RELAY_COUNT);
  assert.ok(ARENA_P2P_RELAYS.every((u) => u.startsWith("wss://")));
  assert.equal(ARENA_P2P_RELAYS.includes("wss://nostr-pub.wellorder.net"), false);
  assert.equal(ARENA_P2P_RELAYS.includes("wss://nostr.liberty.fans"), false);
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

test("classifyTrysteroError surfaces private-room and repeated ICE failures while suppressing single queue noise", () => {
  assert.match(classifyTrysteroError({ code: "relay-failed", message: "down" }, { hasMatched: false, roomCode: "" }) ?? "", /Nostr relay/);
  assert.match(classifyTrysteroError({ code: "room-full", message: "full" }, { hasMatched: false, roomCode: "ab12c" }) ?? "", /AB12C/);
  assert.equal(classifyTrysteroError({ code: "room-full", message: "full" }, { hasMatched: true, roomCode: "AB12C" }), null);
  assert.equal(classifyTrysteroError({ code: "peer-connect-failed", message: "ice" }, { hasMatched: false, roomCode: "" }), null);
  assert.match(
    classifyTrysteroError({ code: "peer-connect-failed", message: "ice" }, { hasMatched: false, roomCode: "", peerFailureCount: 2 }) ?? "",
    /Edge Relay/,
  );
  assert.match(
    classifyTrysteroError({ code: "peer-connect-failed", message: "ice" }, { hasMatched: false, roomCode: "AB12C" }) ?? "",
    /WebRTC\/NAT/,
  );
  assert.match(
    classifyTrysteroError({ code: "handshake-failed", message: "hs" }, { hasMatched: false, roomCode: "AB12C" }) ?? "",
    /Edge Relay/,
  );
  assert.equal(classifyTrysteroError({ code: "handshake-failed", message: "hs" }, { hasMatched: true, roomCode: "AB12C" }), null);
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

test("attachTrysteroRoomSession pairs symmetrically via offer/accept, rejects 3rd peer, and cleans up on close", () => {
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

  // Peer B joins -> we send hello, then on receiving B's hello we send pair_offer (aaa-me < bbb-opp)
  mock.triggerJoin("peer-b");
  assert.deepEqual(mock.sentHellos, [{ data: { kind: "hello", me }, target: "peer-b" }]);
  mock.triggerHello("peer-b", { kind: "hello", me: peerB });
  assert.deepEqual(mock.sentHellos[1], { data: { kind: "pair_offer", me }, target: "peer-b" });
  assert.equal(events.length, 0);

  // Peer B replies pair_accept -> match commits cleanly
  mock.triggerHello("peer-b", { kind: "pair_accept", me: peerB });
  assert.deepEqual(events, [{ type: "matched", role: "host", peer: peerB }]);

  // Sending game packets targets only peer-b
  conn.send({ type: "progress", roundId: "r1", doneCount: 1, finishedAt: null });
  assert.deepEqual(mock.sentPackets, [
    { data: { type: "progress", roundId: "r1", doneCount: 1, finishedAt: null }, target: "peer-b" },
  ]);

  // Late 3rd peer C joins -> politely reject with busy and ignore C's hello/packets
  mock.triggerJoin("peer-c");
  mock.triggerHello("peer-c", { kind: "hello", me: peerC });
  mock.triggerPacket("peer-c", { type: "progress", roundId: "r1", doneCount: 5, finishedAt: 100 });
  assert.deepEqual(
    mock.sentHellos.filter((h) => h.target === "peer-c"),
    [
      { data: { kind: "busy", busy: true }, target: "peer-c" },
      { data: { kind: "busy", busy: true }, target: "peer-c" },
    ],
  );
  assert.equal(events.length, 1);

  // Unpaired C leaving keeps match; paired B leaving emits peer_left once
  mock.triggerLeave("peer-c");
  assert.equal(events.length, 1);
  mock.triggerLeave("peer-b");
  mock.triggerLeave("peer-b");
  assert.deepEqual(events, [
    { type: "matched", role: "host", peer: peerB },
    { type: "peer_left" },
  ]);

  // Rejoin cleanup: close is idempotent and releases room via room.leave()
  conn.close();
  conn.close();
  assert.equal(mock.getLeaveCalls(), 1);
  assert.equal(mock.hasActiveListeners(), false);
});

test("attachTrysteroRoomSession resolves 3-way collision tie-breaker without broken triangles", () => {
  const me: ArenaIdentity = { id: "bbb-me", name: "Mèo Mướp #20", animal: "cat" };
  const peerA: ArenaIdentity = { id: "aaa-host", name: "Thỏ Nâu #10", animal: "rabbit" };
  const peerC: ArenaIdentity = { id: "ccc-guest", name: "Cún Vàng #30", animal: "dog" };
  const events: ArenaPacket[] = [];
  const mock = createMockP2pHandles("peer-b");

  const conn = attachTrysteroRoomSession(mock.handles, {
    me,
    roomCode: "",
    onEvent: (pkt) => events.push(pkt),
  });

  // Step 1: C greets us first (bbb-me < ccc-guest) -> we lock proposing to C
  mock.triggerJoin("peer-c");
  mock.triggerHello("peer-c", { kind: "hello", me: peerC });
  assert.deepEqual(mock.sentHellos.at(-1), { data: { kind: "pair_offer", me }, target: "peer-c" });

  // Step 2: While proposing to C, A (aaa-host < bbb-me) sends us a pair_offer -> queued cleanly, no premature match
  mock.triggerJoin("peer-a");
  mock.triggerHello("peer-a", { kind: "pair_offer", me: peerA });
  assert.equal(events.length, 0);

  // Step 3: C rejects us as busy -> we automatically pivot to A's queued offer and accept!
  mock.triggerHello("peer-c", { kind: "busy", busy: true });
  assert.deepEqual(events, [{ type: "matched", role: "guest", peer: peerA }]);
  assert.deepEqual(
    mock.sentHellos.filter((h) => h.target === "peer-a").at(-1),
    { data: { kind: "pair_accept", me }, target: "peer-a" },
  );

  conn.close();
});

test("attachTrysteroRoomSession buffers out-of-order deck packets arriving before matched completes", () => {
  const me: ArenaIdentity = { id: "zzz-me", name: "Sóc Nâu #55", animal: "squirrel" };
  const peerA: ArenaIdentity = { id: "aaa-host", name: "Cá Vàng #44", animal: "fish" };
  const deckPkt: ArenaWirePacket = {
    type: "deck",
    roundId: "r-early",
    items: [{ id: "w1", word: "apple", target: "apple", audioKind: "uk" }],
  };
  const strangerPkt: ArenaWirePacket = {
    type: "progress",
    roundId: "r-other",
    doneCount: 4,
    finishedAt: 200,
  };
  const events: ArenaPacket[] = [];
  const mock = createMockP2pHandles("peer-z");

  const conn = attachTrysteroRoomSession(mock.handles, {
    me,
    roomCode: "AB12C",
    onEvent: (pkt) => events.push(pkt),
  });

  // Deck arrives before pair_offer completes -> buffered, while unrelated peer packet stays ignored
  mock.triggerJoin("peer-a");
  mock.triggerPacket("peer-a", deckPkt);
  mock.triggerPacket("peer-stranger", strangerPkt);
  assert.equal(events.length, 0);

  // pair_offer arrives -> matched emits first, immediately followed by buffered deck from peer-a only
  mock.triggerHello("peer-a", { kind: "pair_offer", me: peerA });
  assert.deepEqual(events, [
    { type: "matched", role: "guest", peer: peerA },
    deckPkt,
  ]);

  conn.close();
});

test("attachTrysteroRoomSession surfaces private-room ICE failure immediately and arms queue ICE watchdog", async () => {
  const me: ArenaIdentity = { id: "zzz-me", name: "Sóc Nâu #55", animal: "squirrel" };
  const eventsRoom: ArenaPacket[] = [];
  const mockRoom = createMockP2pHandles("peer-r");
  const connRoom = attachTrysteroRoomSession(mockRoom.handles, {
    me,
    roomCode: "AB12C",
    onEvent: (pkt) => eventsRoom.push(pkt),
  });

  mockRoom.triggerError({
    code: "peer-connect-failed",
    message: "ice failed",
    appId: "a",
    roomId: "r",
    peerId: "peer-d",
    turnConfigured: false,
  });
  assert.equal(eventsRoom.length, 1);
  assert.equal(eventsRoom[0]?.type, "error");
  if (eventsRoom[0]?.type === "error") {
    assert.match(eventsRoom[0].message, /WebRTC\/NAT/);
  }
  connRoom.close();

  // Random queue: 1st ICE error waits briefly, then watchdog surfaces actionable Edge fallback error
  const eventsQueue: ArenaPacket[] = [];
  const mockQueue = createMockP2pHandles("peer-q");
  const connQueue = attachTrysteroRoomSession(
    mockQueue.handles,
    { me, roomCode: "", onEvent: (pkt) => eventsQueue.push(pkt) },
    { iceWatchdogMs: 25 },
  );

  mockQueue.triggerError({
    code: "peer-connect-failed",
    message: "ice failed",
    appId: "a",
    roomId: "q",
    peerId: "peer-d",
    turnConfigured: false,
  });
  assert.equal(eventsQueue.length, 0);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(eventsQueue.length, 1);
  assert.equal(eventsQueue[0]?.type, "error");
  connQueue.close();
});
