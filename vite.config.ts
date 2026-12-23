import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
// Local-only content is never copied into dist or the public archive.
function localMedia(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
) {
  const route = (req.url || "").split("?")[0];
  const root = path.resolve(".local");
  if (route === "/local/catalog.json") {
    const file = path.join(root, "catalog.json");
    if (!fs.existsSync(file)) {
      res.statusCode = 404;
      res.end();
      return;
    }
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    fs.createReadStream(file).pipe(res);
    return;
  }
  const match = route.match(
    /^\/local\/media\/(image|uk|us|sentence)\/(\d{1,5})$/,
  );
  if (!match) {
    next();
    return;
  }
  try {
    const map = JSON.parse(
      fs.readFileSync(path.join(root, "media-map.json"), "utf8"),
    );
    const stored = map[match[2]]?.[match[1]];
    const file =
      typeof stored === "string"
        ? path.isAbsolute(stored)
          ? stored
          : path.resolve(root, stored)
        : undefined;
    if (!file || !fs.existsSync(file)) {
      res.statusCode = 404;
      res.end();
      return;
    }
    const ext = path.extname(file).toLowerCase();
    const types: Record<string, string> = {
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".wav": "audio/wav",
      ".mp3": "audio/mpeg",
      ".m4a": "audio/mp4",
    };
    res.setHeader("Content-Type", types[ext] || "application/octet-stream");
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("Accept-Ranges", "bytes");
    const size = fs.statSync(file).size;
    const range = req.headers.range;
    if (range) {
      const r = range.match(/^bytes=(\d+)-(\d*)$/);
      const start = r ? Number(r[1]) : -1;
      const end = r && r[2] ? Math.min(Number(r[2]), size - 1) : size - 1;
      if (start < 0 || start > end || start >= size) {
        res.statusCode = 416;
        res.setHeader("Content-Range", `bytes */${size}`);
        res.end();
        return;
      }
      res.statusCode = 206;
      res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
      res.setHeader("Content-Length", end - start + 1);
      fs.createReadStream(file, { start, end }).pipe(res);
    } else {
      res.setHeader("Content-Length", size);
      fs.createReadStream(file).pipe(res);
    }
  } catch {
    res.statusCode = 404;
    res.end();
  }
}
const BUILD_ID = new Date().toISOString().replace(/[:.]/g, "-");
const fastBuild = process.env.ATLAS_FAST_BUILD === "1";
const MAX_SYNC_BODY_BYTES = 15 * 1024 * 1024;
const ALLOWED_SUMMARY_KEYS = new Set([
  "date",
  "newCount",
  "newGoal",
  "reviewCount",
  "correctCount",
  "dueRemaining",
  "streak",
  "totalLearned",
  "mastered",
  "studySeconds",
  "studyMinutes",
  "goalMode",
  "dailyMinutesGoal",
  "atlasCardsLearned",
  "atlasDueRemaining",
  "composeToday",
  "dailyTargetMet",
]);

function isLoopbackHostHeader(hostHeader: string | undefined): boolean {
  if (!hostHeader) return false;
  const host = hostHeader.trim().toLowerCase();
  return (
    host === "localhost" ||
    host.startsWith("localhost:") ||
    host === "127.0.0.1" ||
    host.startsWith("127.0.0.1:") ||
    host === "[::1]" ||
    host.startsWith("[::1]:")
  );
}

function isLoopbackOriginHeader(originHeader: string | undefined): boolean {
  if (!originHeader) return true;
  try {
    const u = new URL(originHeader);
    return (
      (u.protocol === "http:" || u.protocol === "https:") &&
      (u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "::1" || u.hostname === "[::1]")
    );
  } catch {
    return false;
  }
}

function writeAtomicJson(targetPath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + "\n", "utf8");
  fs.renameSync(tmpPath, targetPath);
}

function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });
    req.on("error", (err) => reject(err));
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function sanitizeSummaryPayload(raw: unknown): Record<string, string | number | boolean> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!ALLOWED_SUMMARY_KEYS.has(k)) continue;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      out[k] = v;
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

interface VersionManifestInfo {
  buildId: string;
  builtAt: string;
  localSync?: boolean;
}

