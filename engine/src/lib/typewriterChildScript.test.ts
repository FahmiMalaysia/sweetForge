import { describe, expect, it } from "vitest";
import { parseScriptWithDiagnostics, runEvent } from "./scriptEngine";
import { processTypewritersInState } from "./runtime-core/typewriters";

export const USER_CODE = `on run:

    text_write("Dialog", "Wait...[pause=0.5] [color=#ffdf4d][wave]Hero[/wave][/color] is [shake]here[/shake]!",
        cps=35,
        effect="fade_char",
        sound="blip",
        sound_every=2,
        pause_punct=True,
        on_complete="g.dialog_done")`;

function makeNestedTextScript(textObjectName = "Dialog") {
  const dialog: any = {
    id: "dialog_child",
    name: textObjectName,
    parentId: "car_parent",
    transform: { x: 0, y: -40, sX: 300, sY: 70, rot: 0, anchor: "free" },
    children: [],
    components: [
      { type: "text", id: "text_component", text: "", color: "#fff", opacity: 1, bbcode: true, align: "left" },
      { type: "script", id: "script_component", name: "Dialog script", useCode: true, code: USER_CODE, localVars: [] },
    ],
  };
  const parent: any = {
    id: "car_parent",
    name: "Car",
    transform: { x: 100, y: 100, sX: 200, sY: 80, rot: 0, anchor: "free" },
    components: [],
    children: [dialog],
  };
  const ctx: any = {
    objects: [parent],
    inactiveObjects: [],
    globals: { _allObjectNames: ["Car", textObjectName] },
    locals: { dialog_child: {} },
    velocities: [],
    camera: {},
    globalRAM: {},
    typewriters: {},
    functions: {},
    runtimeErrors: [],
    assets: [],
    animationClips: [],
    scenes: [],
    _activeSceneId: "scene1",
    objId: dialog.id,
    _allObjectNames: ["Car", textObjectName],
    _allSoundNames: ["blip"],
    log: () => {},
    _playSound: () => {},
    storagePrefix: "test:",
    cameraShake: { intensity: 0, until: 0 },
  };
  return { ctx, parent, dialog, textComp: dialog.components[0] };
}

describe("typewriter pasted into a child Text object's script", () => {
  it("parses the exact multiline Guide snippet and types into a nested child named Dialog", () => {
    const { ctx, dialog, textComp } = makeNestedTextScript("Dialog");
    const parsed = parseScriptWithDiagnostics(USER_CODE);
    expect(parsed.errors).toEqual([]);
    runEvent(parsed.program, "event_run", ctx);

    const tw = ctx.typewriters[dialog.id];
    expect(tw, "typewriter state is attached to the nested Text child").toBeTruthy();
    expect(tw.type).toBe("fade_char");
    expect(tw.cps).toBe(35);
    expect(tw.sound).toBe("blip");
    expect(tw.soundEvery).toBe(2);
    expect(tw.pausePunct).toBe(true);
    expect(textComp.text).toContain("[wave]Hero[/wave]"); // full, pre-laid BBCode source; not a partial substring
    expect(textComp.visibleChars).toBe(0);
    expect(ctx.runtimeErrors).toHaveLength(0);

    processTypewritersInState(ctx, tw.startedAt + 250);
    expect(textComp.visibleChars).toBeGreaterThan(0);
    expect(textComp._twEffect).toBe("fade_char");
  });

  it("does not silently fail when pasted on a child Text with a different name — falls back to self", () => {
    const { ctx, dialog, textComp } = makeNestedTextScript("Text 1");
    const parsed = parseScriptWithDiagnostics(USER_CODE); // guide placeholder still says "Dialog"
    expect(parsed.errors).toEqual([]);
    runEvent(parsed.program, "event_run", ctx);

    expect(ctx.typewriters[dialog.id]).toBeTruthy();
    expect(textComp.visibleChars).toBe(0);
    expect(ctx.runtimeErrors.some((e: any) => e.type === "warning" && e.msg.includes("writing to this object's Text component instead"))).toBe(true);
    processTypewritersInState(ctx, ctx.typewriters[dialog.id].startedAt + 300);
    expect(textComp.visibleChars).toBeGreaterThan(0);
  });

  it("the exact snippet works when a child Text object has a different name (the Guide placeholder silently failed before)", () => {
    const { ctx, dialog, textComp } = makeNestedTextScript("Text 1");
    const parsed = parseScriptWithDiagnostics(USER_CODE);
    expect(parsed.errors).toEqual([]);
    runEvent(parsed.program, "event_run", ctx);
    expect(ctx.typewriters[dialog.id]).toBeTruthy();
    expect(textComp.visibleChars).toBe(0);
    expect(ctx.runtimeErrors).toHaveLength(1); // clear warning explains the fallback
    processTypewritersInState(ctx, ctx.typewriters[dialog.id].startedAt + 300);
    expect(textComp.visibleChars).toBeGreaterThan(0);
    expect(textComp.text).toContain("Wait...");
  });

  it("single-string text_write works on self, so a child script does not need a target name", () => {
    const { ctx, dialog } = makeNestedTextScript("Any text object name");
    const src = 'on run:\n    text_write("Hello from this Text child", cps=30, effect="pop")';
    const parsed = parseScriptWithDiagnostics(src);
    expect(parsed.errors).toEqual([]);
    runEvent(parsed.program, "event_run", ctx);
    expect(ctx.typewriters[dialog.id]?.type).toBe("pop");
    expect(dialog.components[0].visibleChars).toBe(0);
  });
});
