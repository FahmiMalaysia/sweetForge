/**
 * relay-provider.ts — unified WebSocket Yjs provider.
 *
 * One provider for two transports:
 *
 *   Internet mode → configured WebSocket relay (default:
 *       wss://collab.sweetforge.app/room/<roomId>)
 *   LAN mode      → intended host-device relay (LocalYjsServerPlugin):
 *       ws://<host-ip>:7777/<roomId>
 *
 * The relay is a dumb pipe (see protocol.ts). All Yjs sync logic lives here.
 *
 * Transport facts:
 *   - There is no WebRTC/STUN/TURN path in this provider. Peers communicate
 *     through either a configured internet WebSocket relay or a host-device
 *     LAN relay. Internet mode still requires a reachable server.
 *   - Outbox batching: doc + awareness updates are coalesced into one flush
 *     per `batchWindowMs` instead of one ws.send() per mutation.
 *   - Chunking: any payload > chunkSize is split/reassembled transparently,
 *     so large state syncs survive the Android LAN relay's 16KB limit.
 *   - PING/PONG response timing. The response may come from a room peer or
 *     relay behavior, so it is not guaranteed to be a server-only RTT.
 *   - Exponential-backoff reconnect with jitter, plus a visibilitychange
 *     handler so Android backgrounding never kills the room silently.
 *
 * API SURFACE (matches what collaboration.ts expects):
 *   - constructor(roomName, doc, opts)
 *   - .awareness
 *   - .on('status', ({connected}))  .on('peers', ...)  .on('synced', ...)
 *   - .connect() / .disconnect() / .destroy()
 *   - .waitForOpen(timeoutMs)
 *   - .responseRttMs  (last measured PING/PONG response path)
 */

import * as Y from "yjs";
import { ObservableV2 } from "lib0/observable";
import {
  Awareness,
  encodeAwarenessUpdate,
  applyAwarenessUpdate,
} from "y-protocols/awareness";
import {
  MSG,
  CHUNK_HEADER_BYTES,
  encodeFrame,
  decodeFrame,
  buildFrames,
  encodeTimestamp,
  decodeTimestamp,
  ChunkAssembler,
  DEFAULT_CHUNK_SIZE,
} from "./protocol";

export interface RelayProviderEvents {
  status: (arg0: { connected: boolean }) => void;
  synced: (arg0: { synced: boolean }) => void;
  /** Current peers visible through Yjs awareness (not WebRTC connections). */
  peers: (arg0: { peerIds: string[] }) => void;
}

export interface RelayProviderOptions {
  /** Full WebSocket URL, e.g. wss://collab.sweetforge.app/room/<id> */
  url: string;
  /** Shared awareness instance (created by CollaborationManager). */
  awareness?: Awareness;
  /** ms to wait for the first socket open before failing. Default 15000. */
  connectTimeoutMs?: number;
  /** Auto-reconnect on drop. Default true. */
  autoReconnect?: boolean;
  /** Initial reconnect delay (ms). Default 1000. Doubles up to maxReconnectDelayMs. */
  reconnectDelayMs?: number;
  /** Upper bound for reconnect delay (ms). Default 15000. */
  maxReconnectDelayMs?: number;
  /** Maximum chunk data bytes; clamped so every complete frame stays ≤16 KiB. */
  chunkSize?: number;
  /** Coalesce window for outbound frames (ms). Default 12. */
  batchWindowMs?: number;
  /** How often to ping the relay (ms). Default 5000. */
  pingIntervalMs?: number;
}

/** Marker origin for remote-applied updates — prevents echo loops. */
const REMOTE_ORIGIN = Symbol("relay-remote");

export class RelayProvider extends ObservableV2<RelayProviderEvents> {
  readonly roomName: string;
  readonly doc: Y.Doc;
  readonly awareness: Awareness;
  readonly url: string;

  private opts: RelayProviderOptions;
  private ws: WebSocket | null = null;
  private shouldConnect = true;
  private synced = false;
  private destroyed = false;
  private everOpened = false;

  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private reconnectDelay: number;

