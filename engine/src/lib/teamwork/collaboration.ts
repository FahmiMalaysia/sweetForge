/**
 * Teamwork module — collaboration core.
 *
 * Wraps a per-room Yjs document + RelayProvider. Internet rooms require a
 * configured WebSocket relay; LAN rooms are intended to use the host Android
 * app's embedded relay. There is no WebRTC/STUN/TURN transport.
 *
 * The manager owns:
 *   - the Y.Doc instance
 *   - the provider (transport)
 *   - the awareness API (presence, cursors, selections)
 *   - a shared activity log (Y.Array)
 *   - a shared chat log (Y.Array)
 *   - a shared permission map (Y.Map<clientId, PeerRole>)
 */

import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";

import {
  PEER_COLORS,
  buildPublicInviteLink,
  buildRelayWebSocketUrl,
  generateGuestName,
  generateRoomCode,
  pickLeastUsedColor,
  EMPTY_DIAGNOSTICS,
  type AccessMode,
  type ActivityEntry,
  type ActivityType,
  type ChatMessage,
  type ConnectionDiagnostics,
  type ConnectionStage,
  type ConnectionState,
  type Peer,
  type PeerRole,
  type RemoteCursor,
  type RemoteSelection,
  type RoomConfig,
  type RoomResult,
  type RoomSession,
} from "./types";
import { RelayProvider } from "./relay-provider";
import { P2pProvider } from "./p2p-provider";
import { can, validateRoleTransition } from "./permissions";
import {
  publishProjectDelta,
  readRemoteProject,
  publishFieldPatches,
  readFieldPatches,
  clearFieldPatches,
  type FieldPatch,
} from "./project-sync";
import {
  startLanRelayServer,
  stopLanRelayServer,
  buildLanWebSocketUrl,
  buildLanShareToken,
  isAdvertisableLanIPv4,
  isValidLanPort,
  resolveLanHostIp,
  LAN_RELAY_PORT,
} from "./lan-server-plugin";

/**
 * Active transports:
 *   - RelayProvider — WebSocket relay ("internet" mode, or "lan" with the
 *     embedded host-device relay).
 *   - P2pProvider — SERVERLESS host-as-hub ("p2p" mode and the "auto"
 *     default): BroadcastChannel for same-browser tabs, WebRTC DataChannels
 *     with manual code exchange for other devices.
 * Both expose the same surface: .awareness, status/peers events,
 * waitForOpen/socketOpen/waitForSync, destroy.
 */
export type YjsProvider = RelayProvider | P2pProvider;

/** Local presence state broadcast through awareness. */
interface LocalPresence {
  name: string;
  color: string;
  role: PeerRole;
  cursor?: RemoteCursor;
  selection?: RemoteSelection;
  latency?: number;
  /** Scene currently focused by this peer. */
  activeSceneId?: string;
  /** Object id currently being edited (used for activity hint). */
  editingObjectId?: string;
  // FIX (P1): Latency measurement via awareness round-trip.
  // Each peer picks one random remote peer per heartbeat cycle and pings
  // them by setting _pingTarget + _pingTs. The target echoes back via
  // _pongFor + _pongTs. The original sender computes RTT = now - _pongTs.
  /** ClientID of the peer we're currently pinging (0 = none). */
  _pingTarget?: number;
  /** Timestamp when we sent the ping. */
  _pingTs?: number;
  /** ClientID of the peer we're echoing a ping back to (0 = none). */
  _pongFor?: number;
  /** Echoed timestamp from the original ping. */
  _pongTs?: number;
}

/** Map of event names to handler signatures. */
export interface CollaborationEvents {
  stateChange: (state: ConnectionState) => void;
  peersChange: (peers: Peer[]) => void;
  cursorChange: (cursors: RemoteCursor[]) => void;
  selectionChange: (selections: RemoteSelection[]) => void;
  activity: (entry: ActivityEntry) => void;
  chat: (message: ChatMessage) => void;
  permissionsChange: (perms: Map<number, PeerRole>) => void;
  error: (message: string) => void;
  /** Fired whenever any sub-map of the project Yjs doc mutates. */
  projectChange: () => void;
}

type Handler<T extends keyof CollaborationEvents> = (
  ...args: Parameters<CollaborationEvents[T]>
) => void;

/** Generate a short id for activity/chat entries. */
function shortId(): string {
  return Math.random().toString(36).slice(2, 10);
}

const LOCAL_STORAGE_KEYS = {
  name: "teamwork.displayName",
  color: "teamwork.color",
} as const;

function loadStoredName(): string | null {
  try {
    return localStorage.getItem(LOCAL_STORAGE_KEYS.name);
  } catch {
    return null;
  }
}

function loadStoredColor(): string | null {
  try {
    return localStorage.getItem(LOCAL_STORAGE_KEYS.color);
  } catch {
    return null;
  }
}

export class CollaborationManager {
  doc!: Y.Doc;
  /** Top-level project map. UI reads/writes through the hooks layer. */
  project!: Y.Map<unknown>;
  /** Append-only activity log. */
  activity!: Y.Array<ActivityEntry>;
  /** Append-only chat log. */
  chat!: Y.Array<ChatMessage>;
  /** clientId (as string) → PeerRole. */
  roles!: Y.Map<PeerRole>;
  /** Awareness protocol instance. */
  awareness!: Awareness;
  /** Stable Y.Array snapshots for useSyncExternalStore consumers. */
  private activitySnapshotCache: ActivityEntry[] | null = null;
  private chatSnapshotCache: ChatMessage[] | null = null;

  private provider: YjsProvider | null = null;
  /**
   * True if THIS device started the LAN relay server (host mode in LAN
   * transport). Tracked so leaveRoom() knows whether to stop the server.
   */
  private lanRelayStartedHere: boolean = false;
  /** The transport mode of the current/last room. */
  private currentMode: "internet" | "lan" | "p2p" = "p2p";
  private state: ConnectionState = "idle";
  private roomCode: string | null = null;
  /** Access mode of the local user — host (full) or client (restricted viewer). */
  private accessMode: AccessMode = "host";
  private localPeer: Peer | null = null;
  private handlers: {
    [K in keyof CollaborationEvents]?: Set<Handler<K>>;
  } = {};
  private localPresence: LocalPresence | null = null;
  /** Pending latency ping timestamps keyed by remote clientID. */
  private pendingPings = new Map<number, number>();
  /**
   * FIX (P1): Measured RTT latencies keyed by remote clientID.
   * Updated when we receive a pong echo from a peer we pinged.
   * Used by snapshotPeers() to populate Peer.latency.
   */
  private measuredLatencies = new Map<number, number>();
  /** Heartbeat interval handle. */
  private heartbeat: ReturnType<typeof setInterval> | null = null;

