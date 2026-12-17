import { describe, expect, it, vi } from "vitest";

import { CollaborationManager } from "./collaboration";
import type { ActivityEntry, ChatMessage, RoomConfig } from "./types";

function dispose(manager: CollaborationManager): void {
  manager.awareness.destroy();
  manager.doc.destroy();
}

describe("CollaborationManager shared collections", () => {
  it("announces Yjs project changes as soon as its document is created", () => {
    const manager = new CollaborationManager();
    const onProjectChange = vi.fn();
    manager.on("projectChange", onProjectChange);

    manager.project.set("scenes", "initial remote data");

    expect(onProjectChange).toHaveBeenCalledTimes(1);
    dispose(manager);
  });

  it("emits activity and chat changes and caches snapshots by content", () => {
    const manager = new CollaborationManager();
    const onActivity = vi.fn();
    const onChat = vi.fn();
    manager.on("activity", onActivity);
    manager.on("chat", onChat);

    const firstActivity: ActivityEntry = {
      id: "activity-1",
      ts: 1,
      peerId: 7,
      peerName: "Host",
      peerColor: "#fff",
      type: "object.add",
      message: "Added an object",
    };
    const firstMessage: ChatMessage = {
      id: "chat-1",
      ts: 1,
      peerId: 7,
      peerName: "Host",
      peerColor: "#fff",
      text: "Hello",
    };

    manager.activity.push([firstActivity]);
    manager.chat.push([firstMessage]);
    const activitySnapshot = manager.getActivitySnapshot();
    const chatSnapshot = manager.getChatSnapshot();

    expect(onActivity).toHaveBeenCalledWith(firstActivity);
    expect(onChat).toHaveBeenCalledWith(firstMessage);
    expect(manager.getActivitySnapshot()).toBe(activitySnapshot);
    expect(manager.getChatSnapshot()).toBe(chatSnapshot);

    const secondMessage = { ...firstMessage, id: "chat-2", ts: 2, text: "Second" };
    manager.chat.push([secondMessage]);
    expect(onChat).toHaveBeenLastCalledWith(secondMessage);
    expect(manager.getChatSnapshot()).not.toBe(chatSnapshot);
    expect(manager.getChatSnapshot()).toHaveLength(2);

    dispose(manager);
  });

  it("forces joinRoom to be a client and never start the local LAN relay", async () => {
    const manager = new CollaborationManager();
    const config: RoomConfig = {
      roomCode: "X4F-9K2",
      displayName: "Client",
      color: "#fff",
      asHost: true,
      accessMode: "host",
      mode: "lan",
      lan: { isHost: true, hostIp: "192.168.1.20", port: 7777 },
    };
    const createRoom = vi.spyOn(manager, "createRoom").mockResolvedValue({
      ok: false,
      error: "test stub",
    });

    await manager.joinRoom(config);

    expect(createRoom).toHaveBeenCalledWith({
      ...config,
      asHost: false,
      accessMode: "client",
      lan: { ...config.lan, isHost: false },
    });
    dispose(manager);
  });

  it("uses a fresh Y.Doc after leaving so old room state cannot carry over", async () => {
    const manager = new CollaborationManager();
    const previousDoc = manager.doc;
    manager.project.set("scenes", JSON.stringify([{ id: "private-old-scene" }]));
    manager.chat.push([{ id: "old-chat", ts: 1, peerId: 1, peerName: "Old", peerColor: "#fff", text: "old" }]);
    manager.activity.push([{ id: "old-activity", ts: 1, peerId: 1, peerName: "Old", peerColor: "#fff", type: "room.create", message: "old" }]);

    await manager.leaveRoom();

    expect(manager.doc).not.toBe(previousDoc);
    expect(manager.project.size).toBe(0);
    expect(manager.chat.length).toBe(0);
    expect(manager.activity.length).toBe(0);

    previousDoc.destroy();
    dispose(manager);
  });
});
