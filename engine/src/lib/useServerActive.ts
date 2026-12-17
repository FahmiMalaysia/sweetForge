"use client";

/**
 * useServerActive.ts — React hook for ServerActive detection.
 *
 * The storage / cache logic lives in `./serverActive` (pure TS, no React).
 * This file only contains the hook so the "use client" directive can sit
 * at the very top of the file (Next.js requirement).
 *
 * IMPORTANT: When server is DOWN, cache TTL is only 30 seconds. This hook
 * auto-rechecks every 30s when active=false, so the UI updates quickly
 * when the server comes back online.
 */

import { useCallback, useEffect, useState } from "react";
import { usePollWhileVisible } from "./usePollWhileVisible";
import {
  ensureServerActiveChecked,
  getCachedServerActive,
  isServerActiveCached,
  refreshServerActive,
} from "./serverActive";

export interface UseServerActiveResult {
  /** True if the publish server is currently considered active. */
  active: boolean;
  /** True while a network check is running (only happens when cache is stale). */
  checking: boolean;
  /** Force a fresh health-check, ignoring any existing cache. */
  refresh: () => void;
}

export function useServerActive(): UseServerActiveResult {
  const [active, setActive] = useState<boolean>(() => isServerActiveCached());
  const [checking, setChecking] = useState<boolean>(() => !getCachedServerActive());

  const runCheck = useCallback(async () => {
    setChecking(true);
    try {
      const state = await ensureServerActiveChecked();
      setActive(state.active);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    // Only check if cache is missing/stale. If fresh, the initial state
    // already reflects it and we skip the network call entirely.
    if (!getCachedServerActive()) {
      runCheck();
    }
  }, [runCheck]);

  // Auto-recheck every 30s when server is DOWN (short TTL recovery).
  // When server is UP, the 24h TTL means this interval is a no-op.
  // Only while the server is DOWN, and only while the tab is visible.
  usePollWhileVisible(runCheck, 30_000, !active);

  const refresh = useCallback(() => {
    refreshServerActive().then((state) => {
      setActive(state.active);
      setChecking(false);
    });
  }, []);

  return { active, checking, refresh };
}
