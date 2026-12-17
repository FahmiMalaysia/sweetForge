import { describe, expect, it } from "vitest";
import type { StepCheck, TutorialMemory, TutorialObject, TutorialSnapshot } from "../types";
import { EXPECTED_CODE } from "./checks";
import { definition, firstJoystickPlayer } from "./index";

function snapshot(overrides: Partial<TutorialSnapshot> = {}): TutorialSnapshot {
  return {
    objects: [],
    selectedId: null,
    addDestination: "child",
    addMenuOpen: false,
    compMenuOpen: false,
    editingScript: null,
    runCount: 0,
    ...overrides,
  };
}

function checkFor(id: string): StepCheck {
  const step = definition.steps.find((candidate) => candidate.id === id);
  if (!step || typeof step.advance !== "function") throw new Error(`No check step: ${id}`);
  return step.advance;
}

function sprite(id: string, name: string, children: TutorialObject[] = []): TutorialObject {
  return { id, name, components: [{ type: "sprite" }], children };
}

describe("first joystick player tutorial flow", () => {
  it("accepts an actively selected child Player (not only its root parent)", () => {
    const player = sprite("player", "Player");
    const root = { id: "node", name: "Node", children: [player] };
    const now = snapshot({ objects: [root], selectedId: "player" });
    const mem: TutorialMemory = { playerId: "player" };

    expect(checkFor("select-player")(now, mem, now)).toBe(true);
    expect(checkFor("select-player-script")(now, mem, now)).toBe(true);
  });

  it("does not treat the root parent as the selected child Player", () => {
    const player = sprite("player", "Player");
    const root = { id: "node", name: "Node", children: [player] };
    const now = snapshot({ objects: [root], selectedId: "node" });
    const mem: TutorialMemory = { playerId: "player" };

    expect(checkFor("select-player")(now, mem, now)).toBe(false);
  });

  it("requires Scene root to be selected while the Add Object menu is open", () => {
    const check = checkFor("set-floor-root");
    expect(check(snapshot({ addMenuOpen: true, addDestination: "root" }), {}, snapshot())).toBe(true);
    expect(check(snapshot({ addMenuOpen: true, addDestination: "child" }), {}, snapshot())).toBe(false);
    expect(check(snapshot({ addMenuOpen: false, addDestination: "root" }), {}, snapshot())).toBe(false);
  });

  it("accepts a new root Floor but rejects a Floor nested under Player", () => {
    const player = sprite("player", "Player");
    const root = { id: "node", name: "Node", children: [player] };
    const base = snapshot({ objects: [root] });
    const floor = sprite("floor-new", "objek 2");
    const now = snapshot({ objects: [root, floor], selectedId: "floor-new", addDestination: "root" });
    const mem: TutorialMemory = { playerId: "player" };

    expect(checkFor("pick-cube-2")(now, mem, base)).toBe(true);
    expect(mem.groundId).toBe("floor-new");

    const nestedFloor = sprite("floor-child", "objek 2");
    const nestedRoot = { id: "node", name: "Node", children: [sprite("player", "Player", [nestedFloor])] };
    const nestedNow = snapshot({ objects: [nestedRoot], selectedId: "floor-child", addDestination: "child" });
    expect(checkFor("pick-cube-2")(nestedNow, { playerId: "player" }, base)).toBe(false);
  });

  it("does not auto-select an unrelated existing object for the Player step", () => {
    const existing = sprite("existing", "Existing object");
    const base = snapshot({ objects: [existing] });
    const unselected = snapshot({ objects: [existing] });
    const mem: TutorialMemory = {};
    expect(checkFor("pick-cube")(unselected, mem, base)).toBe(false);
    expect(mem.playerId).toBeUndefined();

    const selected = snapshot({ objects: [existing], selectedId: "existing" });
    expect(checkFor("pick-cube")(selected, mem, base)).toBe(true);
    expect(mem.playerId).toBe("existing");
  });

  it("reuses an existing Script child only when that Script is selected", () => {
    const script = { id: "script-child", name: "Script", components: [{ type: "script" }] };
    const player = sprite("player", "Player", [script]);
    const root = { id: "node", name: "Node", children: [player] };
    const base = snapshot({ objects: [root], selectedId: "player" });
    const mem: TutorialMemory = { playerId: "player" };

    expect(checkFor("pick-script")(base, mem, base)).toBe(false);
    expect(mem.scriptObjId).toBeUndefined();

    const selectedScript = snapshot({ objects: [root], selectedId: "script-child" });
    expect(checkFor("pick-script")(selectedScript, mem, base)).toBe(true);
    expect(mem.scriptObjId).toBe("script-child");
  });

  it("recovers the edited Script object if the selection step was skipped", () => {
    const script: TutorialObject = {
      id: "script-child",
      name: "Script",
      components: [{ id: "script-comp", type: "script", code: EXPECTED_CODE }],
    };
    const now = snapshot({
      objects: [script],
      editingScript: { objId: "script-child", compId: "script-comp" },
    });
    const mem: TutorialMemory = {};

    expect(checkFor("write-code")(now, mem, now)).toBe(true);
    expect(mem.scriptObjId).toBe("script-child");
  });

  it("checks Width only, matching the resize instruction", () => {
    const ground = sprite("floor", "floor");
    ground.transform = { sX: 50, sY: 250 };
    const now = snapshot({ objects: [ground] });
    expect(checkFor("resize")(now, { groundId: "floor" }, now)).toBe(false);

    ground.transform.sX = 200;
    expect(checkFor("resize")(now, { groundId: "floor" }, now)).toBe(true);
  });

  it("requires the Floor's Y position to be exactly 200", () => {
    const ground = sprite("floor", "floor");
    ground.transform = { y: 199 };
    const at199 = snapshot({ objects: [ground] });
    const mem: TutorialMemory = { groundId: "floor" };

    expect(checkFor("set-floor-y")(at199, mem, at199)).toBe(false);

    ground.transform = { y: 200 };
    const at200 = snapshot({ objects: [ground] });
    expect(checkFor("set-floor-y")(at200, mem, at200)).toBe(true);
  });

  it("has localized copy for every step after adding root-placement guidance", () => {
    const textIds = new Set(Object.keys(firstJoystickPlayer.steps));
    expect(definition.steps.every((step) => textIds.has(step.id))).toBe(true);
  });
});
