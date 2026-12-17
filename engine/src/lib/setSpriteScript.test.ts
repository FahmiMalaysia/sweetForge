import { describe, expect, it } from "vitest";
import { parseScript, runEvent } from "./scriptEngine";

function makeCtx(objects: any[], assets: any[]) {
  return {
    globals: { _allObjectNames: objects.map((o) => o.name) } as Record<string, any>,
    locals: {} as Record<string, any>,
    objects,
    velocities: [] as any[],
    camera: {} as any,
    globalRAM: {} as any,
    storagePrefix: "test:",
    assets,
    animationClips: [] as any[],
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
    _allObjectNames: objects.map((o) => o.name),
    _allSoundNames: [],
    cameraShake: { intensity: 0, until: 0 },
    objId: objects[0]?.id || "",
  } as any;
}

describe("set_sprite & set_sprite_obj API", () => {
  const assets = [
    { id: "a1", name: "hero_jump.png", url: "data:image/png;base64,JUMP" },
    { id: "a2", name: "door_open.png", url: "data:image/png;base64,DOOR" },
  ];

  it("switches self sprite by asset name (with or without extension) and clears frameRect", () => {
    const hero = {
      id: "hero", name: "hero",
      components: [{ type: "sprite", id: "s1", color: "#fff", assetUrl: "data:image/png;base64,IDLE", frameRect: { x: 0, y: 0, w: 16, h: 16 } }],
      transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0 }, children: [],
    };
    const ctx = makeCtx([hero], assets);
    runEvent(parseScript('on run:\n    set_sprite("hero_jump", color="#ff0000", tint=True, stretch=True)'), "event_run", ctx);
    const sp = hero.components[0] as any;
    expect(sp.assetUrl).toBe("data:image/png;base64,JUMP");
    expect(sp.frameRect).toBeNull();
    expect(sp.color).toBe("#ff0000");
    expect(sp.tint).toBe(true);
    expect(sp.stretch).toBe(true);
    expect(ctx.runtimeErrors).toHaveLength(0);
  });

  it("switches another object's sprite via set_sprite_obj and reports English warning for missing asset", () => {
    const hero = { id: "hero", name: "hero", components: [{ type: "sprite", id: "s1", color: "#fff" }], transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0 }, children: [] };
    const door = { id: "door", name: "Door", components: [{ type: "sprite", id: "s2", color: "#888" }], transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0 }, children: [] };
    const ctx = makeCtx([hero, door], assets);
    runEvent(parseScript('on run:\n    set_sprite_obj("Door", "door_open.png")\n    set_sprite("missing_pic.png")'), "event_run", ctx);
    expect((door.components[0] as any).assetUrl).toBe("data:image/png;base64,DOOR");
    expect(ctx.runtimeErrors.some((e: any) => e.msg.includes('image asset "missing_pic.png" not found in Resources'))).toBe(true);
  });
});