  /** Outbox batching. */
  private outbox: Uint8Array[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  /** Ping / pong. */
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private lastRttMs = 0;

  /** Chunk reassembly (single large message at a time is enough). */
  private assembler = new ChunkAssembler();

  private visibilityHandler: (() => void) | null = null;

  private openPromise: Promise<boolean>;
  private openResolve!: (ok: boolean) => void;

  /** Bound handlers so we can remove them on destroy. */
  private docUpdateHandler: (update: Uint8Array, origin: unknown) => void;
  private awarenessUpdateHandler: (
    change: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ) => void;

  constructor(roomName: string, doc: Y.Doc, opts: RelayProviderOptions) {
    super();
    this.roomName = roomName;
    this.doc = doc;
    this.opts = opts;
    this.url = opts.url;
    this.awareness = opts.awareness ?? new Awareness(doc);
    this.reconnectDelay = opts.reconnectDelayMs ?? 1000;

    this.openPromise = new Promise<boolean>((resolve) => {
      this.openResolve = resolve;
    });

    this.docUpdateHandler = (update, origin) => {
      if (origin === REMOTE_ORIGIN) return;
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      this.enqueueFrame(encodeFrame(MSG.YJS_UPDATE, update));
    };
    this.awarenessUpdateHandler = ({ added, updated, removed }, origin) => {
      // applyAwarenessUpdate() is called with this provider as origin. Do not
      // forward remote awareness back through the relay: doing so can echo
      // every cursor/presence update around the room indefinitely.
      if (origin === this) return;
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const changedClients = [...added, ...updated, ...removed];
      if (changedClients.length === 0) return;
      const update = encodeAwarenessUpdate(this.awareness, changedClients);
      this.enqueueFrame(encodeFrame(MSG.AWARENESS, update));
      this.emitPeersFromAwareness();
    };

    // Attach Yjs/awareness listeners for the provider's lifetime. The handlers
    // no-op while the socket is not open, so this is safe before connect().
    this.doc.on("update", this.docUpdateHandler);
    this.awareness.on("change", this.awarenessUpdateHandler);

    if (typeof document !== "undefined") {
      this.visibilityHandler = () => {
        if (document.visibilityState === "visible") this.handleResume();
      };
      document.addEventListener("visibilitychange", this.visibilityHandler);
    }

    if (this.shouldConnect) void this.connect();
  }

  /** Last measured PING/PONG response-path round-trip (ms); 0 = unknown. */
  get responseRttMs(): number {
    return this.lastRttMs;
  }

  /** True if the socket is currently open. */
  get socketOpen(): boolean {
    return !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  /** True once at least one remote Yjs update/state sync was applied. */
  get isSynced(): boolean {
    return this.synced;
  }

  /** Resolves true once the first remote Yjs update/state sync is applied. */
  waitForSync(timeoutMs: number): Promise<boolean> {
    if (this.synced) return Promise.resolve(true);
    if (this.destroyed) return Promise.resolve(false);

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (synced: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.off("synced", onSynced);
        this.off("status", onStatus);
        resolve(synced);
      };
      const onSynced = ({ synced }: { synced: boolean }) => {
        if (synced) finish(true);
      };
      const onStatus = ({ connected }: { connected: boolean }) => {
        if (!connected && (!this.shouldConnect || this.destroyed)) finish(false);
      };
      const timer = setTimeout(() => finish(false), timeoutMs);
      this.on("synced", onSynced);
      this.on("status", onStatus);
      // Close the gap between the initial check and event subscription.
      if (this.synced) finish(true);
      else if (this.destroyed || !this.shouldConnect) finish(false);
    });
  }

  /** Resolves true once the socket actually opens (false on failure/timeout). */
  waitForOpen(timeoutMs: number): Promise<boolean> {
    const fail = new Promise<boolean>((resolve) => {
      const t = setTimeout(() => resolve(false), timeoutMs);
      this.openPromise.then((ok) => {
        clearTimeout(t);
        resolve(ok);
      });
    });
    return fail;
  }

