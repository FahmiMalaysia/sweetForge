/**
 * Teamwork module — React hooks.
 *
 * Thin reactive wrappers around the singleton CollaborationManager.
 * Components subscribe to events and re-render when relevant slices
 * of state change.
 *
 * All hooks are SSR-safe (no-op when window is undefined) so they can be
 * used in components that may be rendered during Next.js prerender.
 */

"use client";

import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore, type RefObject } from "react";

import {
  getCollaborationManager,
  type CollaborationManager,
} from "./collaboration";
import {
  EMPTY_DIAGNOSTICS,
  type AccessMode,
  type ActivityEntry,
  type ChatMessage,
  type ConnectionDiagnostics,
  type ConnectionState,
  type Peer,
  type PeerRole,
  type RemoteCursor,
  type RemoteSelection,
  type RoomConfig,
  type RoomResult,
  type RoomSession,
} from "./types";
import type { FieldPatch } from "./project-sync";

/** Convenience: returns the singleton manager. */
function useManager(): CollaborationManager {
  return useMemo(() => getCollaborationManager(), []);
}

/* ------------------------------------------------------------------ *
 * Subscription helpers — use useSyncExternalStore for simple state.
 * This is the React 18+ idiom for "subscribe to an external store"
 * and avoids the lint warning about setState-in-effect.
 * ------------------------------------------------------------------ */

const EMPTY_PEERS: Peer[] = [];
const EMPTY_CURSORS: RemoteCursor[] = [];
const EMPTY_SELECTIONS: RemoteSelection[] = [];
const EMPTY_PERMS = new Map<number, PeerRole>();
const EMPTY_ACTIVITY: ActivityEntry[] = [];
const EMPTY_CHAT: ChatMessage[] = [];

/** Subscribe to connection state. */
export function useConnectionState(): ConnectionState {
  const manager = useManager();
  return useSyncExternalStore(
    (cb) => manager.on("stateChange", cb),
    () => manager.getState(),
    () => "idle" as ConnectionState,
  );
}

/**
 * FIX (DIAGNOSTICS): Subscribe to real-time connection diagnostics.
 *
 * Returns a snapshot of the actual relay-based connection state:
 *   - stage: 'relay' → 'discovering' → 'connecting' → 'connected' | 'failed'
 *   - relayConnected: whether the selected WebSocket relay opened
 *   - peersDiscovered: remote peers currently visible through awareness
 *   - transport: 'internet' or 'lan'
 *   - elapsedMs and lastError
 *
 * Used by RoomModal to show a live diagnostic panel during connection
 * attempts — so the user can see WHAT is failing instead of staring at
 * a generic spinner.
 */
export function useConnectionDiagnostics(): ConnectionDiagnostics {
  const manager = useManager();
  return useSyncExternalStore(
    (cb) => manager.subscribeDiagnostics(cb),
    () => manager.getDiagnosticsSnapshot(),
    () => EMPTY_DIAGNOSTICS,
  );
}

/** Subscribe to the local user's access mode (host or client). */
export function useAccessMode(): AccessMode {
  const manager = useManager();
  return useSyncExternalStore(
    (cb) => manager.on("stateChange", cb),
    () => manager.getAccessMode(),
    () => "host" as AccessMode,
  );
}

/** Convenience: true if the local user joined as a restricted client. */
export function useIsClient(): boolean {
  return useAccessMode() === "client";
}

/** Subscribe to the peers list. */
export function usePeers(): Peer[] {
  const manager = useManager();
  return useSyncExternalStore(
    (cb) => manager.on("peersChange", cb),
    () => (manager.getLocalPeer() ? manager.snapshotPeersPublic() : EMPTY_PEERS),
    () => EMPTY_PEERS,
  );
}

/** Subscribe to remote cursors. */
export function useRemoteCursors(): RemoteCursor[] {
  const manager = useManager();
  return useSyncExternalStore(
    (cb) => manager.on("cursorChange", cb),
    () => manager.snapshotCursorsPublic(),
    () => EMPTY_CURSORS,
  );
}

/** Subscribe to remote selections. */
export function useRemoteSelections(): RemoteSelection[] {
  const manager = useManager();
  return useSyncExternalStore(
    (cb) => manager.on("selectionChange", cb),
    () => manager.snapshotSelectionsPublic(),
    () => EMPTY_SELECTIONS,
  );
}

/** Subscribe to permission map. */
export function usePermissions(): Map<number, PeerRole> {
  const manager = useManager();
  return useSyncExternalStore(
    (cb) => manager.on("permissionsChange", cb),
    () => manager.snapshotRolesPublic(),
    () => EMPTY_PERMS,
  );
}

/**
 * Subscribe to remote "editing object" state.
 * FIX (P1): Returns a Map<objectId, {peerId, peerName, peerColor}> for all
 * objects currently being edited by REMOTE peers (local peer excluded).
 * Used by the canvas to render "✏️ Alice" badges on objects being edited,
 * so users don't clobber each other's script edits.
 *
 * Derived from usePeers() — re-computed whenever peers change.
 */