  /**
   * FIX (DELTA SYNC): Last published serialization per project section.
   * publishProjectDelta() compares against this so only CHANGED sections
   * are rewritten to the shared doc (and re-sent to peers). This is the
   * core fix for "every update re-sends the whole project".
   */
  private lastPublished = new Map<string, string>();
  /** Cache for the merged remote project snapshot (fingerprint → snapshot). */
  private remoteProjectCache: { fingerprint: string; snapshot: unknown | null } = {
    fingerprint: "",
    snapshot: null,
  };

  /**
   * FIX (DIAGNOSTICS): Real-time connection diagnostics — exposed to UI
   * so the user can see WHAT is failing instead of staring at a generic
   * spinner for 30 seconds. Updated throughout the connection lifecycle.
   */
  private diagnostics: ConnectionDiagnostics = { ...EMPTY_DIAGNOSTICS };
  private diagnosticsStartedAt: number = 0;
  private diagnosticsCache: ConnectionDiagnostics | null = null;
  /** Diagnostic listeners — UI subscribes via getDiagnostics(). */
  private diagnosticsListeners: Set<() => void> = new Set();
  /** Heartbeat for elapsedMs updates (so UI timer ticks). */
  private diagnosticsTicker: ReturnType<typeof setInterval> | null = null;

  /**
   * Snapshot caches — invalidated whenever awareness or roles change.
   * Critical for useSyncExternalStore: getSnapshot must return the same
   * reference until the underlying data actually changes, otherwise
   * React detects an infinite "change" loop.
   */
  private peersCache: Peer[] | null = null;
  private cursorsCache: RemoteCursor[] | null = null;
  private selectionsCache: RemoteSelection[] | null = null;
  private rolesCache: Map<number, PeerRole> | null = null;

  /** Invalidate all awareness-derived caches. Called on awareness/role changes. */
  private invalidateCaches(): void {
    this.peersCache = null;
    this.cursorsCache = null;
    this.selectionsCache = null;
    this.rolesCache = null;
  }

  private handleRolesMapChange = (): void => {
    this.invalidateCaches();
    const ownRole = this.roles.get(String(this.doc.clientID));
    if (ownRole && this.localPeer) {
      this.localPeer.role = ownRole;
      if (this.localPresence && this.localPresence.role !== ownRole) {
        this.localPresence = { ...this.localPresence, role: ownRole };
        this.awareness.setLocalState(this.localPresence);
      }
    }
    this.emit("permissionsChange", this.snapshotRoles());
    this.emit("peersChange", this.snapshotPeers());
  };

  private handleActivityArrayChange = (event: Y.YArrayEvent<ActivityEntry>): void => {
    this.activitySnapshotCache = null;
    for (const change of event.changes.delta) {
      if (!Array.isArray(change.insert)) continue;
      for (const entry of change.insert) this.emit("activity", entry);
    }
  };

  private handleChatArrayChange = (event: Y.YArrayEvent<ChatMessage>): void => {
    this.chatSnapshotCache = null;
    for (const change of event.changes.delta) {
      if (!Array.isArray(change.insert)) continue;
      for (const message of change.insert) this.emit("chat", message);
    }
  };

  private initializeDocument(): void {
    this.doc = new Y.Doc();
    this.project = this.doc.getMap("project");
    this.activity = this.doc.getArray<ActivityEntry>("activity");
    this.chat = this.doc.getArray<ChatMessage>("chat");
    this.roles = this.doc.getMap<PeerRole>("roles");
    this.awareness = new Awareness(this.doc);
    this.activitySnapshotCache = null;
    this.chatSnapshotCache = null;

    this.roles.observe(this.handleRolesMapChange);
    this.activity.observe(this.handleActivityArrayChange);
    this.chat.observe(this.handleChatArrayChange);
    // Observe the document before any provider is constructed so an initial
    // state sync cannot arrive before hooks receive their projectChange event.
    this.doc.on("update", this.handleDocUpdate);
  }

  /** Replace the Y.Doc between rooms so old project/chat state cannot leak. */
  private replaceDocument(): void {
    try {
      this.doc.off("update", this.handleDocUpdate);
      this.roles.unobserve(this.handleRolesMapChange);
      this.activity.unobserve(this.handleActivityArrayChange);
      this.chat.unobserve(this.handleChatArrayChange);
      this.awareness.destroy();
      this.doc.destroy();
    } catch (err) {
      console.warn("[teamwork] previous room document cleanup failed", err);
    }
    this.initializeDocument();
    this.lastPublished.clear();
    this.remoteProjectCache = { fingerprint: "", snapshot: null };
    this.invalidateCaches();
  }

  constructor() {
    this.initializeDocument();
  }

  /* ------------------------------------------------------------------ *
   * Event subscription
   * ------------------------------------------------------------------ */

  on<K extends keyof CollaborationEvents>(event: K, handler: Handler<K>): () => void {
    if (!this.handlers[event]) this.handlers[event] = new Set() as never;
    (this.handlers[event] as Set<Handler<K>>).add(handler);
    return () => {
      (this.handlers[event] as Set<Handler<K>>)?.delete(handler);
    };
  }

  private emit<K extends keyof CollaborationEvents>(
    event: K,
    ...args: Parameters<CollaborationEvents[K]>
  ): void {
    const set = this.handlers[event] as Set<Handler<K>> | undefined;
    if (!set) return;
    for (const h of set) {
      try {
        (h as Handler<K>)(...args);
      } catch (err) {
        // Log but never throw — one bad listener shouldn't break others.
        console.error("[teamwork] listener error", err);
      }
    }
  }

  /* ------------------------------------------------------------------ *
   * Room lifecycle
   * ------------------------------------------------------------------ */

  /**
   * Resolve the effective access mode for a config.
   * Host config always becomes "host". Client config becomes "client"
   * which downgrades the peer role to "viewer".
   */
  private resolveAccessMode(config: RoomConfig): AccessMode {
    // asHost is the API's authoritative role selection. Do not let a stale or
    // caller-supplied accessMode turn a joining client into a local host.
    return config.asHost ? "host" : "client";
  }

