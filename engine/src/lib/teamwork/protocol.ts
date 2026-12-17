/**
 * protocol.ts — shared wire protocol for the teamwork relay.
 *
 * One protocol, two supported transports:
 *   - Internet: a configured WebSocket relay (wss://.../room/<id>)
 *   - LAN:      the host device's embedded WebSocket relay (ws://<ip>:7777/<id>)
 *
 * The relay is a dumb pipe: it forwards binary frames to other sockets in
 * the room. Providers answer PING with PONG; a relay may also echo PING, so
 * measured response time is not guaranteed to be relay-only. Yjs sync is client-side.
 *
 * Frame layout: [1 byte type][payload bytes...]
 *
 * Chunk envelope (the complete WebSocket frame is at most 16 KiB):
 *   [0x10][senderClientId u32][messageId u32][chunkIndex u16]
 *   [totalChunks u16][chunk bytes...]
 *
 * The sender ID is part of the key because two peers can legitimately use the
 * same local message counter at the same time. Without it, interleaved large
 * Yjs snapshots could be assembled from chunks belonging to different peers.
 */

export const MSG = {
  YJS_UPDATE: 0x01,
  AWARENESS: 0x02,
  STATE_REQUEST: 0x03,
  STATE_SYNC: 0x04,
  PING: 0x05,
  PONG: 0x06,
  CHUNK: 0x10,
} as const;

/** Stock Java-WebSocket's default maximum decoded message size. */
export const MAX_WEBSOCKET_FRAME_BYTES = 16 * 1024;

/** Header size of a complete chunk frame, including the 0x10 type byte. */
export const CHUNK_HEADER_BYTES = 13;

/** Maximum chunk-data bytes while keeping the whole frame within 16 KiB. */
export const DEFAULT_CHUNK_SIZE = MAX_WEBSOCKET_FRAME_BYTES - CHUNK_HEADER_BYTES;

/** Defensive upper bound for a reassembled project snapshot (128 MiB). */
export const MAX_CHUNKED_MESSAGE_BYTES = 128 * 1024 * 1024;
const MAX_ACTIVE_ASSEMBLIES = 8;
const MAX_CHUNKS_PER_MESSAGE = Math.ceil(MAX_CHUNKED_MESSAGE_BYTES / DEFAULT_CHUNK_SIZE);
const ASSEMBLY_TTL_MS = 30_000;

/** Encode a type + payload into a single binary frame. */
export function encodeFrame(type: number, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(1 + payload.length);
  out[0] = type;
  out.set(payload, 1);
  return out;
}

/** Decode a binary frame. Returns null if the frame is empty. */
export function decodeFrame(
  data: ArrayBuffer | Uint8Array,
): { type: number; payload: Uint8Array } | null {
  const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (u8.length < 1) return null;
  return { type: u8[0], payload: u8.subarray(1) };
}

let _nextMsgId = 0;
function nextMessageId(): number {
  _nextMsgId = (_nextMsgId + 1) >>> 0;
  if (_nextMsgId === 0) _nextMsgId = 1;
  return _nextMsgId;
}

function writeU32(out: Uint8Array, offset: number, value: number): void {
  const v = value >>> 0;
  out[offset] = (v >>> 24) & 0xff;
  out[offset + 1] = (v >>> 16) & 0xff;
  out[offset + 2] = (v >>> 8) & 0xff;
  out[offset + 3] = v & 0xff;
}

/**
 * Split a payload into frames, chunking when it exceeds `chunkSize`.
 * `senderClientId` disambiguates simultaneous messages from different peers.
 */
export function buildFrames(
  type: number,
  payload: Uint8Array,
  chunkSize: number = DEFAULT_CHUNK_SIZE,
  senderClientId: number = 0,
): Uint8Array[] {
  if (!Number.isInteger(chunkSize) || chunkSize < 1) {
    throw new RangeError("chunkSize must be a positive integer");
  }
  const safeChunkSize = Math.min(chunkSize, DEFAULT_CHUNK_SIZE);
  if (payload.length > MAX_CHUNKED_MESSAGE_BYTES) {
    throw new RangeError(`Message exceeds the ${MAX_CHUNKED_MESSAGE_BYTES}-byte collaboration limit`);
  }
  if (payload.length <= safeChunkSize) {
    return [encodeFrame(type, payload)];
  }

  const total = Math.ceil(payload.length / safeChunkSize);
  if (total > 0xffff || total > MAX_CHUNKS_PER_MESSAGE) {
    throw new RangeError("Message requires too many collaboration chunks");
  }

  const msgId = nextMessageId();
  const frames: Uint8Array[] = [];
  for (let i = 0; i < total; i++) {
    const start = i * safeChunkSize;
    const slice = payload.subarray(start, Math.min(start + safeChunkSize, payload.length));
    const frame = new Uint8Array(CHUNK_HEADER_BYTES + slice.length);
    frame[0] = MSG.CHUNK;
    writeU32(frame, 1, senderClientId);
    writeU32(frame, 5, msgId);
    frame[9] = (i >>> 8) & 0xff;
    frame[10] = i & 0xff;
    frame[11] = (total >>> 8) & 0xff;
    frame[12] = total & 0xff;
    frame.set(slice, CHUNK_HEADER_BYTES);
    frames.push(frame);
  }
  return frames;
}