export function useRemoteEditingObjects(): Map<string, { peerId: number; peerName: string; peerColor: string }> {
  const peers = usePeers();
  return useMemo(() => {
    const m = new Map<string, { peerId: number; peerName: string; peerColor: string }>();
    for (const p of peers) {
      if (p.isLocal) continue;
      if (!p.editingObjectId) continue;
      // First writer wins — if two peers somehow edit the same object,
      // the one with the lower clientID gets the badge.
      if (!m.has(p.editingObjectId)) {
        m.set(p.editingObjectId, { peerId: p.id, peerName: p.name, peerColor: p.color });
      }
    }
    return m;
  }, [peers]);
}

/**
 * Subscribe to remote "active scene" state.
 * FIX (P1): Returns a Map<sceneId, peer[]> showing which peers are currently
 * viewing each scene. Used to render "2 peers viewing" hints in the scene
 * selector so users know when they're looking at the same scene.
 */
export function useRemoteActiveScenes(): Map<string, { peerId: number; peerName: string; peerColor: string }[]> {
  const peers = usePeers();
  return useMemo(() => {
    const m = new Map<string, { peerId: number; peerName: string; peerColor: string }[]>();
    for (const p of peers) {
      if (p.isLocal) continue;
      if (!p.activeSceneId) continue;
      const arr = m.get(p.activeSceneId) || [];
      arr.push({ peerId: p.id, peerName: p.name, peerColor: p.color });
      m.set(p.activeSceneId, arr);
    }
    return m;
  }, [peers]);
}

/**
 * Subscribe to the remote project snapshot.
 *
 * Returns the snapshot to APPLY locally (a remote peer's published editor
 * state), or null when there is nothing to apply — including when the only
 * published snapshot is our own echo. Uses a cache keyed on the raw stored
 * string so referential stability is preserved for useSyncExternalStore.
 */
export function useRemoteProjectSnapshot(): any | null {
  const manager = useManager();
  const cacheRef = useRef<{ key: string; value: any | null }>({ key: "", value: null });
  return useSyncExternalStore(
    (cb) => manager.on("projectChange", cb),
    () => {
      const raw = manager.getProjectDataRaw() ?? "";
      if (raw !== cacheRef.current.key) {
        cacheRef.current = { key: raw, value: manager.getRemoteProjectSnapshot() };
      }
      return cacheRef.current.value;
    },
    () => null,
  );
}

const EMPTY_PATCHES: FieldPatch[] = [];

/**
 * Subscribe to FIELD-LEVEL changes broadcast by remote peers (the "command"
 * path for gizmo moves / property edits / code edits). Returns the latest
 * patch per (object, field), oldest→newest. Referentially stable until the
 * patch set changes.
 */
export function useRemoteFieldPatches(): FieldPatch[] {
  const manager = useManager();
  const cacheRef = useRef<{ key: string; value: FieldPatch[] }>({ key: "", value: EMPTY_PATCHES });
  return useSyncExternalStore(
    (cb) => manager.on("projectChange", cb),
    () => {
      const patches = manager.getFieldPatches();
      const key = patches.map((p) => `${p.sceneId}:${p.objectId}:${p.path}:${p.ts}`).join("|");
      if (key === cacheRef.current.key) return cacheRef.current.value;
      cacheRef.current = { key, value: patches };
      return patches;
    },
    () => EMPTY_PATCHES,
  );
}

/* ------------------------------------------------------------------ *
 * Activity & chat — these need a "last seen" cache because the snapshot
 * grows over time and we want referential stability when nothing changed.
 * ------------------------------------------------------------------ */

export function useActivityLog(limit = 100): ActivityEntry[] {
  const manager = useManager();
  const cacheRef = useRef<{ source: ActivityEntry[] | null; limit: number; slice: ActivityEntry[] }>({
    source: null,
    limit: -1,
    slice: EMPTY_ACTIVITY,
  });
  return useSyncExternalStore(
    (cb) => manager.on("activity", cb),
    () => {
      const all = manager.getActivitySnapshot();
      if (all !== cacheRef.current.source || limit !== cacheRef.current.limit) {
        cacheRef.current = { source: all, limit, slice: all.slice(-limit).reverse() };
      }
      return cacheRef.current.slice;
    },
    () => EMPTY_ACTIVITY,
  );
}

export function useChat(limit = 200): ChatMessage[] {
  const manager = useManager();
  const cacheRef = useRef<{ source: ChatMessage[] | null; limit: number; slice: ChatMessage[] }>({
    source: null,
    limit: -1,
    slice: EMPTY_CHAT,
  });
  return useSyncExternalStore(
    (cb) => manager.on("chat", cb),
    () => {
      const all = manager.getChatSnapshot();
      if (all !== cacheRef.current.source || limit !== cacheRef.current.limit) {
        cacheRef.current = { source: all, limit, slice: all.slice(-limit) };
      }
      return cacheRef.current.slice;
    },
    () => EMPTY_CHAT,
  );
}

