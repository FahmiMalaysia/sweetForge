/**
 * protocol.test.ts — unit tests for the teamwork wire protocol and the
 * delta-aware project sync. Runs under vitest (`npm run test`).
 */
import { describe, it, expect, vi } from "vitest";
import * as Y from "yjs";
import {
  MSG,
  encodeFrame,
  decodeFrame,
  buildFrames,
  ChunkAssembler,
  encodeTimestamp,
  decodeTimestamp,
  DEFAULT_CHUNK_SIZE,
} from "./protocol";
import {
  publishProjectDelta,
  readRemoteProject,
  PROJECT_KEYS,
  publishFieldPatches,
  readFieldPatches,
  cheapArrayFingerprint,
  cheapScenesFingerprint,
  clearProject,
  diffObjectFields,
  setAtPath,
  stringTrimOp,
} from "./project-sync";

describe("protocol framing", () => {
  it("round-trips a typed frame", () => {
    const payload = new Uint8Array([9, 8, 7, 6]);
    const frame = encodeFrame(MSG.YJS_UPDATE, payload);
    const decoded = decodeFrame(frame);
    expect(decoded?.type).toBe(MSG.YJS_UPDATE);
    expect(Array.from(decoded!.payload)).toEqual([9, 8, 7, 6]);
  });

  it("chunks and reassembles a large payload losslessly", () => {
    const big = new Uint8Array(50 * 1024);
    for (let i = 0; i < big.length; i++) big[i] = i & 0xff;

    const frames = buildFrames(MSG.STATE_SYNC, big, DEFAULT_CHUNK_SIZE);
    expect(frames.length).toBeGreaterThan(1);

    const assembler = new ChunkAssembler();
    let result: Uint8Array | null = null;
    for (const f of frames) {
      expect(f[0]).toBe(MSG.CHUNK);
      expect(f.length).toBeLessThanOrEqual(16 * 1024);
      const senderClientId = new DataView(f.buffer, f.byteOffset, f.byteLength).getUint32(1);
      const messageId = new DataView(f.buffer, f.byteOffset, f.byteLength).getUint32(5);
      const chunkIndex = (f[9] << 8) | f[10];
      const totalChunks = (f[11] << 8) | f[12];
      const assembled = assembler.push(senderClientId, messageId, chunkIndex, totalChunks, f.subarray(13));
      if (assembled) result = assembled;
    }
    expect(result).not.toBeNull();
    expect(result!.length).toBe(big.length);
    expect(Array.from(result!)).toEqual(Array.from(big));
  });

  it("keeps interleaved chunk streams from different senders separate", () => {
    const senderA = 101;
    const senderB = 202;
    const payloadA = new Uint8Array(40 * 1024).fill(0x41);
    const payloadB = new Uint8Array(40 * 1024).fill(0x42);
    const framesA = buildFrames(MSG.STATE_SYNC, payloadA, DEFAULT_CHUNK_SIZE, senderA);
    const framesB = buildFrames(MSG.STATE_SYNC, payloadB, DEFAULT_CHUNK_SIZE, senderB);
    // Different processes can both start their local counter at the same ID.
    const sharedMessageId = new DataView(framesA[0].buffer, framesA[0].byteOffset).getUint32(5);
    for (const frame of framesB) {
      new DataView(frame.buffer, frame.byteOffset, frame.byteLength).setUint32(5, sharedMessageId);
    }
    const assembler = new ChunkAssembler();
    const completed = new Map<number, Uint8Array>();

    // Deliver alternating frames to simulate two peers' large snapshots
    // arriving over the room relay at the same time.
    for (let i = 0; i < Math.max(framesA.length, framesB.length); i++) {
      for (const frame of [framesA[i], framesB[i]]) {
        if (!frame) continue;
        const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
        const senderId = view.getUint32(1);
        const messageId = view.getUint32(5);
        const result = assembler.push(
          senderId,
          messageId,
          (frame[9] << 8) | frame[10],
          (frame[11] << 8) | frame[12],
          frame.subarray(13),
        );
        if (result) completed.set(senderId, result);
      }
    }

    expect(Array.from(completed.get(senderA) ?? [])).toEqual(Array.from(payloadA));
    expect(Array.from(completed.get(senderB) ?? [])).toEqual(Array.from(payloadB));
  });

  it("round-trips epoch timestamps (> 2^32)", () => {
    const ts = Date.now();
    expect(decodeTimestamp(encodeTimestamp(ts))).toBe(ts);
  });
});

