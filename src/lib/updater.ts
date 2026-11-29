/**
 * Zero-Service-Worker update check for GitHub Pages static deployments.
 * Polls `version.json` with `cache: "no-store"` so users get new releases cleanly
 * without manual `?v=N` URL edits and without triggering Safari SW reload loops.
 */

export interface AppVersionInfo {
  buildId: string;
  builtAt: string;
}

const MIN_CHECK_GAP_MS = 60_000;
let lastChecked = 0;

export async function checkForAppUpdate(force = false): Promise<AppVersionInfo | null> {
  if (import.meta.env.DEV) return null;
  const now = Date.now();
  if (!force && now - lastChecked < MIN_CHECK_GAP_MS) return null;
  lastChecked = now;
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  try {
    const res = await fetch(`${base}/version.json?t=${now}`, { cache: "no-store" });
    if (!res.ok) return null;
    const remote = (await res.json()) as Partial<AppVersionInfo>;
    if (!remote?.buildId || remote.buildId === __BUILD_ID__) return null;
    return { buildId: remote.buildId, builtAt: remote.builtAt || "" };
  } catch {
    return null;
  }
}

/** Reload cleanly with a cache-busting query param while preserving the active hash route. */
export function applyAppUpdate(onBeforeReload?: () => void) {
  onBeforeReload?.();
  const u = new URL(window.location.href);
  u.searchParams.set("v", String(Math.floor(Date.now() / 1000)));
  window.location.replace(u.toString());
}
