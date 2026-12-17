/**
 * Test: HP Bar E2E scenario — Enemy with BOTH a damage script child AND
 * an HpBar widget child. Simulates the exact editor setup:
 *
 *   Enemy
 *   ├── HpBar → Clip → Fill + Script (widget code)
 *   └── script 1 (damage: self.props.hp -= 1 per tick — self auto-redirects
 *                 to Enemy since script 1 is a script-only child)
 */
import { describe, it, expect } from "vitest";
import { parseScript, runEvent, extractFunctions, execBuiltinCall } from "@/lib/scriptEngine";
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

  // HpBar widget as child of Enemy.
  const hpBar: any = createHpBarWidget([], genId, uniqueName);
  hpBar.parentId = enemy.id;
  enemy.children.push(hpBar);
  const barScriptObj = hpBar.children.find((c: any) => c.name === "Script");

  // Damage script child of Enemy.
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

/** Mirror the editor's dispatch: run event for a specific object id. */
function dispatchEvent(prog: any, ctx: any, eventType: string, objId?: string) {
  // The editor executes the event for the whole tree but scopes by objId.
  // In the tree-walker runEvent, the whole program runs; we emulate the
  // object scoping by only running the program of the matching object.
  void objId;
  runEvent(prog, eventType, ctx, undefined, undefined);
}

describe("HP Bar E2E — damage script + widget on same Enemy", () => {
  it("damage drains hp and the bar slides — full loop", () => {
    const { enemy, hpBar, barScriptObj, dmgScript, objects } = buildScene();

    const barProg = parseScript(HPBAR_SCRIPT_TEMPLATE);
    const dmgProg = parseScript(DAMAGE_SCRIPT);
    // The runtime (programCache + buildScriptContext) pre-registers user
    // functions into ctx.functions — mirror that here.
    const barCtx = makeCtx(objects, barScriptObj.id, extractFunctions(barProg));
    const dmgCtx = makeCtx(objects, dmgScript.id, extractFunctions(dmgProg));
    dispatchEvent(barProg, barCtx, "event_load");
    dispatchEvent(dmgProg, dmgCtx, "event_load");

    expect(enemy.props.hp).toBe(100);

    const fill = hpBar.children[0].children[0];
    // Full at start.
    dispatchEvent(barProg, barCtx, "event_tick");
    expect(fill.transform.x).toBe(0);

    // 10 ticks of damage → hp 90.
    for (let i = 0; i < 10; i++) dispatchEvent(dmgProg, dmgCtx, "event_tick");
    expect(enemy.props.hp).toBe(90);

    // Bar refresh → fill slides to -4.8 (10% of 48).
    dispatchEvent(barProg, barCtx, "event_tick");
    expect(fill.transform.x).toBeCloseTo(-4.8, 5);

    // 100 more damage ticks → hp wraps to 100 → bar full again.
    for (let i = 0; i < 100; i++) dispatchEvent(dmgProg, dmgCtx, "event_tick");
    expect(enemy.props.hp).toBeGreaterThan(0);
    dispatchEvent(barProg, barCtx, "event_tick");
    expect(fill.transform.x).toBeGreaterThan(-48);
    expect(fill.transform.x).toBeLessThanOrEqual(0);
  });
});

describe("REGRESSION: create() re-ids ALL cloned children (shadowed-case fix)", () => {
  it("create() clone: children get NEW ids (no React key collisions, no id shadowing)", () => {
    const { enemy, objects } = buildScene();
    const ctx = makeCtx(objects, "spawner_1");

    // Collect template ids before the clone.
    const templateIds: string[] = [];
    const collect = (node: any) => {
      templateIds.push(node.id);
      (node.children || []).forEach(collect);
    };
    collect(enemy);
    expect(templateIds.length).toBeGreaterThanOrEqual(5); // enemy + hpbar + clip + fill + script

    // create() via the builtin path (execBuiltinCall → execCall switch).
    const newId = execBuiltinCall("create", ["Enemy"], { x: 200, y: 100 }, ctx);
    expect(newId).toBeTruthy();

    // Find the clone in ctx.objects.
    const clone = ctx.objects.find((o: any) => o.id === newId);
    expect(clone).toBeTruthy();
    expect(clone).not.toBe(enemy); // a separate object, not the template
    expect(clone.id).not.toBe(enemy.id);

    // EVERY node in the clone must have a DIFFERENT id from the template's.
    const cloneIds: string[] = [];
    const collect2 = (node: any) => {
      cloneIds.push(node.id);
      (node.children || []).forEach(collect2);
    };
    collect2(clone);
    for (const id of cloneIds) {
      expect(templateIds).not.toContain(id);
    }

    // parentIds must be rewired inside the clone.
    const hpBar = clone.children.find((c: any) => c.name.startsWith("HpBar"));
    expect(hpBar.parentId).toBe(clone.id);
    const fill = hpBar.children[0].children[0];
    expect(fill.parentId).toBe(hpBar.children[0].id);

    // createdIds must include ALL clone node ids (so event_load fires for
    // every cloned script object).
    for (const id of cloneIds) {
      expect(ctx.createdIds).toContain(id);
    }
  });
});
