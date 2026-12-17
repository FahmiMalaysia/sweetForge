import { syncWheelComponents } from "./physicsWorld";
import type { GlobalVariable, RenderObject } from "./types";

export interface RuntimeSceneSnapshot {
  id: string;
  name: string;
  objects: RenderObject[];
  variables: GlobalVariable[];
}

export interface RuntimeObjectState {
  objects: RenderObject[];
  /** Editor-only localStorage trees kept as inactive templates. They are
   * searchable/cloneable by scripts but never rendered, ticked, or simulated. */
  inactiveObjects: RenderObject[];
  locals: Record<string, Record<string, any>>;
  velocities: { id: string; vx: number; vy: number; vrot: number }[];
}

export function cloneRuntimeValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

/** Convert stored editor scalar values into runtime values. */
export function parseRuntimeValue(value: any): any {
  if (typeof value !== "string") return value;
  if (value === "true" || value === "True") return true;
  if (value === "false" || value === "False") return false;
  if (value.trim() !== "" && !Number.isNaN(Number(value))) return Number(value);
  return value;
}

/**
 * Build the immutable scene registry used by a Play session. The active editor
 * scene is replaced with its newest unsaved state before cloning.
 */
export function buildRuntimeSceneRegistry(
  scenes: RuntimeSceneSnapshot[],
  activeSceneId: string,
  activeObjects: RenderObject[],
  activeVariables: GlobalVariable[],
): RuntimeSceneSnapshot[] {
  return (scenes || []).map((scene) => ({
    id: scene.id,
    name: scene.name,
    objects: cloneRuntimeValue(scene.id === activeSceneId ? activeObjects : scene.objects || []),
    variables: cloneRuntimeValue(scene.id === activeSceneId ? activeVariables : scene.variables || []),
  }));
}

export function selectRuntimeStartupScene(
  scenes: RuntimeSceneSnapshot[],
  requestedStartupId: string | undefined,
  editorActiveSceneId: string,
): RuntimeSceneSnapshot | null {
  return scenes.find((scene) => scene.id === requestedStartupId)
    || scenes.find((scene) => scene.id === editorActiveSceneId)
    || scenes[0]
    || null;
}

export function buildRuntimeGlobals(
  variables: GlobalVariable[],
  locale: string,
  scene: Pick<RuntimeSceneSnapshot, "id" | "name">,
): Record<string, any> {
  return {
    ...Object.fromEntries((variables || []).map((variable) => [variable.name, parseRuntimeValue(variable.value)])),
    locale,
    language: locale,
    _active_scene_id: scene.id,
    _active_scene_name: scene.name,
  };
}

