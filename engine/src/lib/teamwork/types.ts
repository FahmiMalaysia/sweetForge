/**
 * Teamwork module — type definitions.
 *
 * All types shared between collaboration core, hooks, and UI live here.
 * Keep this file free of runtime imports so it can be reused in tests.
 */

/** Role assigned to a peer within a collaboration room. */
export type PeerRole = "host" | "editor" | "viewer";

/**
 * Access mode the local user joined with.
 *   - "host"   — owns the local project and may save/download source.
 *   - "client" — temporary shared-project session: cannot save to IndexedDB
 *                or use source-download actions. The collaboration role starts
 *                as viewer; the host may promote that peer to Editor. This is
 *                a UI/workflow restriction, not protection against extracting
 *                data already sent to the browser.
 */
export type AccessMode = "host" | "client";

/** Connection state of the local peer. */
export type ConnectionState =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected"
  | "error";

/** A single collaborator present in the room. */
export interface Peer {
  /** Yjs awareness clientID — stable for the lifetime of the session. */
  id: number;
  /** Display name (user-provided or auto-generated). */
  name: string;
  /** Avatar color token (from PEER_COLORS). */
  color: string;
  /** Permission role. */
  role: PeerRole;
  /** Whether this peer is the local user. */
  isLocal: boolean;
  /** Latency estimate in ms (rounded). 0 = unknown. */
  latency: number;
  /** Last-seen timestamp (epoch ms). */
  lastSeen: number;
  /** Scene currently focused by this peer (for "peer is viewing scene X" hint). */
  activeSceneId?: string;
  /** Object id this peer is currently editing (for "editing by X" badge). */
  editingObjectId?: string;
}

/** Live cursor position for a remote peer. */
export interface RemoteCursor {
  peerId: number;
  name: string;
  color: string;
  /** Viewport X in CSS pixels. */
  x: number;
  /** Viewport Y in CSS pixels. */
  y: number;
  /** Optional label shown next to the cursor (e.g. editing object name). */
  label?: string;
  /** Last update timestamp. */
  ts: number;
}

/** Selection state broadcast by a peer. */
export interface RemoteSelection {
  peerId: number;
  color: string;
  /** IDs of selected render objects. */
  objectIds: string[];
  /** Active scene id, if any. */
  sceneId?: string;
  ts: number;
}

/** Activity log entry types. */
export type ActivityType =
  | "join"
  | "leave"
  | "scene.add"
  | "scene.delete"
  | "scene.rename"
  | "object.add"
  | "object.delete"
  | "object.move"
  | "script.edit"
  | "asset.add"
  | "chat"
  | "permission.change"
  | "room.create"
  | "room.close";

/** One activity log row. */
export interface ActivityEntry {
  id: string;
  ts: number;
  peerId: number;
  peerName: string;
  peerColor: string;
  type: ActivityType;
  /** Human-readable summary, e.g. "added object 'Player1' to Scene 2". */
  message: string;
  /** Optional structured payload for rich rendering. */
  meta?: Record<string, unknown>;
}

/** Chat message. */
export interface ChatMessage {
  id: string;
  ts: number;
  peerId: number;
  peerName: string;
  peerColor: string;
  text: string;
  /** True for system messages (join/leave notifications). */
  system?: boolean;
}

/** Connection mode for the collaboration transport. */
export type ConnectionMode = "auto" | "internet" | "lan" | "p2p";

/**
 * LAN mode configuration — only used when `mode === "lan"`.
 *
 * - **Host** fills in `{ isHost: true }` and the manager will:
 *     1. Start the native LocalYjsServerPlugin (embedded WebSocket relay).
 *     2. Read the device's LAN IP and advertise it via the returned session.
 *     3. Connect its own RelayProvider to ws://127.0.0.1:7777/<roomId>.
 *
 * - **Client** fills in `{ isHost: false, hostIp: "192.168.43.1" }` and the
 *   manager will:
 *     1. Skip starting the relay (the host is running it).
 *     2. Connect its RelayProvider to ws://<hostIp>:7777/<roomId>.
 */
