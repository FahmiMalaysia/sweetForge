/**
 * Object & component factories untuk Game Engine.
 *
 * Dipisah dari GameEngineUI.tsx supaya senang nak debug & upgrade
 * python custom script logic di scriptEngine.ts tanpa mengganggu UI.
 *
 * Semua factory di sini PURE — tak sentuh React state,
 * cuma return object baru dengan id & default values.
 */
import { generateId, DUMMY_COLORS, genUniqueId } from "./utils";
import type {
  WheelComponent,
  BaseComponent,
  ComponentType,
  CollisionComponent,
  RigidbodyComponent,
  SpriteComponent,
  AnimationComponent,
  TextComponent,
  ScriptComponent,
  RenderObject,
  UIControlKind,
  UIControlConfig,
} from "./types";

/** New scripts intentionally start empty in both Code and Visual editors. */
export const DEFAULT_SCRIPT_CODE = "";

/**
 * Generate a readable numbered name that is unique among siblings/roots.
 * Object names are used by dot-path scripts, so duplicate names make a later
 * object impossible to address reliably.
 */
export function createUniqueName(prefix: string, existingNames: string[] = []): string {
  const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
  const used = new Set(existingNames.filter(Boolean).map(normalize));
  let index = 1;
  while (used.has(normalize(`${prefix} ${index}`))) index++;
  return `${prefix} ${index}`;
}

/** Buat component baru mengikut jenis. Pure factory — tak side-effect. */
export function createComponent(
  type: ComponentType,
  opts: {
    color?: string;
    transformSX?: number;
    transformSY?: number;
    /** Existing component IDs — untuk elak collision. Kalau tak diberi, guna timestamp fallback. */
    existingComponentIds?: string[];
  } = {},
): BaseComponent {
  // FIX BUG: Sebelum ni generateId() tanpa arg → sentiasa return "o1".
  // Setiap component dalam object dapat "o1" → collision!
  // Sekarang: guna timestamp + random untuk component ID (C-style prefix "c"),
  // ATAU kalau existingComponentIds diberi, guna sequential "c1", "c2", ...
  const existing = opts.existingComponentIds || [];
  let id: string;
  if (existing.length > 0) {
    // Sequential: c1, c2, c3, ...
    let maxN = 0;
    for (const eid of existing) {
      const m = /^c(\d+)$/.exec(eid);
      if (m) maxN = Math.max(maxN, parseInt(m[1], 10));
    }
    id = `c${maxN + 1}`;
  } else {
    // Fallback: timestamp + random (kalau caller tak provide existing IDs)
    id = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  }
  const { color = "#888888", transformSX = 50, transformSY = 50 } = opts;

  switch (type) {
    case "collision": {
      const comp: CollisionComponent = {
        type: "collision",
        id,
        collisionType: "box",
        points: [],
        offsetX: 0,
        offsetY: 0,
        width: transformSX,
        height: transformSY,
      };
      return comp;
    }
    case "rigidbody": {
      const comp: RigidbodyComponent = {
        type: "rigidbody",
        id,
        gravity: 1,
        bodyType: "dynamic",
        sensorType: "solid",
      };
      return comp;
    }
    case "sprite": {
      const comp: SpriteComponent = {
        type: "sprite",
        id,
        color,
      };
      return comp;
    }
    case "animation": {
      const comp: AnimationComponent = {
        type: "animation",
        id,
        clipId: "",
        frames: [],
        fps: 12,
        playing: false,
        autoplay: false,
        loop: true,
        speed: 1,
      };
      return comp;
    }
    case "text": {
      const comp: TextComponent = {
        type: "text",
        id,
        text: "New Text",
        fontSize: 18,
        color: "#ffffff",
        fontFamily: "Arial",
        shadow: false,
        align: "left",
        valign: "top",
        wrap: "wrap",
        lineHeight: 1.25,
        letterSpacing: 0,
        bbcode: true,
        visibleChars: -1,
        opacity: 1,
      };
      return comp;
    }
    case "script": {
      const comp: ScriptComponent = {
        type: "script",
        id,
        name: "New Script",
        nodes: [],
        wires: [],
        localVars: [],
        useCode: true,
        code: DEFAULT_SCRIPT_CODE,
      };
      return comp;
    }
    case "wheel": {
      const comp: WheelComponent = {
        type: "wheel",
        id,
        targetId: "", // kosong = parent (tayar sebagai anak kereta)
        stiffness: 4, // Hz (0 = keras)
        damping: 0.6, // nisbah 0–1
        travel: 10, // px
        collide: false,
        axisX: 0,
        axisY: 1,
        // v1.5.11: tayar biasa — naik/turun sahaja, kiri/kanan dikunci.
        moveX: false,
        moveY: true,
        travelMin: -10, // px ke ATAS
        travelMax: 10, // px ke BAWAH
        travelMinX: -10,
        travelMaxX: 10,
      };
      return comp;
    }
    default: {
      const comp: BaseComponent = { type, id };
      return comp;
    }
  }
}

