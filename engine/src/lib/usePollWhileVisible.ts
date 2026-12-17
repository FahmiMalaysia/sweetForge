"use client";

import { useEffect, useRef } from "react";

/**
 * Run `fn` every `intervalMs`, but ONLY while the document is visible.
 *
 * QUOTA FIX: the old screens polled every 30s even when the tab was in the
 * background or the phone screen was off, burning server calls for nobody.
 * When the tab becomes visible again we refresh once immediately.
 *
 * `fn` is kept in a ref, so callers don't need to memoise it for correctness,
 * but the interval itself is only restarted when `intervalMs` / `enabled` change.
 */
export function usePollWhileVisible(
  fn: () => void | Promise<void>,
  intervalMs: number,
  enabled = true,
): void {
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });

  useEffect(() => {
    if (!enabled || typeof document === "undefined") return;

    let timer: ReturnType<typeof setInterval> | null = null;
    const tick = () => {
      if (!document.hidden) void fnRef.current();
    };
    const start = () => {
      if (timer === null) timer = setInterval(tick, intervalMs);
    };
    const stop = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };
    const onVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        tick();
        start();
      }
    };

    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [intervalMs, enabled]);
}
