import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { Awareness, encodeAwarenessUpdate } from "y-protocols/awareness";

import { MSG, encodeFrame } from "./protocol";
import { RelayProvider } from "./relay-provider";
import { CollaborationManager } from "./collaboration";

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];
  static shouldThrow = false;

  readyState = FakeWebSocket.CONNECTING;
  binaryType: BinaryType = "blob";
  sent: Uint8Array[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;

  constructor(readonly url: string) {
    if (FakeWebSocket.shouldThrow) throw new Error("blocked websocket");
    FakeWebSocket.instances.push(this);
  }

  send(data: ArrayBuffer | ArrayBufferView | Blob | string): void {
    if (data instanceof Uint8Array) this.sent.push(data);
    else if (data instanceof ArrayBuffer) this.sent.push(new Uint8Array(data));
    else if (ArrayBuffer.isView(data)) {
      this.sent.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    } else {
      this.sent.push(new TextEncoder().encode(String(data)));
    }
  }

  open(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.({} as Event);
  }

  receive(data: Uint8Array): void {
    this.onmessage?.({ data } as MessageEvent);
  }

  close(code = 1000, reason = "closed"): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code, reason } as CloseEvent);
  }
}

const originalWebSocket = globalThis.WebSocket;

describe("RelayProvider", () => {
  beforeEach(() => {
    FakeWebSocket.instances = [];
    FakeWebSocket.shouldThrow = false;
    globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket;
  });

  afterEach(() => {
    globalThis.WebSocket = originalWebSocket;
    vi.restoreAllMocks();
  });

  it("does not echo remote awareness frames back into the relay", () => {
    const doc = new Y.Doc();
    const awareness = new Awareness(doc);
    const provider = new RelayProvider("test-room", doc, {
      url: "ws://relay.test/room/test-room",
      awareness,
      autoReconnect: false,
    });
    const socket = FakeWebSocket.instances[0];
    socket.open();
    socket.sent.length = 0;

    const remoteDoc = new Y.Doc();
    const remoteAwareness = new Awareness(remoteDoc);
    remoteAwareness.setLocalState({ name: "Remote peer", cursor: { x: 10, y: 20 } });
    const update = encodeAwarenessUpdate(remoteAwareness, [remoteDoc.clientID]);
    socket.receive(encodeFrame(MSG.AWARENESS, update));

    const awarenessFrames = socket.sent.filter((frame) => frame[0] === MSG.AWARENESS);
    expect(awarenessFrames).toHaveLength(0);
    expect(awareness.getStates().has(remoteDoc.clientID)).toBe(true);

    provider.destroy();
    awareness.destroy();
    doc.destroy();
    remoteAwareness.destroy();
    remoteDoc.destroy();
  });

  it("does not report an internet host room as successful when the relay never opens", async () => {
    const manager = new CollaborationManager();
    const result = await manager.createRoom({
      roomCode: "ABC-DEF",
      displayName: "Host",
      color: "#3B82F6",
      asHost: true,
      accessMode: "host",
      mode: "internet",
      connectTimeoutMs: 25,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("person pressing Host is not the server");
    expect(manager.getState()).toBe("error");

    manager.awareness.destroy();
    manager.doc.destroy();
  });

  it("waits for an applied remote state sync before reporting initial sync", async () => {
    const doc = new Y.Doc();
    const provider = new RelayProvider("test-room", doc, {
      url: "ws://relay.test/room/test-room",
      autoReconnect: false,
    });
    const socket = FakeWebSocket.instances[0];
    const remoteDoc = new Y.Doc();
    remoteDoc.getMap("project").set("title", "remote project");

    const synced = provider.waitForSync(100);
    socket.open();
    socket.receive(encodeFrame(MSG.STATE_SYNC, Y.encodeStateAsUpdate(remoteDoc)));

    await expect(synced).resolves.toBe(true);
    expect(doc.getMap("project").get("title")).toBe("remote project");

    provider.destroy();
    provider.awareness.destroy();
    doc.destroy();
    remoteDoc.destroy();
  });

  it("settles waitForOpen immediately when the provider is destroyed", async () => {
    const doc = new Y.Doc();
    const provider = new RelayProvider("test-room", doc, {
      url: "ws://relay.test/room/test-room",
      autoReconnect: false,
    });
    const waiting = provider.waitForOpen(1000);

    provider.destroy();

    await expect(waiting).resolves.toBe(false);
    provider.awareness.destroy();
    doc.destroy();
  });

  it("settles waitForOpen when the browser rejects WebSocket construction", async () => {
    FakeWebSocket.shouldThrow = true;
    const doc = new Y.Doc();
    const provider = new RelayProvider("test-room", doc, {
      url: "ws://relay.test/room/test-room",
      autoReconnect: false,
    });

    await expect(provider.waitForOpen(50)).resolves.toBe(false);

    provider.destroy();
    provider.awareness.destroy();
    doc.destroy();
  });
});
