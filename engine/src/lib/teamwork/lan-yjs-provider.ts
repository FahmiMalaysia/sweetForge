/**
 * LanYjsProvider — Yjs provider for LAN-only collaboration.
 *
 * Connects directly to a WebSocket relay running ON the host device itself.
 * The host's native LocalYjsServerPlugin runs the relay, and all clients
 * (including the host) connect via `ws://<host-ip>:7777`.
 *
 * ARCHITECTURE:
 *
 *   Phone A (host)
 *   ├─ opens Wi-Fi hotspot (no internet needed)
 *   ├─ LocalYjsServerPlugin.start() → relay on port 7777
 *   ├─ LanYjsProvider connects to ws://localhost:7777/<roomId>
 *   │
 *   └─ Wi-Fi LAN (192.168.43.x)
 *       │
 *   Phone B (client)
 *   └─ LanYjsProvider connects to ws://192.168.43.1:7777/<roomId>
 *
 * PROTOCOL:
 *
 *   The relay server (Java) is a DUMB PIPE — it just broadcasts every
 *   received binary message to all OTHER clients in the same room (URL
 *   path = room ID). All Yjs sync logic happens client-side.
 *
 *   Messages are prefixed with a single byte indicating type:
 *     1 = y-update      (incremental Yjs doc update — broadcast on doc change)
 *     2 = awareness     (awareness update — broadcast on presence/cursor change)
 *     3 = state-request (ask other peers for full state — sent on connect)
 *     4 = state-sync    (full doc snapshot — sent in response to state-request)
 *
 * INTERFACE:
 *   - constructor(roomName, doc, opts)
 *   - .awareness            (Awareness instance)
 *   - .on('status', ...)    ({ connected: boolean })
 *   - .on('peers', ...)     ({ added, removed, webrtcPeers, bcPeers })
 *   - .connect() / .disconnect() / .destroy()
 */

import * as Y from "yjs";
import { ObservableV2 } from "lib0/observable";
import {
  Awareness,
  encodeAwarenessUpdate,
  applyAwarenessUpdate,
} from "y-protocols/awareness";

/** Event shape — matches the provider interface used by collaboration.ts. */
export interface LanYjsProviderEvents {
  status: (arg0: { connected: boolean }) => void;
  synced: (arg0: { synced: boolean }) => void;
  peers: (arg0: {
    added: string[];
    removed: string[];
    webrtcPeers: string[];
    bcPeers: string[];
  }) => void;
}

/** Constructor options for LanYjsProvider. */
export interface LanYjsProviderOptions {
  /**
   * Full WebSocket URL to connect to, e.g.:
   *   - Host mode: "ws://localhost:7777/<roomId>"
   *   - Client mode: "ws://192.168.43.1:7777/<roomId>"
   *
   * Use buildLanWebSocketUrl() to construct this.
   */
  url: string;
  /** Awareness instance to sync (created externally, shared with Yjs doc). */
  awareness?: Awareness;
  /**
   * Optional: milliseconds to wait for first connection before failing.
   * Default 15000 (15s).
   */
  connectTimeoutMs?: number;
  /**
   * Optional: automatically re-connect if the WebSocket drops.
   * Default true.
   */
  autoReconnect?: boolean;
  /**
   * Optional: delay between reconnect attempts (ms). Default 2000.
   */
  reconnectDelayMs?: number;
}

/**
 * Marker origin for remote-applied updates — prevents echo loops
 * (we never re-broadcast an update that came from a remote peer).
 */
const REMOTE_ORIGIN = Symbol("lan-remote");

/** Message type bytes — kept in sync with the relay protocol. */
const MSG_Y_UPDATE = 1;
const MSG_AWARENESS = 2;
const MSG_STATE_REQUEST = 3;
const MSG_STATE_SYNC = 4;

/** Wrap a payload with a type byte. Returns a fresh Uint8Array. */
function encodeMessage(type: number, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(1 + payload.length);
  out[0] = type;
  out.set(payload, 1);
  return out;
}

/** Unwrap a typed message. Returns null if the type byte is unknown. */
function decodeMessage(data: ArrayBuffer | Uint8Array): {
  type: number;
  payload: Uint8Array;
} | null {
  const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (u8.length < 1) return null;
  const type = u8[0];
  const payload = u8.slice(1);
  return { type, payload };
}