/** Clone one scene object tree and prepare per-object locals/velocities. */
export function buildRuntimeObjectState(objects: RenderObject[]): RuntimeObjectState {
  // localStorage subtrees have two representations:
  // 1) excluded from active objects, so they never render/tick/collide;
  // 2) retained in inactiveObjects, so editor autocomplete and script lookup
  //    can still find them (especially create("StoredPrefab")).
  const sourceClone = cloneRuntimeValue(objects || []);
  const inactiveObjects: RenderObject[] = [];
  const collectInactiveStorage = (items: any[]) => {
    for (const item of items || []) {
      if (item?.type === "localStorage") {
        inactiveObjects.push(cloneRuntimeValue(item));
        continue; // the captured container already includes its whole subtree
      }
      collectInactiveStorage(item?.children || []);
    }
  };
  collectInactiveStorage(sourceClone);
  const stripInactiveStorage = (items: any[]): any[] =>
    (items || [])
      .filter((item: any) => item?.type !== "localStorage")
      .map((item: any) => ({
        ...item,
        children: stripInactiveStorage(item.children || []),
      }));
  const clonedObjects = stripInactiveStorage(sourceClone);
  const locals: Record<string, Record<string, any>> = {};
  const velocities: { id: string; vx: number; vy: number; vrot: number }[] = [];

  // Pattern yang sama guna oleh useScriptRunner utk scan subscribed events.
  // Kita guna untuk detect: kalau script ada `on collision_enter/stay/exit:`,
  // auto-add Collision component (kalau object tak ada satu) supaya physics
  // tick tak skip objek ni. Bug fix: user letak collision script pada objek
  // tapi lupa/tak tahu kena tambah Collision component → collision tak pernah
  // fire. Dengan auto-add, syntax semula jadi "just works".
  const COLLISION_EVENT_RE = /\bon\s+collision_(?:enter|stay|exit)\b/;

  // === AUTO-ADD COLLISION + RIGIDBODY ===
  // Bila object ada script dengan collision handlers (on collision_enter/stay/exit)
  // TAPI tak ada Collision component, auto-add satu supaya physics tick tak skip.
  //
  // Ada 3 kategori object yang boleh dapat auto-add:
  //   1. Script-only ROOT (object yang SEMUA component ialah script, parentId=null)
  //      → auto-add ke diri sendiri
  //   2. Script-only CHILD (SEMUA component script, ada parentId)
  //      → auto-add ke PARENT (sebab ctx.objId redirect ke parent)
  //   3. NON-script-only object dengan collision script (e.g. sprite + script)
  //      → auto-add ke diri sendiri (INI YANG SEBELUM NI TAK DI-COVER!)
  //
  // Bug fix: sebelum ni, kategori #3 tak di-auto-add. Jadi Pokok dengan
  // sprite + script (collision_enter) tak dapat Collision component → physics
  // skip → collision_enter tak pernah fire.
  const isScriptOnly = (o: any): boolean => {
    const comps = o.components || [];
    return comps.length > 0 && comps.every((c: any) => c.type === "script");
  };
  const hasCollisionHandler = (o: any): boolean => {
    for (const c of o.components || []) {
      if (c.type === "script" && c.useCode && typeof c.code === "string" &&
          COLLISION_EVENT_RE.test(c.code)) {
        return true;
      }
    }
    return false;
  };
  const hasComponent = (o: any, type: string): boolean =>
    (o.components || []).some((c: any) => c.type === type);

  // First pass: collect list of objects yang perlu dapat auto-add.
  const autoAddTargets: { obj: any; isSelf: boolean }[] = [];
  const seen = new Set<any>();
  const visitCollect = (object: any, parentObj: any) => {
    if (hasCollisionHandler(object)) {
      if (isScriptOnly(object) && object.parentId && parentObj) {
        // Kategori #2: Script-only CHILD → auto-add to PARENT
        if (!seen.has(parentObj)) {
          seen.add(parentObj);
          if (!hasComponent(parentObj, "collision") || !hasComponent(parentObj, "rigidbody")) {
            autoAddTargets.push({ obj: parentObj, isSelf: false });
          }
        }
      } else if (!isScriptOnly(object) || !object.parentId) {
        // Kategori #1 + #3: Script-only ROOT atau NON-script-only (e.g. sprite+script)
        // → auto-add to diri sendiri
        if (!seen.has(object)) {
          seen.add(object);
          if (!hasComponent(object, "collision") || !hasComponent(object, "rigidbody")) {
            autoAddTargets.push({ obj: object, isSelf: true });
          }
        }
      }
    }
    for (const child of object.children || []) visitCollect(child, object);
  };
  clonedObjects.forEach((o: any) => visitCollect(o, null));

  const visit = (object: any) => {
    velocities.push({ id: object.id, vx: 0, vy: 0, vrot: 0 });
    locals[object.id] = locals[object.id] || {};
    // === PER-INSTANCE PROPS (object properties) ===
    // Setiap object ada props store sendiri — `self.props.NAME` read/write
    // melalui runtimeGetAttr/runtimeSetAttr. Kalau object clone (e.g. 10x
    // Pokok dari create()), setiap clone ada props sendiri — ubah satu tak
    // affects yang lain. We init to {} supaya attribute access tak
    // accidentally create pada template (yang semua clone share before
    // re-id).
    //
    // NOTE: kalau user dah set props pada template (e.g. sebelum create),
    // kita CLONE the props object supaya setiap instance dapat salinan
    // sendiri — bukan shared reference (yang akan cause "modify satu,
    // semua berubah" bug).
    if (object.props && typeof object.props === "object") {
      object.props = { ...object.props };
    } else if (!object.props) {
      object.props = {};
    }
    for (const component of object.components || []) {
      if (component.type !== "script") continue;
      for (const variable of component.localVars || []) {
        locals[object.id][variable.name] = parseRuntimeValue(variable.value);
      }
    }
    for (const child of object.children || []) visit(child);
  };
  clonedObjects.forEach(visit);

  // === WHEEL COMPONENTS (v1.5.7): komponen "wheel" di Inspector → wheel
  // joint fizik TANPA skrip. Target lalai = parent (tayar sebagai anak
  // badan kereta). requestWheelJoint idempotent — skrip wheel_joint()
  // kemudian masih boleh override opsyen.
  syncWheelComponents(clonedObjects);

  // Apply auto-additions to targets (after the visit pass to avoid mutation
  // during traversal).
  for (const target of autoAddTargets) {
    const obj = target.obj;
    if (!hasComponent(obj, "collision")) {
      const sX = Math.abs(Number(obj.transform?.sX ?? 50)) || 50;
      const sY = Math.abs(Number(obj.transform?.sY ?? 50)) || 50;
      const width = Math.max(20, sX);
      const height = Math.max(20, sY);
      obj.components = [
        ...(obj.components || []),
        {
          type: "collision",
          id: `auto_coll_${obj.id}_${Date.now().toString(36)}`,
          collisionType: "box",
          width,
          height,
          offsetX: 0,
          offsetY: 0,
          points: [],
          _autoGenerated: true,
        },
      ];
    }
    if (!hasComponent(obj, "rigidbody")) {
      obj.components = [
        ...(obj.components || []),
        {
          type: "rigidbody",
          id: `auto_rb_${obj.id}_${Date.now().toString(36)}`,
          bodyType: "static",
          sensorType: "solid",
          mass: 1,
          gravity: 0,
          friction: 0.3,
          restitution: 0,
          _autoGenerated: true,
        },
      ];
    }
  }

  return { objects: clonedObjects, inactiveObjects, locals, velocities };
}

/** Stable namespace for persistent game saves. */
export function createStoragePrefix(packageName: unknown, projectId: unknown): string {
  const namespace = String(packageName || projectId || "default")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "_");
  return `applet-game:${namespace}:`;
}