describe("project sync (delta v2 — granular)", () => {
  it("publishes only changed keys (granular)", () => {
    const doc = new Y.Doc();
    const project = doc.getMap("project");
    const lastPublished = new Map<string, string>();

    const snap1 = {
      scenes: [{ id: "s1", objects: [] }],
      assets: [{ id: "a1", url: "data:image/png;base64,AAA" }],
      gameSettings: { gravity: 9.8 },
    };
    const r1 = publishProjectDelta(project, 1, snap1, lastPublished);
    expect(r1.changed.sort()).toEqual(["a:a1", "gameSettings", "s:s1"].sort());

    // Second publish with an object ADDED → object key + scene meta
    // (meta carries the objectIds order, so it changes too — but meta is
    // tiny: id list only, never the object payloads).
    const snap2 = {
      ...snap1,
      scenes: [{ id: "s1", objects: [{ type: "node", id: "n1" }] }],
    };
    const r2 = publishProjectDelta(project, 1, snap2, lastPublished);
    expect(r2.changed.sort()).toEqual(["s:s1", "s:s1:o:n1"].sort());
  });

  it("OPTIMUM: moving ONE object in a large scene sends only that object key", () => {
    const doc = new Y.Doc();
    const project = doc.getMap("project");
    const last = new Map<string, string>();

    const objects = Array.from({ length: 40 }, (_, i) => ({
      type: "node",
      id: `obj${i}`,
      name: `Box ${i}`,
      transform: { x: i * 10, y: 0, rotation: 0 },
      components: [{ type: "script", code: `// script ${i}\n"x".repeat(200)` }],
    }));
    const scene = { id: "s1", name: "Scene 1", objects };
    const r1 = publishProjectDelta(project, 1, { scenes: [scene] }, last);
    expect(r1.changed.length).toBe(41); // 1 meta + 40 objects

    // Move ONE object (immutable update, like setScenes does).
    const movedObjects = objects.map((o, i) =>
      i === 10 ? { ...o, transform: { ...o.transform, x: 999 } } : o,
    );
    const r2 = publishProjectDelta(
      project,
      1,
      { scenes: [{ ...scene, objects: movedObjects }] },
      last,
    );
    expect(r2.changed).toEqual(["s:s1:o:obj10"]);
    expect(r2.sizeKB).toBeLessThan(5); // tiny delta, not the whole scene

    // Rename the scene → only the meta key changes.
    const r3 = publishProjectDelta(
      project,
      1,
      { scenes: [{ ...scene, name: "Renamed", objects: movedObjects }] },
      last,
    );
    expect(r3.changed).toEqual(["s:s1"]);
  });

  it("deletes granular keys when objects/scenes/items are removed", () => {
    const doc = new Y.Doc();
    const project = doc.getMap("project");
    const last = new Map<string, string>();

    publishProjectDelta(
      project,
      1,
      {
        scenes: [
          { id: "s1", objects: [{ id: "n1" }, { id: "n2" }] },
          { id: "s2", objects: [{ id: "m1" }] },
        ],
        assets: [{ id: "a1" }, { id: "a2" }],
      },
      last,
    );
    expect(project.size).toBe(7); // 2 meta + 3 objects + 2 assets

    // Delete object n2, whole scene s2 and asset a1.
    const r = publishProjectDelta(
      project,
      1,
      {
        scenes: [{ id: "s1", objects: [{ id: "n1" }] }],
        assets: [{ id: "a2" }],
      },
      last,
    );
    expect(r.changed.sort()).toEqual(["a:a1", "s:s1", "s:s1:o:n2", "s:s2", "s:s2:o:m1"].sort());
    expect(project.size).toBe(3); // s:s1 + s:s1:o:n1 + a:a2

    const res = readRemoteProject(project, 2); // another peer reads
    const scenes = (res.snapshot as any)?.scenes;
    expect(scenes).toEqual([{ id: "s1", objects: [{ id: "n1" }] }]);
  });

  it("per-item assets: adding a second asset sends only the new item", () => {
    const doc = new Y.Doc();
    const project = doc.getMap("project");
    const last = new Map<string, string>();

    publishProjectDelta(project, 1, { assets: [{ id: "a1", url: "data:x,AAA" }] }, last);
    const r = publishProjectDelta(
      project,
      1,
      { assets: [{ id: "a1", url: "data:x,AAA" }, { id: "a2", url: "data:x,BBB" }] },
      last,
    );
    expect(r.changed).toEqual(["a:a2"]);
  });

  it("partial snapshot without scenes never deletes remote scene keys", () => {
    const doc = new Y.Doc();
    const project = doc.getMap("project");
    const last = new Map<string, string>();

    publishProjectDelta(project, 2, { scenes: [{ id: "s1", objects: [] }] }, new Map());
    // Local peer publishes only assets — must not wipe peer 2's scenes.
    publishProjectDelta(project, 1, { assets: [{ id: "a1" }] }, last);
    expect(project.has("s:s1")).toBe(true);

    const res = readRemoteProject(project, 1);
    expect((res.snapshot as any)?.scenes).toBeDefined();
    expect((res.snapshot as any)?.assets).toBeUndefined(); // own echo excluded
  });

  it("merges remote sections and ignores own echoes", () => {
    const doc = new Y.Doc();
    const project = doc.getMap("project");

    // Peer 2 (remote) writes scenes + gameSettings.
    const remoteLast = new Map<string, string>();
    publishProjectDelta(project, 2, { scenes: [{ id: "x" }], gameSettings: { g: 1 } }, remoteLast);
    // Peer 1 (local) writes assets.
    const localLast = new Map<string, string>();
    publishProjectDelta(project, 1, { assets: [{ id: "a" }] }, localLast);

    const res = readRemoteProject(project, 1);
    expect(res.snapshot).not.toBeNull();
    // Local's own "assets" write is excluded; remote sections are included.
    expect((res.snapshot as Record<string, unknown>).scenes).toBeDefined();
    expect((res.snapshot as Record<string, unknown>).assets).toBeUndefined();
  });

  it("rebuilds a mixed-peer scene without dropping anyone's objects", () => {
    const doc = new Y.Doc();
    const project = doc.getMap("project");

    // Host (peer 1) creates a scene with two objects.
    publishProjectDelta(
      project,
      1,
      { scenes: [{ id: "s1", name: "S", objects: [{ id: "h1" }, { id: "h2" }] }] },
      new Map(),
    );
    // Client (peer 2) last wrote object h2 (its own edit).
    publishProjectDelta(
      project,
      2,
      { scenes: [{ id: "s1", name: "S", objects: [{ id: "h1" }, { id: "h2", x: 5 }] }] },
      new Map(),
    );

    // Host reads: h2 key is client-owned → scene must include BOTH objects.
    const res = readRemoteProject(project, 1);
    const scenes = (res.snapshot as any)?.scenes;
    expect(scenes?.length).toBe(1);
    expect(scenes[0].objects.map((o: any) => o.id).sort()).toEqual(["h1", "h2"]);
  });

  it("invalidates remote snapshots when same-peer writes share a millisecond timestamp", () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(123456789);
    const doc = new Y.Doc();
    const project = doc.getMap("project");
    const last = new Map<string, string>();

    try {
      publishProjectDelta(project, 2, { scenes: [{ id: "s", name: "first" }] }, last);
      const first = readRemoteProject(project, 1);
      publishProjectDelta(project, 2, { scenes: [{ id: "s", name: "second" }] }, last);
      const second = readRemoteProject(project, 1);

      expect(second.fingerprint).not.toBe(first.fingerprint);
      expect(second.snapshot?.scenes).toEqual([{ id: "s", name: "second", objects: [] }]);
    } finally {
      now.mockRestore();
      doc.destroy();
    }
  });

  it("returns null when there is no remote data", () => {
    const doc = new Y.Doc();
    const project = doc.getMap("project");
    const last = new Map<string, string>();
    publishProjectDelta(project, 1, { scenes: [{ id: "y" }] }, last);
    const res = readRemoteProject(project, 1);
    expect(res.snapshot).toBeNull();
    expect(res.fingerprint).toBe("");
  });

  it("clearProject removes sections and granular keys", () => {
    const doc = new Y.Doc();
    const project = doc.getMap("project");
    const last = new Map<string, string>();
    publishProjectDelta(
      project,
      1,
      { scenes: [{ id: "s1", objects: [{ id: "n1" }] }], assets: [{ id: "a1" }] },
      last,
    );
    expect(project.size).toBeGreaterThan(0);
    clearProject(project);
    expect(project.size).toBe(0);
  });

  it("syncs every PROJECT_KEYS section", () => {
    expect(PROJECT_KEYS).toContain("scenes");
    expect(PROJECT_KEYS).toContain("assets");
    expect(PROJECT_KEYS).toContain("gameSettings");
  });

  it("cheapScenesFingerprint is cheap and detects object/scene changes", () => {
    const s1 = [{ id: "s1", objects: [{ id: "n1", transform: { x: 1 } }] }];
    const fp1 = cheapScenesFingerprint(s1);
    expect(cheapScenesFingerprint([{ id: "s1", objects: [{ id: "n1", transform: { x: 1 } }] }])).toBe(fp1);
    expect(cheapScenesFingerprint([{ id: "s1", objects: [{ id: "n1", transform: { x: 2 } }] }])).not.toBe(fp1);
    expect(cheapScenesFingerprint([{ id: "s1", objects: [] }])).not.toBe(fp1);
    expect(cheapScenesFingerprint([{ id: "s1", name: "renamed", objects: [{ id: "n1", transform: { x: 1 } }] }])).not.toBe(fp1);
  });
});

