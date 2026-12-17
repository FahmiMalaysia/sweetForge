/**
 * Test: HP Bar widget — per-object health bar.
 *
 * Verify the engine-written HPBAR_SCRIPT_TEMPLATE:
 *   1. Parses tanpa error.
 *   2. on load initializes owner.props.hp / hp_max (defaults 100).
 *   3. on tick slides the Fill based on hp/max ratio.
 *   4. Damage via props.hp updates the fill.
 *   5. create() clone: every clone gets its OWN bar + OWN hp (independent).
 *   6. Root-level bar (no owner) falls back to its own props.
 */
import { describe, it, expect } from "vitest";
import { parseScript, runEvent, execBuiltinCall } from "@/lib/scriptEngine";
import { createHpBarWidget, HPBAR_SCRIPT_TEMPLATE } from "@/lib/widgets";

function makeCtx(objects: any[], objId: string): any {
  return {
    globals: {},
    locals: {},
    functions: {},
    objId,
    objects,
    velocities: objects.map((o) => ({ id: o.id, vx: 0, vy: 0, vrot: 0 })),
    camera: { x: 0, y: 0, targetId: null, smooth: 0 },
    cameraShake: { intensity: 0, until: 0 },
    createdIds: [],
    log: () => {},
  };
}

/** Build the object tree: Enemy (owner) → HpBar widget (via factory). */
function buildEnemyWithHpBar() {
  let counter = 0;
  const genId = (p: string) => `${p}_${++counter}`;
  const uniqueName = (p: string, names: string[]) =>
    names.includes(p) ? `${p}${names.length + 1}` : p;

  const enemy: any = {
    id: "enemy_1",
    name: "Enemy",
    parentId: null,
    color: "#ff0000",
    components: [{ type: "sprite", id: "enemy_sprite", color: "#ff0000", tint: false }],
    children: [],
    transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free" },
    visible: true,
  };
  const hpBar: any = createHpBarWidget([], genId, uniqueName);
  hpBar.parentId = enemy.id;
  enemy.children.push(hpBar);

  // Find the script child of the HpBar.
  const scriptObj = hpBar.children.find((c: any) => c.name === "Script");
  return { enemy, hpBar, scriptObj, objects: [enemy] };
}

/** Run every event the script subscribes to for a given object id. */
function fireAll(prog: any, ctx: any, objId: string) {
  runEvent(prog, "__init__", ctx, undefined, undefined);
  runEvent(prog, "__func__", ctx, undefined, undefined);
  runEvent(prog, "event_load", ctx, undefined, undefined);
  runEvent(prog, "event_run", ctx, undefined, undefined);
  runEvent(prog, "event_tick", ctx, undefined, undefined);
  void objId;
}