function localProgressSync(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
): void {
  const rawUrl = req.url || "/";
  const route = rawUrl.split("?")[0];

  if (route.endsWith("/version.json") && req.method === "GET") {
    let manifest: VersionManifestInfo = {
      buildId: BUILD_ID,
      builtAt: new Date().toISOString(),
    };
    const distVersion = path.resolve("dist", "version.json");
    if (fs.existsSync(distVersion)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(distVersion, "utf8")) as Partial<VersionManifestInfo>;
        if (parsed && typeof parsed.buildId === "string" && typeof parsed.builtAt === "string") {
          manifest = { buildId: parsed.buildId, builtAt: parsed.builtAt };
        }
      } catch {
        /* fallback to live BUILD_ID */
      }
    }
    sendJson(res, 200, { ...manifest, localSync: true });
    return;
  }

  if (!route.endsWith("/__word_atlas_sync")) {
    next();
    return;
  }

  const hostHeader = typeof req.headers.host === "string" ? req.headers.host : undefined;
  const originHeader = typeof req.headers.origin === "string" ? req.headers.origin : undefined;
  if (!isLoopbackHostHeader(hostHeader) || !isLoopbackOriginHeader(originHeader)) {
    sendJson(res, 403, { ok: false, error: "Forbidden host or origin" });
    return;
  }

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  const localDir = path.resolve(".local");
  const progressFile = path.join(localDir, "word-atlas-progress.json");
  const todayFile = path.join(localDir, "word-atlas-today.json");

  if (req.method === "GET") {
    const query = rawUrl.includes("?") ? rawUrl.slice(rawUrl.indexOf("?") + 1) : "";
    const expectedDataset = new URLSearchParams(query).get("datasetId");
    if (!fs.existsSync(progressFile)) {
      sendJson(res, 200, { ok: true, hasData: false, backup: null });
      return;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(progressFile, "utf8")) as {
        app?: unknown;
        version?: unknown;
        progress?: { datasetId?: unknown };
      };
      const matchesDataset =
        !expectedDataset || parsed?.progress?.datasetId === expectedDataset;
      if (parsed?.app === "word-atlas" && parsed?.version === 2 && matchesDataset) {
        const stat = fs.statSync(progressFile);
        sendJson(res, 200, {
          ok: true,
          hasData: true,
          backup: parsed,
          updatedAt: stat.mtime.toISOString(),
        });
      } else {
        sendJson(res, 200, { ok: true, hasData: false, backup: null });
      }
    } catch {
      sendJson(res, 200, { ok: true, hasData: false, backup: null });
    }
    return;
  }

  if (req.method === "POST") {
    void readJsonBody(req, MAX_SYNC_BODY_BYTES)
      .then((body) => {
        const obj = body as {
          backup?: { app?: unknown; version?: unknown; progress?: { datasetId?: unknown } };
          summary?: unknown;
        } | null;
        if (
          !obj ||
          !obj.backup ||
          obj.backup.app !== "word-atlas" ||
          obj.backup.version !== 2 ||
          typeof obj.backup.progress?.datasetId !== "string"
        ) {
          sendJson(res, 400, { ok: false, error: "Invalid backup payload" });
          return;
        }
        writeAtomicJson(progressFile, obj.backup);
        const cleanSummary = sanitizeSummaryPayload(obj.summary);
        if (cleanSummary) {
          let allowWriteToday = true;
          if (fs.existsSync(todayFile)) {
            try {
              const prev = JSON.parse(fs.readFileSync(todayFile, "utf8")) as Record<string, unknown>;
              const sameDate = prev?.date === cleanSummary.date;
              const num = (o: Record<string, unknown>, k: string) => (typeof o[k] === "number" && Number.isFinite(o[k]) ? Number(o[k]) : 0);
              const score = (o: Record<string, unknown>) =>
                num(o, "newCount") + num(o, "reviewCount") + num(o, "atlasCardsLearned") + num(o, "totalLearned") + num(o, "studySeconds") + num(o, "composeToday");
              if (sameDate) {
                if (prev.dailyTargetMet === true && cleanSummary.dailyTargetMet === false) allowWriteToday = false;
                else if (score(prev) > 0 && score(cleanSummary) === 0) allowWriteToday = false;
              }
            } catch {
              /* replace corrupt file */
            }
          }
          if (allowWriteToday) {
            writeAtomicJson(todayFile, {
              ...cleanSummary,
              datasetId: obj.backup.progress.datasetId,
              source: "vite-local-sync",
              updatedAt: new Date().toISOString(),
            });
          }
        }
        sendJson(res, 200, { ok: true, updatedAt: new Date().toISOString() });
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : "Bad request";
        sendJson(res, msg === "BODY_TOO_LARGE" ? 413 : 400, { ok: false, error: msg });
      });
    return;
  }

  sendJson(res, 405, { ok: false, error: "Method not allowed" });
}

export default defineConfig({
  // Deploy under a sub-path with ATLAS_BASE=/words/ npm run build
  base: process.env.ATLAS_BASE || "/",
  define: {
    __BUILD_ID__: JSON.stringify(BUILD_ID),
  },
  plugins: [
    react(),
    {
      name: "private-local-library",
      configureServer(server) {
        server.middlewares.use(localProgressSync);
        server.middlewares.use(localMedia);
      },
      configurePreviewServer(server) {
        server.middlewares.use(localProgressSync);
        server.middlewares.use(localMedia);
      },
    },
    {
      name: "version-manifest",
      apply: "build",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "version.json",
          source: JSON.stringify({ buildId: BUILD_ID, builtAt: new Date().toISOString() }),
        });
      },
    },
  ],
  server: { port: 5188, strictPort: true },
  preview: { port: 5188, strictPort: true },
  build: {
    chunkSizeWarningLimit: 600,
    emptyOutDir: !fastBuild,
    copyPublicDir: !fastBuild,
  },
});