export interface LanConfig {
  /** Whether this device is the LAN host (runs the relay). */
  isHost: boolean;
  /**
   * For clients: the host device's LAN IP (e.g. "192.168.43.1").
   * For hosts: optional preferred interface IP to advertise to clients; the
   * host still connects to its own relay through 127.0.0.1.
   */
  hostIp?: string;
  /** Optional: relay port. Default 7777. Must match host's port. */
  port?: number;
}

/** Room configuration when creating or joining. */
export interface RoomConfig {
  roomCode: string;
  displayName: string;
  color: string;
  /** Optional password for private rooms. Currently informational only. */
  password?: string;
  /** Whether to act as host (room creator). */
  asHost: boolean;
  /** @deprecated The local access mode is derived from asHost; this field is ignored. */
  accessMode?: AccessMode;
  /** Timeout (ms) for client connection attempts. Default 15000. */
  connectTimeoutMs?: number;
  /** @deprecated Kept for backward compatibility — transport is now "mode". */
  connectionMode?: never;
  /**
   * Transport mode:
   *   - "auto"     (default): serverless P2P — the host tab IS the relay
   *                 (BroadcastChannel for same-browser tabs, WebRTC
   *                 DataChannels with manual code exchange for other
   *                 devices). Falls back to LAN only when LAN details are
   *                 supplied.
   *   - "p2p":     force the serverless host-as-hub transport (same as auto).
   *   - "internet": force the configured WebSocket relay (a server is
   *                 required and must be reachable).
   *   - "lan":      force LAN-only; an Android host with the native plugin
   *                 runs the WebSocket relay, and all peers must share its
   *                 Wi-Fi/LAN.
   */
  mode?: ConnectionMode;
  /** LAN-specific config — required when mode === "lan". */
  lan?: LanConfig;
}

/** Room session info exposed to UI. */
export interface RoomSession {
  roomCode: string;
  inviteLink: string;
  localPeer: Peer;
  createdAt: number;
  /** Access mode the local user joined with. */
  accessMode: AccessMode;
  /** Transport mode actually used (reflects what was negotiated). */
  mode?: ConnectionMode;
  /** LAN-specific session info (only present when mode === "lan"). */
  lan?: {
    /** The host device's LAN IP (e.g. "192.168.43.1"). */
    hostIp: string;
    /** The relay port (default 7777). */
    port: number;
    /** True if this device is the LAN host (runs the relay). */
    isHost: boolean;
    /**
     * Shareable LAN join token — encodes hostIp + port + roomId.
     * Paste into the client's "Join LAN Room" input, or encode as QR.
     */
    shareToken: string;
    /** Full WebSocket URL clients should connect to. */
    wsUrl: string;
  };
}

/** Result of room creation/join attempt. */
export type RoomResult =
  | { ok: true; session: RoomSession }
  | { ok: false; error: string };

/**
 * Real-time connection diagnostics — exposed to UI so the user can see
 * exactly WHAT is failing during a connection attempt instead of staring
 * at a generic "Looking for host..." spinner for 30 seconds.
 *
 * Updated by CollaborationManager as connection progresses through stages.
 */
export interface ConnectionDiagnostics {
  /** High-level stage of the connection attempt. */
  stage: ConnectionStage;
  /** Timestamp when the current stage was entered. */
  stageEnteredAt: number;
  /** Whether the selected WebSocket relay is currently open. */
  relayConnected: boolean;
  /** Number of remote peers currently visible through Yjs awareness. */
  peersDiscovered: number;
  /** Transport chosen for this attempt. */
  transport: "internet" | "lan" | "p2p" | null;
  /** Last transport/room error. */
  lastError: string | null;
  /** Elapsed ms since connection attempt started. */
  elapsedMs: number;
}

