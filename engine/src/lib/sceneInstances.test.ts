/**
 * Scene composition (Fasa 1) — resolver, cycle guards, run expansion and
 * package round-trip tests.
 */
import { describe, it, expect } from "vitest";
import {
  resolveSceneInstances,
  wouldCreateCycle,
  listEmbeddableScenes,
  sceneEmbedBlockReason,
  hasSceneInstanceNodes,
  makeVirtualInstanceId,
  SCENE_INSTANCE_MAX_DEPTH,
} from "./sceneInstances";
import { instantiateRuntimeScene } from "./runtimeSceneController";
import { compressProject, decompressProject } from "./gamePackageCompress";
import type { RenderObject } from "./types";

let idCounter = 0;
function obj(partial: Partial<RenderObject> & { name: string }): RenderObject {
  idCounter += 1;
  return {
    id: partial.id || `src${idCounter}`,
    name: partial.name,
    type: partial.type,
    sceneInstance: partial.sceneInstance,
    transform: partial.transform || { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free" },
    color: partial.color || "#888888",
    components: partial.components || [],
    children: partial.children,
    parentId: partial.parentId,
  } as RenderObject;
}

const scene = (id: string, name: string, objects: RenderObject[]) => ({ id, name, objects, variables: [] });

describe("resolveSceneInstances — fast path & purity", () => {
  it("returns the SAME array reference when the tree has no instances", () => {
    const tree = [obj({ name: "Player" }), obj({ name: "Ground" })];
    const scenes = [scene("s1", "Main", tree)];
    const result = resolveSceneInstances(scenes, "s1", tree);
    expect(result.objects).toBe(tree);
    expect(result.errors).toHaveLength(0);
    expect(result.anchors.size).toBe(0);
  });

  it("never mutates its inputs", () => {
    const uiButton = obj({ name: "Button", color: "#ff0000" });
    const uiScene = scene("ui", "UI", [uiButton]);
    const mainTree = [obj({ name: "UI (scene)", type: "scene", sceneInstance: { sceneId: "ui" } })];
    const mainScene = scene("main", "Main", mainTree);
    const scenes = [uiScene, mainScene];
    const before = JSON.stringify(scenes);
    resolveSceneInstances(scenes, "main", mainScene.objects);
    expect(JSON.stringify(scenes)).toBe(before);
  });
});

describe("resolveSceneInstances — expansion", () => {
  it("expands an instance with virtual ids, rewired parentIds and provenance tags", () => {
    const btn = obj({ id: "b1", name: "Button" });
    const label = obj({ id: "l1", name: "Label", parentId: "b1" });
    btn.children = [label];
    const uiScene = scene("ui", "UI", [btn]);
    const anchor = obj({ id: "a1", name: "UI (scene)", type: "scene", sceneInstance: { sceneId: "ui" } });
    const mainScene = scene("main", "Main", [anchor]);
    const result = resolveSceneInstances([uiScene, mainScene], "main", mainScene.objects);

    expect(result.errors).toHaveLength(0);
    expect(result.objects).toHaveLength(1);
    const resolvedAnchor = result.objects[0];
    expect(resolvedAnchor.id).toBe("a1");
    expect(resolvedAnchor.children).toHaveLength(1);

    const virtualBtn = resolvedAnchor.children![0];
    expect(virtualBtn.id).toBe(makeVirtualInstanceId("a1", "b1"));
    expect(virtualBtn.name).toBe("Button");
    expect(virtualBtn.parentId).toBe("a1");
    expect(virtualBtn._instanceOf).toBe("ui");
    expect(virtualBtn._instanceId).toBe("a1");
    expect(virtualBtn._instanceSrcId).toBe("b1");
    expect(result.anchors.get(virtualBtn.id)).toBe("a1");
    expect(result.virtualToSource.get(virtualBtn.id)).toBe("b1");

    const virtualLabel = virtualBtn.children![0];
    expect(virtualLabel.id).toBe(makeVirtualInstanceId("a1", "l1"));
    expect(virtualLabel.parentId).toBe(makeVirtualInstanceId("a1", "b1"));
  });

  it("keeps own children of the anchor AND appends expanded content", () => {
    const ownChild = obj({ id: "own1", name: "OwnChild" });
    const anchor = obj({
      id: "a1",
      name: "UI (scene)",
      type: "scene",
      sceneInstance: { sceneId: "ui" },
      children: [ownChild],
    });
    const uiScene = scene("ui", "UI", [obj({ id: "b1", name: "Button" })]);
    const mainScene = scene("main", "Main", [anchor]);
    const result = resolveSceneInstances([uiScene, mainScene], "main", mainScene.objects);
    const kids = result.objects[0].children || [];
    expect(kids.map((k) => k.name)).toEqual(["OwnChild", "Button"]);
    expect(kids[0].id).toBe("own1"); // real object keeps its id
  });

  it("applies overrides (transform merge + name + visibility)", () => {
    const btn = obj({ id: "b1", name: "Button", transform: { x: 10, y: 20, sX: 50, sY: 50, rot: 0, anchor: "free" } });
    const uiScene = scene("ui", "UI", [btn]);
    const anchor = obj({
      id: "a1",
      name: "UI",
      type: "scene",
      sceneInstance: {
        sceneId: "ui",
        overrides: {
          b1: { name: "ButtonRenamed", transform: { x: 111 }, visible: false },
        },
      },
    });
    const mainScene = scene("main", "Main", [anchor]);
    const result = resolveSceneInstances([uiScene, mainScene], "main", mainScene.objects);
    const virtualBtn = result.objects[0].children![0];
    expect(virtualBtn.name).toBe("ButtonRenamed");
    expect(virtualBtn.transform.x).toBe(111);
    expect(virtualBtn.transform.y).toBe(20); // untouched key survives
    expect(virtualBtn.transform.visible).toBe(false);
  });

  it("hidden instance (visible:false) keeps the anchor but expands nothing", () => {
    const uiScene = scene("ui", "UI", [obj({ id: "b1", name: "Button" })]);
    const anchor = obj({ id: "a1", name: "UI", type: "scene", sceneInstance: { sceneId: "ui", visible: false } });
    const mainScene = scene("main", "Main", [anchor]);
    const result = resolveSceneInstances([uiScene, mainScene], "main", mainScene.objects);
    expect(result.objects[0].children).toBeUndefined();
    expect(result.errors).toHaveLength(0);
  });

  it("expands nested instances (A embeds B, B embeds C)", () => {
    const cScene = scene("c", "C", [obj({ id: "c1", name: "Deep" })]);
    const bTree = [obj({ id: "bAnchor", name: "C", type: "scene", sceneInstance: { sceneId: "c" } })];
    const bScene = scene("b", "B", bTree);
    const aTree = [obj({ id: "aAnchor", name: "B", type: "scene", sceneInstance: { sceneId: "b" } })];
    const aScene = scene("a", "A", aTree);
    const result = resolveSceneInstances([aScene, bScene, cScene], "a", aScene.objects);
    expect(result.errors).toHaveLength(0);
    const bVirtualAnchor = result.objects[0].children![0];
    expect(bVirtualAnchor._instanceOf).toBe("b");
    const deep = bVirtualAnchor.children![0];
    expect(deep._instanceOf).toBe("c");
    expect(deep.name).toBe("Deep");
  });
});

describe("resolveSceneInstances — guards", () => {
  it("blocks self-reference with a 'self' error and empty anchor", () => {
    const tree = [
      obj({ id: "a1", name: "Me", type: "scene", sceneInstance: { sceneId: "main" } }),
    ];
    const mainScene = scene("main", "Main", tree);
    const result = resolveSceneInstances([mainScene], "main", mainScene.objects);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].kind).toBe("self");
    expect(result.objects[0].children).toBeUndefined();
  });

  it("blocks A→B→A cycles with a 'cycle' error and no crash", () => {
    const aTree = [obj({ id: "a1", name: "B", type: "scene", sceneInstance: { sceneId: "b" } })];
    const bTree = [obj({ id: "b1", name: "A", type: "scene", sceneInstance: { sceneId: "a" } })];
    const aScene = scene("a", "A", aTree);
    const bScene = scene("b", "B", bTree);
    const result = resolveSceneInstances([aScene, bScene], "b", bScene.objects);
    expect(result.errors.length).toBeGreaterThanOrEqual(1);
    expect(result.errors[0].kind).toBe("cycle");
  });

  it("reports missing source scenes and leaves an empty container", () => {
    const tree = [obj({ id: "a1", name: "Ghost", type: "scene", sceneInstance: { sceneId: "nope" } })];
    const mainScene = scene("main", "Main", tree);
    const result = resolveSceneInstances([mainScene], "main", mainScene.objects);
    expect(result.errors[0].kind).toBe("missing");
    expect(result.objects[0].children).toBeUndefined();
  });

  it("blocks runaway nesting depth", () => {
    // Build scenes s0 → s1 → ... → s(depth+1) purely through instances.
    const scenes = [];
    const DEPTH = SCENE_INSTANCE_MAX_DEPTH + 3;
    for (let i = 0; i <= DEPTH; i++) {
      const inner = i < DEPTH
        ? [obj({ id: `anchor${i}`, name: `s${i + 1}`, type: "scene", sceneInstance: { sceneId: `s${i + 1}` } })]
        : [obj({ id: `leaf`, name: "Leaf" })];
      scenes.push(scene(`s${i}`, `s${i}`, inner));
    }
    const result = resolveSceneInstances(scenes as any, "s0", (scenes as any)[0].objects);
    expect(result.errors.some((e) => e.kind === "depth")).toBe(true);
  });
});