  /**
   * Build the LAN provider (host or client) plus its session info.
   *
   * Host: starts the native LocalYjsServer relay on `port`, then connects to
   *       its own loopback (127.0.0.1 — NOT "localhost", which Android WebView
   *       blocks cleartext to per Google issue 397619883).
   * Client: connects straight to ws://<host-ip>:<port>/<roomName>.
   *
   * Both use the same RelayProvider + wire protocol as internet mode, so the
   * transport is swappable with zero change to the sync layer.
   */
  private async buildLanProvider(
    config: RoomConfig,
    roomCode: string,
    roomName: string,
    timeoutMs: number,
  ): Promise<{ provider: RelayProvider; session: NonNullable<RoomSession["lan"]> }> {
    const lanConfig = config.lan ?? { isHost: config.asHost };
    const port = lanConfig.port ?? LAN_RELAY_PORT;
    if (!isValidLanPort(port)) {
      throw new Error("LAN port must be an integer from 1 to 65535");
    }
    const isHost = config.asHost;
    let hostIp: string;

    if (isHost) {
      // Start the native relay AND broadcast this room over UDP multicast so
      // LAN clients auto-discover it (Minecraft-style — no manual code/IP).
      // Mark ownership before awaiting start so a partial native startup that
      // rejects can still be cleaned up by leaveRoom(). stop() is idempotent.
      this.lanRelayStartedHere = true;
      const status = await startLanRelayServer(port, {
        roomCode,
        displayName: config.displayName,
      });
      if (!status.running) {
        throw new Error("The LAN relay did not report that it is listening. Check the port and retry.");
      }
      if (!isValidLanPort(status.port) || status.port !== port) {
        throw new Error(`The LAN relay reported an unexpected port (${status.port}); expected ${port}.`);
      }
      const resolvedHostIp = resolveLanHostIp(status, lanConfig.hostIp);
      if (!resolvedHostIp) {
        throw new Error("The LAN relay started but no reachable LAN IPv4 address was detected. Connect the Android host to Wi-Fi or enable its hotspot, then retry.");
      }
      hostIp = resolvedHostIp;
    } else {
      if (!lanConfig.hostIp || !isAdvertisableLanIPv4(lanConfig.hostIp)) {
        throw new Error("LAN client mode requires a reachable host LAN IPv4 address.");
      }
      hostIp = lanConfig.hostIp;
    }

    const provider = new RelayProvider(roomName, this.doc, {
      url: buildLanWebSocketUrl(isHost ? "127.0.0.1" : hostIp, roomName, port),
      awareness: this.awareness,
      connectTimeoutMs: timeoutMs,
    });
    this.provider = provider;

    return {
      provider,
      session: {
        hostIp,
        port,
        isHost,
        shareToken: buildLanShareToken({ hostIp, port, roomId: roomCode }),
        wsUrl: buildLanWebSocketUrl(hostIp, roomName, port),
      },
    };
  }

  /** Create a new room and become its host. */
  async createRoom(config: RoomConfig): Promise<RoomResult> {
    if (this.state !== "idle" || this.provider || this.localPeer || this.lanRelayStartedHere) {
      await this.leaveRoom();
    }
    const roomCode = config.roomCode || generateRoomCode();
    const accessMode = this.resolveAccessMode(config);
    const timeoutMs = config.connectTimeoutMs ?? 30000;
    // Transport selection. "p2p" and "auto" are SERVERLESS: the host tab is
    // the relay (BroadcastChannel for same-browser tabs, WebRTC DataChannels
    // with manual connection codes for other devices). "internet" still uses
    // an external WebSocket relay; "lan" uses the native host-device relay.
    const requestedMode = config.mode ?? "auto";
    this.currentMode =
      requestedMode === "lan"
        ? "lan"
        : requestedMode === "internet"
          ? "internet"
          : "p2p";
    this.lastPublished.clear();
    this.remoteProjectCache = { fingerprint: "", snapshot: null };
    try {
      clearFieldPatches(this.doc);
    } catch (err) {
      console.warn("[teamwork] clearFieldPatches failed", err);
    }
    try {
      this.setState("connecting");
      this.beginDiagnostics();

      let provider: YjsProvider;
      let lanSession: RoomSession["lan"] = undefined;
      const roomName = `applet-engine:${roomCode}`;

      if (requestedMode === "lan") {
        const lan = await this.buildLanProvider(config, roomCode, roomName, timeoutMs);
        provider = lan.provider;
        lanSession = lan.session;
      } else if (requestedMode === "internet") {
        provider = new RelayProvider(roomName, this.doc, {
          url: buildRelayWebSocketUrl(roomName),
          awareness: this.awareness,
          connectTimeoutMs: timeoutMs,
        });
        this.provider = provider;
      } else {
        // "p2p" / "auto" — serverless host-as-hub transport. The host tab is
        // the hub: it is "open" immediately and waits for collaborators.
        provider = new P2pProvider(roomName, this.doc, {
          role: accessMode === "host" ? "host" : "client",
          roomCode,
          awareness: this.awareness,
        });
        this.provider = provider;
      }
      this.provider = provider;
      this.roomCode = roomCode;
      this.accessMode = accessMode;

      const localName = config.displayName || loadStoredName() || generateGuestName();
      const localColor =
        config.color || loadStoredColor() || pickLeastUsedColor([]);
      // Client mode → viewer role (read-only). Host → host role.
      const localRole: PeerRole = accessMode === "client" ? "viewer" : "host";

      const localPeer: Peer = {
        id: this.doc.clientID,
        name: localName,
        color: localColor,
        role: localRole,
        isLocal: true,
        latency: 0,
        lastSeen: Date.now(),
      };
      this.localPeer = localPeer;

      // Persist identity for next time.
      try {
        localStorage.setItem(LOCAL_STORAGE_KEYS.name, localName);
        localStorage.setItem(LOCAL_STORAGE_KEYS.color, localColor);
      } catch {
        /* ignore */
      }

      // Wire awareness.
      this.localPresence = {
        name: localName,
        color: localColor,
        role: localRole,
      };
      this.awareness.setLocalState(this.localPresence);
      this.roles.set(String(this.doc.clientID), localRole);

      // Wire provider events.
      provider.awareness.on("change", this.handleAwarenessChange);
      provider.on("status", this.handleProviderStatus);
      provider.on("peers", this.handleProviderPeers);

      // Do not report a host room as connected until its actual WebSocket
      // relay connection is open. This also gives internet-host failures a
      // visible, actionable error instead of a false-success modal close.
      const relayOpened = await provider.waitForOpen(timeoutMs);
      if (!relayOpened) throw new Error(this.explainConnectionFailure());
      if (provider.socketOpen) this.handleProviderStatus({ connected: true });

      // For client mode: wait for at least one other peer (the host) to
      // appear in awareness, OR time out and reject back to homepage.
      if (accessMode === "client") {
        const joined = await this.waitForHost(timeoutMs);
        if (!joined) {
          // Capture the reason before leaveRoom resets the room/transport.
          const msg = this.explainConnectionFailure();
          await this.leaveRoom();
          this.endDiagnostics("failed", msg);
          this.emit("error", msg);
          return { ok: false, error: msg };
        }

        // Awareness proves a host/editor is present, but it does not prove
        // the initial project document arrived. Do not report a completed join
        // until a remote Yjs update/state-sync frame has actually been applied.
        const synced = await provider.waitForSync(timeoutMs);
        if (!synced) {
          const msg = this.explainConnectionFailure();
          await this.leaveRoom();
          this.endDiagnostics("failed", msg);
          this.emit("error", msg);
          return { ok: false, error: msg };
        }
      }

      this.setState("connected");
      this.endDiagnostics("connected");
      this.startHeartbeat();

      this.appendActivity({
        type: "room.create",
        message: accessMode === "client"
          ? `Joined room ${roomCode} as client`
          : `Room ${roomCode} created`,
      });

      const session: RoomSession = {
        roomCode,
        inviteLink: this.buildInviteLink(roomCode),
        localPeer,
        createdAt: Date.now(),
        accessMode,
        // currentMode reflects the resolved transport (incl. auto→lan fallback).
        mode: this.currentMode,
        lan: lanSession,
      };
      return { ok: true, session };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await this.leaveRoom();
      this.setState("error");
      this.endDiagnostics("failed", msg);
      this.emit("error", `Failed to create room: ${msg}`);
      return { ok: false, error: msg };
    }
  }

