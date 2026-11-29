import { createContext, useContext, useEffect, useState } from "react";
import type { Atlas, Entry } from "./types";

export const AtlasContext = createContext<Atlas | null>(null);

export function useAtlas() {
  const a = useContext(AtlasContext);
  if (!a) throw new Error("Atlas not loaded");
  return a;
}

/** Full entry for an id; returns the cached copy synchronously when available. */
export function useEntry(id: string | null | undefined) {
  const atlas = useAtlas();
  const [fetched, setFetched] = useState<{ atlas: Atlas; id: string; entry?: Entry; error?: string } | null>(null);
  const cached = id ? atlas.peek(id) : undefined;

  useEffect(() => {
    if (!id || cached) return;
    let live = true;
    atlas.entry(id).then(
      (e) => live && setFetched({ atlas, id, entry: e }),
      (e: Error) => live && setFetched({ atlas, id, error: e.message }),
    );
    return () => {
      live = false;
    };
  }, [atlas, id, cached]);

  if (!id) return { entry: undefined, error: null };
  if (cached) return { entry: cached, error: null };
  const match = fetched && fetched.atlas === atlas && fetched.id === id ? fetched : null;
  return { entry: match?.entry, error: match?.error ?? null };
}

/** Warm the chunks for a list of ids (e.g. a learning session). */
export function prefetch(atlas: Atlas, ids: string[]) {
  return Promise.all(ids.map((id) => atlas.entry(id).catch(() => null)));
}
