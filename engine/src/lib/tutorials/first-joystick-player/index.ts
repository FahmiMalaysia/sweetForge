/**
 * first-joystick-player/index.ts — v6 END-TO-END per user request.
 *
 * Flow:
 *   1. ensure-node (if scene empty)
 *   2. open-add → pick-cube → watch-hierarchy (3s auto) → rename "player"
 *   3. open-comp → pick-rb (rigidbody for Player)
 *   4. select-player → open-add-2 → set-floor-root → pick-cube-2 → watch-hierarchy-2 (3s auto)
 *   5. rename-2 "floor" → resize W=200+ → set-floor-y=200 → rb-2-open → rb-2-pick → static
 *   6. open-add-3 → set-joy-root → pick-joy → joy-anchor → joy-pos → joy-ui
 *   7. select-player-script → open-add-4 → pick-script → open-editor
 *   8. write-code → run
 *
 * Checks are STATE-BASED — auto-pass bila keadaan dah match.
 * pick-cube detects new visual objects recursively; Floor and Joystick are
 * explicitly created at Scene root so they cannot inherit Player/Floor parents.
 */
import type { StepCheck, TutorialDefinition, TutorialModule, TutorialStep } from "../types";
import { findById, flatten, hasComponent, rootIds } from "../tree";
import { checkJoystickCode, EXPECTED_CODE, isJoystickRoot, rigidbodyOf } from "./checks";
import * as texts from "./texts";

const newRootObjects = (now: { objects: any[] }, base: { objects: any[] }) => {
  const before = new Set(rootIds(base.objects as any));
  return (now.objects as any[]).filter((o) => !before.has(o.id));
};

const newAnyLevelIds = (now: { objects: any[] }, base: { objects: any[] }) => {
  const flatNow = flatten(now.objects as any);
  const flatBase = flatten(base.objects as any);
  const beforeIds = new Set(flatBase.map((o) => o.id));
  return flatNow.filter((o) => !beforeIds.has(o.id));
};

/** Check jika objek adalah "real object" (bukan Node kosong atau localStorage).
 *  Node: type === "node", components: []
 *  Cube: type === undefined, components: [{ type: "sprite" }]
 *  localStorage: type === "localStorage"
 *  Jadi "real" = type bukan "node" dan bukan "localStorage". */
const isRealObject = (o: any): boolean =>
  o?.type !== "node" && o?.type !== "localStorage";

/** Tutorial Player/Floor mesti objek visual, bukan script-only atau container. */
const isVisualObject = (o: any): boolean => isRealObject(o) && hasComponent(o, "sprite");

const step = (id: string, target: string | null, advance: "next" | StepCheck, opts?: { codeSample?: string; autoAdvanceMs?: number }): TutorialStep => ({
  id,
  target,
  advance,
  codeSample: opts?.codeSample,
  autoAdvanceMs: opts?.autoAdvanceMs,
});

const addMenu: StepCheck = (now) => now.addMenuOpen;