/** Stages of a connection attempt, in order. */
export type ConnectionStage =
  | "idle"           // No connection attempt in progress
  | "relay"          // Opening the selected WebSocket relay
  | "discovering"    // Relay is open, waiting for a room peer
  | "connecting"     // Initial room state is being synchronized
  | "connected"      // Relay is open and room join completed
  | "failed"         // Connection attempt failed
  | "disconnected";  // Was connected, lost relay connection

/** Initial empty diagnostics state. */
export const EMPTY_DIAGNOSTICS: ConnectionDiagnostics = {
  stage: "idle",
  stageEnteredAt: 0,
  relayConnected: false,
  peersDiscovered: 0,
  transport: null,
  lastError: null,
  elapsedMs: 0,
};

/**
 * Transport history:
 *   - "internet"/"lan" use a WebSocket relay (deployed server or embedded
 *     host-device relay).
 *   - "p2p" is serverless: the host tab acts as the hub over BroadcastChannel
 *     (same-browser tabs) and WebRTC DataChannels (other devices, manual
 *     code exchange, public STUN). See p2p-provider.ts.
 */

/** Avatar color palette for peers. Cycled in order. */
export const PEER_COLORS = [
  "#F97316", // orange
  "#3B82F6", // blue
  "#22C55E", // green
  "#EAB308", // yellow
  "#EC4899", // pink
  "#14B8A6", // teal
  "#A855F7", // purple
  "#EF4444", // red
] as const;

/** Connection quality buckets derived from latency. */
export type ConnectionQuality = "good" | "fair" | "poor" | "offline";

/** Map latency (ms) to a connection-quality bucket. */
export function qualityFromLatency(latency: number): ConnectionQuality {
  if (latency <= 0) return "offline";
  if (latency < 200) return "good";
  if (latency < 500) return "fair";
  return "poor";
}

/** Generate a short human-readable room code like `X4F-9K2`. */
export function generateRoomCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I for clarity
  const pick = () => alphabet[Math.floor(Math.random() * alphabet.length)];
  return `${pick()}${pick()}${pick()}-${pick()}${pick()}${pick()}`;
}

/** Generate a random display name like "Guest-Alpha-7". */
export function generateGuestName(): string {
  const words = ["Alpha", "Bravo", "Echo", "Nova", "Pixel", "Quartz", "Lumen", "Vega"];
  const w = words[Math.floor(Math.random() * words.length)];
  const n = Math.floor(Math.random() * 90 + 10);
  return `Guest-${w}-${n}`;
}

/** Pick the next color from PEER_COLORS that is least used. */
export function pickLeastUsedColor(usedColors: string[]): string {
  const counts = new Map<string, number>();
  for (const c of PEER_COLORS) counts.set(c as string, 0);
  for (const c of usedColors) {
    if (counts.has(c)) counts.set(c, (counts.get(c) || 0) + 1);
  }
  let best: string = PEER_COLORS[0];
  let bestCount = Infinity;
  for (const c of PEER_COLORS) {
    const n = counts.get(c as string) || 0;
    if (n < bestCount) {
      bestCount = n;
      best = c;
    }
  }
  return best;
}

/* ------------------------------------------------------------------ *
 * Public app URL for invite links.
 *
 * Invite links must not use window.location.origin: a Capacitor WebView
 * serves the app from a device-local origin (this config uses http://localhost),
 * which another device cannot open. Use the public web origin instead.
 *
 * The root web route mounts TeamworkUrlHandler and reads ?room=.... Native
 * App Links/custom-scheme registration is not present in this source checkout,
 * so opening the link directly in an installed native app is unverified.
 * ------------------------------------------------------------------ */

/**
 * The public production URL for the web app. Used as the base for invite
 * links so they work regardless of where they were generated (web, native
 * APK, dev server, etc.).
 *
 * Override at build time with NEXT_PUBLIC_APP_URL if you self-host.
 */
