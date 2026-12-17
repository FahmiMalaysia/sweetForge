/**
 * WHEEL — VISUAL + GUIDE + ERROR TEXT (v1.5.9).
 *
 *  1. Blok VISUAL: wheel_joint & set_wheel_motor wajib muncul dalam palet
 *     editor visual dengan SEMUA parameter boleh ubah (bukan teka skrip).
 *  2. Guide: BAB BERDEDIKASI (Bab 5A — Tayar & Suspensi) wajib mengajar
 *     setup betul, Hz, damping, axis, travel min/max + motor (4 bahasa).
 *  3. Text error debug wajib ENGLISH (konvensyen errorReporter).
 */
import { describe, it, expect } from "vitest";
import { buildBlockPalette } from "@/lib/scriptBlocks";
import { SCRIPT_GUIDE_CHAPTERS } from "@/app/components/ScriptingGuidePopup";
import { parseScript, runEvent } from "@/lib/scriptEngine";

// ================= 1. BLOK VISUAL =================
describe("palet visual — blok wheel", () => {
  const palette = buildBlockPalette();

  it("ada blok 'Attach Wheel to Car' dengan semua parameter boleh ubah", () => {
    const block = palette.find((b) => b.label === "Attach Wheel to Car");
    expect(block).toBeDefined();
    expect(block!.code).toContain("wheel_joint");
    // Kebebasan, bukan hardcode: stiffness & damping (Hz / nisbah) kelihatan
    // terus dalam blok — boleh diubah tanpa menyunting kod:
    expect(block!.code).toContain("axis_y=1");
    expect(block!.code).toContain("stiffness=4");
    expect(block!.code).toContain("damping=0.6");
  });

  it("ada blok 'Drive Wheel' dengan speed & max_torque", () => {
    const block = palette.find((b) => b.label === "Drive Wheel");
    expect(block).toBeDefined();
    expect(block!.code).toContain("set_wheel_motor");
    expect(block!.code).toContain("speed=200");
    expect(block!.code).toContain("max_torque=40");
  });
});

// ================= 2. GUIDE =================
describe("scripting guide — bab wheel berdedikasi (Bab 5A)", () => {
  const chapters = SCRIPT_GUIDE_CHAPTERS;
  const guideText = chapters.flatMap((chapter) => [
    chapter.titleEn, chapter.titleMs,
    chapter.pitchEn, chapter.pitchMs,
    ...chapter.sections.flatMap((section) => [
      section.headingEn || "", section.headingMs || "",
      section.bodyEn || "", section.bodyMs || "", section.code || "",
    ]),
  ]).join("\n");

  it("ada BAB khusus wheel (wheel-suspension), bukan seksyen terpesek", () => {
    const wheelChapter = chapters.find((c) => c.id === "wheel-suspension");
    expect(wheelChapter).toBeDefined();
    expect(wheelChapter!.sections.length).toBeGreaterThanOrEqual(6);
    expect(guideText).toContain("wheel_joint");
    expect(guideText).toContain("set_wheel_motor");
    expect(guideText).toContain("set_wheel_limits");
    // Unit & konsep dinyatakan dalam guide (tiada unit tersembunyi):
    expect(guideText).toContain("N·m");
    expect(guideText).toContain("Hertz");
    // Mengajar setup betul (laporan pengguna: wheel di tayar glitch):
    expect(guideText).toContain("wheel component on the TIRE, not on the body");
    // Mengajar travel min/max + gizmo visual (ciri v1.5.9):
    expect(guideText).toContain("travel_min");
    expect(guideText).toContain("travel_max");
    expect(guideText).toContain("min/max");
    // Mengajar fix bug tayar jatuh laju:
    expect(guideText).toContain("falling faster than the car");
  });

  it("ada bab khusus collision layer/mask (pola Godot)", () => {
    const clChapter = chapters.find((c) => c.id === "collision-layers");
    expect(clChapter).toBeDefined();
    expect(guideText).toContain("set_collision_layer");
    expect(guideText).toContain("get_collision_layer");
    expect(guideText).toContain("get_collision_mask");
  });
});

// ================= 3. ERROR TEXT ENGLISH =================
function makeCtx(objects: any[] = []) {
  return {
    globals: { _allObjectNames: objects.map((o) => o.name) } as Record<string, any>,
    locals: {} as Record<string, any>,
    objects,
    velocities: [] as any[],
    camera: {} as any,
    globalRAM: {} as any,
    storagePrefix: "test:",
    assets: [] as any[],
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
    _allObjectNames: [] as string[],
    _allSoundNames: [] as string[],
    cameraShake: { intensity: 0, until: 0 },
    objId: objects[0]?.id || "",
  } as any;
}

describe("debug error text — English", () => {
  const car = { id: "car", name: "car", components: [], transform: { x: 0, y: 0, sX: 80, sY: 24, rot: 0, anchor: "free" }, children: [] };

  it("wheel_joint objek tak wujud → 'object not found' (bukan Melayu)", () => {
    const ctx = makeCtx([car]);
    runEvent(parseScript('on run:\n    wheel_joint("ghost_wheel", "ghost_car")'), "event_run", ctx);
    const msgs = ctx.runtimeErrors.map((e: any) => e.msg).join(" | ");
    expect(msgs).toContain("object not found");
    expect(msgs).not.toMatch(/tidak|tiada|jumpa/);
  });

  it("wheel_joint objek sama → 'cannot be the same object'", () => {
    const ctx = makeCtx([car]);
    runEvent(parseScript('on run:\n    wheel_joint("car", "car")'), "event_run", ctx);
    const msgs = ctx.runtimeErrors.map((e: any) => e.msg).join(" | ");
    expect(msgs).toContain("cannot be the same object");
    expect(msgs).not.toMatch(/tidak|tiada|jumpa/);
  });

  it("set_wheel_motor tanpa wheel_joint → 'no wheel_joint on'", () => {
    const ctx = makeCtx([car]);
    runEvent(parseScript('on run:\n    set_wheel_motor("car", speed=200, max_torque=40)'), "event_run", ctx);
    const msgs = ctx.runtimeErrors.map((e: any) => e.msg).join(" | ");
    expect(msgs).toContain("no wheel_joint on");
    expect(msgs).not.toMatch(/tiada|panggil|dahulu/);
  });
});
