// @vitest-environment happy-dom
/**
 * Animation-on-parent tests (USER FIX).
 *
 * Laporan user: script node yang diletak sebagai CHILD sprite main
 * animasi pada diri sendiri (node script — tiada sprite, tak nampak
 * apa-apa), bukan pada parent sprite.
 *
 * RULE v2 (USER: "ubah juga play animation bukan ke script diri sendiri,
 * sebab ia agak tak konsisten dengan velocity"):
 *
 *   1. BILA-BILA script melekat pada CHILD node (ada parentId), arahan
 *      animasi self-context main pada PARENT — tak kira komposisi komponen
 *      (script-only, script+animation, sprite+script child).
 *   2. stop_anim() / is_anim_playing() dari child → parent juga.
 *   3. self.parent.play_anim("clip") / .stop_anim() / .is_anim_playing()
 *      — method syntax pada object handle (eksplisit).
 *   4. Script pada ROOT object (tiada parent) tetap target diri sendiri —
 *      kes biasa: script pada Player animate Player.
 *   5. Escape hatch: play_anim_obj("self", "clip") dari child → node script
 *      itu sendiri (nama relativ "self" tak melalui redirect).
 */
import { describe, it, expect } from "vitest";
import { parseScript, runEvent, execBuiltinCall } from "./scriptEngine";

function makeCtx(objects: any[]) {
  return {
    globals: {} as Record<string, any>,
    locals: {} as Record<string, any>,
    objects,
    velocities: [],
    camera: {} as any,
    globalRAM: {} as any,
    storagePrefix: "test:",
    assets: [] as any[],
    animationClips: [
      { id: "clip_walk", name: "walk", frameAssetIds: [], fps: 8, loop: true },
      { id: "clip_idle", name: "idle", frameAssetIds: [], fps: 8, loop: true },
    ],
    scenes: [] as any[],
    _activeSceneId: "",
    loadSceneTarget: null as string | null,
    localization: null as any,
    activeLocale: "en",
    setLocale: (l: string) => l,
    translate: (k: string, f?: string) => f ?? k,
    waitUntil: 0,
    functions: {} as Record<string, any>,
    typewriters: {} as any,
    streamSceneQueue: [] as any[],
    loadingProgress: {} as Record<string, any>,
    streamCompleted: [] as any[],
    createdIds: [] as string[],
    runtimeErrors: [] as any[],
    audioElements: {} as Record<string, any>,
    setCameraShake: () => {},
    log: () => {},
    playSound: () => {},
    stopSound: () => {},
    pauseSound: () => {},
    resumeSound: () => {},
    setVolume: () => {},
    loopSound: () => {},
    _allObjectNames: [] as string[],
    _allSoundNames: [] as string[],
    cameraShake: { intensity: 0, until: 0 },
    objId: "script_node",
  } as any;
}

/** Sprite parent + script-only child (node Script bawah sprite). */
function makeTree() {
  const parent: any = {
    id: "sprite1", name: "Player", parentId: null,
    transform: { x: 0, y: 0, sX: 64, sY: 64, rot: 0, opacity: 1, z: 0 },
    components: [{ type: "sprite", id: "s1", color: "#ffffff" }],
    children: [],
  };
  const scriptNode: any = {
    id: "script_node", name: "Script", parentId: "sprite1",
    transform: { x: 0, y: 0, sX: 10, sY: 10, rot: 0, opacity: 1, z: 0 },
    components: [{ type: "script", id: "sc1", code: "" }],
    children: [],
  };
  parent.children.push(scriptNode);
  return { parent, scriptNode };
}

const animOf = (obj: any) => (obj.components || []).find((c: any) => c.type === "animation");

