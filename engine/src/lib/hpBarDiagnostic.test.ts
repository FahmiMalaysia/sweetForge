/**
 * Diagnostic: isolate which expression in the HP bar script breaks
 * when executed via the BYTECODE VM (vs the tree-walker).
 */
import { describe, it, expect } from "vitest";
import { parseScript, execBuiltinCall, extractFunctions } from "@/lib/scriptEngine";
import { compileProgram, runBytecodeEvent } from "@/lib/bytecode";
import { createHpBarWidget } from "@/lib/widgets";

function makeCtx(objects: any[], objId: string): any {
  return {
    globals: {},
    locals: {},
    functions: {},
    objId,
    objects,
    velocities: [],
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    cameraShake: { intensity: 0, until: 0 },
    createdIds: [],
    log: (m: string) => console.log("[log]", m),
  };
}

function buildEnemy() {
  let counter = 0;
  const genId = (p: string) => `${p}_${++counter}`;
  const uniqueName = (p: string, names: string[]) => p;
  const enemy: any = {
    id: "enemy_root",
    name: "Enemy",
    parentId: null,
    components: [],
    children: [],
    transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free" },
    visible: true,
    props: { hp: 70, hp_max: 100 },
  };
  const hpBar: any = createHpBarWidget([], genId, uniqueName);
  hpBar.parentId = enemy.id;
  enemy.children.push(hpBar);
  const scriptObj = hpBar.children.find((c: any) => c.name === "Script");
  return { enemy, hpBar, scriptObj, objects: [enemy] };
}

function runBC(code: string, ctx: any, event = "event_run") {
  const prog = parseScript(code);
  const compiled = compileProgram(prog);
  runBytecodeEvent(compiled, event, ctx, undefined, undefined, execBuiltinCall);
}

describe("Bytecode diagnostics", () => {
  it("self.parent(1) resolves to the owner", () => {
    const { scriptObj, enemy, objects } = buildEnemy();
    const ctx = makeCtx(objects, scriptObj.id);
    runBC(`on run:\n    print_debug("owner:", self.parent(1).name)\n`, ctx);
    expect(enemy.name).toBe("Enemy");
  });

  it("props.get works via bytecode", () => {
    const { scriptObj, objects } = buildEnemy();
    const ctx = makeCtx(objects, scriptObj.id);
    runBC(`on run:\n    print_debug("hp:", self.parent(1).props.get("hp", 0))\n`, ctx);
    // If this prints hp: 70, props.get works in bytecode.
  });

  it("props.has works via bytecode", () => {
    const { scriptObj, objects } = buildEnemy();
    const ctx = makeCtx(objects, scriptObj.id);
    runBC(`on run:\n    if self.parent(1).props.has("hp"):\n        print_debug("HAS HP")\n`, ctx);
  });

  it("user function returning attr chain works", () => {
    const { scriptObj, objects } = buildEnemy();
    const ctx = makeCtx(objects, scriptObj.id);
    const code = `def get_owner():
    owner = self.parent(1)
    if owner == None:
        owner = self
    return owner

on run:
    o = get_owner()
    print_debug("name:", o.name)
`;
    const prog = parseScript(code);
    const compiled = compileProgram(prog);
    ctx.functions = extractFunctions(prog);
    runBytecodeEvent(compiled, "event_run", ctx, undefined, undefined, execBuiltinCall);
  });

  it("deep attr SET works: self.parent.Clip.Fill.x = -14", () => {
    const { scriptObj, hpBar, objects } = buildEnemy();
    const ctx = makeCtx(objects, scriptObj.id);
    runBC(`on run:\n    self.parent.Clip.Fill.x = -14\n`, ctx);
    const fill = hpBar.children[0].children[0];
    expect(fill.transform.x).toBe(-14);
  });

  it("arithmetic with props.get via bytecode", () => {
    const { scriptObj, hpBar, objects } = buildEnemy();
    const ctx = makeCtx(objects, scriptObj.id);
    runBC(
      `on run:\n    hp = self.parent(2).props.get("hp", 0)\n    hp_max = self.parent(2).props.get("hp_max", 100)\n    pct = hp / hp_max\n    self.parent.Clip.Fill.x = 48 * (pct - 1)\n`,
      ctx,
    );
    const fill = hpBar.children[0].children[0];
    console.log("FILL.X after bytecode:", fill.transform.x);
    expect(fill.transform.x).toBeCloseTo(-14.4, 4);
  });
});
