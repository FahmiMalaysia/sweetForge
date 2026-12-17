/**
 * p2p-provider.ts — SERVERLESS Yjs provider (host-as-hub P2P).
 *
 * Solves: "host run server di background, client join — no backend at all".
 * The HOST tab IS the relay. Two transports live under one provider:
 *
 *   1. BroadcastChannel (same browser, many tabs) — zero config. Client tabs
 *      discover the host tab by room code and sync instantly. This is also
 *      the AUTO-SIGNALING channel for WebRTC when both peers share a browser.
 *
 *   2. WebRTC DataChannels (cross-device) — star topology through the host:
 *      every client opens ONE DataChannel to the host; the host applies and
 *      relays frames between all clients and its BroadcastChannel. Data is
 *      peer-to-peer; it never touches any server we own.
 *
 *      Signaling without a backend:
 *        - same browser  → automatic (offer/answer/ICE over BroadcastChannel)
 *        - other devices → manual code exchange (SWP1 codes, see below)
 *      ICE uses free public STUN servers (no account, no key). Data never
 *      flows through STUN — it only helps peers find each other's addresses.
 *
 * Wire frames are the SAME binary protocol as relay-provider.ts (protocol.ts:
 * YJS_UPDATE / AWARENESS / STATE_REQUEST / STATE_SYNC / PING / PONG / CHUNK),
 * so the sync layer above (CollaborationManager) is transport-agnostic.
 *
 * Envelope over BroadcastChannel:
 *   { k: "d", from, to: "*" | chanId, f: frame }   — data frame
 *   { k: "s", from, to: "*" | chanId, s: SigMsg }  — signaling message
 * Over DataChannels frames are sent raw (the channel IS the peer).
 *
 * Manual code exchange (cross-device, 100% backendless):
 *   client: createLocalRequestCode()      → "SWP1Z..." (offer + gathered ICE)
 *   host:   acceptRemoteRequestCode(code) → "SWP1Z..." (answer + gathered ICE)
 *   client: applyRemoteApprovalCode(code) → DataChannel opens, sync begins.
 *
 * API SURFACE mirrors RelayProvider exactly (what collaboration.ts expects):
 *   - constructor(roomName, doc, opts)
 *   - .awareness
 *   - .on('status'|'synced'|'peers', ...)
 *   - .connect() / .disconnect() / .destroy()
 *   - .waitForOpen(timeoutMs) / .waitForSync(timeoutMs)
 *   - .socketOpen / .isSynced / .responseRttMs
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
import type { RelayProviderEvents } from "./relay-provider";

/** Free public STUN servers — used ONLY for WebRTC address discovery. */
const STUN_SERVERS: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

export interface P2pProviderOptions {
  /** "host" = this tab is the hub (the "server"). "client" = joins a host. */
  role: "host" | "client";
  /** Room code (display form, e.g. "X4F-9K2") — carried inside manual codes. */
  roomCode: string;
  /** Shared awareness instance (created by CollaborationManager). */
  awareness?: Awareness;
  /** Max ms a client probes for a host before surfacing the manual flow. */
  probeMs?: number;
  /** Max chunk data bytes (kept consistent with the 16 KiB relay protocol). */
  chunkSize?: number;
  /** Coalesce window for outbound frames (ms). Default 12. */
  batchWindowMs?: number;
  /** How often to ping peers (ms). Default 5000. */
  pingIntervalMs?: number;
}

/** BroadcastChannel envelope. `o` = original sender when the host relays. */
type BcMessage =
  | { k: "d"; from: string; to: string; o?: string; f: Uint8Array }
  | { k: "s"; from: string; to: string; s: SigMsg };

type SigMsg =
  | { t: "hello"; room: string }
  | { t: "host-here"; room: string }
  | { t: "offer"; room: string; sdp: RTCSessionDescriptionInit }
  | { t: "answer"; to: string; sdp: RTCSessionDescriptionInit }
  | { t: "ice"; to: string; cand: RTCIceCandidateInit }
  | { t: "bye" };