describe("cycle helpers", () => {
  it("wouldCreateCycle detects self, direct and transitive loops", () => {
    const aTree = [obj({ id: "a1", name: "B", type: "scene", sceneInstance: { sceneId: "b" } })];
    const bTree = [obj({ id: "b1", name: "C", type: "scene", sceneInstance: { sceneId: "c" } })];
    const cTree = [obj({ id: "c1", name: "A", type: "scene", sceneInstance: { sceneId: "a" } })];
    const scenes = [scene("a", "A", aTree), scene("b", "B", bTree), scene("c", "C", cTree)];
    expect(wouldCreateCycle(scenes, "c", "c")).toBe(true); // self
    expect(wouldCreateCycle(scenes, "a", "b")).toBe(true); // b → c → a (loop)
    expect(wouldCreateCycle(scenes, "b", "c")).toBe(true); // c → a → b (loop)
  });

  it("wouldCreateCycle allows safe embeddings", () => {
    const aTree = [obj({ id: "a1", name: "B", type: "scene", sceneInstance: { sceneId: "b" } })];
    const cTree = [obj({ id: "c1", name: "Cube" })];
    const scenes = [scene("a", "A", aTree), scene("b", "B", []), scene("c", "C", cTree)];
    // a embeds b already; embedding c into a is fine (c references nothing)
    expect(wouldCreateCycle(scenes, "a", "c")).toBe(false);
    // embedding a into c would loop (a → b, no path back to c) — actually safe
    expect(wouldCreateCycle(scenes, "c", "a")).toBe(false);
  });

  it("listEmbeddableScenes flags current scene and cycles with reasons", () => {
    const aTree = [obj({ id: "a1", name: "B", type: "scene", sceneInstance: { sceneId: "b" } })];
    const scenes = [scene("a", "A", aTree), scene("b", "B", [])];
    const list = listEmbeddableScenes(scenes, "b");
    const a = list.find((s) => s.id === "a")!;
    const b = list.find((s) => s.id === "b")!;
    expect(a.disabled).toBe(true); // a embeds b → cycle
    expect(b.disabled).toBe(true); // current scene
    expect(sceneEmbedBlockReason(scenes, "b", "a")).toMatch(/loop/i);
  });
});

