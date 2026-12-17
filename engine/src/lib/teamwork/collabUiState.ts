/**
 * collabUiState — minimal global store for collaboration UI toggles that
 * need to be accessed from multiple components without prop drilling.
 *
 * WHY: `followHostScene` lives in GameEngineApp.tsx (so it can affect
 * the useEffect that applies remote snapshots), but the toggle button
 * to flip it lives in TopToolbar.tsx. Passing it as a prop would require
 * threading it through 4-5 intermediate components. Instead, we use a
 * tiny module-level observable store.
 *
 * API:
 *   - getFollowHostScene(): boolean
 *   - setFollowHostScene(v: boolean): void
 *   - subscribeFollowHostScene(cb): () => void  (returns unsubscribe)
 *
 * React hook:
 *   - useFollowHostScene(): [boolean, (v: boolean) => void]
 */

type Listener = () => void;

let _followHostScene = false;
const _listeners = new Set<Listener>();

export function getFollowHostScene(): boolean {
  return _followHostScene;
}

export function setFollowHostScene(v: boolean): void {
  if (_followHostScene === v) return;
  _followHostScene = v;
  for (const cb of _listeners) {
    try { cb(); } catch { /* ignore */ }
  }
}

export function subscribeFollowHostScene(cb: Listener): () => void {
  _listeners.add(cb);
  return () => { _listeners.delete(cb); };
}

// React hook (lazy-loaded to avoid SSR issues)
import { useSyncExternalStore } from "react";

export function useFollowHostScene(): [boolean, (v: boolean) => void] {
  const value = useSyncExternalStore(
    subscribeFollowHostScene,
    getFollowHostScene,
    () => false,
  );
  return [value, setFollowHostScene];
}