const steps: TutorialStep[] = [
  step("intro", null, "next"),

  // 1. ensure-node — if scene empty, click Hierarchy empty area to add Node.
  step("ensure-node", "hierarchy", (now, _mem, base) => {
    return base.objects.length > 0 || now.objects.length > 0;
  }),

  // 2. open-add → pick-cube → watch-hierarchy → rename
  step("open-add", "add-button", addMenu),
  step("pick-cube", "add-item-cube", (now, mem, base) => {
    // Prefer the visual object the user just added, at any hierarchy depth.
    const newVisual = newAnyLevelIds(now, base).find(isVisualObject);
    if (newVisual) {
      mem.playerId = newVisual.id;
      return true;
    }
    // Reuse an existing object only when it is the actual current selection.
    // This prevents an unrelated object from being stored in memory while the
    // Properties panel continues editing a different selection.
    const selected = findById(now.objects, now.selectedId ?? undefined);
    if (selected && isVisualObject(selected)) {
      mem.playerId = selected.id;
      return true;
    }
    return false;
  }),
  // Watch Hierarchy for 3s — auto-advance
  step("watch-hierarchy", "hierarchy", "next", { autoAdvanceMs: 3000 }),
  step("rename", "name-input", (now, mem) => {
    // FALLBACK: kalau mem.playerId undefined (user skipped pick-cube), use selectedId
    const pid = mem.playerId || now.selectedId;
    if (!pid) return false;
    mem.playerId = pid; // ensure set
    const name = findById(now.objects, pid)?.name?.trim() ?? "";
    // Case-insensitive, hardcoded English "player" (bukan terjemahan Melayu "pemain")
    return name.toLowerCase() === "player";
  }),

  // 3. open-comp → pick-rb
  step("open-comp", "add-comp", (now) => now.compMenuOpen),
  step("pick-rb", "comp-rigidbody", (now, mem) => hasComponent(findById(now.objects, mem.playerId), "rigidbody")),

  // 4. select-player → open-add-2 → pick-cube-2 → watch-hierarchy-2
  // FALLBACK: kalau mem.playerId undefined (user skipped pick-cube), use selectedId
  step("select-player", "hierarchy", (now, mem) => {
    const pid = mem.playerId || now.selectedId;
    if (!pid) return false;
    mem.playerId = pid;
    return now.selectedId === pid;
  }),
  step("open-add-2", "add-button", addMenu),
  step("set-floor-root", "add-destination-root", (now) => now.addMenuOpen && now.addDestination === "root"),
  step("pick-cube-2", "add-item-cube", (now, mem, base) => {
    // The floor must be a new Scene-root visual, not a child of Player.
    const newGround = newRootObjects(now, base).find(isVisualObject);
    if (newGround) {
      mem.groundId = newGround.id;
      return true;
    }
    // Reuse only a currently selected root visual outside the Player object.
    const selected = findById(now.objects, now.selectedId ?? undefined);
    if (
      selected &&
      selected.id !== mem.playerId &&
      rootIds(now.objects as any).includes(selected.id) &&
      isVisualObject(selected)
    ) {
      mem.groundId = selected.id;
      return true;
    }
    return false;
  }),
  // Watch Hierarchy for 3s — auto-advance
  step("watch-hierarchy-2", "hierarchy", "next", { autoAdvanceMs: 3000 }),

  // 5. rename-2 "floor" → resize W=200+ → set Y=200 → rb-2-open → rb-2-pick → static
  step("rename-2", "name-input", (now, mem) => {
    // FALLBACK: kalau mem.groundId undefined (user skipped pick-cube-2), use selectedId
    const gid = mem.groundId || now.selectedId;
    if (!gid) return false;
    mem.groundId = gid;
    const name = findById(now.objects, gid)?.name?.trim() ?? "";
    // Case-insensitive, hardcoded English "floor"
    return name.toLowerCase() === "floor";
  }),
  step("resize", "scale-wh", (now, mem) => {
    const g = findById(now.objects, mem.groundId);
    if (!g?.transform) return false;
    const sX = g.transform.sX ?? 100;
    // Arahan tutorial khusus meminta Width (W) sekurang-kurangnya 200.
    return sX >= 200;
  }),
  step("set-floor-y", "pos-y", (now, mem) => {
    const floor = findById(now.objects, mem.groundId);
    return floor?.transform?.y === 200;
  }),
  step("rb-2-open", "add-comp", (now, mem, _base) => {
    // Pass bila + Comp menu buka ATAU ground dah ada rigidbody (skip langsung)
    if (hasComponent(findById(now.objects, mem.groundId), "rigidbody")) return true;
    return now.compMenuOpen;
  }),
  step("rb-2-pick", "comp-rigidbody", (now, mem) => hasComponent(findById(now.objects, mem.groundId), "rigidbody")),
  step("static", "rb-type", (now, mem) => rigidbodyOf(findById(now.objects, mem.groundId))?.bodyType === "static"),

  // 6. open-add-3 → set-joy-root → pick-joy → joy-anchor → joy-pos → joy-ui
  step("open-add-3", "add-button", addMenu),
  step("set-joy-root", "add-destination-root", (now) => now.addMenuOpen && now.addDestination === "root"),
  step("pick-joy", "add-item-joystick", (now, mem, base) => {
    const newJoy = newRootObjects(now, base).find((o) => isJoystickRoot(o));
    if (newJoy) {
      mem.joyId = newJoy.id;
      return true;
    }
    const selected = findById(now.objects, now.selectedId ?? undefined);
    if (selected && rootIds(now.objects as any).includes(selected.id) && isJoystickRoot(selected)) {
      mem.joyId = selected.id;
      return true;
    }
    return false;
  }),
  step("joy-anchor", "anchor-grid", (now, mem) => findById(now.objects, mem.joyId)?.transform?.anchor === "bl"),
  step("joy-pos", null, "next"),
  step("joy-ui", "ui-toggle", (now, mem) => findById(now.objects, mem.joyId)?.transform?.ui === true),

  // 7. select-player-script → open-add-4 → pick-script → open-editor
  // FALLBACK: kalau mem.playerId undefined, use selectedId
  step("select-player-script", "hierarchy", (now, mem) => {
    const pid = mem.playerId || now.selectedId;
    if (!pid) return false;
    mem.playerId = pid;
    return now.selectedId === pid;
  }),
  step("open-add-4", "add-button", addMenu),
  step("pick-script", "add-item-script", (now, mem, base) => {
    const player = findById(now.objects, mem.playerId);
    const before = new Set(findById(base.objects, mem.playerId)?.children?.map((c) => c.id) ?? []);
    const newChild = player?.children?.find((c) => !before.has(c.id) && hasComponent(c, "script"));
    if (newChild) {
      mem.scriptObjId = newChild.id;
      return true;
    }
    // Reuse an existing Script child only if that exact child is selected; do
    // not advance while the Properties panel still targets Player.
    const existingScript = player?.children?.find(
      (c) => c.id === now.selectedId && hasComponent(c, "script"),
    );
    if (existingScript) {
      mem.scriptObjId = existingScript.id;
      return true;
    }
    return false;
  }),
  step("open-editor", "open-editor", (now) => now.editingScript !== null),

  // 8. write-code → run
  step("write-code", "script-editor", (now, mem) => {
    // If the user skipped the Script-selection step, recover the editor's
    // actual object instead of leaving the code check permanently blocked.
    const objId = mem.scriptObjId || now.editingScript?.objId || now.selectedId;
    const obj = findById(now.objects, objId ?? undefined);
    const comp = obj?.components?.find((c) => c.type === "script");
    if (comp) mem.scriptObjId = obj?.id;
    return checkJoystickCode(comp?.code);
  }, { codeSample: EXPECTED_CODE }),
  step("run", "run-button", (now, _mem, base) => now.runCount > base.runCount),
];

export const definition: TutorialDefinition = {
  id: "first-joystick-player",
  steps,
};

export const firstJoystickPlayer: TutorialModule = {
  definition,
  meta: texts.meta,
  description: texts.description,
  steps: texts.steps,
  labels: texts.labels,
};
