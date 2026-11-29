import { useEffect, type EffectCallback } from "react";

/** Explicit escape hatch for mount-only external subscriptions and DOM setup. */
export function useMountEffect(effect: EffectCallback): void {
  useEffect(effect, []);
}
