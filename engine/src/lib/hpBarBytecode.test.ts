/**
 * Test: HP Bar widget via the BYTECODE VM path (what the editor/export
 * actually use — runBytecodeEvent, NOT the tree-walker runEvent).
 *
 * Reproduces the browser issue: the bar script's on load initializes
 * props.hp fine, but on tick's refresh() may not slide the Fill when
 * executed through the bytecode compiler + VM.
 */
import { describe, it, expect } from "vitest";
import { parseScript, execBuiltinCall, extractFunctions } from "@/lib/scriptEngine";
import { compileProgram, runBytecodeEvent } from "@/lib/bytecode";
import { createHpBarWidget, HPBAR_SCRIPT_TEMPLATE } from "@/lib/widgets";

const DAMAGE_SCRIPT = `on tick:
    self.props.hp -= 1
    if self.props.hp < 0:
        self.props.hp = 100
`;

function makeCtx(objects: any[], objId: string, functions: any = {}): any {
  return {
    globals: {},
    locals: {},
    functions,
    objId,
    objects,
    velocities: objects.map((o) => ({ id: o.id, vx: 0, vy: 0, vrot: 0 })),
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    cameraShake: { intensity: 0, until: 0 },
    createdIds: [],
    log: (m: string) => console.log("[ctx.log]", m),
  };
}

function buildScene() {
  let counter = 0;
  const genId = (p: string) => `${p}_${++counter}`;
  const uniqueName = (p: string, names: string[]) =>
    names.includes(p) ? `${p}${names.length + 1}` : p;

  const enemy: any = {
    id: "enemy_root",
    name: "Enemy",
    parentId: null,
    color: "#ff0000",
    components: [{ type: "sprite", id: "es", color: "#ff0000", tint: false }],
    children: [],
    transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free" },
    visible: true,
  };
  const hpBar: any = createHpBarWidget([], genId, uniqueName);
  hpBar.parentId = enemy.id;
  enemy.children.push(hpBar);
  const barScriptObj = hpBar.children.find((c: any) => c.name === "Script");
  const dmgScript: any = {
    id: "dmg_script",
    name: "script 1",
    parentId: enemy.id,
    color: "#e2a04a",
    components: [
      { type: "script", id: "dmg_comp", name: "Damage Script", nodes: [], wires: [], localVars: [], useCode: true, code: DAMAGE_SCRIPT },
    ],
    children: [],
    transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free" },
    visible: true,
  };
  enemy.children.push(dmgScript);
  return { enemy, hpBar, barScriptObj, dmgScript, objects: [enemy] };
}

describe("HP Bar via BYTECODE VM (editor/export path)", () => {
  it("on load initializes props via bytecode", () => {
    const { enemy, barScriptObj, objects } = buildScene();
    const prog = parseScript(HPBAR_SCRIPT_TEMPLATE);
    const compiled = compileProgram(prog);
    const ctx = makeCtx(objects, barScriptObj.id, extractFunctions(prog));

    runBytecodeEvent(compiled, "event_load", ctx, undefined, undefined, execBuiltinCall);

    expect(enemy.props.hp).toBe(100);
    expect(enemy.props.hp_max).toBe(100);
  });

  it("on tick slides the Fill via bytecode after damage", () => {
    const { enemy, hpBar, barScriptObj, dmgScript, objects } = buildScene();
    const barProg = parseScript(HPBAR_SCRIPT_TEMPLATE);
    const barCompiled = compileProgram(barProg);
    const barCtx = makeCtx(objects, barScriptObj.id, extractFunctions(barProg));

    const dmgProg = parseScript(DAMAGE_SCRIPT);
    const dmgCompiled = compileProgram(dmgProg);
    const dmgCtx = makeCtx(objects, dmgScript.id, extractFunctions(dmgProg));

    // Game start.
    runBytecodeEvent(barCompiled, "event_load", barCtx, undefined, undefined, execBuiltinCall);
    runBytecodeEvent(dmgCompiled, "event_load", dmgCtx, undefined, undefined, execBuiltinCall);
    expect(enemy.props.hp).toBe(100);

    // 30 ticks of damage → hp 70.
    for (let i = 0; i < 30; i++) {
      runBytecodeEvent(dmgCompiled, "event_tick", dmgCtx, undefined, undefined, execBuiltinCall);
    }
    expect(enemy.props.hp).toBe(70);

    // Bar tick → fill slides to 48 * (0.7 - 1) = -14.4.
    runBytecodeEvent(barCompiled, "event_tick", barCtx, undefined, undefined, execBuiltinCall);

    const fill = hpBar.children[0].children[0];
    expect(fill.transform.x).toBeCloseTo(-14.4, 4);
  });
});