  /* ------------------------------------------------------------------ *
   * Lifecycle
   * ------------------------------------------------------------------ */

  async connect(): Promise<void> {
    if (this.destroyed || !this.shouldConnect) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[relay] WebSocket construction failed for", this.url, message);
      if (!this.everOpened) this.openResolve(false);
      this.emit("status", [{ connected: false }]);
      if (this.shouldConnect && (this.opts.autoReconnect ?? true)) this.scheduleReconnect();
      return;
    }
    ws.binaryType = "arraybuffer";
    this.ws = ws;

    this.connectTimer = setTimeout(() => {
      if (this.ws === ws && !this.everOpened && ws.readyState !== WebSocket.OPEN) {
        console.warn(`[relay] connect timeout for ${this.url}`);
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      }
    }, this.opts.connectTimeoutMs ?? 15000);

    ws.onopen = () => {
      if (this.destroyed || !this.shouldConnect || this.ws !== ws) {
        try { ws.close(1000, "stale connection"); } catch { /* ignore */ }
        return;
      }
      if (this.connectTimer) {
        clearTimeout(this.connectTimer);
        this.connectTimer = null;
      }
      this.everOpened = true;
      this.reconnectAttempt = 0;
      this.reconnectDelay = this.opts.reconnectDelayMs ?? 1000;
      try {
        this.openResolve(true);
      } catch {
        /* already resolved */
      }

      // Ask existing peers for the current state + announce ourselves.
      this.sendRaw(MSG.STATE_REQUEST, new Uint8Array(0));
      const localState = this.awareness.getLocalState();
      if (localState) {
        const update = encodeAwarenessUpdate(this.awareness, [this.doc.clientID]);
        this.sendRaw(MSG.AWARENESS, update);
      }

      this.startPing();
      this.emit("status", [{ connected: true }]);
    };

    ws.onmessage = (event) => {
      if (this.ws !== ws || this.destroyed) return;
      this.handleMessage(event.data);
    };

    ws.onerror = (ev) => {
      if (this.ws !== ws || this.destroyed) return;
      console.warn("[relay] WebSocket error for", this.url, ev);
      if (this.url.includes("localhost")) {
        console.error(
          "[relay] HINT: URL uses 'localhost' — prefer 127.0.0.1 or a real LAN IP. Android WebView blocks cleartext to the 'localhost' hostname.",
        );
      }
      if (this.url.startsWith("wss://")) {
        console.error(
          "[relay] HINT: wss:// requires a reachable TLS-enabled WebSocket relay and the URL must be correct.",
        );
      }
      try {
        this.openResolve(false);
      } catch {
        /* already resolved */
      }
    };