describe("play_anim — script-only child targets parent sprite", () => {
  it("play_anim('walk') installs + starts the clip on the PARENT, not the script node", () => {
    const { parent, scriptNode } = makeTree();
    const ctx = makeCtx([parent]);
    runEvent(parseScript('on run:\n    play_anim("walk")'), "event_run", ctx);
    const anim = animOf(parent);
    expect(anim).toBeDefined();
    expect(anim.playing).toBe(true);
    expect(anim.clipId).toBe("clip_walk");
    // Node script sendiri TIADA animation component.
    expect(animOf(scriptNode)).toBeUndefined();
  });

  it("stop_anim() from script-only child stops the parent's animation", () => {
    const { parent } = makeTree();
    const ctx = makeCtx([parent]);
    runEvent(parseScript('on run:\n    play_anim("walk")\n    stop_anim()'), "event_run", ctx);
    expect(animOf(parent).playing).toBe(false);
  });

  it("is_anim_playing() from script-only child reads the parent's state", () => {
    const { parent } = makeTree();
    const ctx = makeCtx([parent]);
    runEvent(parseScript('on run:\n    play_anim("walk")\n    g.check = is_anim_playing("walk")\n    g.check_idle = is_anim_playing("idle")'), "event_run", ctx);
    expect(ctx.globals.check).toBe(true);
    expect(ctx.globals.check_idle).toBe(false);
  });

  it("plain sprite-attached ROOT script still targets itself (no behavior change)", () => {
    // Object biasa: sprite + script component pada object yang SAMA (root).
    const obj: any = {
      id: "script_node", name: "Hero", parentId: null,
      transform: { x: 0, y: 0, sX: 64, sY: 64, rot: 0, opacity: 1, z: 0 },
      components: [
        { type: "sprite", id: "s1", color: "#ffffff" },
        { type: "script", id: "sc1", code: "" },
      ],
      children: [],
    };
    const ctx = makeCtx([obj]);
    runEvent(parseScript('on run:\n    play_anim("walk")'), "event_run", ctx);
    const anim = animOf(obj);
    expect(anim).toBeDefined();
    expect(anim.playing).toBe(true);
  });

  it("RULE v2: sprite+script CHILD targets the PARENT, not itself", () => {
    // Child sprite yang turut bawa script — bare play_anim() kena main
    // pada parent (bukan pada child sprite itu). Escape hatch: self.play_anim().
    const parent: any = {
      id: "sprite1", name: "Enemy", parentId: null,
      transform: { x: 0, y: 0, sX: 64, sY: 64, rot: 0, opacity: 1, z: 0 },
      components: [{ type: "sprite", id: "s1", color: "#ffffff" }],
      children: [],
    };
    const child: any = {
      id: "script_node", name: "Eye", parentId: "sprite1",
      transform: { x: 0, y: 0, sX: 16, sY: 16, rot: 0, opacity: 1, z: 0 },
      components: [
        { type: "sprite", id: "s2", color: "#ff0000" },
        { type: "script", id: "sc1", code: "" },
      ],
      children: [],
    };
    parent.children.push(child);
    const ctx = makeCtx([parent]);
    runEvent(parseScript('on run:\n    play_anim("walk")'), "event_run", ctx);
    expect(animOf(parent)?.playing).toBe(true);
    expect(animOf(parent)?.clipId).toBe("clip_walk");
    expect(animOf(child)).toBeUndefined();
  });

  it("RULE v2: script+animation CHILD (guide lama: attach Animation pada node script) → parent", () => {
    // Kes user sebenar: node script yang di-attach komponen Animation
 // (bukan script-only lagi) — redirect lama terlepas kes ni.
    const parent: any = {
      id: "sprite1", name: "Boss", parentId: null,
      transform: { x: 0, y: 0, sX: 64, sY: 64, rot: 0, opacity: 1, z: 0 },
      components: [{ type: "sprite", id: "s1", color: "#ffffff" }],
      children: [],
    };
    const scriptNode: any = {
      id: "script_node", name: "Script", parentId: "sprite1",
      transform: { x: 0, y: 0, sX: 10, sY: 10, rot: 0, opacity: 1, z: 0 },
      components: [
        { type: "script", id: "sc1", code: "" },
        { type: "animation", id: "an1", clipId: "", fps: 12, playing: false, loop: true, speed: 1 },
      ],
      children: [],
    };
    parent.children.push(scriptNode);
    const ctx = makeCtx([parent]);
    runEvent(parseScript('on run:\n    play_anim("walk")\n    g.check = is_anim_playing("walk")\n    stop_anim()\n    g.after = is_anim_playing("walk")'), "event_run", ctx);
    // Animasi dipasang pada PARENT, bukan pada node script.
    expect(animOf(scriptNode)?.clipId || "").toBe("");
    expect(animOf(parent)?.clipId).toBe("clip_walk");
    expect(ctx.globals.check).toBe(true);
    expect(ctx.globals.after).toBe(false);
  });

  it("escape hatch: play_anim_obj('self', clip) dari child → node script itu sendiri", () => {
    const { parent, scriptNode } = makeTree();
    const ctx = makeCtx([parent]);
    runEvent(parseScript('on run:\n    play_anim_obj("self", "walk")'), "event_run", ctx);
    // "self" resolve ke object skrip — TANPA redirect.
    expect(animOf(scriptNode)?.playing).toBe(true);
    expect(animOf(parent)).toBeUndefined();
  });

  it("bytecode VM path (execBuiltinCall) juga redirect child → parent", () => {
    // Editor preview + exported games guna bytecode VM yang delegate ke
    // execBuiltinCall → execCall. Redirect mesti sama pada kedua-dua path.
    const { parent, scriptNode } = makeTree();
    const ctx = makeCtx([parent]);
    execBuiltinCall("play_anim", ["walk"], {}, ctx);
    expect(animOf(parent)?.playing).toBe(true);
    expect(animOf(scriptNode)).toBeUndefined();
  });

  it("nested child script → immediate parent (bukan root)", () => {
    const root: any = {
      id: "root", name: "Root", parentId: null,
      transform: { x: 0, y: 0, sX: 32, sY: 32, rot: 0, opacity: 1, z: 0 },
      components: [{ type: "sprite", id: "s0", color: "#ffffff" }],
      children: [],
    };
    const mid: any = {
      id: "mid", name: "Mid", parentId: "root",
      transform: { x: 0, y: 0, sX: 32, sY: 32, rot: 0, opacity: 1, z: 0 },
      components: [{ type: "sprite", id: "sm", color: "#ffffff" }],
      children: [],
    };
    const deep: any = {
      id: "script_node", name: "Script", parentId: "mid",
      transform: { x: 0, y: 0, sX: 10, sY: 10, rot: 0, opacity: 1, z: 0 },
      components: [{ type: "script", id: "sc1", code: "" }],
      children: [],
    };
    root.children.push(mid);
    mid.children.push(deep);
    const ctx = makeCtx([root]);
    runEvent(parseScript('on run:\n    play_anim("walk")'), "event_run", ctx);
    expect(animOf(mid)?.playing).toBe(true);
    expect(animOf(root)).toBeUndefined();
  });
});

