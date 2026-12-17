/**
 * Stateless WebSocket Matchmaker & 2-Player Room Relay on Cloudflare Workers + Durable Objects.
 * Zero persistence, zero secrets, hibernatable sockets.
 */

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
const MAX_WS_MSG_BYTES = 16384;
const RATE_WINDOW_MS = 10000;
const RATE_MAX_MSGS = 30;

function randomRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 5; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function readPeerInfo(url) {
  return {
    id: (url.searchParams.get("pid") || "").slice(0, 40) || crypto.randomUUID(),
    name: (url.searchParams.get("name") || "Khách").slice(0, 40),
    animal: (url.searchParams.get("animal") || "rabbit").slice(0, 20),
    topic: (url.searchParams.get("topic") || "all").slice(0, 40),
    mode: url.searchParams.get("mode") === "daily" ? "daily" : "word",
  };
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return Response.json({ ok: true, service: "word-atlas-arena-relay" }, { headers: CORS });
    }
    if (url.pathname === "/ws" && request.headers.get("Upgrade") === "websocket") {
      const room = (url.searchParams.get("room") || "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 24);
      if (room) {
        const stub = env.ROOM.get(env.ROOM.idFromName(room));
        return stub.fetch(request);
      }
      const stub = env.MATCHMAKER.get(env.MATCHMAKER.idFromName("global-queue"));
      return stub.fetch(request);
    }
    return new Response("Word Atlas Arena Relay ready. Connect via /ws.", { status: 200, headers: CORS });
  },
};

function safeDeserialize(ws) {
  try {
    const raw = ws.deserializeAttachment();
    if (!raw) return null;
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
}

export class MatchmakerDO {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const peer = readPeerInfo(url);
    const bucket = `${peer.topic}::${peer.mode}`;
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    for (const prevWs of this.ctx.getWebSockets(bucket)) {
      if (prevWs.readyState !== WebSocket.OPEN) continue;
      const prevData = safeDeserialize(prevWs);
      if (!prevData || prevData.bucket !== bucket || !prevData.peer?.id) continue;
      if (prevData.peer.id === peer.id) {
        try {
          prevWs.close(1000, "replaced");
        } catch {}
        continue;
      }

      const roomCode = randomRoomCode();
      try {
        prevWs.send(JSON.stringify({ type: "paired", roomCode, role: "host", peer }));
      } catch {
        try {
          prevWs.close(1011, "stale");
        } catch {}
        continue;
      }

      this.ctx.acceptWebSocket(server, [bucket, peer.id]);
      server.serializeAttachment({ bucket, peer });
      server.send(JSON.stringify({ type: "paired", roomCode, role: "guest", peer: prevData.peer }));
      try {
        prevWs.close(1000, "paired");
      } catch {}
      try {
        server.close(1000, "paired");
      } catch {}
      return new Response(null, { status: 101, webSocket: client });
    }

    this.ctx.acceptWebSocket(server, [bucket, peer.id]);
    server.serializeAttachment({ bucket, peer });
    server.send(JSON.stringify({ type: "queued", bucket }));

    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage() {}

  webSocketClose() {}

  webSocketError(ws) {
    try {
      ws.close(1011, "error");
    } catch {}
  }
}

export class RoomDO {
  constructor(ctx) {
    this.ctx = ctx;
    this.rateMap = new WeakMap();
  }

  async fetch(request) {
    const url = new URL(request.url);
    const peer = readPeerInfo(url);
    for (const existing of this.ctx.getWebSockets()) {
      if (existing.readyState !== WebSocket.OPEN) continue;
      const info = safeDeserialize(existing);
      if (info?.id === peer.id) {
        try {
          existing.close(1000, "replaced");
        } catch {}
      }
    }
    const active = this.ctx.getWebSockets().filter((w) => w.readyState === WebSocket.OPEN);
    if (active.length >= 2) {
      return new Response("Room full", { status: 409, headers: CORS });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const meta = JSON.stringify(peer);
    this.ctx.acceptWebSocket(server, [peer.id]);
    server.serializeAttachment(meta);

    const peers = this.ctx.getWebSockets().filter((w) => w.readyState === WebSocket.OPEN);
    if (peers.length === 2) {
      const p0 = safeDeserialize(peers[0]) || {};
      const p1 = safeDeserialize(peers[1]) || {};
      peers[0].send(JSON.stringify({ type: "matched", role: "host", peer: p1 }));
      peers[1].send(JSON.stringify({ type: "matched", role: "guest", peer: p0 }));
    } else {
      server.send(JSON.stringify({ type: "waiting", room: url.searchParams.get("room") }));
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, rawMsg) {
    if (typeof rawMsg !== "string") return;
    if (new TextEncoder().encode(rawMsg).byteLength > MAX_WS_MSG_BYTES) {
      try {
        ws.send(JSON.stringify({
          type: "error",
          code: "PAYLOAD_TOO_LARGE",
          maxBytes: MAX_WS_MSG_BYTES,
          message: "Gói tin vượt quá giới hạn 16 KB của máy chủ Đấu trường.",
        }));
      } catch {}
      return;
    }
    const now = Date.now();
    const recent = (this.rateMap.get(ws) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
    if (recent.length >= RATE_MAX_MSGS) {
      try {
        ws.send(JSON.stringify({
          type: "error",
          code: "RATE_LIMITED",
          message: "Gửi tin quá nhanh (tối đa 30 tin/10 giây). Vui lòng chờ một chút rồi thử lại.",
        }));
      } catch {}
      return;
    }
    recent.push(now);
    this.rateMap.set(ws, recent);
    for (const other of this.ctx.getWebSockets()) {
      if (other !== ws && other.readyState === WebSocket.OPEN) {
        other.send(rawMsg);
      }
    }
  }

  webSocketClose(ws) {
    for (const other of this.ctx.getWebSockets()) {
      if (other !== ws && other.readyState === WebSocket.OPEN) {
        other.send(JSON.stringify({ type: "peer_left" }));
      }
    }
  }
}