/* ------------------------------------------------------------------ *
 * Room session — derived from connection state + room code + local peer.
 * Re-subscribes to both stateChange and peersChange (since localPeer
 * lives in the peers snapshot). Uses a ref-based cache so each hook
 * instance has its own cache (module-level cache would leak across
 * components).
 * ------------------------------------------------------------------ */

export function useRoomSession(): RoomSession | null {
  const manager = useManager();
  const cacheRef = useRef<{ session: RoomSession | null; key: string }>({
    session: null,
    key: "",
  });
  return useSyncExternalStore(
    (cb) => {
      const off1 = manager.on("stateChange", cb);
      const off2 = manager.on("peersChange", cb);
      return () => {
        off1();
        off2();
      };
    },
    () => {
      const state = manager.getState();
      if (state !== "connected") {
        cacheRef.current = { session: null, key: "" };
        return null;
      }
      const code = manager.getRoomCode();
      const local = manager.getLocalPeer();
      if (!code || !local) {
        cacheRef.current = { session: null, key: "" };
        return null;
      }
      const key = `${code}|${local.id}|${state}|${local.role}|${manager.getAccessMode()}`;
      if (key === cacheRef.current.key && cacheRef.current.session) {
        return cacheRef.current.session;
      }
      const session: RoomSession = {
        roomCode: code,
        inviteLink: manager.buildInviteLinkPublic(code),
        localPeer: local,
        createdAt: Date.now(),
        accessMode: manager.getAccessMode(),
      };
      cacheRef.current = { session, key };
      return session;
    },
    () => null,
  );
}

/** Aggregate hook: convenient single subscription for the local peer. */
export function useLocalPeer(): Peer | null {
  const peers = usePeers();
  return peers.find((p) => p.isLocal) ?? null;
}

/* ------------------------------------------------------------------ *
 * Imperative actions — exposed as stable callbacks.
 * ------------------------------------------------------------------ */

export function useCollaborationActions() {
  const manager = useManager();

  const createRoom = useCallback(
    async (config: RoomConfig): Promise<RoomResult> => manager.createRoom(config),
    [manager],
  );

  const joinRoom = useCallback(
    async (config: RoomConfig): Promise<RoomResult> => manager.joinRoom(config),
    [manager],
  );

  const leaveRoom = useCallback(async () => manager.leaveRoom(), [manager]);

  const updateIdentity = useCallback(
    (patch: { name?: string; color?: string }) => manager.updateIdentity(patch),
    [manager],
  );

  const setCursor = useCallback(
    (x: number, y: number, label?: string) => manager.setCursor(x, y, label),
    [manager],
  );

  const clearCursor = useCallback(() => manager.clearCursor(), [manager]);

  const setSelection = useCallback(
    (objectIds: string[], sceneId?: string) => manager.setSelection(objectIds, sceneId),
    [manager],
  );

  const setActiveScene = useCallback(
    (sceneId: string | undefined) => manager.setActiveScene(sceneId),
    [manager],
  );

  const setEditingObject = useCallback(
    (objectId: string | undefined) => manager.setEditingObject(objectId),
    [manager],
  );

  const setRole = useCallback(
    (clientId: number, role: PeerRole) => manager.setRole(clientId, role),
    [manager],
  );

  const sendChat = useCallback((text: string) => manager.sendChat(text), [manager]);

  const publishProjectSnapshot = useCallback(
    (snapshot: any) => manager.publishProjectSnapshot(snapshot),
    [manager],
  );

  const publishFieldPatches = useCallback(
    (patches: Array<Pick<FieldPatch, "sceneId" | "objectId" | "path"> & Partial<FieldPatch>>) =>
      manager.publishFieldPatches(patches),
    [manager],
  );

  const logActivity = useCallback(
    (type: ActivityEntry["type"], message: string, meta?: Record<string, unknown>) =>
      manager.logActivity(type, message, meta),
    [manager],
  );

  return {
    createRoom,
    joinRoom,
    leaveRoom,
    updateIdentity,
    setCursor,
    clearCursor,
    setSelection,
    setActiveScene,
    setEditingObject,
    setRole,
    sendChat,
    publishProjectSnapshot,
    publishFieldPatches,
    logActivity,
  };
}

/**
 * Track the local pointer over a target element and broadcast as a cursor.
 * Attach the returned ref to the element you want to track.
 */
export function useCursorBroadcast(): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement | null>(null);
  const { setCursor, clearCursor } = useCollaborationActions();
  const lastSent = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const handle = (e: PointerEvent) => {
      const now = Date.now();
      // Throttle to ~30fps to keep awareness traffic manageable.
      if (now - lastSent.current < 33) return;
      lastSent.current = now;
      const rect = el.getBoundingClientRect();
      setCursor(e.clientX - rect.left, e.clientY - rect.top);
    };
    const handleLeave = () => clearCursor();
    el.addEventListener("pointermove", handle);
    el.addEventListener("pointerdown", handle);
    el.addEventListener("pointerleave", handleLeave);
    return () => {
      el.removeEventListener("pointermove", handle);
      el.removeEventListener("pointerdown", handle);
      el.removeEventListener("pointerleave", handleLeave);
    };
  }, [setCursor, clearCursor]);

  return ref;
}
