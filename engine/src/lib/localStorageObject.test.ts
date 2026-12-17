import { describe, expect, it } from "vitest";
import { buildRuntimeObjectState } from "./runtimeBootstrap";
import { flattenWithWorldTransform } from "./childUtils";
import { execBuiltinCall, runtimeResolveAuto } from "./scriptEngine";

const object = (id: string, type?: string, children: any[] = [], script = false): any => ({
  id,
  name: id,
  type,
  transform: { x: 0, y: 0, sX: 10, sY: 10, rot: 0, anchor: "free" },
  color: "#fff",
  components: script
    ? [{ id: `script-${id}`, type: "script", name: "Script", nodes: [], wires: [], localVars: [], useCode: true, code: "on run:\n    g.bad = True" }]
    : [],
  children,
});

describe("localStorage inactive container", () => {
  it("removes its complete subtree from runtime state", () => {
    const storedScript = object("stored-script", undefined, [], true);
    const storedTree = object("storage", "localStorage", [storedScript]);
    const active = object("active", undefined, [], true);

    const state = buildRuntimeObjectState([storedTree, active]);
    expect(state.objects.map((item: any) => item.id)).toEqual(["active"]);
    expect(state.inactiveObjects.map((item: any) => item.id)).toEqual(["storage"]);
    expect(state.inactiveObjects[0]?.children?.[0]?.id).toBe("stored-script");
    expect(state.locals["storage"]).toBeUndefined();
    expect(state.locals["stored-script"]).toBeUndefined();
    expect(state.velocities.some((velocity) => velocity.id === "stored-script")).toBe(false);
    expect(state.locals["active"]).toBeDefined();
  });

  it("does not flatten/render the container or stored children", () => {
    const storedTree = object("storage", "localStorage", [object("stored-child")]);
    const active = object("active");
    expect(flattenWithWorldTransform([storedTree, active]).map((item: any) => item.obj.id)).toEqual(["active"]);
  });

  it("keeps normal descendants active when they are outside storage", () => {
    const child = object("child", undefined, [], true);
    const parent = object("parent", "node", [child]);
    const state = buildRuntimeObjectState([parent]);
    expect(state.objects[0]!.children![0]!.id).toBe("child");
    expect(state.locals["child"]).toBeDefined();
  });

  it("finds and clones an inactive stored template without activating its source", () => {
    const enemy = object("enemy-template", "node", [object("gun-template")]);
    enemy.name = "Enemy";
    enemy.children[0].name = "Gun";
    const storage = object("storage", "localStorage", [enemy]);
    storage.name = "localStorage";
    const state = buildRuntimeObjectState([storage, object("active")]);
    const ctx: any = {
      globals: {}, locals: {}, allLocals: {}, functions: {}, objId: "active",
      objects: state.objects, inactiveObjects: state.inactiveObjects,
      velocities: state.velocities, createdIds: [],
      camera: { x: 0, y: 0, targetId: null, smooth: 0 },
      log: () => {},
    };

    expect(runtimeResolveAuto(ctx, "Enemy")?.id).toBe("enemy-template");
    expect(runtimeResolveAuto(ctx, "localStorage.Enemy.Gun")?.id).toBe("gun-template");

    const cloneId = execBuiltinCall("create", ["Enemy"], {}, ctx);
    const clone = ctx.objects.find((item: any) => item.id === cloneId);
    expect(clone).toBeTruthy();
    expect(clone.id).not.toBe("enemy-template");
    expect(clone.children[0].id).not.toBe("gun-template");
    expect(state.inactiveObjects[0]!.children![0]!.id).toBe("enemy-template");
    expect(state.inactiveObjects[0]!.children![0]!.components).toHaveLength(0);
  });
});
