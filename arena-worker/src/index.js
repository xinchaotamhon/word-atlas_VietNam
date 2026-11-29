/**
 * Stateless WebSocket Matchmaker & 2-Player Room Relay on Cloudflare Workers + Durable Objects.
 * Zero persistence, zero secrets, hibernatable sockets.
 */

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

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
      const room = (url.searchParams.get("room") || "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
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

export class MatchmakerDO {
  constructor(ctx) {
    this.ctx = ctx;
    this.waiting = new Map(); // bucket -> { ws, peer }
  }

  async fetch(request) {
    const url = new URL(request.url);
    const peer = readPeerInfo(url);
    const bucket = `${peer.topic}::${peer.mode}`;
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server, [bucket, peer.id]);

    const prev = this.waiting.get(bucket);
    if (prev && prev.peer.id !== peer.id && prev.ws.readyState === WebSocket.OPEN) {
      this.waiting.delete(bucket);
      const roomCode = randomRoomCode();
      prev.ws.send(JSON.stringify({ type: "paired", roomCode, role: "host", peer }));
      server.send(JSON.stringify({ type: "paired", roomCode, role: "guest", peer: prev.peer }));
      prev.ws.close(1000, "paired");
      server.close(1000, "paired");
    } else {
      this.waiting.set(bucket, { ws: server, peer });
      server.send(JSON.stringify({ type: "queued", bucket }));
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketClose(ws) {
    for (const [bucket, entry] of this.waiting.entries()) {
      if (entry.ws === ws) this.waiting.delete(bucket);
    }
  }
}

export class RoomDO {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const peer = readPeerInfo(url);
    const active = this.ctx.getWebSockets();
    if (active.length >= 2) {
      return new Response("Room full", { status: 409, headers: CORS });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const meta = JSON.stringify(peer);
    this.ctx.acceptWebSocket(server, [peer.id]);
    server.serializeAttachment(meta);

    const peers = this.ctx.getWebSockets();
    if (peers.length === 2) {
      const p0 = JSON.parse(peers[0].deserializeAttachment() || "{}");
      const p1 = JSON.parse(peers[1].deserializeAttachment() || "{}");
      peers[0].send(JSON.stringify({ type: "matched", role: "host", peer: p1 }));
      peers[1].send(JSON.stringify({ type: "matched", role: "guest", peer: p0 }));
    } else {
      server.send(JSON.stringify({ type: "waiting", room: url.searchParams.get("room") }));
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, rawMsg) {
    if (typeof rawMsg !== "string") return;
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