/** A WebRTC client connection held by the host. */
interface HostClientConn {
  id: string;
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  /** ICE candidates queued until the remote description is set. */
  pendingIce: RTCIceCandidateInit[];
  remoteSet: boolean;
}

function randomChanId(): string {
  const rnd = Math.floor(Math.random() * 0xffffffff).toString(36);
  return `c${Date.now().toString(36)}${rnd}`;
}

/** setLocalDescription guarantees localDescription; TS still types it nullable. */
function descriptionJson(pc: RTCPeerConnection): RTCSessionDescriptionInit {
  const d = pc.localDescription;
  if (!d) throw new Error("Local description missing after setLocalDescription.");
  return d.toJSON();
}

/* ------------------------------------------------------------------ *
 * SWP1 codes — compressed, versioned payloads for manual WebRTC signaling.
 * Format: "SWP1Z.<base64url(deflate-raw(json))>" (compressed) or
 *         "SWP1.<base64url(json)>" (fallback when CompressionStream is absent).
 * ------------------------------------------------------------------ */

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function encodeSignalCode(payload: unknown): Promise<string> {
  const json = JSON.stringify(payload);
  const CS = (globalThis as { CompressionStream?: typeof CompressionStream }).CompressionStream;
  if (typeof CS !== "function" || typeof Blob === "undefined") {
    return `SWP1.${toBase64Url(new TextEncoder().encode(json))}`;
  }
  try {
    const stream = new Blob([json]).stream().pipeThrough(new CS("deflate-raw"));
    const buf = await new Response(stream).arrayBuffer();
    return `SWP1Z.${toBase64Url(new Uint8Array(buf))}`;
  } catch {
    return `SWP1.${toBase64Url(new TextEncoder().encode(json))}`;
  }
}

async function decodeSignalCode<T>(code: string): Promise<T> {
  const clean = code.trim();
  if (clean.startsWith("SWP1Z.")) {
    const bytes = fromBase64Url(clean.slice(6));
    const DS = (globalThis as { DecompressionStream?: typeof DecompressionStream }).DecompressionStream;
    if (typeof DS !== "function") throw new Error("This browser cannot decode the connection code (no DecompressionStream). Update the browser.");
    const stream = new Blob([bytes as unknown as BlobPart])
      .stream()
      .pipeThrough(new DS("deflate-raw"));
    const buf = await new Response(stream).arrayBuffer();
    return JSON.parse(new TextDecoder().decode(buf)) as T;
  }
  if (clean.startsWith("SWP1.")) {
    return JSON.parse(new TextDecoder().decode(fromBase64Url(clean.slice(5)))) as T;
  }
  throw new Error("That is not a valid Sweet connection code.");
}

interface RequestCodePayload {
  room: string;
  from: string;
  sdp: RTCSessionDescriptionInit;
  ice: RTCIceCandidateInit[];
}

interface ApprovalCodePayload {
  room: string;
  to: string;
  sdp: RTCSessionDescriptionInit;
  ice: RTCIceCandidateInit[];
}

/** Marker origin for remote-applied updates — prevents echo loops. */
const REMOTE_ORIGIN = Symbol("p2p-remote");

export class P2pProvider extends ObservableV2<RelayProviderEvents> {
  readonly roomName: string;
  readonly doc: Y.Doc;
  readonly awareness: Awareness;
  readonly role: "host" | "client";
  readonly roomCode: string;
  /** Compatibility alias (RelayProvider has a url). */
  readonly url: string;

  private opts: P2pProviderOptions;
  private chanId = randomChanId();
  private bc: BroadcastChannel | null = null;
  private shouldConnect = true;
  private synced = false;
  private destroyed = false;
  private everOpened = false;