/** Buat object Cube baru (sprite component default). */
export function createCubeObject(
  index: number,
  existingIds?: string[],
  existingNames?: string[],
): RenderObject {
  const color = DUMMY_COLORS[index % DUMMY_COLORS.length];
  return {
    id: generateId(existingIds),
    name: existingNames ? createUniqueName("objek", existingNames) : `objek ${index + 1}`,
    transform: {
      x: 0,
      y: 0,
      sX: 50,
      sY: 50,
      rot: 0,
      anchor: "free",
    },
    color,
    components: [
      {
        type: "sprite",
        id: genUniqueId('comp'),
        color,
      },
    ],
  };
}

/** Buat object Text terus daripada + ADD → Text (gaya Godot RichTextLabel). */
export function createTextObject(
  index: number,
  existingIds?: string[],
  existingNames?: string[],
): RenderObject {
  return {
    id: generateId(existingIds),
    name: existingNames ? createUniqueName("Text", existingNames) : `Text ${index + 1}`,
    type: "text",
    transform: {
      x: 0,
      y: 0,
      sX: 260,
      sY: 80,
      rot: 0,
      anchor: "free",
    },
    color: "#ffffff",
    components: [
      {
        type: "text",
        id: genUniqueId("comp"),
        text: "Hello World",
        fontSize: 20,
        color: "#ffffff",
        fontFamily: "Arial",
        shadow: false,
        align: "left",
        valign: "top",
        wrap: "wrap",
        lineHeight: 1.3,
        letterSpacing: 0,
        bbcode: true,
        visibleChars: -1,
        opacity: 1,
      },
    ],
  };
}

/**
 * Create a single raw UI primitive. Unlike the existing ready-made widgets,
 * this is one ordinary hierarchy object with an editable UIControlConfig; it
 * intentionally does not synthesize decorative child objects.
 */
/** Default UIControlConfig per kind — digunakan oleh editor (createUIControlObject)
 *  DAN runtime script (ui_control()/add_component("obj","ui")) supaya kedua-dua
 *  permukaan berkongsi nilai lalai yang sama. */
export function createUIControlConfig(kind: UIControlKind): UIControlConfig {
  const labels: Record<UIControlKind, string> = {
    toggle: "Toggle",
    text_input: "Text Input",
    dropdown: "Dropdown",
    tab: "Tab",
    tooltip: "Tooltip",
  };
  const label = labels[kind];
  return {
    kind,
    label,
    value: kind === "toggle" ? false : kind === "dropdown" || kind === "tab" ? "option_1" : "",
    placeholder: kind === "text_input" ? "Enter text…" : "",
    placeholderColor: "#999999",
    menuBackgroundColor: "#202020",
    menuTextColor: "#f2f2f2",
    options: kind === "dropdown" || kind === "tab"
      ? [{ label: "Option 1", value: "option_1" }, { label: "Option 2", value: "option_2" }]
      : [],
    backgroundColor: "#252525",
    textColor: "#f2f2f2",
    borderColor: "#666666",
    borderWidth: 1,
    cornerRadius: 4,
    padding: 8,
    fontFamily: "Arial",
    fontSize: 14,
    fontWeight: "400",
    textAlign: "center",
    contentGap: 8,
    toggleWidth: 34,
    toggleHeight: 20,
    toggleKnobSize: 16,
    toggleRadius: 99,
    toggleInset: 2,
    knobColor: "#f2f2f2",
    tabIndicatorSize: 2,
    opacity: 1,
    hoverColor: "#333333",
    activeColor: "#4a90e2",
    disabledColor: "#777777",
    accentColor: "#4a90e2",
  };
}

export function createUIControlObject(
  kind: UIControlKind,
  index: number,
  existingIds?: string[],
  existingNames?: string[],
): RenderObject {
  const label = ({
    toggle: "Toggle",
    text_input: "Text Input",
    dropdown: "Dropdown",
    tab: "Tab",
    tooltip: "Tooltip",
  } as Record<UIControlKind, string>)[kind];
  const config: UIControlConfig = createUIControlConfig(kind);
  return {
    id: generateId(existingIds),
    name: existingNames ? createUniqueName(label, existingNames) : `${label} ${index + 1}`,
    type: "ui-control",
    transform: {
      x: 0,
      y: 0,
      sX: kind === "text_input" || kind === "dropdown" ? 220 : 140,
      sY: kind === "tooltip" ? 56 : 40,
      rot: 0,
      anchor: "mc",
      ui: true,
    },
    color: config.backgroundColor,
    components: [],
    children: [],
    uiControl: config,
  };
}