/**
 * Generate a stable random peer ID for this provider instance.
 * Used to identify ourselves in peer-tracking (since Yjs awareness uses
 * the doc's clientID which is also unique per instance, but having a
 * separate peerId lets us de-duplicate self-messages).
 */
function generatePeerId(): string {
  return (
    Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10)
  );
}

export class LanYjsProvider extends ObservableV2<LanYjsProviderEvents> {
  readonly roomName: string;
  readonly doc: Y.Doc;
  readonly awareness: Awareness;
  /** The WebSocket URL we connect to. */
  readonly url: string;
  /** Stored options. */
  private opts: LanYjsProviderOptions;

  /** The underlying WebSocket. Null when disconnected. */
  private ws: WebSocket | null = null;
  /** Whether we should auto-connect on construction. */
  private shouldConnect: boolean = true;
  /** Known peer IDs — we track these from messages we receive. */
  private knownPeers: Set<string> = new Set();
  /** Our own peer ID (so we can ignore our own messages if echoed back). */
  private readonly localPeerId: string;
  /** Whether at least one peer has completed the initial sync handshake. */
  private synced: boolean = false;
  /** Whether destroy() was called — guards against re-use. */
  private destroyed: boolean = false;
  /** Reconnect timer handle. */
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  /** Connection timeout handle. */
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  /** Whether the WebSocket has ever successfully opened. */
  private everConnected: boolean = false;
  /**
   * FIX (HOST FALSE-CONNECTED BUG): Resolves to true once the WebSocket
   * fires its first `onopen` event. Used by `waitForOpen()` so callers
   * (especially the LAN host) can await actual socket establishment
   * before declaring the room "connected".
   *
   * Before this fix, the host would `setState("connected")` immediately
   * after `new LanYjsProvider(...)` returned — but the WebSocket was
   * still in CONNECTING state. If the relay server failed to start
   * (port already in use, etc.), the host UI showed "connected" but
   * no client could reach it.
   */
  private openPromise: Promise<boolean>;
  private openResolve!: (ok: boolean) => void;

  /** Bound handlers (so we can remove them on destroy). */
  private docUpdateHandler: (update: Uint8Array, origin: unknown) => void;
  private awarenessUpdateHandler: (
    change: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ) => void;

  constructor(roomName: string, doc: Y.Doc, opts: LanYjsProviderOptions) {
    super();
    this.roomName = roomName;
    this.doc = doc;
    this.opts = opts;
    this.url = opts.url;
    this.awareness = opts.awareness ?? new Awareness(doc);
    this.localPeerId = generatePeerId();

    // FIX (HOST FALSE-CONNECTED BUG): Set up the open-promise so callers
    // can await actual socket establishment via waitForOpen().
    this.openPromise = new Promise<boolean>((resolve) => {
      this.openResolve = resolve;
    });

    // Bind handlers.
    this.docUpdateHandler = (update, origin) => {
      if (origin === REMOTE_ORIGIN) return;
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      this.sendRaw(MSG_Y_UPDATE, update);
    };
    this.awarenessUpdateHandler = ({ added, updated, removed }, _origin) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const changedClients = [...added, ...updated, ...removed];
      if (changedClients.length === 0) return;
      const update = encodeAwarenessUpdate(this.awareness, changedClients);
      this.sendRaw(MSG_AWARENESS, update);
    };

    if (this.shouldConnect) {
      void this.connect();
    }