    ws.onclose = (ev) => {
      // A socket closed after a resume-triggered replacement must not mark the
      // new socket disconnected or cancel its ping/reconnect state.
      if (this.ws !== ws || this.destroyed) return;
      if (this.connectTimer) {
        clearTimeout(this.connectTimer);
        this.connectTimer = null;
      }
      if (ev.code === 1006) {
        console.error(
          "[relay] HINT: close 1006 = connection failed. Likely: relay not running at that URL, firewall blocking, or Android blocking cleartext ws://.",
        );
      }
      this.stopPing();
      this.flushOutbox(); // drop pending (socket gone)
      if (!this.everOpened) {
        try {
          this.openResolve(false);
        } catch {
          /* already resolved */
        }
      }
      if (this.ws === ws) this.ws = null;
      this.emit("status", [{ connected: false }]);
      if (this.shouldConnect && (this.opts.autoReconnect ?? true)) {
        this.scheduleReconnect();
      }
    };
  }

  disconnect(): void {
    this.shouldConnect = false;
    if (!this.everOpened) this.openResolve(false);
    this.cancelReconnect();
    this.stopPing();
    this.assembler.reset();
    this.teardownWs();
    this.emit("status", [{ connected: false }]);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.visibilityHandler && typeof document !== "undefined") {
      try {
        document.removeEventListener("visibilitychange", this.visibilityHandler);
      } catch {
        /* ignore */
      }
      this.visibilityHandler = null;
    }
    this.disconnect();
    this.doc.off("update", this.docUpdateHandler);
    this.awareness.off("change", this.awarenessUpdateHandler);
    super.destroy();
  }

  /* ------------------------------------------------------------------ *
   * Outbox batching
   * ------------------------------------------------------------------ */

  /**
   * Enqueue a frame for sending.
   *
   * LATENCY OPTIMISATION (leading-edge flush): the FIRST frame of a burst is
   * sent immediately (zero added latency — the common "one edit" case), then
   * any frames that arrive within `batchWindowMs` are coalesced into one
   * trailing flush. This keeps single edits snappy while still batching
   * rapid bursts (typing, drags, cursor updates).
   */
  private enqueueFrame(frame: Uint8Array): void {
    this.outbox.push(frame);
    if (this.flushTimer) return; // a trailing flush is already scheduled
    this.flushOutbox(); // leading edge — send now
    this.flushTimer = setTimeout(() => this.flushOutbox(), this.opts.batchWindowMs ?? 12);
  }

  private flushOutbox(): void {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.outbox.length === 0) return;
    const batch = this.outbox;
    this.outbox = [];
    for (const frame of batch) {
      this.sendRawFrame(frame);
    }
  }

  /** Send one frame, chunking if it exceeds the configured chunk size. */
  private sendRawFrame(frame: Uint8Array): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const requestedChunkSize = this.opts.chunkSize ?? DEFAULT_CHUNK_SIZE;
    const chunkSize = Number.isInteger(requestedChunkSize) && requestedChunkSize > 0
      ? Math.min(requestedChunkSize, DEFAULT_CHUNK_SIZE)
      : DEFAULT_CHUNK_SIZE;
    const frames = frame.length > chunkSize
      ? buildFrames(MSG.CHUNK, frame, chunkSize, this.doc.clientID)
      : [frame];
    for (const f of frames) {
      try {
        this.ws.send(f);
      } catch (err) {
        console.warn("[relay] send failed", err);
      }
    }
  }

  /** Send a typed payload immediately (skips batching) — used for control frames. */
  private sendRaw(type: number, payload: Uint8Array): void {
    this.sendRawFrame(encodeFrame(type, payload));
  }

  /* ------------------------------------------------------------------ *
   * Messaging
   * ------------------------------------------------------------------ */

  private handleMessage(data: unknown): void {
    if (!data) return;
    let buf: ArrayBuffer | Uint8Array;
    if (data instanceof ArrayBuffer) buf = data;
    else if (data instanceof Uint8Array) buf = data;
    else if (typeof Blob !== "undefined" && data instanceof Blob) {
      // Defensive: we always set binaryType = 'arraybuffer'.
      void data.arrayBuffer().then((ab) => this.handleMessage(ab));
      return;
    } else {
      console.warn("[relay] unknown message type", typeof data);
      return;
    }

    const decoded = decodeFrame(buf);
    if (!decoded) return;
    const { type, payload } = decoded;

    if (type === MSG.CHUNK) {
      const assembled = this.handleChunk(payload);
      if (assembled) this.handleFrame(assembled);
      return;
    }

    this.handleFrame({ type, payload });
  }

  private handleChunk(payload: Uint8Array): { type: number; payload: Uint8Array } | null {
    // The outer MSG.CHUNK byte has already been removed by decodeFrame().
    if (payload.length < CHUNK_HEADER_BYTES - 1) return null;
    const senderClientId =
      ((payload[0] << 24) | (payload[1] << 16) | (payload[2] << 8) | payload[3]) >>> 0;
    const msgId =
      ((payload[4] << 24) | (payload[5] << 16) | (payload[6] << 8) | payload[7]) >>> 0;
    const chunkIndex = (payload[8] << 8) | payload[9];
    const totalChunks = (payload[10] << 8) | payload[11];
    const assembled = this.assembler.push(
      senderClientId,
      msgId,
      chunkIndex,
      totalChunks,
      payload.subarray(CHUNK_HEADER_BYTES - 1),
    );
    return assembled ? decodeFrame(assembled) : null;
  }

  private handleFrame(frame: { type: number; payload: Uint8Array }): void {
    const { type, payload } = frame;
    switch (type) {
      case MSG.YJS_UPDATE: {
        try {
          Y.applyUpdate(this.doc, payload, REMOTE_ORIGIN);
          this.markSynced();
        } catch (err) {
          console.warn("[relay] failed to apply y-update", err);
        }
        break;
      }
      case MSG.AWARENESS: {
        try {
          applyAwarenessUpdate(this.awareness, payload, this);
          this.emitPeersFromAwareness();
        } catch (err) {
          console.warn("[relay] failed to apply awareness", err);
        }
        break;
      }
      case MSG.STATE_REQUEST: {
        try {
          const snapshot = Y.encodeStateAsUpdate(this.doc);
          this.sendRaw(MSG.STATE_SYNC, snapshot);
        } catch (err) {
          console.warn("[relay] failed to send state-sync", err);
        }
        break;
      }
      case MSG.STATE_SYNC: {
        try {
          Y.applyUpdate(this.doc, payload, REMOTE_ORIGIN);
          this.markSynced();
        } catch (err) {
          console.warn("[relay] failed to apply state-sync", err);
        }
        break;
      }
      case MSG.PING: {
        // Echo back so the sender measures RTT to the relay/peer.
        try {
          this.sendRaw(MSG.PONG, payload);
        } catch (err) {
          console.warn("[relay] failed to pong", err);
        }
        break;
      }
      case MSG.PONG: {
        const ts = decodeTimestamp(payload);
        if (ts !== null) {
          const rtt = Date.now() - ts;
          if (rtt > 0 && rtt < 60000) this.lastRttMs = rtt;
        }
        break;
      }
      default: {
        console.warn("[relay] unknown message type:", type);
      }
    }
  }

  /* ------------------------------------------------------------------ *
   * Ping / pong (server RTT + keep-alive)
   * ------------------------------------------------------------------ */

  private startPing(): void {
    if (this.pingTimer) return;
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        try {
          this.sendRaw(MSG.PING, encodeTimestamp(Date.now()));
        } catch {
          /* onclose will fire */
        }
      }
    }, this.opts.pingIntervalMs ?? 5000);
  }

  private stopPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  /* ------------------------------------------------------------------ *
   * Reconnect + resume
   * ------------------------------------------------------------------ */

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    const jitter = Math.floor(Math.random() * 200);
    const delay = this.reconnectDelay + jitter;
    this.reconnectDelay = Math.min(
      (this.reconnectDelay * 2),
      this.opts.maxReconnectDelayMs ?? 15000,
    );
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.destroyed || !this.shouldConnect) return;
      void this.connect();
    }, delay);
  }

  private cancelReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private handleResume(): void {
    if (this.destroyed || !this.shouldConnect) return;
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING) {
      this.ws = null;
      this.cancelReconnect();
      void this.connect();
    } else if (this.ws.readyState === WebSocket.OPEN) {
      try {
        this.sendRaw(MSG.STATE_REQUEST, new Uint8Array(0));
      } catch {
        /* ignore */
      }
    }
  }

  private teardownWs(): void {
    this.cancelReconnect();
    this.stopPing();
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.outbox = [];
    if (this.ws) {
      try {
        const ws = this.ws;
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close(1000, "provider teardown");
        }
      } catch (err) {
        console.warn("[relay] ws.close() failed", err);
      }
      this.ws = null;
    }
  }

  /* ------------------------------------------------------------------ *
   * Events
   * ------------------------------------------------------------------ */

  private markSynced(): void {
    if (this.synced) return;
    this.synced = true;
    this.emit("synced", [{ synced: true }]);
  }

  private emitPeersFromAwareness(): void {
    const ids: string[] = [];
    for (const clientId of this.awareness.getStates().keys()) {
      if (clientId === this.doc.clientID) continue;
      ids.push(String(clientId));
    }
    this.emit("peers", [{ peerIds: ids }]);
  }
}