describe("field patches (command system) + cheap fingerprints", () => {
  it("diffs only changed fields (name change → one command)", () => {
    const prev = { name: "A", transform: { x: 10, y: 20 } };
    const next = { name: "batu A", transform: { x: 10, y: 20 } };
    const patches = diffObjectFields(prev, next, "scene_1", "A");
    expect(patches.length).toBe(1);
    expect(patches[0].path).toBe("name");
    expect(patches[0].value).toBe("batu A");
  });

  it("diffs nested fields (transform.x change → one command)", () => {
    const prev = { name: "A", transform: { x: 10, y: 20 } };
    const next = { name: "A", transform: { x: 42, y: 20 } };
    const patches = diffObjectFields(prev, next, "s", "A");
    expect(patches.length).toBe(1);
    expect(patches[0].path).toBe("transform.x");
    expect(patches[0].value).toBe(42);
  });

  it("diffs COMPONENT fields inside properties (components.N.x)", () => {
    const prev = {
      name: "A",
      components: [
        { type: "physics", speed: 5, gravity: 9.8 },
        { type: "script", code: "run()" },
      ],
    };
    const next = {
      name: "A",
      components: [
        { type: "physics", speed: 12, gravity: 9.8 }, // only speed changed
        { type: "script", code: "run()" },
      ],
    };
    const patches = diffObjectFields(prev, next, "s", "A");
    expect(patches.length).toBe(1);
    expect(patches[0].path).toBe("components.0.speed");
    expect(patches[0].value).toBe(12);
  });

  it("diffs a component property deep inside an array of components", () => {
    const prev = { name: "A", components: [{ id: "c1", props: { alpha: 0.5 } }] };
    const next = { name: "A", components: [{ id: "c1", props: { alpha: 0.9 } }] };
    const patches = diffObjectFields(prev, next, "s", "A");
    expect(patches.length).toBe(1);
    expect(patches[0].path).toBe("components.0.props.alpha");
    expect(patches[0].value).toBe(0.9);
  });

  it("large code strings become a tiny op, not the whole string", () => {
    const prev = { components: [{ type: "script", code: "a".repeat(5000) }] };
    const next = { components: [{ type: "script", code: "a".repeat(5000) + "NEW" }] };
    const patches = diffObjectFields(prev, next, "s", "A");
    expect(patches.length).toBe(1);
    expect(patches[0].path).toBe("components.0.code");
    expect(patches[0].op).toBeTruthy();
    expect(patches[0].op!.insert).toBe("NEW"); // 3 chars, not 5003
    expect(patches[0].value).toBeUndefined();
  });

  it("applies a field patch to the right object field", () => {
    const objects = [
      { id: "A", name: "old", transform: { x: 0 } },
      { id: "B", name: "keep", transform: { x: 0 } },
    ];
    const patch = { sceneId: "s", objectId: "A", path: "name", value: "batu A", peerId: 9, ts: 1 };
    const next = objects.map((o) => (o.id === "A" ? setAtPath(o, patch.path, patch) : o));
    expect(next[0].name).toBe("batu A");
    expect(next[1].name).toBe("keep");
    expect(next[0].transform.x).toBe(0);
  });

  it("applies a string op patch", () => {
    const obj = { id: "A", components: [{ code: "hello world" }] };
    const op = stringTrimOp("hello world", "hello brave world");
    const next = setAtPath(obj, "components.0.code", {
      sceneId: "s", objectId: "A", path: "components.0.code", op, peerId: 1, ts: 1,
    });
    expect(next.components[0].code).toBe("hello brave world");
  });

  it("string op is a no-op (same ref) when base mismatches", () => {
    const obj = { id: "A", code: "CHANGED ALREADY" };
    const op = { start: 0, deleteCount: 5, insert: "x", baseLen: 999 };
    const next = setAtPath(obj, "code", {
      sceneId: "s", objectId: "A", path: "code", op, peerId: 1, ts: 1,
    });
    expect(next).toBe(obj); // unchanged reference — no re-render, no echo
    expect(next.code).toBe("CHANGED ALREADY");
  });

  it("publishes + reads field patches, ignoring own echoes", () => {
    const doc = new Y.Doc();
    publishFieldPatches(doc, [
      { sceneId: "scene_1", objectId: "A", path: "name", value: "batu A", peerId: 1, ts: 1 },
      { sceneId: "scene_1", objectId: "B", path: "transform.x", value: 5, peerId: 2, ts: 2 },
    ]);
    const fromPeer1 = readFieldPatches(doc, 1);
    expect(fromPeer1.length).toBe(1); // only peer 2's patch
    expect(fromPeer1[0].path).toBe("transform.x");
  });

  it("overwrites the same field slot (no unbounded growth)", () => {
    const doc = new Y.Doc();
    publishFieldPatches(doc, [
      { sceneId: "s", objectId: "A", path: "name", value: "v1", peerId: 2, ts: 1 },
      { sceneId: "s", objectId: "A", path: "name", value: "v2", peerId: 2, ts: 2 },
    ]);
    const patches = readFieldPatches(doc, 1);
    const forName = patches.filter((p) => p.path === "name");
    expect(forName.length).toBe(1);
    expect(forName[0].value).toBe("v2");
  });

  it("cheap fingerprint stays cheap and detects id/count changes", () => {
    const big = [{ id: "a", url: "x".repeat(100000) }];
    const fp1 = cheapArrayFingerprint(big);
    expect(fp1).toContain("a:url:100000");

    // Different data with the same id and length must still be detected.
    expect(cheapArrayFingerprint([{ id: "a", url: "y".repeat(100000) }])).not.toBe(fp1);

    // Identical content remains stable; a changed id is also detected.
    expect(cheapArrayFingerprint([{ id: "a", url: "x".repeat(100000) }])).toBe(fp1);
    expect(cheapArrayFingerprint([{ id: "b", url: "x".repeat(100000) }])).not.toBe(fp1);
  });

  it("publishProjectDelta skips unchanged blob items via fingerprint", () => {
    const doc = new Y.Doc();
    const project = doc.getMap("project");
    const last = new Map<string, string>();

    const snap1 = { scenes: [{ id: "s1", objects: [] }], assets: [{ id: "a1", url: "data:image/png;base64,AAAA" }] };
    const r1 = publishProjectDelta(project, 1, snap1, last);
    expect(r1.changed.sort()).toEqual(["a:a1", "s:s1"].sort());

    // Same-length asset bytes changed + a new object (meta order changes too).
    const snap2 = {
      scenes: [{ id: "s1", objects: [{ type: "node", id: "n1" }] }],
      assets: [{ id: "a1", url: "data:image/png;base64,BBBB" }],
    };
    const r2 = publishProjectDelta(project, 1, snap2, last);
    expect(r2.changed.sort()).toEqual(["a:a1", "s:s1", "s:s1:o:n1"].sort());
  });
});
