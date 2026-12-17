import { isGrammarCategoryId, type GrammarCategoryId } from "./grammar";

export type Route =
  | { page: "today" }
  | {
      page: "atlas";
      topic?: string;
      level?: string;
      pos?: string;
      grammar?: string;
      q?: string;
      view?: string;
      mode?: "word" | "daily" | "ielts";
    }
  | { page: "learn" }
  | { page: "practice"; frame?: GrammarCategoryId }
  | { page: "arena" }
  | { page: "me"; syncCode?: string }
  | { page: "about" };

export interface Location {
  route: Route;
  /** Word sheet open on top of the route. */
  word: string | null;
}

/** Parse a location hash into a typed Route + optional open word ID. */
export function parseHashLocation(hash: string): Location {
  const [path, query = ""] = hash.replace(/^#/, "").split("?");
  const params = new URLSearchParams(query);
  const word = params.get("w");
  const seg = path.split("/").filter(Boolean);
  let route: Route = { page: "today" };
  if (seg[0] === "atlas") {
    const rawMode = params.get("mode");
    const mode = rawMode === "daily" || rawMode === "ielts" ? rawMode : undefined;
    route = {
      page: "atlas",
      topic: params.get("topic") || undefined,
      level: params.get("level") || undefined,
      pos: params.get("pos") || undefined,
      grammar: params.get("grammar") || undefined,
      q: params.get("q") || undefined,
      view: params.get("view") || undefined,
      mode,
    };
  } else if (seg[0] === "learn") {
    route = { page: "learn" };
  } else if (seg[0] === "practice") {
    const rawFrame = params.get("frame");
    route = rawFrame && isGrammarCategoryId(rawFrame) ? { page: "practice", frame: rawFrame } : { page: "practice" };
  } else if (seg[0] === "arena") {
    route = { page: "arena" };
  } else if (seg[0] === "me") {
    const rawSync = (params.get("sync") || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
    route = rawSync.length >= 4 ? { page: "me", syncCode: rawSync } : { page: "me" };
  } else if (seg[0] === "about") {
    route = { page: "about" };
  } else if (seg[0] === "w" && seg[1]) {
    return { route: { page: "atlas" }, word: decodeURIComponent(seg[1]) };
  }
  return { route, word };
}

/** Format a Route + optional word ID back into a bookmarkable URL hash. */
export function formatRouteHref(route: Route, word?: string | null): string {
  const params = new URLSearchParams();
  if (route.page === "atlas") {
    if (route.topic) params.set("topic", route.topic);
    if (route.level) params.set("level", route.level);
    if (route.pos) params.set("pos", route.pos);
    if (route.grammar) params.set("grammar", route.grammar);
    if (route.q) params.set("q", route.q);
    if (route.view) params.set("view", route.view);
    if (route.mode && route.mode !== "word") params.set("mode", route.mode);
  } else if (route.page === "practice" && route.frame) {
    params.set("frame", route.frame);
  } else if (route.page === "me" && route.syncCode) {
    params.set("sync", route.syncCode);
  }
  if (word) params.set("w", word);
  const q = params.toString();
  return `#/${route.page === "today" ? "" : route.page}${q ? `?${q}` : ""}`;
}