export const PUBLIC_APP_URL =
  (typeof process !== "undefined" &&
    process.env.NEXT_PUBLIC_APP_URL) ||
  "https://sweetforge.app";

/**
 * Internet teamwork relay origin. Internet collaboration is hub-and-spoke:
 * every peer connects to this WebSocket server, so a relay is required even
 * though the person pressing Host is not the server in this mode.
 *
 * The relay code is not included in this checkout. Configure/deploy a
 * compatible WebSocket relay and set NEXT_PUBLIC_RELAY_URL at build time;
 * otherwise the app uses the default origin below, whose deployment status
 * must be verified separately.
 */
export const RELAY_ORIGIN =
  (typeof process !== "undefined" && process.env.NEXT_PUBLIC_RELAY_URL) ||
  "wss://collab.sweetforge.app";

/**
 * Build the WebSocket URL peers connect to for a given room name.
 * Room names are URL-encoded once, symmetrically on both sides, so every
 * peer in the same room resolves to the same relay path.
 */
export function buildRelayWebSocketUrl(roomName: string, relayOrigin = RELAY_ORIGIN): string {
  let origin = relayOrigin.trim().replace(/\/+$/, "");
  if (/^https:/i.test(origin)) origin = origin.replace(/^https:/i, "wss:");
  else if (/^http:/i.test(origin)) origin = origin.replace(/^http:/i, "ws:");
  if (!/^wss?:\/\//i.test(origin)) {
    throw new Error("NEXT_PUBLIC_RELAY_URL must be a ws://, wss://, http://, or https:// URL");
  }
  return `${origin}/room/${encodeURIComponent(roomName)}`;
}

/**
 * Build a shareable invite link for a collaboration room.
 *
 * Uses the PUBLIC_APP_URL root route so web links reach the mounted
 * TeamworkUrlHandler (?room=XXX is detected on mount). Whether a native
 * Android/iOS build opens the app directly depends on App Links/Universal
 * Links configuration outside this checkout; otherwise the link opens web.
 *
 * @param roomCode  The room code (e.g. "X4F-9K2")
 * @returns         A fully-qualified https URL like
 *                  "https://sweetforge.app/?room=X4F-9K2". The root route
 *                  mounts TeamworkUrlHandler; this project has no /join page.
 */
export function buildPublicInviteLink(roomCode: string): string {
  const cleanCode = encodeURIComponent(roomCode.trim().toUpperCase());
  const baseUrl = PUBLIC_APP_URL.replace(/\/+$/, "");
  return `${baseUrl}/?room=${cleanCode}`;
}

/**
 * Build a native deep link (custom scheme) for a collaboration room.
 *
 * This only works if the native app build registers the `sweetforge://`
 * scheme and forwards the parsed room code to `__handleNativeDeepLink`.
 * The native project/manifest is absent from this checkout, so registration
 * and end-to-end handling cannot be verified here.
 *
 * Useful for native builds that explicitly provide that integration.
 *
 * @param roomCode  The room code (e.g. "X4F-9K2")
 * @returns         A custom-scheme URL like "sweetforge://join?room=X4F-9K2"
 */
export function buildNativeDeepLink(roomCode: string): string {
  const cleanCode = encodeURIComponent(roomCode.trim().toUpperCase());
  return `sweetforge://join?room=${cleanCode}`;
}

/**
 * Detect if the app is currently running inside a native Capacitor
 * WebView (the Android APK). The configured local origin is not reachable
 * from other devices and must NOT be used for invite links — use
 * buildPublicInviteLink() instead.
 */
export function isNativeCapacitorRuntime(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; isNative?: boolean };
  };
  if (typeof w.Capacitor?.isNativePlatform === "function") {
    return !!w.Capacitor.isNativePlatform();
  }
  return !!w.Capacitor?.isNative;
}
