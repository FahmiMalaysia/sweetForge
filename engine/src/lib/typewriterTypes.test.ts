import { describe, expect, it } from "vitest";
import { parseScript, runEvent } from "./scriptEngine";
import { processTypewritersInState } from "./runtime-core/typewriters";

function makeTextState() {
  const obj = {
    id: "txt1",
    name: "Dialog",
    components: [{ type: "text", id: "t1", text: "", opacity: 1, color: "#fff", bbcode: true, visibleChars: -1 }],
    transform: { x: 0, y: 0, sX: 200, sY: 40, rot: 0 },
    children: [],
  };
  const soundsPlayed: string[] = [];
  const state: any = {
    objects: [obj],
    globals: { _allObjectNames: ["Dialog"] },
    locals: {},
    velocities: [],
    camera: {},
    globalRAM: {},
    typewriters: {},
    functions: {},
    runtimeErrors: [],
    log: () => {},
    _playSound: (name: string) => soundsPlayed.push(name),
    objId: "txt1",
  };
  return { obj, state, textComp: obj.components[0] as any, soundsPlayed };
}

describe("Godot-style Text & Typewriter system (v2.0.0)", () => {
  it("text_write keeps full text pre-laid out and advances visibleChars via cps + BBCode pause + sound blip", () => {
    const { state, textComp, soundsPlayed } = makeTextState();
    runEvent(
      parseScript('on run:\n    text_write("Dialog", "Hi[pause=0.3] [wave]Go[/wave]", cps=20, effect="fade_char", sound="blip")'),
      "event_run",
      state,
    );
    const t0 = state.typewriters.txt1.startedAt;
    // Full text preserved from frame 0 (zero center-jumping / line-wrap jumping!)
    expect(textComp.text).toBe("Hi[pause=0.3] [wave]Go[/wave]");
    expect(textComp.visibleChars).toBe(0);
    expect(textComp._twEffect).toBe("fade_char");

    // 20 cps = 50ms/char: after 110ms -> "Hi" (2 chars) revealed, then hits 300ms inline [pause=0.3]
    processTypewritersInState(state, t0 + 110);
    expect(textComp.visibleChars).toBe(2);
    expect(soundsPlayed.length).toBeGreaterThan(0);

    // Still paused at 300ms
    processTypewritersInState(state, t0 + 300);
    expect(textComp.visibleChars).toBe(2);

    // After pause + remaining chars -> complete (-1 = all visible)
    processTypewritersInState(state, t0 + 800);
    expect(state.typewriters.txt1.done).toBe(true);
    expect(textComp.visibleChars).toBe(-1);
  });

  it("word & line modes step visibleChars cleanly by word / line without slicing text", () => {
    const { state, textComp } = makeTextState();
    runEvent(parseScript('on run:\n    typewriter("Hello brave world", 0.3, type="word")'), "event_run", state);
    const t0 = state.typewriters.txt1.startedAt;
    processTypewritersInState(state, t0 + 110);
    expect(textComp.text).toBe("Hello brave world");
    expect(textComp.visibleChars).toBe(6); // "Hello "
    processTypewritersInState(state, t0 + 350);
    expect(textComp.visibleChars).toBe(-1);
  });

  it("scramble mode produces fixed-length glyphs while typing and clears override when done", () => {
    const { state, textComp } = makeTextState();
    runEvent(parseScript('on run:\n    typewriter("ACCESS OK", 0.4, type="scramble")'), "event_run", state);
    const t0 = state.typewriters.txt1.startedAt;
    processTypewritersInState(state, t0 + 100);
    expect(textComp._twDisplayOverride.length).toBe("ACCESS OK".length);
    expect(textComp._twDisplayOverride[6]).toBe(" ");
    processTypewritersInState(state, t0 + 500);
    expect(textComp._twDisplayOverride).toBeUndefined();
    expect(textComp.visibleChars).toBe(-1);
  });

  it("reverse, erase & fade modes drive _twVisibleStart, visibleChars & opacity cleanly", () => {
    const a = makeTextState();
    runEvent(parseScript('on run:\n    typewriter("ABCD", 0.4, type="reverse")'), "event_run", a.state);
    processTypewritersInState(a.state, a.state.typewriters.txt1.startedAt + 110);
    expect(a.textComp._twVisibleStart).toBe(3); // shows only "D" at its final right position

    const b = makeTextState();
    runEvent(parseScript('on run:\n    typewriter("ABCD", 0.4, type="erase")'), "event_run", b.state);
    processTypewritersInState(b.state, b.state.typewriters.txt1.startedAt + 110);
    expect(b.textComp.visibleChars).toBe(3); // "ABC"

    const c = makeTextState();
    runEvent(parseScript('on run:\n    typewriter("Fade In", 0.4, type="fade")'), "event_run", c.state);
    expect(c.textComp.opacity).toBe(0);
    processTypewritersInState(c.state, c.state.typewriters.txt1.startedAt + 200);
    expect(c.textComp.opacity).toBeCloseTo(0.5, 1);
    processTypewritersInState(c.state, c.state.typewriters.txt1.startedAt + 450);
    expect(c.textComp.opacity).toBe(1);
  });

  it("set_text_visible, is_text_writing & text_skip work cleanly from script", () => {
    const { state, textComp } = makeTextState();
    runEvent(
      parseScript([
        "on run:",
        '    text_write("Dialog", "Hello World", cps=10)',
        '    g.was_writing = is_text_writing("Dialog")',
        '    text_skip("Dialog")',
        '    g.after_skip = is_text_writing("Dialog")',
        '    set_text_visible("Dialog", ratio=0.5)',
      ].join("\n")),
      "event_run",
      state,
    );
    expect(state.globals.was_writing).toBe(true);
    expect(state.globals.after_skip).toBe(false);
    expect(textComp.visibleChars).toBe(6); // Math.round(11 * 0.5)
  });
});