/** Encode a ping/pong timestamp into an 8-byte big-endian payload.
 *  (Arithmetic only — JS bitwise ops are 32-bit and would corrupt
 *  values > 2^32, i.e. every real epoch timestamp.) */
export function encodeTimestamp(ts: number): Uint8Array {
  const out = new Uint8Array(8);
  let v = Math.floor(ts);
  for (let i = 7; i >= 0; i--) {
    out[i] = v % 256;
    v = Math.floor(v / 256);
  }
  return out;
}

/** Decode an 8-byte timestamp payload. Returns null if malformed. */
export function decodeTimestamp(payload: Uint8Array): number | null {
  if (payload.length < 8) return null;
  let ts = 0;
  for (let i = 0; i < 8; i++) {
    ts = ts * 256 + payload[i];
  }
  return ts;
}

interface Assembly {
  total: number;
  received: number;
  bytesReceived: number;
  lastUpdatedAt: number;
  parts: Map<number, Uint8Array>;
}

/** Reassembles multiple concurrently interleaved chunked messages. */
export class ChunkAssembler {
  private assemblies = new Map<string, Assembly>();
  private bufferedBytes = 0;

  /** Reset all partial messages (e.g. after a WebSocket reconnect). */
  reset(): void {
    this.assemblies.clear();
    this.bufferedBytes = 0;
  }

  /**
   * @param senderClientId Yjs client ID encoded in the chunk header
   * @param messageId      sender-local message ID encoded in the chunk header
   * @param chunkIndex     index of this chunk (0-based)
   * @param totalChunks    total number of chunks for this message
   * @param bytes          chunk payload bytes
   * @returns the full payload once every chunk has arrived, otherwise null
   */
  push(
    senderClientId: number,
    messageId: number,
    chunkIndex: number,
    totalChunks: number,
    bytes: Uint8Array,
  ): Uint8Array | null {
    if (
      !Number.isInteger(senderClientId) || senderClientId < 0 || senderClientId > 0xffffffff ||
      !Number.isInteger(messageId) || messageId < 0 || messageId > 0xffffffff ||
      !Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > MAX_CHUNKS_PER_MESSAGE ||
      !Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= totalChunks ||
      bytes.length > DEFAULT_CHUNK_SIZE
    ) {
      return null;
    }

    const now = Date.now();
    this.pruneExpired(now);
    const key = `${senderClientId}:${messageId}`;
    let assembly = this.assemblies.get(key);

    if (assembly && assembly.total !== totalChunks) {
      this.deleteAssembly(key);
      return null;
    }

    if (!assembly) {
      while (this.assemblies.size >= MAX_ACTIVE_ASSEMBLIES) {
        const oldestKey = this.oldestAssemblyKey();
        if (!oldestKey) break;
        this.deleteAssembly(oldestKey);
      }
      assembly = {
        total: totalChunks,
        received: 0,
        bytesReceived: 0,
        lastUpdatedAt: now,
        parts: new Map(),
      };
      this.assemblies.set(key, assembly);
    }

    if (assembly.parts.has(chunkIndex)) return null;
    if (this.bufferedBytes + bytes.length > MAX_CHUNKED_MESSAGE_BYTES) {
      this.deleteAssembly(key);
      return null;
    }

    assembly.parts.set(chunkIndex, bytes);
    assembly.received += 1;
    assembly.bytesReceived += bytes.length;
    assembly.lastUpdatedAt = now;
    this.bufferedBytes += bytes.length;

    if (assembly.received !== assembly.total) return null;

    const out = new Uint8Array(assembly.bytesReceived);
    let offset = 0;
    for (let i = 0; i < assembly.total; i++) {
      const part = assembly.parts.get(i);
      if (!part) {
        this.deleteAssembly(key);
        return null;
      }
      out.set(part, offset);
      offset += part.length;
    }
    this.deleteAssembly(key);
    return out;
  }

  private pruneExpired(now: number): void {
    for (const [key, assembly] of this.assemblies) {
      if (now - assembly.lastUpdatedAt > ASSEMBLY_TTL_MS) this.deleteAssembly(key);
    }
  }

  private oldestAssemblyKey(): string | null {
    let oldestKey: string | null = null;
    let oldestAt = Infinity;
    for (const [key, assembly] of this.assemblies) {
      if (assembly.lastUpdatedAt < oldestAt) {
        oldestKey = key;
        oldestAt = assembly.lastUpdatedAt;
      }
    }
    return oldestKey;
  }

  private deleteAssembly(key: string): void {
    const assembly = this.assemblies.get(key);
    if (!assembly) return;
    this.bufferedBytes -= assembly.bytesReceived;
    this.assemblies.delete(key);
  }
}