  /** Same-browser host discovery (client side). */
  private bcHostChan: string | null = null;
  private probeTimer: ReturnType<typeof setInterval> | null = null;
  private probeDeadline = 0;
  /** Set once the client had to fall back to manual code exchange. */
  private manualNeeded = false;
  /** Client: pending request code while waiting for the host's approval. */
  private pendingRequest: {
    pc: RTCPeerConnection;
    dc: RTCDataChannel;
    code: string;
  } | null = null;

  /** Host: WebRTC client connections (cross-device). */
  private hostClients = new Map<string, HostClientConn>();

  /** Outbox batching (identical strategy to RelayProvider). */
  private outbox: Uint8Array[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;

  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private lastRttMs = 0;
  private assembler = new ChunkAssembler();

  private openPromise: Promise<boolean>;
  private openResolve!: (ok: boolean) => void;

  private docUpdateHandler: (update: Uint8Array, origin: unknown) => void;
  private awarenessUpdateHandler: (
    change: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ) => void;

  constructor(roomName: string, doc: Y.Doc, opts: P2pProviderOptions) {
    super();
    this.roomName = roomName;
    this.doc = doc;
    this.opts = opts;
    this.role = opts.role;
    this.roomCode = opts.roomCode;
    this.url = `p2p://${opts.roomCode}`;
    this.awareness = opts.awareness ?? new Awareness(doc);
    this.probeDeadline = Date.now() + (opts.probeMs ?? 3000);

    this.openPromise = new Promise<boolean>((resolve) => {
      this.openResolve = resolve;
    });

    this.docUpdateHandler = (update, origin) => {
      if (origin === REMOTE_ORIGIN) return;
      this.enqueueFrame(encodeFrame(MSG.YJS_UPDATE, update));
    };
    this.awarenessUpdateHandler = ({ added, updated, removed }, origin) => {
      // applyAwarenessUpdate() runs with this provider as origin — never
      // forward remote awareness back out (echo-loop guard, same as relay).
      if (origin === this) return;
      const changedClients = [...added, ...updated, ...removed];
      if (changedClients.length === 0) return;
      const update = encodeAwarenessUpdate(this.awareness, changedClients);
      this.enqueueFrame(encodeFrame(MSG.AWARENESS, update));
      this.emitPeersFromAwareness();
    };
    this.doc.on("update", this.docUpdateHandler);
    this.awareness.on("change", this.awarenessUpdateHandler);

    this.openBroadcastChannel();
    this.startPing();

    if (this.role === "host") {
      // The host IS the server — it is "open" the moment it starts listening.
      this.markOpen();
    } else {
      // Client: probe for a same-browser host, keep retrying in background.
      this.sendSig({ t: "hello", room: this.roomCode });
      this.probeTimer = setInterval(() => {
        if (this.destroyed || !this.shouldConnect) return;
        if (!this.socketOpen) this.sendSig({ t: "hello", room: this.roomCode });
        if (!this.manualNeeded && Date.now() > this.probeDeadline && !this.socketOpen) {
          this.manualNeeded = true;
        }
      }, 1500);
    }

    this.openPromise.then((ok) => {
      if (ok && !this.destroyed) this.emit("status", [{ connected: true }]);
    });
    void this.connect();
  }

  /* ------------------------------------------------------------------ *
   * Public API (mirrors RelayProvider)
   * ------------------------------------------------------------------ */

  get socketOpen(): boolean {
    if (this.destroyed) return false;
    if (this.role === "host") return this.bc !== null;
    return this.bcHostChan !== null || this.hasOpenDcToHost();
  }

  get isSynced(): boolean {
    return this.synced;
  }

  get responseRttMs(): number {
    return this.lastRttMs;
  }

  /** Diagnostics for the RoomModal P2P panel. */
  getP2pInfo(): {
    role: "host" | "client";
    channelOpen: boolean;
    sameBrowserHost: boolean;
    webrtcPeers: number;
    manualNeeded: boolean;
    awaitingApproval: boolean;
  } {
    return {
      role: this.role,
      channelOpen: this.socketOpen,
      sameBrowserHost: this.bcHostChan !== null,
      webrtcPeers: this.role === "host" ? this.hostClients.size : this.pendingRequest ? 1 : 0,
      manualNeeded: this.manualNeeded,
      awaitingApproval: this.pendingRequest !== null,
    };
  }

  waitForOpen(timeoutMs: number): Promise<boolean> {
    if (this.socketOpen) return Promise.resolve(true);
    if (this.destroyed) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.off("status", onStatus);
        resolve(ok);
      };
      const onStatus = ({ connected }: { connected: boolean }) => {
        if (connected) finish(true);
        else if (!this.shouldConnect || this.destroyed) finish(false);
      };
      const timer = setTimeout(() => finish(this.socketOpen), timeoutMs);
      this.on("status", onStatus);
      if (this.socketOpen) finish(true);
    });
  }

  waitForSync(timeoutMs: number): Promise<boolean> {
    if (this.synced) return Promise.resolve(true);
    if (this.destroyed) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.off("synced", onSynced);
        this.off("status", onStatus);
        resolve(ok);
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
      if (this.synced) finish(true);
    });
  }

  /** Kept for API parity with RelayProvider; transports start in the ctor. */
  async connect(): Promise<void> {
    if (this.destroyed || !this.shouldConnect) return;
  }

  disconnect(): void {
    this.shouldConnect = false;
    this.stopPing();
    this.emit("status", [{ connected: false }]);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.sendSig({ t: "bye" });
    this.stopPing();
    if (this.probeTimer) {
      clearInterval(this.probeTimer);
      this.probeTimer = null;
    }
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.outbox = [];
    for (const conn of this.hostClients.values()) this.closeHostClient(conn, "destroyed");
    this.hostClients.clear();
    if (this.pendingRequest) {
      this.teardownPc(this.pendingRequest.pc);
      this.pendingRequest = null;
    }
    if (this.bc) {
      try {
        this.bc.onmessage = null;
        this.bc.close();
      } catch {
        /* ignore */
      }
      this.bc = null;
    }
    this.doc.off("update", this.docUpdateHandler);
    this.awareness.off("change", this.awarenessUpdateHandler);
    try {
      this.openResolve(false);
    } catch {
      /* already resolved */
    }
    this.emit("status", [{ connected: false }]);
    super.destroy();
  }

  /* ------------------------------------------------------------------ *
   * Manual code exchange (cross-device, backendless)
   * ------------------------------------------------------------------ */

  /** CLIENT: build the "kod sambungan" to send to the host (other device). */
  async createLocalRequestCode(): Promise<string> {
    if (this.role !== "client") throw new Error("Only a joining client can create a request code.");
    if (typeof RTCPeerConnection === "undefined") {
      throw new Error("This browser has no WebRTC support, so cross-device P2P is unavailable.");
    }
    if (this.pendingRequest) return this.pendingRequest.code;
    const pc = new RTCPeerConnection({ iceServers: STUN_SERVERS });
    const dc = pc.createDataChannel("sweetforge-p2p", { ordered: true });
    this.wireClientDc(pc, dc);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const ice = await this.gatherIce(pc);
    const payload: RequestCodePayload = {
      room: this.roomCode,
      from: this.chanId,
      sdp: descriptionJson(pc),
      ice,
    };
    const code = await encodeSignalCode(payload);
    this.pendingRequest = { pc, dc, code };
    // The answer may arrive before the code consumer wires it — keep it.
    this.pendingApprovalCode = null;
    return code;
  }

  private pendingApprovalCode: ApprovalCodePayload | null = null;

  /** CLIENT: apply the host's "kod kelulusan" — completes the connection. */
  async applyRemoteApprovalCode(code: string): Promise<void> {
    if (this.role !== "client") throw new Error("Only a joining client can apply an approval code.");
    if (!this.pendingRequest) throw new Error("Create a request code first.");
    const payload = await decodeSignalCode<ApprovalCodePayload>(code);
    if (payload.room !== this.roomCode) {
      throw new Error(`That approval code belongs to room ${payload.room}, not ${this.roomCode}.`);
    }
    const pc = this.pendingRequest.pc;
    await pc.setRemoteDescription(payload.sdp);
    for (const cand of payload.ice) {
      try {
        await pc.addIceCandidate(cand);
      } catch {
        /* stale candidate — safe to skip */
      }
    }
    if (this.pendingApprovalCode === payload) this.pendingApprovalCode = null;
  }

  /** HOST: answer a client's "kod sambungan" — returns the "kod kelulusan". */
  async acceptRemoteRequestCode(code: string): Promise<string> {
    if (this.role !== "host") throw new Error("Only the room host can accept request codes.");
    if (typeof RTCPeerConnection === "undefined") {
      throw new Error("This browser has no WebRTC support, so cross-device P2P is unavailable.");
    }
    const payload = await decodeSignalCode<RequestCodePayload>(code);
    if (payload.room !== this.roomCode) {
      throw new Error(`That request code belongs to room ${payload.room}, not ${this.roomCode}.`);
    }
    const pc = new RTCPeerConnection({ iceServers: STUN_SERVERS });
    const conn: HostClientConn = {
      id: payload.from,
      pc,
      dc: null,
      pendingIce: payload.ice,
      remoteSet: false,
    };
    this.hostClients.set(payload.from, conn);
    pc.ondatachannel = (ev) => {
      if (this.hostClients.get(payload.from) !== conn) return;
      conn.dc = ev.channel;
      this.wireHostDc(conn, ev.channel);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        this.closeHostClient(conn, `pc ${pc.connectionState}`);
      }
    };
    await pc.setRemoteDescription(payload.sdp);
    conn.remoteSet = true;
    for (const cand of conn.pendingIce.splice(0)) {
      try {
        await pc.addIceCandidate(cand);
      } catch {
        /* stale candidate — safe to skip */
      }
    }
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    const ice = await this.gatherIce(pc);
    this.markOpen();
    return encodeSignalCode({
      room: this.roomCode,
      to: payload.from,
      sdp: descriptionJson(pc),
      ice,
    } satisfies ApprovalCodePayload);
  }

  /* ------------------------------------------------------------------ *
   * Internals — transports
   * ------------------------------------------------------------------ */

  private openBroadcastChannel(): void {
    if (typeof BroadcastChannel === "undefined") return;
    try {
      this.bc = new BroadcastChannel(`sweetforge-p2p:v1:${this.roomName}`);
    } catch (err) {
      console.warn("[p2p] BroadcastChannel unavailable", err);
      this.bc = null;
      return;
    }
    this.bc.onmessage = (ev: MessageEvent) => {
      const msg = ev.data as BcMessage | null;
      if (!msg || typeof msg !== "object") return;
      if (msg.from === this.chanId) return;
      // A host-relayed frame whose ORIGINAL sender is us: skip (echo guard).
      if (msg.k === "d" && msg.o && msg.o === this.chanId) return;
      if (msg.to !== "*" && msg.to !== this.chanId) return;
      if (msg.k === "d") {
        this.handleInbound(msg.from, msg.f);
      } else {
        void this.handleSig(msg.from, msg.s);
      }
    };
  }

  /** True if a WebRTC DataChannel to the host is open (client side). */
  private hasOpenDcToHost(): boolean {
    return !!this.pendingRequest
      && this.pendingRequest.dc.readyState === "open";
  }

  private wireClientDc(pc: RTCPeerConnection, dc: RTCDataChannel): void {
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        if (this.pendingRequest && this.pendingRequest.pc === pc) {
          this.pendingRequest = null;
          if (!this.bcHostChan) this.emit("status", [{ connected: false }]);
        }
      }
    };
    dc.onopen = () => {
      this.manualNeeded = false;
      this.markOpen();
      this.announceOnChannel();
    };
    dc.onmessage = (ev) => this.handleInbound("host-dc", toArrayBuffer(ev.data));
    dc.onclose = () => {
      if (!this.bcHostChan) this.emit("status", [{ connected: false }]);
    };
  }

  private wireHostDc(conn: HostClientConn, dc: RTCDataChannel): void {
    dc.onopen = () => {
      this.markOpen();
      // Welcome the new client: full doc + every known awareness state.
      try {
        this.sendTo(conn, encodeFrame(MSG.STATE_SYNC, Y.encodeStateAsUpdate(this.doc)));
        const clientIds = [...this.awareness.getStates().keys()];
        if (clientIds.length > 0) {
          this.sendTo(conn, encodeFrame(MSG.AWARENESS, encodeAwarenessUpdate(this.awareness, clientIds)));
        }
      } catch (err) {
        console.warn("[p2p] host welcome failed", err);
      }
    };
    dc.onmessage = (ev) => this.handleInbound(conn.id, toArrayBuffer(ev.data));
    dc.onclose = () => this.closeHostClient(conn, "dc closed");
  }

  /** Wait for ICE gathering to finish (or a timeout) and return candidates. */
  private gatherIce(pc: RTCPeerConnection, maxMs = 3500): Promise<RTCIceCandidateInit[]> {
    return new Promise((resolve) => {
      const cands: RTCIceCandidateInit[] = [];
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        pc.removeEventListener("icecandidate", onCandidate);
        resolve(cands);
      };
      const onCandidate = (ev: RTCPeerConnectionIceEvent) => {
        if (ev.candidate) cands.push(ev.candidate.toJSON());
        else finish();
      };
      pc.addEventListener("icecandidate", onCandidate);
      setTimeout(finish, maxMs);
    });
  }

  private teardownPc(pc: RTCPeerConnection): void {
    try {
      pc.onconnectionstatechange = null;
      pc.close();
    } catch {
      /* ignore */
    }
  }

  private closeHostClient(conn: HostClientConn, why: string): void {
    if (this.hostClients.get(conn.id) !== conn) return;
    this.hostClients.delete(conn.id);
    try {
      if (conn.dc && conn.dc.readyState !== "closed") conn.dc.close();
    } catch {
      /* ignore */
    }
    this.teardownPc(conn.pc);
    console.info("[p2p] host client removed:", why);
  }

  private markOpen(): void {
    if (this.everOpened || this.destroyed) return;
    this.everOpened = true;
    try {
      this.openResolve(true);
    } catch {
      /* already resolved */
    }
  }

  /** Flip to "synced" once any remote doc state/update has been applied. */
  private markSynced(): void {
    if (this.synced) return;
    this.synced = true;
    this.emit("synced", [{ synced: true }]);
  }

  /* ------------------------------------------------------------------ *
   * Internals — signaling (BroadcastChannel, same-browser)
   * ------------------------------------------------------------------ */

  private sendSig(sig: SigMsg, to: string = "*"): void {
    if (!this.bc || this.destroyed) return;
    const msg: BcMessage = { k: "s", from: this.chanId, to, s: sig };
    try {
      this.bc.postMessage(msg);
    } catch {
      /* channel closing */
    }
  }

  private async handleSig(from: string, sig: SigMsg): Promise<void> {
    if (this.destroyed) return;
    if (sig.t === "hello") {
      if (this.role === "host") {
        this.sendSig({ t: "host-here", room: this.roomCode }, from);
      }
      return;
    }
    if (sig.t === "host-here") {
      if (this.role === "client" && !this.bcHostChan && !this.destroyed) {
        this.bcHostChan = from;
        this.manualNeeded = false;
        this.markOpen();
        this.announceOnChannel();
      }
      return;
    }
    if (sig.t === "bye") {
      if (this.role === "client" && this.bcHostChan === from) {
        this.bcHostChan = null;
        this.emit("status", [{ connected: false }]);
      }
      return;
    }
  }

  /* ------------------------------------------------------------------ *
   * Internals — data plane
   * ------------------------------------------------------------------ */

  /** Send local state to a freshly-opened channel (client side). */
  private announceOnChannel(): void {
    try {
      this.enqueueFrame(encodeFrame(MSG.STATE_REQUEST, new Uint8Array(0)));
      const localState = this.awareness.getLocalState();
      if (localState) {
        const update = encodeAwarenessUpdate(this.awareness, [this.doc.clientID]);
        this.enqueueFrame(encodeFrame(MSG.AWARENESS, update));
      }
    } catch (err) {
      console.warn("[p2p] announce failed", err);
    }
  }

  /** Route a raw protocol frame to peers. Host → everyone; client → host. */
  private enqueueFrame(frame: Uint8Array): void {
    this.outbox.push(frame);
    if (this.flushTimer) return;
    this.flushOutbox(); // leading edge — zero added latency for single edits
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
      this.sendRouted(frame, null);
    }
  }

  /**
   * Send one frame. If `exceptFrom` is set (host relaying an inbound frame),
   * the frame goes to every channel EXCEPT that origin (BC copies carry the
   * origin tag so the original sender skips its own relayed frame).
   */
  private sendRouted(frame: Uint8Array, exceptFrom: string | null): void {
    const chunked = this.chunkIfNeeded(frame);
    if (this.role === "host") {
      for (const f of chunked) {
        this.broadcastBc(f, null, exceptFrom);
        for (const conn of this.hostClients.values()) {
          if (exceptFrom === conn.id) continue;
          this.sendTo(conn, f);
        }
      }
    } else {
      for (const f of chunked) {
        if (this.bcHostChan) this.broadcastBc(f, this.bcHostChan);
        if (this.pendingRequest && this.pendingRequest.dc.readyState === "open") {
          this.sendRawDc(this.pendingRequest.dc, f);
        }
      }
    }
  }

  /**
   * Reply unicast to the channel/peer a frame came from. Used for PONG and
   * STATE_SYNC answers — they belong to the requester, not the room.
   */
  private sendToOrigin(frame: Uint8Array, from: string): void {
    if (from === "host-dc") {
      // We are the client; the frame came from the host over our DataChannel.
      this.sendRouted(frame, null);
      return;
    }
    const chunks = this.chunkIfNeeded(frame);
    const conn = this.hostClients.get(from);
    if (conn) {
      for (const f of chunks) this.sendTo(conn, f);
      return;
    }
    for (const f of chunks) this.broadcastBc(f, from);
  }

  /** Chunk payloads larger than the configured chunk size. */
  private chunkIfNeeded(frame: Uint8Array): Uint8Array[] {
    const requested = this.opts.chunkSize ?? DEFAULT_CHUNK_SIZE;
    const chunkSize = Number.isInteger(requested) && requested > 0
      ? Math.min(requested, DEFAULT_CHUNK_SIZE)
      : DEFAULT_CHUNK_SIZE;
    if (frame.length <= chunkSize) return [frame];
    try {
      return buildFrames(MSG.CHUNK, frame, chunkSize, this.doc.clientID);
    } catch (err) {
      console.warn("[p2p] chunking failed", err);
      return [];
    }
  }

  private broadcastBc(frame: Uint8Array, to: string | null, origin: string | null = null): void {
    if (!this.bc || this.destroyed) return;
    const msg: BcMessage = { k: "d", from: this.chanId, to: to ?? "*", f: frame };
    if (origin) msg.o = origin;
    try {
      this.bc.postMessage(msg);
    } catch {
      /* channel closing */
    }
  }

  private sendTo(conn: HostClientConn, frame: Uint8Array): void {
    if (!conn.dc || conn.dc.readyState !== "open") return;
    this.sendRawDc(conn.dc, frame);
  }

  private sendRawDc(dc: RTCDataChannel, frame: Uint8Array): void {
    try {
      // WebRTC accepts BufferSource at runtime; the cast silences the
      // lib.dom Uint8Array/ArrayBufferView variance mismatch.
      dc.send(frame as unknown as ArrayBuffer);
    } catch (err) {
      console.warn("[p2p] dc send failed", err);
    }
  }

  /** Inbound data frame from any channel: apply locally, relay as host. */
  private handleInbound(from: string, data: Uint8Array): void {
    if (this.destroyed) return;
    const decoded = decodeFrame(data);
    if (!decoded) return;

    if (decoded.type === MSG.CHUNK) {
      // The outer MSG.CHUNK byte has already been removed by decodeFrame().
      const payload = decoded.payload;
      if (payload.length < CHUNK_HEADER_BYTES - 1) return;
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
      if (!assembled) return;
      const full = decodeFrame(assembled);
      if (full) this.handleFrame(full.type, full.payload, from);
      return;
    }
    this.handleFrame(decoded.type, decoded.payload, from);
  }

  /** Same switch as RelayProvider.handleFrame. */
  private handleFrame(type: number, payload: Uint8Array, from: string): void {
    switch (type) {
      case MSG.YJS_UPDATE: {
        try {
          Y.applyUpdate(this.doc, payload, REMOTE_ORIGIN);
          this.markSynced();
        } catch (err) {
          console.warn("[p2p] failed to apply y-update", err);
        }
        if (this.role === "host") this.sendRouted(encodeFrame(MSG.YJS_UPDATE, payload), from);
        break;
      }
      case MSG.AWARENESS: {
        try {
          applyAwarenessUpdate(this.awareness, payload, this);
          this.emitPeersFromAwareness();
        } catch (err) {
          console.warn("[p2p] failed to apply awareness", err);
        }
        if (this.role === "host") this.sendRouted(encodeFrame(MSG.AWARENESS, payload), from);
        break;
      }
      case MSG.STATE_REQUEST: {
        // Host-authoritative: only the host answers, and only to the
        // requester. New joiners also receive every known awareness state so
        // the peer list is complete immediately (awareness is not part of
        // the Yjs doc, so STATE_SYNC alone cannot carry it).
        if (this.role === "host") {
          try {
            this.sendToOrigin(encodeFrame(MSG.STATE_SYNC, Y.encodeStateAsUpdate(this.doc)), from);
            const clientIds = [...this.awareness.getStates().keys()];
            if (clientIds.length > 0) {
              this.sendToOrigin(
                encodeFrame(MSG.AWARENESS, encodeAwarenessUpdate(this.awareness, clientIds)),
                from,
              );
            }
          } catch (err) {
            console.warn("[p2p] failed to send state-sync", err);
          }
        }
        break;
      }
      case MSG.STATE_SYNC: {
        try {
          Y.applyUpdate(this.doc, payload, REMOTE_ORIGIN);
          this.markSynced();
        } catch (err) {
          console.warn("[p2p] failed to apply state-sync", err);
        }
        break;
      }
      case MSG.PING: {
        // Echo straight back to the pinger — nobody else needs a PONG.
        try {
          this.sendToOrigin(encodeFrame(MSG.PONG, payload), from);
        } catch (err) {
          console.warn("[p2p] failed to pong", err);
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
        console.warn("[p2p] unknown message type:", type);
      }
    }
  }

  private startPing(): void {
    if (this.pingTimer) return;
    this.pingTimer = setInterval(() => {
      if (this.destroyed || !this.socketOpen) return;
      try {
        this.enqueueFrame(encodeFrame(MSG.PING, encodeTimestamp(Date.now())));
      } catch {
        /* ignore */
      }
    }, this.opts.pingIntervalMs ?? 5000);
  }

  private stopPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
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

/** Normalize incoming DC/BC data into a Uint8Array view. */
function toArrayBuffer(data: unknown): Uint8Array {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (typeof Blob !== "undefined" && data instanceof Blob) {
    // Synchronous callers cannot await a Blob — this should not happen
    // because we never send strings/Blobs. Return empty to fail soft.
    console.warn("[p2p] unexpected Blob payload");
    return new Uint8Array(0);
  }
  console.warn("[p2p] unknown payload type", typeof data);
  return new Uint8Array(0);
}