  /**
   * Wait up to `timeoutMs` for at least one remote peer with role "host"
   * (or any non-viewer peer) to appear in awareness. Resolves true on
   * success, false on timeout.
   */
  private waitForHost(timeoutMs: number): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      if (!this.provider) {
        resolve(false);
        return;
      }
      const check = () => {
        const states = this.awareness.getStates();
        for (const [clientId, state] of states.entries()) {
          if (clientId === this.doc.clientID) continue;
          const p = state as LocalPresence | null;
          if (!p) continue;
          // Accept host or editor as "the host" — any peer with write access.
          if (p.role === "host" || p.role === "editor") return true;
        }
        return false;
      };
      if (check()) {
        resolve(true);
        return;
      }
      const interval = setInterval(() => {
        if (check()) {
          clearInterval(interval);
          clearTimeout(timer);
          resolve(true);
        }
      }, 100);
      const timer = setTimeout(() => {
        clearInterval(interval);
        resolve(false);
      }, timeoutMs);
    });
  }

  /** Join an existing room (or re-create one from a code). */
  async joinRoom(config: RoomConfig): Promise<RoomResult> {
    if (!config.roomCode) {
      return { ok: false, error: "Room code is required" };
    }
    // Same transport path as create — the relay is symmetric — but joining
    // must always be a client and must never start a LAN server locally.
    return this.createRoom({
      ...config,
      asHost: false,
      accessMode: "client",
      lan: config.lan ? { ...config.lan, isHost: false } : undefined,
    });
  }

  /** Leave the room and tear down all transport. */
  async leaveRoom(): Promise<void> {
    if (this.heartbeat) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
    if (this.localPeer) {
      this.appendActivity({
        type: "leave",
        message: `${this.localPeer.name} left the room`,
      });
    }
    if (this.provider) {
      try {
        this.provider.awareness.off("change", this.handleAwarenessChange);
        this.provider.off("status", this.handleProviderStatus);
        this.provider.off("peers", this.handleProviderPeers);
        this.provider.destroy();
      } catch (err) {
        console.warn("[teamwork] provider destroy failed", err);
      }
      this.provider = null;
    }
    // Await shutdown before another room tries to bind the same LAN port.
    if (this.lanRelayStartedHere) {
      this.lanRelayStartedHere = false;
      await stopLanRelayServer();
    }
    this.currentMode = "p2p";
    // Cancel any scheduled presence flush before the old Awareness is torn down.
    this.presenceFlushScheduled = false;
    this.presenceDirty = false;
    try {
      this.awareness.setLocalState(null);
    } catch {
      /* old Awareness may already be destroyed during cleanup */
    }
    this.localPresence = null;
    this.localPeer = null;
    this.roomCode = null;
    this.accessMode = "host";
    this.pendingPings.clear();
    this.measuredLatencies.clear();

    // A new Y.Doc is essential here: clearing Y.Maps would leave old CRDT
    // structs/deleted data in the state vector, and the next room could leak
    // previous room history when sending its initial state sync.
    this.replaceDocument();
    if (this.diagnosticsTicker) {
      clearInterval(this.diagnosticsTicker);
      this.diagnosticsTicker = null;
    }
    this.diagnosticsStartedAt = 0;
    this.diagnostics = { ...EMPTY_DIAGNOSTICS };
    this.diagnosticsCache = null;
    for (const listener of this.diagnosticsListeners) {
      try { listener(); } catch { /* ignore */ }
    }

    this.setState("idle");
    this.emit("peersChange", []);
    this.emit("cursorChange", []);
    this.emit("selectionChange", []);
    this.emit("permissionsChange", new Map());
  }

  /* ------------------------------------------------------------------ *
   * Local identity + presence
   * ------------------------------------------------------------------ */

  getLocalPeer(): Peer | null {
    return this.localPeer;
  }

  getRoomCode(): string | null {
    return this.roomCode;
  }

  /* ------------------------------------------------------------------ *
   * P2P (serverless) manual code exchange — used by the RoomModal UI.
   * ------------------------------------------------------------------ */

  /** The active P2pProvider, or null when the room uses another transport. */
  getP2pProvider(): P2pProvider | null {
    return this.provider instanceof P2pProvider ? this.provider : null;
  }

  /** Client: build the "kod sambungan" to hand to the host (other device). */
  async createP2pRequestCode(): Promise<string> {
    const p = this.getP2pProvider();
    if (!p) throw new Error("No P2P session is active.");
    return p.createLocalRequestCode();
  }

  /** Host: answer a client's "kod sambungan" → returns the "kod kelulusan". */
  async answerP2pRequestCode(code: string): Promise<string> {
    const p = this.getP2pProvider();
    if (!p) throw new Error("No P2P session is active.");
    return p.acceptRemoteRequestCode(code);
  }

  /** Client: apply the host's "kod kelulusan" — completes the connection. */
  async applyP2pApprovalCode(code: string): Promise<void> {
    const p = this.getP2pProvider();
    if (!p) throw new Error("No P2P session is active.");
    return p.applyRemoteApprovalCode(code);
  }

  /** Live P2P diagnostics (role, channels, manual-flow state), or null. */
  getP2pInfo() {
    return this.getP2pProvider()?.getP2pInfo() ?? null;
  }

  /** Returns the access mode the local user joined with. */
  getAccessMode(): AccessMode {
    return this.accessMode;
  }

  /** True if local user is in restricted client mode (cannot save/download source). */
  isClient(): boolean {
    return this.accessMode === "client";
  }

  getState(): ConnectionState {
    return this.state;
  }

  /** Update display name / color locally and broadcast. */
  updateIdentity(patch: { name?: string; color?: string }): void {
    if (!this.localPresence || !this.localPeer) return;
    if (patch.name) {
      this.localPresence.name = patch.name;
      this.localPeer.name = patch.name;
      try {
        localStorage.setItem(LOCAL_STORAGE_KEYS.name, patch.name);
      } catch {
        /* ignore */
      }
    }
    if (patch.color) {
      this.localPresence.color = patch.color;
      this.localPeer.color = patch.color;
      try {
        localStorage.setItem(LOCAL_STORAGE_KEYS.color, patch.color);
      } catch {
        /* ignore */
      }
    }
    this.awareness.setLocalState(this.localPresence);
    this.emit("peersChange", this.snapshotPeers());
  }

  /** Broadcast local cursor position. */
  /**
   * FIX (BOTTLENECK): Batch multiple awareness updates into a single
   * setLocalState call. Without this, setCursor (30fps) + setSelection +
   * setEditingObject + setActiveScene each trigger a SEPARATE awareness
   * broadcast — up to 5 broadcasts/second, which floods the Yjs sync channel
   * and causes UI jank on the receiving side.
   *
   * The pattern: mutate localPresence in place, then call flushPresence()
   * ONCE per animation frame. Multiple mutations within the same frame are
   * coalesced into a single broadcast.
   */
  private presenceDirty = false;
  private presenceFlushScheduled = false;

  /**
   * Mark localPresence as dirty + schedule a flush on the next animation frame.
   * Multiple calls within the same frame coalesce into a single setLocalState.
   */
  private schedulePresenceFlush(): void {
    if (this.presenceFlushScheduled) return;
    this.presenceFlushScheduled = true;
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => {
        this.presenceFlushScheduled = false;
        if (this.presenceDirty && this.localPresence) {
          this.presenceDirty = false;
          this.awareness.setLocalState(this.localPresence);
        }
      });
    } else {
      // Fallback for environments without requestAnimationFrame (SSR/tests).
      this.presenceFlushScheduled = false;
      if (this.presenceDirty && this.localPresence) {
        this.presenceDirty = false;
        this.awareness.setLocalState(this.localPresence);
      }
    }
  }

  setCursor(x: number, y: number, label?: string): void {
    if (!this.localPresence) return;
    this.localPresence.cursor = {
      peerId: this.doc.clientID,
      name: this.localPresence.name,
      color: this.localPresence.color,
      x,
      y,
      label,
      ts: Date.now(),
    };
    // FIX (BOTTLENECK): Batch via RAF instead of immediate setLocalState.
    this.presenceDirty = true;
    this.schedulePresenceFlush();
  }

  /** Clear local cursor (e.g. when mouse leaves the canvas). */
  clearCursor(): void {
    if (!this.localPresence) return;
    this.localPresence.cursor = undefined;
    this.presenceDirty = true;
    this.schedulePresenceFlush();
  }

  /** Broadcast current selection. */
  setSelection(objectIds: string[], sceneId?: string): void {
    if (!this.localPresence) return;
    this.localPresence.selection = {
      peerId: this.doc.clientID,
      color: this.localPresence.color,
      objectIds,
      sceneId,
      ts: Date.now(),
    };
    this.presenceDirty = true;
    this.schedulePresenceFlush();
  }

  /** Mark the scene currently being edited. */
  setActiveScene(sceneId: string | undefined): void {
    if (!this.localPresence) return;
    this.localPresence.activeSceneId = sceneId;
    this.presenceDirty = true;
    this.schedulePresenceFlush();
  }

  /** Mark the object currently being edited (for activity hints). */
  setEditingObject(objectId: string | undefined): void {
    if (!this.localPresence) return;
    this.localPresence.editingObjectId = objectId;
    this.presenceDirty = true;
    this.schedulePresenceFlush();
  }

  /* ------------------------------------------------------------------ *
   * Permissions
   * ------------------------------------------------------------------ */

  private canLocalEdit(): boolean {
    if (!this.localPeer) return false;
    const role = this.roles.get(String(this.doc.clientID)) ?? this.localPeer.role;
    return can(role, "edit.objects");
  }

  setRole(clientId: number, role: PeerRole): boolean {
    if (!this.localPeer || !this.awareness.getStates().has(clientId)) return false;
    const actorRole = this.roles.get(String(this.doc.clientID)) ?? this.localPeer.role;
    const fromRole = this.roles.get(String(clientId)) ??
      this.snapshotPeers().find((peer) => peer.id === clientId)?.role ?? "viewer";
    const transitionError = validateRoleTransition(actorRole, fromRole, role);
    if (transitionError) {
      this.emit("error", transitionError);
      return false;
    }

    this.doc.transact(() => {
      if (role === "host" && fromRole !== "host") {
        const previousHosts: string[] = [];
        this.roles.forEach((currentRole, key) => {
          if (currentRole === "host" && Number(key) !== clientId) previousHosts.push(key);
        });
        for (const key of previousHosts) this.roles.set(key, "editor");
      }
      this.roles.set(String(clientId), role);
    });

    this.appendActivity({
      type: "permission.change",
      message: `Role of client ${clientId} set to ${role}`,
      meta: { clientId, role },
    });
    return true;
  }

  getRole(clientId: number): PeerRole | undefined {
    return this.roles.get(String(clientId));
  }

  private snapshotRoles(): Map<number, PeerRole> {
    if (this.rolesCache) return this.rolesCache;
    const m = new Map<number, PeerRole>();
    this.roles.forEach((v, k) => m.set(Number(k), v));
    this.rolesCache = m;
    return m;
  }

  /* ------------------------------------------------------------------ *
   * Activity log
   * ------------------------------------------------------------------ */

  /** Append an entry to the shared activity log. */
  appendActivity(entry: Omit<ActivityEntry, "id" | "ts" | "peerId" | "peerName" | "peerColor">): void {
    if (!this.localPeer) return;
    const full: ActivityEntry = {
      ...entry,
      id: shortId(),
      ts: Date.now(),
      peerId: this.localPeer.id,
      peerName: this.localPeer.name,
      peerColor: this.localPeer.color,
    };
    // Cap log at 200 entries to avoid unbounded growth.
    this.doc.transact(() => {
      if (this.activity.length >= 200) {
        this.activity.delete(0, this.activity.length - 199);
      }
      this.activity.push([full]);
    });
  }

  /** Convenience helper — log + emit. */
  logActivity(type: ActivityType, message: string, meta?: Record<string, unknown>): void {
    this.appendActivity({ type, message, meta });
  }

  getActivitySnapshot(): ActivityEntry[] {
    return this.activitySnapshotCache ??= this.activity.toArray();
  }

  /* ------------------------------------------------------------------ *
   * Chat
   * ------------------------------------------------------------------ */

  sendChat(text: string): void {
    if (!this.localPeer) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    const msg: ChatMessage = {
      id: shortId(),
      ts: Date.now(),
      peerId: this.localPeer.id,
      peerName: this.localPeer.name,
      peerColor: this.localPeer.color,
      text: trimmed.slice(0, 1000), // hard cap
    };
    this.doc.transact(() => {
      // Keep the shared log bounded on every peer, not only in the UI slice.
      if (this.chat.length >= 200) this.chat.delete(0, this.chat.length - 199);
      this.chat.push([msg]);
    });
  }

  sendSystemChat(text: string): void {
    const msg: ChatMessage = {
      id: shortId(),
      ts: Date.now(),
      peerId: 0,
      peerName: "system",
      peerColor: "#9CA3AF",
      text,
      system: true,
    };
    this.doc.transact(() => {
      if (this.chat.length >= 200) this.chat.delete(0, this.chat.length - 199);
      this.chat.push([msg]);
    });
  }

  getChatSnapshot(): ChatMessage[] {
    return this.chatSnapshotCache ??= this.chat.toArray();
  }

  /* ------------------------------------------------------------------ *
   * Project data sync (delta-aware)
   *
   * The project snapshot is split into per-section entries in the shared
   * `project` Y.Map (one key per section: scenes, assets, fonts, ...). Only
   * sections that actually change are rewritten, so peers receive a SMALL
   * Yjs delta instead of the whole project on every edit. See
   * project-sync.ts for the storage/merge logic.
   *
   * Echo-loop guard: sections written by our own peer are excluded when
   * reading the remote snapshot, so we never re-apply our own writes.
   * ------------------------------------------------------------------ */

  /**
   * Raw fingerprint of the remote project state. Used by
   * useRemoteProjectSnapshot as a cache key — it changes only when a REMOTE
   * peer writes a section, so our own publishes never re-trigger an apply.
   */
  getProjectDataRaw(): string | null {
    return readRemoteProject(this.project, this.doc.clientID).fingerprint || null;
  }

  /**
   * Remote project snapshot to apply locally, or null when there is no remote
   * data. Only sections written by OTHER peers are merged in (echo guard), and
   * unchanged sections are omitted, so the apply path only processes what
   * actually changed — the core fix for "every update re-sends everything".
   */
  getRemoteProjectSnapshot(): any | null {
    const res = readRemoteProject(this.project, this.doc.clientID);
    if (res.fingerprint === this.remoteProjectCache.fingerprint) {
      return this.remoteProjectCache.snapshot;
    }
    this.remoteProjectCache = { fingerprint: res.fingerprint, snapshot: res.snapshot };
    return res.snapshot;
  }

  /** True when a remote peer has published project data we should adopt. */
  hasRemoteProjectData(): boolean {
    return readRemoteProject(this.project, this.doc.clientID).snapshot !== null;
  }

  /**
   * Broadcast FIELD-LEVEL changes (tiny "commands") for live edits: gizmo
   * moves, property tweaks, code edits. The caller diffs the object against
   * its last-published version and passes only the changed fields — peers
   * apply them in ~milliseconds instead of waiting for the full snapshot.
   */
  publishFieldPatches(
    patches: Array<Pick<FieldPatch, "sceneId" | "objectId" | "path"> & Partial<FieldPatch>>,
  ): void {
    if (!this.localPeer || !this.canLocalEdit() || patches.length === 0) return;
    try {
      const stamped: FieldPatch[] = patches.map((p) => ({
        ...(p as FieldPatch),
        peerId: this.doc.clientID,
        ts: Date.now(),
      }));
      publishFieldPatches(this.doc, stamped);
      // Command log — mirrors the user's mental model:
      //   Scene.Node.<obj>.name = "batu A"
      for (const p of patches) {
        const what = p.op
          ? `text op @${p.op.start} (${p.op.insert.length} ins / ${p.op.deleteCount} del)`
          : p.remove
            ? "REMOVE"
            : JSON.stringify(p.value);
        console.info(`[collab] cmd: ${p.sceneId}.${p.objectId}.${p.path} = ${what}`);
      }
    } catch (err) {
      console.warn("[teamwork] publishFieldPatches failed", err);
    }
  }

  /** Field patches written by remote peers (own echoes excluded). */
  getFieldPatches(): FieldPatch[] {
    return readFieldPatches(this.doc, this.doc.clientID);
  }

  /**
   * Publish the local project snapshot to the shared document as a DELTA:
   * only the top-level sections that changed since our last publish are
   * rewritten, so peers receive a small Yjs update instead of the whole
   * project. Assets (the heavy part) only go over the wire when an asset
   * actually changes.
   */
  publishProjectSnapshot(snapshot: any): void {
    if (!this.localPeer || !this.canLocalEdit()) return;
    try {
      const { changed, sizeKB } = publishProjectDelta(
        this.project,
        this.doc.clientID,
        (snapshot && typeof snapshot === "object") ? snapshot : {},
        this.lastPublished,
      );
      if (changed.length > 0) {
        // Granular delta v2: keys are per-object/per-item (s:<scene>:o:<obj>,
        // a:<asset>, ...). Cap the log so a big first publish stays readable.
        console.info(
          `[collab] publish delta — ${changed.length} key(s), ${sizeKB}KB: ` +
            changed.slice(0, 8).join(", ") +
            (changed.length > 8 ? " …" : ""),
        );
        // The full snapshot supersedes any field patches, so clear them to
        // keep the patch map bounded (reconciliation GC).
        try {
          clearFieldPatches(this.doc);
        } catch (err) {
          console.warn("[teamwork] clearFieldPatches failed", err);
        }
      }
    } catch (err) {
      console.warn("[teamwork] publish snapshot failed", err);
    }
  }

  /* ------------------------------------------------------------------ *
   * Internal: Yjs / awareness event handlers
   * ------------------------------------------------------------------ */

  private handleDocUpdate = (_update: Uint8Array, _origin: unknown): void => {
    this.emit("projectChange");
    // Activity and chat are observed separately via Y.observe handlers
    // installed by the hooks layer; here we only re-emit a coarse signal.
  };

  private handleAwarenessChange = (): void => {
    // Awareness drives peers/cursors/selections snapshots — invalidate
    // their caches so the snapshot functions recompute on next read.
    this.invalidateCaches();
    // FIX (P1): Process incoming ping/pong messages for latency measurement.
    // - If a remote peer has _pingTarget === myClientId, echo back via _pongFor + _pongTs.
    // - If a remote peer has _pongFor === myClientId, compute RTT = now - _pongTs.
    this.processLatencyPings();
    this.emit("peersChange", this.snapshotPeers());
    this.emit("cursorChange", this.snapshotCursors());
    this.emit("selectionChange", this.snapshotSelections());
  };

  /**
   * FIX (P1): Process latency ping/pong from awareness state.
   *
   * Ping flow:
   *   1. Peer A sets _pingTarget = B, _pingTs = now  (in heartbeat)
   *   2. Peer B sees A's awareness, finds _pingTarget === B → echoes back
   *      by setting _pongFor = A, _pongTs = A._pingTs in B's localPresence
   *   3. Peer A sees B's awareness, finds _pongFor === A → computes RTT
   *      = Date.now() - _pongTs, stores in measuredLatencies map
   *
   * Only ONE pong echo per ping — we clear _pongFor after processing to
   * avoid re-counting. The next heartbeat cycle pings a new random peer.
   */
  private processLatencyPings(): void {
    if (!this.localPresence) return;
    const myId = this.doc.clientID;
    const states = this.awareness.getStates();
    let presenceChanged = false;
    for (const [clientId, state] of states.entries()) {
      if (clientId === myId) continue;
      const p = state as LocalPresence | null;
      if (!p) continue;
      // Case 1: remote peer is pinging ME — echo back via pong.
      if (p._pingTarget === myId && p._pingTs && p._pingTs > 0) {
        // Only echo if we haven't already echoed this specific ping
        // (check _pongTs !== their _pingTs means we haven't echoed yet).
        if (this.localPresence._pongFor !== clientId || this.localPresence._pongTs !== p._pingTs) {
          this.localPresence = {
            ...this.localPresence,
            _pongFor: clientId,
            _pongTs: p._pingTs,
          };
          presenceChanged = true;
        }
      }
      // Case 2: remote peer is pong-ing ME — compute RTT.
      if (p._pongFor === myId && p._pongTs && p._pongTs > 0) {
        const pendingTs = this.pendingPings.get(clientId);
        if (pendingTs === p._pongTs) {
          const rtt = Date.now() - p._pongTs;
          if (rtt > 0 && rtt < 10000) {
            // Sanity check: RTT should be 1-10000ms. Reject outliers.
            this.measuredLatencies.set(clientId, Math.round(rtt));
          }
          // Clear pending so we don't re-process this pong.
          this.pendingPings.delete(clientId);
        }
      }
    }
    if (presenceChanged) {
      this.awareness.setLocalState(this.localPresence);
    }
  }

  private handleProviderStatus = (event: { connected: boolean }): void => {
    if (event.connected) {
      this.setState("connected");
      this.updateDiagnostics((d) => ({
        ...d,
        relayConnected: true,
        lastError: null,
        stage: d.stage === "relay" || d.stage === "disconnected" ? "discovering" : d.stage,
        stageEnteredAt: d.stage === "relay" || d.stage === "disconnected" ? Date.now() : d.stageEnteredAt,
      }));
    } else {
      const wasConnected = this.diagnostics.relayConnected || this.state === "connected" || this.state === "reconnecting";
      this.setState(wasConnected ? "reconnecting" : "connecting");
      this.updateDiagnostics((d) => ({
        ...d,
        relayConnected: false,
        stage: d.stage === "connected" ? "disconnected" : d.stage,
        lastError: d.lastError ?? "WebSocket relay connection lost; retrying...",
      }));
    }
  };

  private handleProviderPeers = (event: { peerIds: string[] } | undefined): void => {
    this.invalidateCaches();
    this.emit("peersChange", this.snapshotPeers());

    if (!event || !Array.isArray(event.peerIds)) return;
    const peersDiscovered = event.peerIds.length;
    this.updateDiagnostics((d) => {
      const stage = peersDiscovered > 0 && d.stage === "discovering" ? "connecting" : d.stage;
      return {
        ...d,
        peersDiscovered,
        stage,
        stageEnteredAt: stage !== d.stage ? Date.now() : d.stageEnteredAt,
      };
    });
  };

  /**
   * Update diagnostics and notify listeners. The updater function receives
   * the current diagnostics and returns the new diagnostics. If the new
   * value is shallow-equal to the old, listeners are NOT notified (avoiding
   * render thrash).
   */
  private updateDiagnostics(updater: (current: ConnectionDiagnostics) => ConnectionDiagnostics): void {
    const next = updater(this.diagnostics);
    // Shallow equality check — skip notification if nothing changed.
    let changed = false;
    for (const key of Object.keys(next) as (keyof ConnectionDiagnostics)[]) {
      if (this.diagnostics[key] !== next[key]) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    this.diagnostics = next;
    this.diagnosticsCache = null; // invalidate cached snapshot
    // Notify listeners (React hooks) — schedule as microtask so multiple
    // updates in the same tick batch into one render.
    queueMicrotask(() => {
      for (const listener of this.diagnosticsListeners) {
        try {
          listener();
        } catch (err) {
          console.error("[teamwork] diagnostics listener error", err);
        }
      }
    });
  }

  /**
   * Begin a new connection diagnostic session. Resets all counters and
   * starts the elapsedMs ticker.
   */
  private beginDiagnostics(): void {
    this.diagnosticsStartedAt = Date.now();
    this.diagnostics = {
      ...EMPTY_DIAGNOSTICS,
      stage: "relay",
      stageEnteredAt: Date.now(),
      relayConnected: false,
      transport: this.currentMode,
      elapsedMs: 0,
    };
    this.diagnosticsCache = null;
    // Tick elapsedMs every 500ms so UI can show a live timer.
    if (this.diagnosticsTicker) clearInterval(this.diagnosticsTicker);
    this.diagnosticsTicker = setInterval(() => {
      if (this.diagnostics.stage === "connected" || this.diagnostics.stage === "failed" || this.diagnostics.stage === "idle") {
        // Stop ticking once we reach a terminal state.
        if (this.diagnosticsTicker) {
          clearInterval(this.diagnosticsTicker);
          this.diagnosticsTicker = null;
        }
        return;
      }
      this.updateDiagnostics((d) => ({
        ...d,
        elapsedMs: Date.now() - this.diagnosticsStartedAt,
      }));
    }, 500);
    // Notify listeners immediately so UI shows "Connecting..." right away.
    for (const listener of this.diagnosticsListeners) {
      try { listener(); } catch { /* ignore */ }
    }
  }

  /**
   * End the diagnostic session — stop the ticker and set final stage.
   */
  private endDiagnostics(stage: ConnectionStage, errorMsg: string | null = null): void {
    if (this.diagnosticsTicker) {
      clearInterval(this.diagnosticsTicker);
      this.diagnosticsTicker = null;
    }
    this.updateDiagnostics((d) => ({
      ...d,
      stage,
      lastError: errorMsg ?? d.lastError,
      elapsedMs: Date.now() - this.diagnosticsStartedAt,
    }));
  }

  /**
   * PUBLIC DIAGNOSTICS API — used by useConnectionDiagnostics hook.
   * Returns a cached snapshot (referentially stable until next change).
   */
  getDiagnosticsSnapshot(): ConnectionDiagnostics {
    if (!this.diagnosticsCache) {
      this.diagnosticsCache = { ...this.diagnostics };
    }
    return this.diagnosticsCache;
  }

  /** Subscribe to diagnostics changes. Returns an unsubscribe function. */
  subscribeDiagnostics(listener: () => void): () => void {
    this.diagnosticsListeners.add(listener);
    return () => {
      this.diagnosticsListeners.delete(listener);
    };
  }

  /** Human-readable explanation of WHY connection failed, based on diagnostics. */
  explainConnectionFailure(): string {
    const d = this.diagnostics;
    if (this.currentMode === "p2p") {
      if (!d.relayConnected) {
        return `No P2P host found for room "${this.roomCode ?? "?"}". Same browser: keep the host tab open (both tabs must be in the same browser). Other device: finish the connection-code exchange with the host.`;
      }
      if (d.peersDiscovered === 0) {
        return `Connected over P2P, but no host/editor peer appeared for room "${this.roomCode ?? "?"}". Make sure the host tab is still open.`;
      }
      return "A room peer was found, but initial project synchronization did not finish. Keep both devices awake and retry.";
    }
    if (!d.relayConnected) {
      if (this.currentMode === "lan") {
        return "Could not connect to the host's LAN WebSocket relay. Check that both devices share the same Wi-Fi/hotspot, the host app is running, port 7777 is reachable, and the APK includes LocalYjsServerPlugin.";
      }
      return "Could not reach the configured internet WebSocket relay. Internet mode requires a deployed, reachable relay; the person pressing Host is not the server in this mode.";
    }
    if (d.peersDiscovered === 0) {
      return `The relay is reachable, but no host/editor peer was found for room code "${this.roomCode ?? "?"}". Check the code and make sure a host is still in the room.`;
    }
    return "A room peer was found, but initial project synchronization did not finish. Keep both devices awake and retry.";
  }

  /* ------------------------------------------------------------------ *
   * Public snapshots (used by React hooks)
   * ------------------------------------------------------------------ */

  snapshotPeersPublic(): Peer[] {
    return this.snapshotPeers();
  }

  snapshotCursorsPublic(): RemoteCursor[] {
    return this.snapshotCursors();
  }

  snapshotSelectionsPublic(): RemoteSelection[] {
    return this.snapshotSelections();
  }

  snapshotRolesPublic(): Map<number, PeerRole> {
    return this.snapshotRoles();
  }

  buildInviteLinkPublic(roomCode: string): string {
    return this.buildInviteLink(roomCode);
  }

  /* ------------------------------------------------------------------ *
   * Internal: snapshots — cached to guarantee referential stability
   * between awareness changes. Critical for useSyncExternalStore.
   * ------------------------------------------------------------------ */

  private snapshotPeers(): Peer[] {
    if (this.peersCache) return this.peersCache;
    const states = this.awareness.getStates();
    const now = Date.now();
    const peers: Peer[] = [];
    for (const [clientId, state] of states.entries()) {
      const p = state as LocalPresence | null;
      if (!p) continue;
      const role =
        this.roles.get(String(clientId)) ??
        p.role ??
        (clientId === this.doc.clientID
          ? (this.accessMode === "client" ? "viewer" : "host")
          : "editor");
      peers.push({
        id: clientId,
        name: p.name,
        color: p.color,
        role,
        isLocal: clientId === this.doc.clientID,
        // Latency is per-peer only: measured awareness ping/pong first,
        // then an explicitly reported peer value. Provider response RTT is
        // deliberately not assigned to every peer because it is not targeted.
        latency: this.measuredLatencies.get(clientId) ?? p.latency ?? 0,
        lastSeen: now,
        // FIX (P1): Expose editingObjectId + activeSceneId so UI can render
        // "editing by X" badges and "peer viewing scene Y" hints.
        activeSceneId: p.activeSceneId,
        editingObjectId: p.editingObjectId,
      });
    }
    peers.sort((a, b) => a.id - b.id);
    this.peersCache = peers;
    return peers;
  }

  private snapshotCursors(): RemoteCursor[] {
    if (this.cursorsCache) return this.cursorsCache;
    const out: RemoteCursor[] = [];
    const states = this.awareness.getStates();
    const now = Date.now();
    for (const [clientId, state] of states.entries()) {
      if (clientId === this.doc.clientID) continue;
      const p = state as LocalPresence | null;
      if (!p?.cursor) continue;
      // Expire cursors after 5s of no updates.
      if (now - p.cursor.ts > 5000) continue;
      out.push(p.cursor);
    }
    this.cursorsCache = out;
    return out;
  }

  private snapshotSelections(): RemoteSelection[] {
    if (this.selectionsCache) return this.selectionsCache;
    const out: RemoteSelection[] = [];
    const states = this.awareness.getStates();
    for (const [clientId, state] of states.entries()) {
      if (clientId === this.doc.clientID) continue;
      const p = state as LocalPresence | null;
      if (!p?.selection) continue;
      out.push(p.selection);
    }
    this.selectionsCache = out;
    return out;
  }

  /* ------------------------------------------------------------------ *
   * Heartbeat / latency
   * ------------------------------------------------------------------ */

  private startHeartbeat(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = setInterval(() => {
      if (!this.provider) return;
      // FIX (P1): Real latency measurement via awareness ping/pong.
      // Each cycle, pick one random remote peer and ping them by setting
      // _pingTarget + _pingTs in our localPresence. They'll echo back via
      // _pongFor + _pongTs, and we compute RTT in handleAwarenessChange.
      const remotePeerIds: number[] = [];
      const states = this.awareness.getStates();
      for (const [clientId] of states.entries()) {
        if (clientId === this.doc.clientID) continue;
        remotePeerIds.push(clientId);
      }
      if (remotePeerIds.length > 0 && this.localPresence) {
        // Pick the peer we haven't measured in the longest time (round-robin
        // for fairness), or a random one if we've measured all recently.
        const target = remotePeerIds[Math.floor(Math.random() * remotePeerIds.length)];
        const ts = Date.now();
        this.pendingPings.set(target, ts);
        const updated: LocalPresence = {
          ...this.localPresence,
          _pingTarget: target,
          _pingTs: ts,
          // Clear previous pong echo so receivers know this is a new ping.
          _pongFor: 0,
          _pongTs: 0,
        };
        this.localPresence = updated;
        this.awareness.setLocalState(updated);
      }
      // Always emit peersChange so lastSeen refreshes.
      this.emit("peersChange", this.snapshotPeers());
    }, 3000);
  }

  /* ------------------------------------------------------------------ *
   * Misc helpers
   * ------------------------------------------------------------------ */

  private setState(state: ConnectionState): void {
    if (this.state === state) return;
    this.state = state;
    this.emit("stateChange", state);
  }

  private buildInviteLink(roomCode: string): string {
    // Never derive invites from the local Capacitor WebView origin. The
    // native App Links/custom-scheme wiring is not part of this checkout;
    // the returned public root URL is verified by the web app's query handler.
    return buildPublicInviteLink(roomCode);
  }

  /** Returns the first room code seen in the URL, if any. */
  static extractRoomFromUrl(): string | null {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    return params.get("room");
  }

  /** Colors available for picker UIs. */
  static get colorPalette(): readonly string[] {
    return PEER_COLORS;
  }
}

/* ------------------------------------------------------------------ *
 * Singleton accessor
 * ------------------------------------------------------------------ */

let _instance: CollaborationManager | null = null;

/** Get the singleton CollaborationManager (lazily created). */
export function getCollaborationManager(): CollaborationManager {
  if (!_instance) {
    _instance = new CollaborationManager();
  }
  return _instance;
}

/** Destroy the singleton (used for HMR / tests). */
export function resetCollaborationManager(): void {
  if (!_instance) return;
  const oldInstance = _instance;
  _instance = null;
  void oldInstance.leaveRoom().finally(() => {
    oldInstance.awareness.destroy();
    oldInstance.doc.destroy();
  });
}