    // FIX (RESUME RECONNECT): When the WebView resumes from background
    // (Android pauses JS execution when the app goes to background), the
    // WebSocket may have been killed by the OS. Listen for visibilitychange
    // and force a reconnect if needed.
    if (typeof document !== "undefined") {
      this.visibilityHandler = () => {
        if (document.visibilityState === "visible") {
          this.handleWebViewResume();
        }
      };
      document.addEventListener("visibilitychange", this.visibilityHandler);
    }
  }

  /**
   * FIX (RESUME RECONNECT): Called when the WebView becomes visible again
   * after being backgrounded. Android pauses JS execution when the app is
   * in the background, which causes the WebSocket to silently die.
   *
   * On resume:
   *   - If the WebSocket is closed/closing and we should be connected,
   *     immediately schedule a reconnect (don't wait for the next timer).
   *   - If the WebSocket is still OPEN, send a ping (state-request) to
   *     verify the relay is still alive. If the relay is dead, the socket
   *     will close shortly and our normal reconnect logic kicks in.
   */
  private handleWebViewResume(): void {
    if (this.destroyed || !this.shouldConnect) return;
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING) {
      console.info("[lan-provider] WebView resumed — forcing immediate reconnect");
      this.ws = null;
      this.cancelReconnect();
      void this.connect();
    } else if (this.ws.readyState === WebSocket.OPEN) {
      // Socket looks alive — send a state-request to verify the relay
      // is still responsive. If it's dead, the next onclose will fire.
      try {
        this.sendRaw(MSG_STATE_REQUEST, new Uint8Array(0));
      } catch {
        /* ignore — if send fails, onclose will fire */
      }
    }
  }

  /** Reference to the visibilitychange handler so we can remove it on destroy. */
  private visibilityHandler: (() => void) | null = null;

  /**
   * FIX (HOST FALSE-CONNECTED BUG): Wait for the WebSocket to actually
   * open (or fail/timeout). Returns true if the socket opened successfully,
   * false if it failed or timed out.
   *
   * The LAN host SHOULD call this after constructing the provider, before
   * declaring the room "connected". Without this, the host's UI shows
   * "connected" instantly even though the WebSocket is still in the
   * CONNECTING state — and if the relay failed to start (port in use,
   * permission denied, etc.), the host looks connected but no client can
   * actually reach it.
   */
  async waitForOpen(timeoutMs?: number): Promise<boolean> {
    const timeout = timeoutMs ?? this.opts.connectTimeoutMs ?? 15000;
    const result = await Promise.race([
      this.openPromise,
      new Promise<boolean>((resolve) => {
        setTimeout(() => resolve(false), timeout);
      }),
    ]);
    return result;
  }

  /* ------------------------------------------------------------------ *
   * Connection lifecycle
   * ------------------------------------------------------------------ */

  /** Connect to the WebSocket relay. */
  async connect(): Promise<void> {
    if (this.destroyed) {
      console.warn("[lan-provider] connect() called on destroyed provider");
      return;
    }
    if (this.ws) return; // Already connected / connecting.
    this.shouldConnect = true;

    // FIX (HOST FALSE-CONNECTED BUG): Reset the open-promise for each new
    // connect attempt so waitForOpen() returns the result of THIS attempt,
    // not a stale resolved value from a previous one.
    if (this.everConnected) {
      this.openPromise = new Promise<boolean>((resolve) => {
        this.openResolve = resolve;
      });
    }

    // Emit "connecting" status so UI can show progress.
    this.emit("status", [{ connected: false }]);

    // Open the WebSocket.
    // FIX (LAN GAGAL CONNECT): Tambah verbose logging supaya user nampak
    // apa sebenarnya gagal — DNS? port? cleartext? firewall?
    let ws: WebSocket;
    try {
      console.info("[lan-provider] Connecting to WebSocket:", this.url);
      ws = new WebSocket(this.url, "binary");
      ws.binaryType = "arraybuffer";
    } catch (err) {
      console.error("[lan-provider] WebSocket construction failed for", this.url, err);
      this.scheduleReconnect();
      return;
    }

    // Connection timeout — if the socket doesn't OPEN within the timeout,
    // abort and schedule a reconnect (if enabled).
    const timeoutMs = this.opts.connectTimeoutMs ?? 15000;
    this.connectTimer = setTimeout(() => {
      if (ws.readyState !== WebSocket.OPEN) {
        console.warn(
          `[lan-provider] connect timeout after ${timeoutMs}ms — readyState=${ws.readyState}`,
        );
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      }
    }, timeoutMs);

    ws.onopen = () => {
      if (this.connectTimer) {
        clearTimeout(this.connectTimer);
        this.connectTimer = null;
      }
      this.everConnected = true;
      console.info("[lan-provider] WebSocket connected to", this.url);

      // FIX (HOST FALSE-CONNECTED BUG): Resolve the open-promise so any
      // caller awaiting waitForOpen() can proceed.
      try { this.openResolve(true); } catch { /* already resolved */ }

      // Hook Yjs + awareness to broadcast on local changes.
      this.doc.on("update", this.docUpdateHandler);
      this.awareness.on("change", this.awarenessUpdateHandler);

      // Ask for the current state — any peer that has state will reply.
      this.sendRaw(MSG_STATE_REQUEST, new Uint8Array(0));

      // Send our current awareness state so others see us immediately.
      try {
        const localState = this.awareness.getLocalState();
        if (localState) {
          const update = encodeAwarenessUpdate(this.awareness, [
            this.doc.clientID,
          ]);
          this.sendRaw(MSG_AWARENESS, update);
        }
      } catch {
        /* ignore */
      }

      // Don't emit `connected: true` until we receive at least one message
      // from another peer. The status will be flipped to connected when we
      // get our first remote message.
    };

    ws.onmessage = (event) => {
      this.handleMessage(event.data);
    };

    ws.onerror = (ev) => {
      console.warn("[lan-provider] WebSocket error for", this.url, ev);
      // FIX (LAN GAGAL CONNECT): Log actionable hint berdasarkan URL pattern.
      // Bantu user tahu apa sebenarnya masalahnya.
      if (this.url.includes("localhost")) {
        console.error("[lan-provider] HINT: URL guna 'localhost' — Cuba guna 127.0.0.1 atau IP LAN sebenar. Android WebView block cleartext ke hostname localhost.");
      }
      if (this.url.startsWith("wss://")) {
        console.error("[lan-provider] HINT: URL uses wss:// (TLS) — for offline LAN use ws:// (cleartext) and ensure allowMixedContent=true in capacitor.config.");
      }
      // FIX (HOST FALSE-CONNECTED BUG): If the socket errors before ever
      // opening, resolve the open-promise as false so callers don't hang.
      try { this.openResolve(false); } catch { /* already resolved */ }
      // The close handler will fire next; do reconnect there.
    };

    ws.onclose = (ev) => {
      if (this.connectTimer) {
        clearTimeout(this.connectTimer);
        this.connectTimer = null;
      }
      console.info(
        `[lan-provider] WebSocket closed code=${ev.code} reason="${ev.reason}" url=${this.url}`,
      );
      // FIX (LAN GAGAL CONNECT): Log hint berdasarkan close code.
      // Close code 1006 = abnormal closure (network error, firewall, DNS gagal)
      // Close code 1001 = going away (server shutdown)
      // Close code 1008 = policy violation (room id missing, dll)
      if (ev.code === 1006) {
        console.error("[lan-provider] HINT: code 1006 = connection failed. Likely causes: 1) Server not running on that port, 2) Firewall blocking, 3) DNS failed (try 127.0.0.1 instead of localhost), 4) Android blocking cleartext.");
      }
      this.ws = null;
      this.doc.off("update", this.docUpdateHandler);
      this.awareness.off("change", this.awarenessUpdateHandler);

      // FIX (HOST FALSE-CONNECTED BUG): If the socket closed before ever
      // opening, resolve the open-promise as false.
      try { this.openResolve(false); } catch { /* already resolved */ }

      // Lost all peers — emit disconnected status.
      if (this.knownPeers.size > 0) {
        this.knownPeers.clear();
        this.emitPeers([], []);
      }
      this.emit("status", [{ connected: false }]);

      // Auto-reconnect if requested and not destroyed.
      if (this.shouldConnect && (this.opts.autoReconnect ?? true)) {
        this.scheduleReconnect();
      }
    };

    this.ws = ws;
  }

  /** Disconnect from the relay but keep the doc intact. */
  disconnect(): void {
    this.shouldConnect = false;
    this.cancelReconnect();
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    this.teardownWs();
    this.emit("status", [{ connected: false }]);
  }

  /** Fully tear down — disconnect, remove all listeners, release resources. */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    // FIX (RESUME RECONNECT): Remove the visibilitychange listener so we
    // don't leak it after the provider is destroyed.
    if (this.visibilityHandler && typeof document !== "undefined") {
      try {
        document.removeEventListener("visibilitychange", this.visibilityHandler);
      } catch {
        /* ignore */
      }
      this.visibilityHandler = null;
    }
    this.teardownWs();
    super.destroy();
  }

  /** Internal: tear down the WebSocket and unhook listeners. */
  private teardownWs(): void {
    if (this.ws) {
      try {
        // Disable autoReconnect path for this intentional close.
        const ws = this.ws;
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close(1000, "provider teardown");
        }
      } catch (err) {
        console.warn("[lan-provider] ws.close() failed", err);
      }
      this.ws = null;
    }
    this.doc.off("update", this.docUpdateHandler);
    this.awareness.off("change", this.awarenessUpdateHandler);
    this.knownPeers.clear();
    this.synced = false;
  }

  /** Schedule a reconnect attempt after the configured delay. */
  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    const delay = this.opts.reconnectDelayMs ?? 2000;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.destroyed || !this.shouldConnect) return;
      void this.connect();
    }, delay);
  }

  /** Cancel any pending reconnect. */
  private cancelReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  /* ------------------------------------------------------------------ *
   * Messaging
   * ------------------------------------------------------------------ */

  /** Send a typed message over the WebSocket. */
  private sendRaw(type: number, payload: Uint8Array): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const msg = encodeMessage(type, payload);
    try {
      this.ws.send(msg);
    } catch (err) {
      console.warn("[lan-provider] send failed", err);
    }
  }

  /** Handle a message received from the relay (broadcast from another peer). */
  private handleMessage(data: unknown): void {
    if (!data) return;
    // We expect ArrayBuffer (binaryType = 'arraybuffer').
    let buf: ArrayBuffer | Uint8Array;
    if (data instanceof ArrayBuffer) {
      buf = data;
    } else if (data instanceof Uint8Array) {
      buf = data;
    } else if (typeof Blob !== "undefined" && data instanceof Blob) {
      // Some browsers deliver Blob if binaryType wasn't set — but we always
      // set it, so this branch is defensive only.
      console.warn("[lan-provider] received Blob (unexpected)");
      return;
    } else {
      console.warn("[lan-provider] unknown message type", typeof data);
      return;
    }

    const decoded = decodeMessage(buf);
    if (!decoded) return;
    const { type, payload } = decoded;

    switch (type) {
      case MSG_Y_UPDATE: {
        try {
          Y.applyUpdate(this.doc, payload, REMOTE_ORIGIN);
          this.markSynced();
        } catch (err) {
          console.warn("[lan-provider] failed to apply y-update", err);
        }
        break;
      }
      case MSG_AWARENESS: {
        try {
          applyAwarenessUpdate(this.awareness, payload, this);
        } catch (err) {
          console.warn("[lan-provider] failed to apply awareness", err);
        }
        break;
      }
      case MSG_STATE_REQUEST: {
        // Another peer is asking for the current state. Reply with a full
        // snapshot (targeted at the requester via the relay's broadcast).
        try {
          const snapshot = Y.encodeStateAsUpdate(this.doc);
          this.sendRaw(MSG_STATE_SYNC, snapshot);
        } catch (err) {
          console.warn("[lan-provider] failed to send state-sync", err);
        }
        break;
      }
      case MSG_STATE_SYNC: {
        try {
          Y.applyUpdate(this.doc, payload, REMOTE_ORIGIN);
          this.markSynced();
        } catch (err) {
          console.warn("[lan-provider] failed to apply state-sync", err);
        }
        break;
      }
      default: {
        console.warn("[lan-provider] unknown message type:", type);
      }
    }

    // Any message from a remote peer means we have at least one peer.
    // Emit connected + peers (if not already).
    if (this.knownPeers.size === 0) {
      // We don't know the remote peer's identity (the relay is dumb), so
      // use a synthetic placeholder. The peer list is mainly used by the
      // UI to show "N peers connected"; the actual identity comes from
      // awareness.
      this.knownPeers.add("remote-peer");
      this.emitPeers(["remote-peer"], []);
      this.emit("status", [{ connected: true }]);
    }
  }

  /** Mark this provider as having completed at least one full state sync. */
  private markSynced(): void {
    if (this.synced) return;
    this.synced = true;
    this.emit("synced", [{ synced: true }]);
  }

  /** Emit a `peers` event with the current known peer set. */
  private emitPeers(added: string[], removed: string[]): void {
    const peerIds = Array.from(this.knownPeers);
    this.emit("peers", [
      {
        added,
        removed,
        webrtcPeers: peerIds,
        bcPeers: [],
      },
    ]);
  }

  /* ------------------------------------------------------------------ *
   * Accessors (mirror provider interface)
   * ------------------------------------------------------------------ */

  /** Read-only access to the underlying WebSocket (for advanced users). */
  getSocket(): WebSocket | null {
    return this.ws;
  }

  /** The local peer ID (synthetic, just for this provider instance). */
  getLocalPeerId(): string {
    return this.localPeerId;
  }

  /** True if the WebSocket is currently open AND we've heard from a peer. */
  get connected(): boolean {
    return this.knownPeers.size > 0;
  }

  /** True if the WebSocket is currently open (regardless of peers). */
  get socketOpen(): boolean {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }
}
