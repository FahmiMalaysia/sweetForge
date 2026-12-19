/**
 * RELATIVE REFS — "self" / "parent" / "grandparent" / "parent.parent"
 *
 * User feedback: syntax `self.parent.play_anim("walk")` rasa TAK konsisten
 * dengan gaya command lain macam velocity / velocity_obj("player", ...).
 * Fix: SEMUA command *_obj (dan rujukan nama dalam expression) kini terima
 * nama relativ yang resolve dari object skrip semasa (ctx.objId) — gaya
 * sama macam velocity_obj:
 *
 *   play_anim_obj("parent", "walk")
 *   velocity_obj("parent", vx=100)
 *   position_obj("grandparent", x=200)
 *   stop_anim_obj("parent")
 *   is_anim_playing("parent", "walk")
 */
import { describe, expect, it, vi } from "vitest";
import { parseScript, runEvent, type Ctx } from "./scriptEngine";

function makeCtx(): Ctx {
  // Structure: World → Boss (sprite) → Sfx (script-only child)
  // Script terpasang pada Sfx (objId = "sfx") — "parent" mesti resolve ke Boss.
  const sfx = {
    id: "sfx", name: "Sfx", parentId: "boss",
    transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0, opacity: 1 },
    color: "#fff", components: [{ type: "script", id: "sc1" }], props: {}, children: [],
  };
  const boss = {
    id: "boss", name: "Boss", parentId: "world",
    transform: { x: 50, y: 50, sX: 2, sY: 2, rot: 0, opacity: 1 },
    color: "#ff0000", components: [{ type: "sprite", id: "sp_boss", color: "#ff0000" }],
    props: { hp: 100 }, children: [sfx],
  };
  const world = {
    id: "world", name: "World", parentId: null,
    transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0, opacity: 1 },
    color: "#fff", components: [], props: {}, children: [boss],
  };
  return {
    globals: {}, locals: {}, allLocals: {},
    objects: [world], inactiveObjects: [],
    velocities: [],
    objId: "sfx",
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    globalRAM: {}, storagePrefix: "test:", assets: [],
    animationClips: [{ id: "clip_walk", name: "walk", loop: true, fps: 12 }],
    scenes: [], loadSceneTarget: null, streamSceneQueue: [], loadingProgress: {},
    streamCompleted: [], createdIds: [], waitUntil: 0, functions: {},
    log: vi.fn(), playSound: vi.fn(),
  } as any;
}

describe("relative refs: *_obj commands accept \"parent\" / \"self\" / \"grandparent\"", () => {
  it("play_anim_obj(\"parent\", \"walk\") plays animation on the PARENT sprite", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    play_anim_obj(\"parent\", \"walk\")"), "event_run", ctx);
    const boss = (ctx.objects as any)[0].children[0];
    const anim = boss.components.find((c: any) => c.type === "animation");
    expect(anim).toBeTruthy();
    expect(anim.playing).toBe(true);
    expect(anim.clipId).toBe("clip_walk");
    // Script node sendiri TAK main apa-apa
    const sfx = boss.children[0];
    expect((sfx.components || []).some((c: any) => c.type === "animation")).toBe(false);
  });

  it("velocity_obj(\"parent\", vx=100) sets velocity on the parent — same style as velocity_obj(\"name\")", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    velocity_obj(\"parent\", vx=100, vy=-50)"), "event_run", ctx);
    const vel = (ctx.velocities as any[]).find((v: any) => v.id === "boss");
    expect(vel).toBeTruthy();
    expect(vel.vx).toBe(100);
    expect(vel.vy).toBe(-50);
  });

  it("velocity_obj(\"parent\") GET returns parent velocity", () => {
    const ctx = makeCtx();
    (ctx.velocities as any[]).push({ id: "boss", vx: 7, vy: 8, vrot: 0 });
    runEvent(parseScript("on run:\n    l.v = velocity_obj(\"parent\")"), "event_run", ctx);
    expect((ctx.locals as any).v.vx).toBe(7);
    expect((ctx.locals as any).v.vy).toBe(8);
  });

  it("transform_obj(\"parent\", x=200) moves the parent", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    transform_obj(\"parent\", x=200)"), "event_run", ctx);
    const boss = (ctx.objects as any)[0].children[0];
    expect(boss.transform.x).toBe(200);
  });

  it("stop_anim_obj(\"parent\") + is_anim_playing(\"parent\", \"walk\")", () => {
    const ctx = makeCtx();
    runEvent(parseScript(
      "on run:\n    play_anim_obj(\"parent\", \"walk\")\n    l.before = is_anim_playing(\"parent\", \"walk\")\n    stop_anim_obj(\"parent\")\n    l.after = is_anim_playing(\"parent\", \"walk\")"
    ), "event_run", ctx);
    expect((ctx.locals as any).before).toBe(true);
    expect((ctx.locals as any).after).toBe(false);
  });

  it("\"grandparent\" dan chain \"parent.parent\" resolve 2 tingkat ke atas", () => {
    const ctx = makeCtx();
    runEvent(parseScript(
      "on run:\n    l.g1 = transform_obj(\"grandparent\")[\"x\"]\n    l.g2 = transform_obj(\"parent.parent\")[\"x\"]"
    ), "event_run", ctx);
    expect((ctx.locals as any).g1).toBe(0); // World x
    expect((ctx.locals as any).g2).toBe(0);
  });

  it("bare `parent` identifier resolves ke parent object dalam expression", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    l.name = parent.name\n    l.px = parent.x"), "event_run", ctx);
    expect((ctx.locals as any).name).toBe("Boss");
    expect((ctx.locals as any).px).toBe(50);
  });

  it("nama relativ ikut skrip OWNER — 2 skrip pada clone berbeza dapat parent masing-masing", () => {
    // Boss1 (clone) dan Boss2, tiada object bernama "Boss" global —
    // "parent" tetap resolve ikut object skrip masing-masing.
    const ctx = makeCtx();
    const boss2 = JSON.parse(JSON.stringify((ctx.objects as any)[0].children[0]));
    boss2.id = "boss2"; boss2.name = "Boss2";
    const sfx2 = JSON.parse(JSON.stringify(boss2.children[0]));
    sfx2.id = "sfx2"; sfx2.parentId = "boss2";
    boss2.children = [sfx2];
    (ctx.objects as any)[0].children.push(boss2);
    runEvent(parseScript("on run:\n    velocity_obj(\"parent\", vx=11)"), "event_run", ctx);
    // ctx.objId masih "sfx" → hanya boss yang dapat velocity
    expect((ctx.velocities as any[]).find((v: any) => v.id === "boss")?.vx).toBe(11);
    expect((ctx.velocities as any[]).find((v: any) => v.id === "boss2")).toBeUndefined();
  });

  it("self merujuk object skrip sendiri (script-only child)", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    l.px = transform_obj(\"self\")[\"x\"]\n    l.bx = transform_obj(\"parent\")[\"x\"]"), "event_run", ctx);
    expect((ctx.locals as any).px).toBe(0);   // Sfx x
    expect((ctx.locals as any).bx).toBe(50);  // Boss x
  });

  it("nama object biasa masih jalan — tiada regresi", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    l.x = transform_obj(\"Boss\")[\"x\"]"), "event_run", ctx);
    expect((ctx.locals as any).x).toBe(50);
  });
});