describe("run expansion via instantiateRuntimeScene", () => {
  it("expands instances and keeps editor objects untouched", () => {
    const btn = obj({ id: "b1", name: "PauseButton" });
    const uiScene = scene("ui", "UI", [btn]);
    const anchor = obj({ id: "a1", name: "UI", type: "scene", sceneInstance: { sceneId: "ui" } });
    const mainScene = scene("main", "Main", [anchor]);
    const registry: any = [uiScene, mainScene];
    const target = registry[1];

    const instance = instantiateRuntimeScene(target, "en", registry);
    const anchorRun = instance.objects.find((o: any) => o.id === "a1");
    expect(anchorRun).toBeTruthy();
    const virtualBtn = anchorRun.children.find((o: any) => o.name === "PauseButton");
    expect(virtualBtn).toBeTruthy();
    expect(virtualBtn.id).toBe(makeVirtualInstanceId("a1", "b1"));
    // locals/velocities initialised for virtual ids too
    expect(instance.locals[virtualBtn.id]).toEqual({});
    expect(instance.velocities.some((v: any) => v.id === virtualBtn.id)).toBe(true);
    // source scene objects were cloned, not moved
    expect(uiScene.objects[0].id).toBe("b1");
  });

  it("works without a registry (backward compatible)", () => {
    const mainScene: any = scene("main", "Main", [obj({ id: "p", name: "Player" })]);
    const instance = instantiateRuntimeScene(mainScene, "en");
    expect(instance.objects.map((o: any) => o.name)).toEqual(["Player"]);
  });
});

describe("package round-trip", () => {
  it("compressProject keeps sceneInstance and decompressProject restores it", () => {
    const uiScene = scene("ui", "UI", [obj({ id: "b1", name: "Button" })]);
    const anchor = obj({
      id: "a1",
      name: "UI",
      type: "scene",
      sceneInstance: { sceneId: "ui", visible: false },
      transform: { x: 5, y: 6, sX: 120, sY: 120, rot: 0, anchor: "free" },
    });
    const mainScene = scene("main", "Main", [anchor]);
    const project = {
      id: "p1",
      scenes: [uiScene, mainScene],
      assets: [],
      gameSettings: { appName: "T", packageName: "t", version: "1", orientation: "landscape" },
    };
    const compressed = compressProject(JSON.parse(JSON.stringify(project)));
    const mainCompressed = compressed.scenes[1].objects[0];
    expect(mainCompressed.type).toBe("scene");
    expect(mainCompressed.sceneInstance).toEqual({ sceneId: "ui", visible: false });

    const restored = decompressProject(JSON.parse(JSON.stringify(compressed)));
    const anchorRestored: any = restored.scenes[1].objects[0];
    expect(anchorRestored.sceneInstance.sceneId).toBe("ui");
    expect(anchorRestored.transform.sX).toBe(120); // decompress fills transform defaults
  });
});

describe("hasSceneInstanceNodes", () => {
  it("finds anchors at any depth and rejects plain trees", () => {
    expect(hasSceneInstanceNodes([obj({ name: "A" })])).toBe(false);
    const deep = obj({
      name: "Parent",
      children: [obj({ name: "Inst", type: "scene", sceneInstance: { sceneId: "x" } })],
    });
    expect(hasSceneInstanceNodes([deep])).toBe(true);
    expect(hasSceneInstanceNodes(undefined)).toBe(false);
  });
});
