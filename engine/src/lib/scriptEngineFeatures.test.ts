// @vitest-environment happy-dom
/**
 * Syntax completeness tests — checks which Python features work today.
 * Tests are organized by feature. Failing tests = features to implement.
 */
import { describe, it, expect } from "vitest";
import { parseScript, runEvent } from "./scriptEngine";

function makeCtx(objects: any[] = [], velocities: any[] = []) {
  return {
    globals: {} as Record<string, any>,
    locals: {} as Record<string, any>,
    objects,
    velocities,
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
    objId: "self",
  } as any;
}

describe("Syntax features — Python completeness", () => {
  it("multi-assignment: a, b = 1, 2", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    a, b = 1, 2\n    g.x = a\n    g.y = b"), "event_run", ctx);
    expect(ctx.globals.x).toBe(1);
    expect(ctx.globals.y).toBe(2);
  });

  it("multi-assignment with 3 values", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    r, g, bl = 255, 128, 64\n    g.color = r\n    g.green = g\n    g.blue = bl"), "event_run", ctx);
    expect(ctx.globals.color).toBe(255);
    expect(ctx.globals.green).toBe(128);
    expect(ctx.globals.blue).toBe(64);
  });

  it("swapping via multi-assignment", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    g.a = 1\n    g.b = 2\n    a, b = g.a, g.b\n    g.a, g.b = b, a"), "event_run", ctx);
    expect(ctx.globals.a).toBe(2);
    expect(ctx.globals.b).toBe(1);
  });

  it("tuple: (a, b)", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    g.t = (1, 2, 3)\n    g.first = g.t[0]\n    g.last = g.t[2]"), "event_run", ctx);
    expect(ctx.globals.first).toBe(1);
    expect(ctx.globals.last).toBe(3);
  });

  it("slice arr[0:3]", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    arr = [10, 20, 30, 40, 50]\n    g.s = arr[0:3]"), "event_run", ctx);
    expect(ctx.globals.s).toEqual([10, 20, 30]);
  });

  it("slice arr[::2] — every 2nd", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    arr = [0, 10, 20, 30, 40]\n    g.s = arr[::2]"), "event_run", ctx);
    expect(ctx.globals.s).toEqual([0, 20, 40]);
  });

  it("negative slice arr[-3:]", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    arr = [0, 10, 20, 30, 40]\n    g.s = arr[-3:]"), "event_run", ctx);
    expect(ctx.globals.s).toEqual([20, 30, 40]);
  });

  it("negative slice arr[:-1]", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    arr = [0, 10, 20, 30]\n    g.s = arr[:-1]"), "event_run", ctx);
    expect(ctx.globals.s).toEqual([0, 10, 20]);
  });

  it("str slicing", () => {
    const ctx = makeCtx();
    // Python: "Hello World"[0:5] = "Hello", "Hello World"[-5:] = "World"
    // (last 5 chars = "World", last 6 chars = " World" with leading space)
    runEvent(parseScript('on run:\n    s = "Hello World"\n    g.first_five = s[0:5]\n    g.last_five = s[-5:]'), "event_run", ctx);
    expect(ctx.globals.first_five).toBe("Hello");
    expect(ctx.globals.last_five).toBe("World");
  });

  it("list comprehension: [x*2 for x in arr]", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    arr = [1, 2, 3, 4]\n    g.doubled = [x*2 for x in arr]"), "event_run", ctx);
    expect(ctx.globals.doubled).toEqual([2, 4, 6, 8]);
  });

  it("list comprehension with filter", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    arr = [1, 2, 3, 4, 5, 6]\n    g.even = [x for x in arr if x % 2 == 0]"), "event_run", ctx);
    expect(ctx.globals.even).toEqual([2, 4, 6]);
  });

  it("dict comprehension", () => {
    const ctx = makeCtx();
    runEvent(parseScript('on run:\n    items = {"apple": 5, "banana": 3}\n    g.total = sum([v for k, v in items.items()])'), "event_run", ctx);
    expect(ctx.globals.total).toBe(8);
  });

  it("comparison chaining: 0 < x < 10", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    g.x = 5\n    g.in_range = 0 < g.x < 10"), "event_run", ctx);
    expect(ctx.globals.in_range).toBe(true);
  });

  it("comparison chaining: 0 < 100 < 10 is false", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    g.result = 0 < 100 < 10"), "event_run", ctx);
    expect(ctx.globals.result).toBe(false);
  });

  it("f-string format spec: f'{x:.2f}'", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    g.pi = 3.14159\n    g.txt = f'pi={g.pi:.2f}'"), "event_run", ctx);
    expect(ctx.globals.txt).toBe("pi=3.14");
  });

  it("f-string padding: f'{x:03d}'", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    g.s = f'{7:03d}-{42:03d}'"), "event_run", ctx);
    expect(ctx.globals.s).toBe("007-042");
  });

  it("list method: arr.append(x)", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    arr = [1, 2]\n    arr.append(3)\n    g.last = arr[2]"), "event_run", ctx);
    expect(ctx.globals.last).toBe(3);
  });

  it("list method: arr.pop()", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    arr = [1, 2, 3]\n    v = arr.pop()\n    g.popped = v\n    g.len = len(arr)"), "event_run", ctx);
    expect(ctx.globals.popped).toBe(3);
    expect(ctx.globals.len).toBe(2);
  });

  it("list method: arr.len()", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    arr = [1, 2, 3, 4]\n    g.size = arr.len()"), "event_run", ctx);
    expect(ctx.globals.size).toBe(4);
  });

  it("dict method: dict.get(k, default)", () => {
    const ctx = makeCtx();
    runEvent(parseScript('on run:\n    d = {"a": 1}\n    g.v = d.get("a", 0)\n    g.missing = d.get("z", 99)'), "event_run", ctx);
    expect(ctx.globals.v).toBe(1);
    expect(ctx.globals.missing).toBe(99);
  });

  it("string method: s.upper()", () => {
    const ctx = makeCtx();
    runEvent(parseScript('on run:\n    s = "hello"\n    g.s = s.upper()'), "event_run", ctx);
    expect(ctx.globals.s).toBe("HELLO");
  });

  it("string method: s.replace()", () => {
    const ctx = makeCtx();
    runEvent(parseScript('on run:\n    s = "a-b-c"\n    g.s = s.replace("-", "_")'), "event_run", ctx);
    expect(ctx.globals.s).toBe("a_b_c");
  });

  it("def with default args", () => {
    const ctx = makeCtx();
    runEvent(parseScript(`on run:
    def greet(name="World", times=1):
        print(f"Hello {name}!")
    greet()
    greet("Alice")
    greet("Bob", 3)`), "event_run", ctx);
  });

  it("try/except catches errors", () => {
    const ctx = makeCtx();
    ctx.globals.result = "ok";
    runEvent(parseScript(`on run:
    try:
        g.result = 1 / 0
    except:
        g.result = "caught"`), "event_run", ctx);
    expect(ctx.globals.result).toBe("caught");
  });

  it("augmented assign on index: arr[i] += 1", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    arr = [10, 20, 30]\n    arr[0] += 5\n    g.v = arr[0]"), "event_run", ctx);
    expect(ctx.globals.v).toBe(15);
  });

  it("augmented assign on attribute: obj.attr += n", () => {
    const ctx = makeCtx();
    const obj = [{ id: "p", name: "P", transform: { x: 0 }, components: [], children: [] }];
    const ctx2 = makeCtx(obj);
    runEvent(parseScript("on run:\n    p.transform.x += 100"), "event_run", ctx2);
    expect(ctx2.objects[0].transform.x).toBe(100);
  });

  it("for loop tuple destructuring: for k, v in dict.items()", () => {
    const ctx = makeCtx();
    runEvent(parseScript('on run:\n    d = {"a": 1, "b": 2}\n    total = 0\n    for k, v in d.items():\n        total += v\n    g.s = total'), "event_run", ctx);
    expect(ctx.globals.s).toBe(3);
  });

  it("for i in range", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    s = 0\n    for i in range(5):\n        s += i\n    g.s = s"), "event_run", ctx);
    expect(ctx.globals.s).toBe(10);
  });

  it("while loop", () => {
    const ctx = makeCtx();
    runEvent(parseScript(`on run:
    n = 0
    while n < 5:
        n += 1
    g.n = n`), "event_run", ctx);
    expect(ctx.globals.n).toBe(5);
  });

  it("binds else to its indentation level and continues with later tick calls", () => {
    const ctx = makeCtx([{ id: "car", name: "car", transform: { x: 0, y: 0 } }]);
    ctx.objId = "car";
    const program = parseScript(`on run:
  g.speed = 100
  g.break = False
  g.gas = False
on tick:
  if g.gas == True:
    if g.speed < 3000:
      g.speed += 20
  else:
    if g.speed > 20:
      g.speed -= 20
  velocity(vx=g.speed)
  camera_follow("car", offset_x=0, offset_y=0)
  print_debug("speed", g.speed)`);

    runEvent(program, "event_run", ctx);
    runEvent(program, "event_tick", ctx);

    expect(ctx.globals.speed).toBe(80);
    expect(ctx.velocities.find((v: any) => v.id === "car")?.vx).toBe(80);
    expect(ctx.camera.targetId).toBe("car");
    expect(ctx.debugVars.speed.value).toBe("80");
  });

  it("nested if/else inside for", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    arr = [1, 2, 3, 4, 5]\n    s = 0\n    for x in arr:\n        if x % 2 == 0:\n            s += x * 10\n        else:\n            s += x\n    g.s = s"), "event_run", ctx);
    expect(ctx.globals.s).toBe(1 + 20 + 3 + 40 + 5);
  });

  it("nested function calls", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    arr = [3, 1, 2]\n    g.s = sum([abs(x) for x in arr])"), "event_run", ctx);
    expect(ctx.globals.s).toBe(6);
  });

  it("ternary expression", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    x = 5\n    g.r = 'big' if x > 3 else 'small'"), "event_run", ctx);
    expect(ctx.globals.r).toBe("big");
  });

  it("not operator", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    g.r = not True"), "event_run", ctx);
    expect(ctx.globals.r).toBe(false);
  });

  it("in operator", () => {
    const ctx = makeCtx();
    runEvent(parseScript("on run:\n    arr = [1, 2, 3]\n    g.found = 2 in arr\n    g.not_found = 5 in arr"), "event_run", ctx);
    expect(ctx.globals.found).toBe(true);
    expect(ctx.globals.not_found).toBe(false);
  });
});