/** Buat object Sprite baru (dengan assetUrl). */
export function createSpriteObject(
  index: number,
  assetUrl: string,
  existingIds?: string[],
  existingNames?: string[],
): RenderObject {
  return {
    id: generateId(existingIds),
    name: existingNames ? createUniqueName("sprite", existingNames) : `sprite ${index + 1}`,
    transform: {
      x: 0,
      y: 0,
      sX: 50,
      sY: 50,
      rot: 0,
      anchor: "free",
    },
    color: DUMMY_COLORS[index % DUMMY_COLORS.length],
    components: [
      {
        type: "sprite",
        id: genUniqueId('comp'),
        assetUrl,
        // Default tint off + a valid base color so the color picker never gets
        // an undefined value (which used to crash CustomColorPicker). The tint
        // checkbox (default unticked) decides whether color affects the image.
        color: "#ffffff",
        tint: false,
      },
    ],
  };
}

/**
 * Buat object Script-only baru (logic-only, takde sprite).
 * Component script akan auto-muncul di Explorer bila ditambah.
 */
export function createScriptObject(
  index: number,
  existingIds?: string[],
  existingNames?: string[],
): { obj: RenderObject; scriptCompId: string } {
  const scriptCompId = genUniqueId('comp');
  const obj: RenderObject = {
    id: generateId(existingIds),
    name: existingNames ? createUniqueName("script", existingNames) : `script ${index + 1}`,
    transform: {
      x: 0,
      y: 0,
      sX: 50,
      sY: 50,
      rot: 0,
      anchor: "free",
    },
    color: DUMMY_COLORS[index % DUMMY_COLORS.length],
    components: [
      {
        type: "script",
        id: scriptCompId,
        name: "New Script",
        nodes: [],
        wires: [],
        localVars: [],
        useCode: true,
        code: DEFAULT_SCRIPT_CODE,
      },
    ],
  };
  return { obj, scriptCompId };
}

/**
 * Buat object "Script Blocks" — skrip yang dibuka dalam mod blok gaya
 * Scratch (editorMode: "visual") secara lalai. Ia ialah ScriptComponent
 * yang SAMA seperti Script biasa: blok disimpan sebagai sumber Python-like
 * dalam `code`, jadi parser/bytecode/export tidak perlu tahu beza.
 */
export function createScriptBlocksObject(
  index: number,
  existingIds?: string[],
  existingNames?: string[],
): { obj: RenderObject; scriptCompId: string } {
  const { obj, scriptCompId } = createScriptObject(index, existingIds, existingNames);
  const comp = obj.components[0] as ScriptComponent;
  comp.name = "New Script Blocks";
  comp.editorMode = "visual";
  return { obj, scriptCompId };
}

/** Buat Scene Instance baru — rujukan HIDUP ke scene sumber (bukan salinan). */
export function createSceneInstanceObject(
  sourceScene: { id: string; name: string },
  existingIds?: string[],
  existingNames?: string[],
): RenderObject {
  return {
    id: generateId(existingIds),
    name: existingNames ? createUniqueName(sourceScene.name, existingNames) : sourceScene.name,
    type: "scene",
    sceneInstance: { sceneId: sourceScene.id },
    transform: {
      x: 0,
      y: 0,
      sX: 120,
      sY: 120,
      rot: 0,
      anchor: "free",
    },
    color: "#4ac5e2",
    components: [],
  };
}

/** Cek samada object ni script-only (semua component type ialah "script"). */
export function isScriptOnlyObject(obj: RenderObject | null | undefined): boolean {
  if (!obj) return false;
  const comps = obj.components || [];
  return comps.length > 0 && comps.every((c) => c.type === "script");
}

/**
 * Bila tambah rigidbody & object tak ada collision,
 * auto-tambah collision component supaya physics jalan.
 */
export function maybeAddCollisionForRigidbody(
  components: BaseComponent[],
  transformSX: number,
  transformSY: number,
): BaseComponent[] {
  if (!components.some((c) => c.type === "rigidbody")) return components;
  if (components.some((c) => c.type === "collision")) return components;
  return [
    ...components,
    {
      type: "collision",
      // Component IDs must not use the object-ID fallback (which always
      // returned "o1" without an existing-ID list).
      id: genUniqueId("comp"),
      offsetX: 0,
      offsetY: 0,
      width: transformSX,
      height: transformSY,
    } as CollisionComponent,
  ];
}