describe("HP Bar widget (per-object health bar)", () => {
  it("parses the engine-written script tanpa error", () => {
    expect(() => parseScript(HPBAR_SCRIPT_TEMPLATE)).not.toThrow();
  });

  it("on load initializes owner.props.hp / hp_max with defaults", () => {
    const { enemy, hpBar, scriptObj, objects } = buildEnemyWithHpBar();
    const ctx = makeCtx(objects, scriptObj.id);
    const prog = parseScript(HPBAR_SCRIPT_TEMPLATE);

    fireAll(prog, ctx, scriptObj.id);

    // hp is now stored on the OWNER's props (Enemy.props.hp) — not on the
    // bar's props. The widget reads via self.parent(1).props.hp.
    expect(enemy.props).toBeDefined();
    expect(enemy.props.hp).toBe(100);
    expect(enemy.props.hp_max).toBe(100);
  });

  it("fill is FULL (x=0) when hp == max", () => {
    const { hpBar, scriptObj, objects } = buildEnemyWithHpBar();
    const ctx = makeCtx(objects, scriptObj.id);
    const prog = parseScript(HPBAR_SCRIPT_TEMPLATE);
    fireAll(prog, ctx, scriptObj.id);

    const fill = hpBar.children[0].children[0]; // HpBar -> Clip -> Fill
    expect(fill.name).toBe("Fill");
    expect(fill.transform.x).toBe(0); // full
  });

  it("damage (hp 50/100) slides the Fill to half (x = -24)", () => {
    const { enemy, hpBar, scriptObj, objects } = buildEnemyWithHpBar();
    const ctx = makeCtx(objects, scriptObj.id);
    const prog = parseScript(HPBAR_SCRIPT_TEMPLATE);

    // Init + first refresh
    fireAll(prog, ctx, scriptObj.id);
    expect(enemy.props.hp).toBe(100);

    // Damage the owner (what an enemy script would do: self.props.hp -= 50)
    enemy.props.hp = 50;

    // Next tick refreshes the bar
    runEvent(prog, "event_tick", ctx, undefined, undefined);

    const fill = hpBar.children[0].children[0];
    expect(fill.transform.x).toBeCloseTo(-24, 5); // half empty (w=48)
  });

  it("hp=0 → fill fully slid out (x = -48)", () => {
    const { enemy, hpBar, scriptObj, objects } = buildEnemyWithHpBar();
    const ctx = makeCtx(objects, scriptObj.id);
    const prog = parseScript(HPBAR_SCRIPT_TEMPLATE);
    fireAll(prog, ctx, scriptObj.id);

    enemy.props.hp = 0;
    runEvent(prog, "event_tick", ctx, undefined, undefined);

    const fill = hpBar.children[0].children[0];
    expect(fill.transform.x).toBeCloseTo(-48, 5);
  });

  it("pre-set props.hp / hp_max are NOT overwritten (custom values)", () => {
    const { enemy, scriptObj, objects } = buildEnemyWithHpBar();
    enemy.props = { hp: 30, hp_max: 60 };
    const ctx = makeCtx(objects, scriptObj.id);
    const prog = parseScript(HPBAR_SCRIPT_TEMPLATE);
    fireAll(prog, ctx, scriptObj.id);

    expect(enemy.props.hp).toBe(30);
    expect(enemy.props.hp_max).toBe(60);
  });

  it("CREATE() CLONE: every clone gets its OWN bar + OWN hp (independent)", () => {
    const { enemy, objects } = buildEnemyWithHpBar();
    const ctx = makeCtx(objects, "spawner_1");

    // 1. Init the template's hp via the widget script (like game start).
    const tplScript = enemy.children.find((c: any) => c.name === "Script") as any;
    const hpBarObj = enemy.children.find((c: any) => c.name.startsWith("HpBar")) as any;
    const scriptObj = hpBarObj.children.find((c: any) => c.name === "Script");
    const prog = parseScript(HPBAR_SCRIPT_TEMPLATE);
    const ctx2 = makeCtx(objects, scriptObj.id);
    fireAll(prog, ctx2, scriptObj.id);
    expect(enemy.props.hp).toBe(100);  // hp on the OWNER (Enemy)

    // 2. Spawner clones the Enemy via create() — same code path as the engine
    //    builtin (cloneObjectTreeWithNewIds → new ids for EVERY node).
    const clone = JSON.parse(JSON.stringify(enemy));
    const reId = (node: any, pid: string | null) => {
      node.id = `${node.id}_c${Math.random().toString(36).slice(2, 6)}`;
      node.parentId = pid;
      (node.children || []).forEach((c: any) => reId(c, node.id));
    };
    reId(clone, null);
    ctx.objects.push(clone);
    void tplScript;

    // 3. Damage the TEMPLATE only (hp is on enemy.props).
    enemy.props.hp = 10;

    // 4. Fire event_load + event_tick for the CLONE's bar script.
    const cloneHpBar = clone.children.find((c: any) => c.name.startsWith("HpBar"));
    const cloneScript = cloneHpBar.children.find((c: any) => c.name === "Script");
    const ctxClone = makeCtx(ctx.objects, cloneScript.id);
    // Clone inherits props from the template AT CLONE TIME — we cloned
    // BEFORE damaging, so the clone still has hp=100.
    fireAll(prog, ctxClone, cloneScript.id);

    expect(clone.props.hp).toBe(100);  // clone's enemy has its own hp
    expect(enemy.props.hp).toBe(10); // template untouched by clone logic

    // 5. Damage the clone → its OWN bar slides, template's bar does not.
    clone.props.hp = 25;
    runEvent(prog, "event_tick", ctxClone, undefined, undefined);
    const cloneFill = cloneHpBar.children[0].children[0];
    expect(cloneFill.transform.x).toBeCloseTo(-36, 5); // 25% left → -48*0.75

    // Template bar (hp 10/100) still shows its own value.
    runEvent(prog, "event_tick", ctx2, undefined, undefined);
    const tplFill = hpBarObj.children[0].children[0];
    expect(tplFill.transform.x).toBeCloseTo(-43.2, 5); // 10% left → -48*0.9
  });

  it("ROOT-level bar (no owner) falls back to its own props", () => {
    // Build a standalone HpBar at the root (no parent owner).
    let counter = 0;
    const genId = (p: string) => `${p}_${++counter}`;
    const uniqueName = (p: string, names: string[]) =>
      names.includes(p) ? `${p}${names.length + 1}` : p;
    const hpBar: any = createHpBarWidget([], genId, uniqueName);
    hpBar.parentId = null;

    const scriptObj = hpBar.children.find((c: any) => c.name === "Script");
    const ctx = makeCtx([hpBar], scriptObj.id);
    const prog = parseScript(HPBAR_SCRIPT_TEMPLATE);
    fireAll(prog, ctx, scriptObj.id);

    // Owner fallback = the HpBar itself → its own props get initialized.
    expect(hpBar.props).toBeDefined();
    expect(hpBar.props.hp).toBe(100);

    hpBar.props.hp = 50;
    runEvent(prog, "event_tick", ctx, undefined, undefined);
    const fill = hpBar.children[0].children[0];
    expect(fill.transform.x).toBeCloseTo(-24, 5);
  });

  it("widget factory builds the expected tree structure", () => {
    const { hpBar } = buildEnemyWithHpBar();
    expect(hpBar.name).toBe("HpBar");
    expect(hpBar.transform.y).toBe(-40); // floats above the owner
    expect(hpBar.children.map((c: any) => c.name).sort()).toEqual(["Clip", "Script"]);
    const clip = hpBar.children.find((c: any) => c.name === "Clip");
    expect(clip.type).toBe("clip");
    expect(clip.children[0].name).toBe("Fill");
    const scriptObj = hpBar.children.find((c: any) => c.name === "Script");
    expect(scriptObj.components[0].type).toBe("script");
    expect(scriptObj.components[0].code).toContain("props.hp");
  });
});