describe("self.parent.play_anim() — method syntax on object handles", () => {
  it("self.parent.play_anim('walk') plays on the parent", () => {
    const { parent } = makeTree();
    const ctx = makeCtx([parent]);
    runEvent(parseScript('on run:\n    self.parent.play_anim("walk")'), "event_run", ctx);
    expect(animOf(parent)?.playing).toBe(true);
  });

  it("self.parent.stop_anim() + is_anim_playing work as methods", () => {
    const { parent } = makeTree();
    const ctx = makeCtx([parent]);
    runEvent(parseScript('on run:\n    self.parent.play_anim("walk")\n    g.was = self.parent.is_anim_playing("walk")\n    self.parent.stop_anim()\n    g.now = self.parent.is_anim_playing("walk")'), "event_run", ctx);
    expect(ctx.globals.was).toBe(true);
    expect(ctx.globals.now).toBe(false);
  });

  it("kwargs (loop=False, speed) pass through the method form", () => {
    const { parent } = makeTree();
    const ctx = makeCtx([parent]);
    runEvent(parseScript('on run:\n    self.parent.play_anim("walk", loop=False, speed=2)'), "event_run", ctx);
    const anim = animOf(parent);
    expect(anim.loop).toBe(false);
    expect(anim.speed).toBe(2);
  });

  it("self.parent(2).play_anim() reaches the grandparent", () => {
    const grand: any = {
      id: "grand", name: "Root", parentId: null,
      transform: { x: 0, y: 0, sX: 32, sY: 32, rot: 0, opacity: 1, z: 0 },
      components: [{ type: "sprite", id: "s0", color: "#ffffff" }],
      children: [],
    };
    const { parent, scriptNode } = makeTree();
    grand.children.push(parent);
    parent.parentId = "grand"; // method parent(n) berjalan melalui parentId
    const ctx = makeCtx([grand]);
    void scriptNode;
    runEvent(parseScript('on run:\n    self.parent(2).play_anim("walk")'), "event_run", ctx);
    expect(animOf(grand)?.playing).toBe(true);
  });
});
