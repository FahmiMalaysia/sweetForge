import { describe, expect, it } from "vitest";
import * as Y from "yjs";

import { P2pProvider } from "./p2p-provider";
import { CollaborationManager } from "./collaboration";

/**
 * P2pProvider tests run on the BroadcastChannel transport (Node 18+ ships a
 * native BroadcastChannel). This is the same-browser path: host tab as hub,
 * client tabs joining by room code — zero servers involved.
 * WebRTC cross-device paths need a browser and are covered by e2e testing.
 */

const ROOM = "p2p-test-room";

async function waitFor(cond: () => boolean, ms = 4000, what = "condition"): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > ms) throw new Error(`timeout waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 25));
  }
}

describe("P2pProvider (BroadcastChannel transport)", () => {
  it("connects a client to a same-browser host and syncs the doc both ways", async () => {
    const hostDoc = new Y.Doc();
    const clientDoc = new Y.Doc();
    const host = new P2pProvider(ROOM, hostDoc, { role: "host", roomCode: "TST-P2P" });
    const client = new P2pProvider(ROOM, clientDoc, { role: "client", roomCode: "TST-P2P" });

    // The host is the server: it is open immediately.
    expect(host.socketOpen).toBe(true);
    // The client discovers the host tab via BroadcastChannel.
    await expect(client.waitForOpen(3000)).resolves.toBe(true);

    // host → client
    hostDoc.getMap("project").set("title", "from-host");
    await waitFor(() => clientDoc.getMap("project").get("title") === "from-host", 4000, "host→client update");

    // client → host
    clientDoc.getMap("project").set("score", 42);
    await waitFor(() => hostDoc.getMap("project").get("score") === 42, 4000, "client→host update");

    // Awareness flows both ways through the host.
    host.awareness.setLocalState({ name: "Host", role: "host" });
    client.awareness.setLocalState({ name: "Client", role: "viewer" });
    await waitFor(
      () => client.awareness.getStates().has(hostDoc.clientID)
        && host.awareness.getStates().has(clientDoc.clientID),
      4000,
      "mutual awareness",
    );

    host.destroy();
    client.destroy();
    hostDoc.destroy();
    clientDoc.destroy();
  });

  it("relays updates between two clients through the host hub", async () => {
    const hostDoc = new Y.Doc();
    const aDoc = new Y.Doc();
    const bDoc = new Y.Doc();
    const host = new P2pProvider(ROOM, hostDoc, { role: "host", roomCode: "TST-P2P" });
    const a = new P2pProvider(ROOM, aDoc, { role: "client", roomCode: "TST-P2P" });
    const b = new P2pProvider(ROOM, bDoc, { role: "client", roomCode: "TST-P2P" });

    await a.waitForOpen(3000);
    await b.waitForOpen(3000);
    await waitFor(() => aDoc.getMap("project").get("seed") !== undefined || true);

    // Client A writes → host relays → client B receives.
    aDoc.getMap("project").set("origin", "client-a");
    await waitFor(() => bDoc.getMap("project").get("origin") === "client-a", 4000, "a→hub→b relay");
    // The host saw it too.
    await waitFor(() => hostDoc.getMap("project").get("origin") === "client-a", 4000, "a→hub");

    // Host writes → BOTH clients receive.
    hostDoc.getMap("project").set("origin", "host");
    await waitFor(() => aDoc.getMap("project").get("origin") === "host", 4000, "hub→a");
    await waitFor(() => bDoc.getMap("project").get("origin") === "host", 4000, "hub→b");

    host.destroy();
    a.destroy();
    b.destroy();
    hostDoc.destroy();
    aDoc.destroy();
    bDoc.destroy();
  });

  it("sends large updates via the chunk protocol without corruption", async () => {
    const hostDoc = new Y.Doc();
    const clientDoc = new Y.Doc();
    const host = new P2pProvider(ROOM, hostDoc, { role: "host", roomCode: "TST-P2P", chunkSize: 4096 });
    const client = new P2pProvider(ROOM, clientDoc, { role: "client", roomCode: "TST-P2P", chunkSize: 4096 });
    await client.waitForOpen(3000);

    // ~200 KB string exceeds the 16 KiB protocol limit → must be chunked.
    const big = "x".repeat(200_000);
    clientDoc.getMap("project").set("big", big);
    await waitFor(() => hostDoc.getMap("project").get("big") === big, 8000, "chunked update");

    host.destroy();
    client.destroy();
    hostDoc.destroy();
    clientDoc.destroy();
  });

  it("keeps destroy() from throwing and closes the channel", () => {
    const doc = new Y.Doc();
    const provider = new P2pProvider(ROOM, doc, { role: "host", roomCode: "TST-P2P" });
    expect(() => provider.destroy()).not.toThrow();
    expect(provider.socketOpen).toBe(false);
    doc.destroy();
  });
});

describe("CollaborationManager + P2P transport", () => {
  it("creates a p2p host room instantly and reports the resolved transport", async () => {
    const manager = new CollaborationManager();
    const result = await manager.createRoom({
      roomCode: "P2P-OK1",
      displayName: "Host",
      color: "#3B82F6",
      asHost: true,
      accessMode: "host",
      mode: "p2p",
      connectTimeoutMs: 3000,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.session.mode).toBe("p2p");
    expect(manager.getState()).toBe("connected");
    expect(manager.getP2pProvider()).not.toBeNull();
    await manager.leaveRoom();
    manager.awareness.destroy();
    manager.doc.destroy();
  });

  it("lets a client join a p2p room and receive the host project", async () => {
    const host = new CollaborationManager();
    const client = new CollaborationManager();

    const created = await host.createRoom({
      roomCode: "P2P-OK2",
      displayName: "Host",
      color: "#F97316",
      asHost: true,
      accessMode: "host",
      mode: "p2p",
      connectTimeoutMs: 3000,
    });
    expect(created.ok).toBe(true);
    host.project.set("levelName", "Green Hills");

    const joined = await client.joinRoom({
      roomCode: "P2P-OK2",
      displayName: "Guest",
      color: "#22C55E",
      asHost: false,
      accessMode: "client",
      mode: "p2p",
      connectTimeoutMs: 5000,
    });
    expect(joined.ok).toBe(true);

    await waitFor(() => client.project.get("levelName") === "Green Hills", 5000, "initial project sync");
    // Client edits stay local until promoted — but they DO sync to the room.
    client.project.set("clientNote", "hello");
    await waitFor(() => host.project.get("clientNote") === "hello", 5000, "client edit reaches host");

    await client.leaveRoom();
    await host.leaveRoom();
    host.awareness.destroy();
    host.doc.destroy();
    client.awareness.destroy();
    client.doc.destroy();
  });
});
