/**
 * propertySchemaRegistry — Single source of truth untuk metadata property
 * object-level, komponen, object configuration, dan skop tambahan.
 *
 * Modul ini sengaja bebas React dan bebas side-effect (hanya `import type`),
 * supaya selamat digunakan bersama oleh:
 *   - Scripting engine (tree-walker & bytecode VM)
 *   - `scriptApiRegistry.ts` / autocomplete / popup
 *   - Properties Panel (`GameEngineApp.tsx`)
 *   - Ujian pariti CI (`scriptSchemaParity.test.ts`)
 *
 * Pemisahan metadata wajib:
 *   - `inspectorVisible`: adakah medan dipaparkan dalam Properties Panel.
 *   - `scriptVisible`: adakah medan didedahkan kepada API scripting awam.
 *   - `readOnly`: adakah skrip hanya dibenarkan membaca medan (bukan menulis).
 *
 * Exhaustive mapped types memastikan penambahan medan baharu dalam `types.ts`
 * atau `tilemap.ts` akan menggagalkan `tsc --noEmit` jika belum didaftarkan.
 */

import type {
  AnchorPreset,
  AnimationComponent,
  CollisionComponent,
  ComponentType,
  GridConfig,
  ParallaxConfig,
  RenderObject,
  RigidbodyComponent,
  SceneInstanceConfig,
  ScriptComponent,
  ScrollConfig,
  SpriteComponent,
  TextComponent,
  Transform,
  UIControlConfig,
  UIControlKind,
  WheelComponent,
} from "./types";
import type { TilemapData } from "./tilemap";

export type PropValueType =
  | "number"
  | "string"
  | "boolean"
  | "color"
  | "enum"
  | "asset"
  | "object_ref"
  | "array"
  | "json";

export type PropertyWidgetType =
  | "number"
  | "text"
  | "toggle"
  | "select"
  | "color"
  | "font"
  | "layer_mask"
  | "anchor_grid"
  | "polygon_vertices"
  | "asset"
  | "object_ref"
  | "json";

export type PropertyMutationEffect =
  | "rebuild_physics"
  | "clear_translation_key"
  | "exclusive_stretch_tile"
  | "clear_wheel_joint"
  | "clear_frame_rect";

export type PropertyGroupCategory =
  | "movement"
  | "object"
  | "animation"
  | "physics"
  | "text"
  | "sprite"
  | "ui"
  | "component"
  | "dynamic";

export interface PropertyFieldDef {
  /** Nama kanonik tepat dalam `types.ts` / `tilemap.ts`. */
  key: string;
  /** Alias snake_case atau pendek yang diterima oleh skrip. */
  aliases?: readonly string[];
  type: PropValueType;
  defaultValue?: unknown;
  min?: number;
  max?: number;
  step?: number;
  precision?: number;
  integer?: boolean;
  /** Polisi julat nombor: `clamp` = kepit + amaran; `reject` = tolak + amaran. */
  boundsMode?: "clamp" | "reject";
  choices?: readonly string[];
  label: string;
  detail: string;
  /** Adakah medan muncul dalam Properties Panel. */
  inspectorVisible: boolean;
  /** Adakah medan boleh diakses melalui API scripting awam. */
  scriptVisible: boolean;
  /** Adakah skrip hanya boleh membaca medan ini. */
  readOnly?: boolean;
  widget?: PropertyWidgetType;
  uiControlKinds?: readonly UIControlKind[];
  onMutate?: PropertyMutationEffect;
}

export interface PropertyGroupDef {
  id: string;
  /** Alias kumpulan untuk lookup dot-path / kwargs (cth. "ui", "ui_control"). */
  aliases?: readonly string[];
  kind: "object" | "transform" | "component" | "object-config";
  componentType?: ComponentType;
  objectType?: RenderObject["type"];
  /** `null` untuk property asas terus pada `RenderObject`; selain itu nama kunci. */
  objectKey: string | null;
  fnPrefix: string;
  category: PropertyGroupCategory;
  /** Adakah kumpulan mempunyai seksyen dalam Properties Panel. */
  inspectorVisible: boolean;
  /** Adakah kumpulan didedahkan kepada API scripting awam. */
  scriptVisible: boolean;
  fields: readonly PropertyFieldDef[];
}

// ---------------------------------------------------------------------------
// Exhaustive compile-time mapped-type helpers
// ---------------------------------------------------------------------------

type FieldConfig<K extends string> = Omit<PropertyFieldDef, "key"> & { key: K };

type ExhaustiveFieldMap<T extends object> = {
  [K in keyof T]-?: FieldConfig<K & string>;
};

function defineFields<T extends object>(map: ExhaustiveFieldMap<T>): readonly PropertyFieldDef[] {
  return Object.values(map) as PropertyFieldDef[];
}

type AssertExactKeys<Actual, Expected> =
  [Exclude<Actual, Expected>] extends [never]
    ? ([Exclude<Expected, Actual>] extends [never] ? true : never)
    : never;

// Semua property asas RenderObject yang bukan diurus oleh kumpulan konfigurasi lain.
type ConfigKeysOnRenderObject =
  | "transform"
  | "uiControl"
  | "clipShape"
  | "clipInset"
  | "clipPoints"
  | "scroll"
  | "grid"
  | "tilemap"
  | "parallax"
  | "sceneInstance";

type RenderObjectBaseFields = Omit<RenderObject, ConfigKeysOnRenderObject>;
type ClipConfigFields = Pick<RenderObject, "clipShape" | "clipInset" | "clipPoints">;

// Compile-time check: tiada kunci RenderObject tertinggal atau berganda.
const _assertRenderObjectCoverage: AssertExactKeys<
  keyof RenderObjectBaseFields | ConfigKeysOnRenderObject,
  keyof RenderObject
> = true;
void _assertRenderObjectCoverage;

// ---------------------------------------------------------------------------
// Shared option lists (single source of truth untuk UI & validasi)
// ---------------------------------------------------------------------------

export const ANCHOR_PRESETS: readonly AnchorPreset[] = [
  "free",
  "stretch",
  "tl",
  "tc",
  "tr",
  "ml",
  "mc",
  "mr",
  "bl",
  "bc",
  "br",
] as const;

export const COLLISION_TYPES = ["box", "circle", "polygon"] as const;
export const RIGIDBODY_TYPES = ["dynamic", "static"] as const;
export const SENSOR_TYPES = ["solid", "sensor", "none"] as const;
export const TEXT_ALIGNS = ["left", "center", "right", "justify"] as const;
export const TEXT_VALIGNS = ["top", "middle", "bottom"] as const;
export const TEXT_WRAPS = ["wrap", "nowrap", "clip"] as const;
export const GRID_ALIGNS = ["start", "center"] as const;
export const CLIP_SHAPES = ["rect", "polygon"] as const;
export const SCROLL_DIRECTIONS = ["both", "horizontal", "vertical"] as const;
export const UI_CONTROL_KINDS: readonly UIControlKind[] = [
  "toggle",
  "text_input",
  "dropdown",
  "tab",
  "tooltip",
] as const;
export const UI_FONT_WEIGHTS = ["100", "300", "400", "500", "600", "700", "800", "900"] as const;
export const UI_TEXT_ALIGNS = ["left", "center", "right"] as const;
export const RENDER_OBJECT_TYPES = [
  "clip",
  "node",
  "scroll",
  "grid",
  "parallax",
  "localStorage",
  "scene",
  "tilemap",
  "text",
  "ui-control",
] as const;

// ---------------------------------------------------------------------------
// Field definitions — exhaustive per interface in types.ts / tilemap.ts
// ---------------------------------------------------------------------------

const OBJECT_FIELDS = defineFields<RenderObjectBaseFields>({
  id: {
    key: "id",
    type: "string",
    label: "ID",
    detail: "unique object id (read-only)",
    inspectorVisible: true,
    scriptVisible: true,
    readOnly: true,
    widget: "text",
  },
  name: {
    key: "name",
    type: "string",
    defaultValue: "",
    label: "Name",
    detail: "object name",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "text",
  },
  type: {
    key: "type",
    type: "enum",
    choices: RENDER_OBJECT_TYPES,
    label: "Type",
    detail: "special object type (read-only)",
    inspectorVisible: false,
    scriptVisible: true,
    readOnly: true,
  },
  color: {
    key: "color",
    type: "color",
    defaultValue: "#4a90e2",
    label: "Color",
    detail: "base object color",
    inspectorVisible: false,
    scriptVisible: true,
    widget: "color",
  },
  components: {
    key: "components",
    type: "array",
    label: "Components",
    detail: "component list (read-only; use add_component/remove_component)",
    inspectorVisible: false,
    scriptVisible: true,
    readOnly: true,
  },
  children: {
    key: "children",
    type: "array",
    label: "Children",
    detail: "child object list (read-only)",
    inspectorVisible: false,
    scriptVisible: true,
    readOnly: true,
  },
  parentId: {
    key: "parentId",
    aliases: ["parent_id"],
    type: "object_ref",
    label: "Parent ID",
    detail: "parent object id (read-only)",
    inspectorVisible: false,
    scriptVisible: true,
    readOnly: true,
  },
  props: {
    key: "props",
    aliases: ["data"],
    type: "json",
    defaultValue: {},
    label: "Props",
    detail: "custom data dictionary",
    inspectorVisible: false,
    scriptVisible: true,
    widget: "json",
  },
  tags: {
    key: "tags",
    type: "array",
    defaultValue: [],
    label: "Tags",
    detail: "tag list for #tag queries",
    inspectorVisible: false,
    scriptVisible: true,
  },
  layer: {
    key: "layer",
    type: "string",
    defaultValue: "default",
    label: "Layer",
    detail: "object query/render layer name",
    inspectorVisible: false,
    scriptVisible: true,
    widget: "text",
  },
  groups: {
    key: "groups",
    aliases: ["group"],
    type: "array",
    defaultValue: [],
    label: "Groups",
    detail: "group list for .group queries",
    inspectorVisible: false,
    scriptVisible: true,
  },
  allowAddComponent: {
    key: "allowAddComponent",
    type: "boolean",
    defaultValue: true,
    label: "Allow Add Component",
    detail: "editor-only flag for + Comp button",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  _instanceOf: {
    key: "_instanceOf",
    type: "string",
    label: "Instance Of",
    detail: "internal scene-instance provenance tag",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  _instanceId: {
    key: "_instanceId",
    type: "string",
    label: "Instance ID",
    detail: "internal scene-instance id tag",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  _instanceSrcId: {
    key: "_instanceSrcId",
    type: "string",
    label: "Instance Source ID",
    detail: "internal scene-instance source object id tag",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
});

const TRANSFORM_FIELDS = defineFields<Transform>({
  x: {
    key: "x",
    aliases: ["position_x", "local_x"],
    type: "number",
    defaultValue: 0,
    step: 1,
    label: "X",
    detail: "position x",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  y: {
    key: "y",
    aliases: ["position_y", "local_y"],
    type: "number",
    defaultValue: 0,
    step: 1,
    label: "Y",
    detail: "position y",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  sX: {
    key: "sX",
    aliases: ["sx", "scale_x", "width", "w"],
    type: "number",
    defaultValue: 50,
    step: 1,
    label: "W",
    detail: "width / scale x",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  sY: {
    key: "sY",
    aliases: ["sy", "scale_y", "height", "h"],
    type: "number",
    defaultValue: 50,
    step: 1,
    label: "H",
    detail: "height / scale y",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  rot: {
    key: "rot",
    aliases: ["rotation", "angle"],
    type: "number",
    defaultValue: 0,
    step: 1,
    label: "R",
    detail: "rotation degrees",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  opacity: {
    key: "opacity",
    aliases: ["alpha"],
    type: "number",
    defaultValue: 1,
    min: 0,
    max: 1,
    step: 0.1,
    boundsMode: "clamp",
    label: "O",
    detail: "opacity (0..1)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  anchor: {
    key: "anchor",
    type: "enum",
    defaultValue: "free",
    choices: ANCHOR_PRESETS,
    label: "Anchor",
    detail: "responsive layout anchor preset",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "anchor_grid",
  },
  z: {
    key: "z",
    aliases: ["zIndex", "z_index"],
    type: "number",
    defaultValue: 0,
    step: 1,
    label: "Z",
    detail: "z order",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  ui: {
    key: "ui",
    aliases: ["screen_space"],
    type: "boolean",
    defaultValue: false,
    label: "UI Layer",
    detail: "screen-space UI flag (bypass camera offset)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "toggle",
  },
  visible: {
    key: "visible",
    aliases: ["visibility"],
    type: "boolean",
    defaultValue: true,
    label: "Visible",
    detail: "runtime visibility (false hides object & children)",
    inspectorVisible: false,
    scriptVisible: true,
    widget: "toggle",
  },
});

const SPRITE_FIELDS = defineFields<SpriteComponent>({
  id: {
    key: "id",
    type: "string",
    label: "ID",
    detail: "internal component id",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  type: {
    key: "type",
    type: "string",
    label: "Type",
    detail: "internal component type",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  color: {
    key: "color",
    type: "color",
    defaultValue: "#ffffff",
    label: "Col",
    detail: "sprite color",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "color",
  },
  assetUrl: {
    key: "assetUrl",
    aliases: ["asset_url", "image", "asset", "url"],
    type: "asset",
    defaultValue: "",
    label: "Asset",
    detail: "sprite image asset url",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "asset",
    onMutate: "clear_frame_rect",
  },
  stretch: {
    key: "stretch",
    type: "boolean",
    defaultValue: false,
    label: "Stretch Image",
    detail: "stretch image to bounds (mutually exclusive with tile)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "toggle",
    onMutate: "exclusive_stretch_tile",
  },
  tile: {
    key: "tile",
    type: "boolean",
    defaultValue: false,
    label: "Tile Image",
    detail: "repeat image as tile pattern (mutually exclusive with stretch)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "toggle",
    onMutate: "exclusive_stretch_tile",
  },
  tileScale: {
    key: "tileScale",
    aliases: ["tile_scale"],
    type: "number",
    defaultValue: 1,
    min: 0,
    max: 64,
    step: 0.05,
    precision: 2,
    boundsMode: "clamp",
    label: "Tile Scale",
    detail: "tile repeat scale (0..64)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  tileOffsetX: {
    key: "tileOffsetX",
    aliases: ["tile_offset_x"],
    type: "number",
    defaultValue: 0,
    step: 1,
    label: "Offset X",
    detail: "tile offset x in pixels",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  tileOffsetY: {
    key: "tileOffsetY",
    aliases: ["tile_offset_y"],
    type: "number",
    defaultValue: 0,
    step: 1,
    label: "Offset Y",
    detail: "tile offset y in pixels",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  tint: {
    key: "tint",
    type: "boolean",
    defaultValue: false,
    label: "Tint Image",
    detail: "multiply blend image with color",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "toggle",
  },
  frameRect: {
    key: "frameRect",
    type: "json",
    label: "Frame Rect",
    detail: "internal sprite-sheet crop state written by animation playback",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
});

const RIGIDBODY_FIELDS = defineFields<RigidbodyComponent>({
  id: {
    key: "id",
    type: "string",
    label: "ID",
    detail: "internal component id",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  type: {
    key: "type",
    type: "string",
    label: "Type",
    detail: "internal component type",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  gravity: {
    key: "gravity",
    type: "number",
    defaultValue: 1,
    step: 0.1,
    label: "g",
    detail: "gravity scale",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    onMutate: "rebuild_physics",
  },
  bodyType: {
    key: "bodyType",
    aliases: ["body_type", "body"],
    type: "enum",
    defaultValue: "dynamic",
    choices: RIGIDBODY_TYPES,
    label: "Type",
    detail: "rigidbody type (dynamic/static)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "select",
    onMutate: "rebuild_physics",
  },
  sensorType: {
    key: "sensorType",
    aliases: ["sensor_type", "sensor"],
    type: "enum",
    defaultValue: "solid",
    choices: SENSOR_TYPES,
    label: "Sensor/Solid",
    detail: "collision response (solid/sensor/none)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "select",
    onMutate: "rebuild_physics",
  },
  mass: {
    key: "mass",
    type: "number",
    defaultValue: 1,
    min: 0.01,
    step: 0.1,
    boundsMode: "clamp",
    label: "mass",
    detail: "body mass",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    onMutate: "rebuild_physics",
  },
  freezeRotation: {
    key: "freezeRotation",
    aliases: ["freeze_rotation"],
    type: "boolean",
    defaultValue: false,
    label: "Freeze Rotation (stay upright)",
    detail: "lock physics rotation",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "toggle",
    onMutate: "rebuild_physics",
  },
  restitution: {
    key: "restitution",
    aliases: ["bounce"],
    type: "number",
    defaultValue: 0,
    min: 0,
    max: 1,
    step: 0.1,
    boundsMode: "clamp",
    label: "bounce",
    detail: "restitution / bounciness (0..1)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    onMutate: "rebuild_physics",
  },
  friction: {
    key: "friction",
    type: "number",
    defaultValue: 0.3,
    min: 0,
    max: 1,
    step: 0.05,
    boundsMode: "clamp",
    label: "friction",
    detail: "surface friction (0..1; not shown in Properties Panel)",
    inspectorVisible: false,
    scriptVisible: true,
    widget: "number",
    onMutate: "rebuild_physics",
  },
});

const COLLISION_FIELDS = defineFields<CollisionComponent>({
  id: {
    key: "id",
    type: "string",
    label: "ID",
    detail: "internal component id",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  type: {
    key: "type",
    type: "string",
    label: "Type",
    detail: "internal component type",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  collisionType: {
    key: "collisionType",
    aliases: ["collision_type", "shape", "kind"],
    type: "enum",
    defaultValue: "box",
    choices: COLLISION_TYPES,
    label: "Shape",
    detail: "collider shape (box/circle/polygon)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "select",
    onMutate: "rebuild_physics",
  },
  points: {
    key: "points",
    type: "array",
    defaultValue: [],
    label: "Vertices",
    detail: "polygon collider vertices",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "polygon_vertices",
    onMutate: "rebuild_physics",
  },
  offsetX: {
    key: "offsetX",
    aliases: ["offset_x"],
    type: "number",
    defaultValue: 0,
    step: 1,
    label: "x",
    detail: "collider offset x",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    onMutate: "rebuild_physics",
  },
  offsetY: {
    key: "offsetY",
    aliases: ["offset_y"],
    type: "number",
    defaultValue: 0,
    step: 1,
    label: "y",
    detail: "collider offset y",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    onMutate: "rebuild_physics",
  },
  width: {
    key: "width",
    type: "number",
    defaultValue: 50,
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "w",
    detail: "collider width (or diameter for circle)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    onMutate: "rebuild_physics",
  },
  height: {
    key: "height",
    type: "number",
    defaultValue: 50,
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "h",
    detail: "collider height",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    onMutate: "rebuild_physics",
  },
  layer: {
    key: "layer",
    type: "number",
    defaultValue: 1,
    min: 1,
    max: 32,
    integer: true,
    boundsMode: "reject",
    label: "Layer",
    detail: "collision layer (integer 1..32)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "layer_mask",
    onMutate: "rebuild_physics",
  },
  mask: {
    key: "mask",
    type: "number",
    defaultValue: 65535,
    min: 0,
    max: 65535,
    integer: true,
    boundsMode: "reject",
    label: "Mask",
    detail: "collision bitmask (integer 0..65535)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "layer_mask",
    onMutate: "rebuild_physics",
  },
});

const TEXT_FIELDS = defineFields<TextComponent>({
  id: {
    key: "id",
    type: "string",
    label: "ID",
    detail: "internal component id",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  type: {
    key: "type",
    type: "string",
    label: "Type",
    detail: "internal component type",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  text: {
    key: "text",
    aliases: ["value", "content"],
    type: "string",
    defaultValue: "",
    label: "Text Content",
    detail: "text content (clears translationKey when written by script)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "text",
    onMutate: "clear_translation_key",
  },
  fontSize: {
    key: "fontSize",
    aliases: ["font_size", "size"],
    type: "number",
    defaultValue: 16,
    min: 1,
    step: 1,
    integer: true,
    boundsMode: "clamp",
    label: "Size",
    detail: "font size in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  color: {
    key: "color",
    type: "color",
    defaultValue: "#ffffff",
    label: "Color",
    detail: "text color",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "color",
  },
  fontFamily: {
    key: "fontFamily",
    aliases: ["font_family", "font"],
    type: "string",
    defaultValue: "Arial",
    label: "Font",
    detail: "font family",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "font",
  },
  shadow: {
    key: "shadow",
    type: "boolean",
    defaultValue: false,
    label: "Shadow",
    detail: "enable text drop shadow",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "toggle",
  },
  outlineWidth: {
    key: "outlineWidth",
    aliases: ["outline_width", "outline"],
    type: "number",
    defaultValue: 0,
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "Outline",
    detail: "text outline width in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  outlineColor: {
    key: "outlineColor",
    aliases: ["outline_color"],
    type: "color",
    defaultValue: "#000000",
    label: "Outline Color",
    detail: "text outline color",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "color",
  },
  align: {
    key: "align",
    type: "enum",
    defaultValue: "center",
    choices: TEXT_ALIGNS,
    label: "Align X",
    detail: "horizontal alignment (left/center/right/justify)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "select",
  },
  valign: {
    key: "valign",
    type: "enum",
    defaultValue: "middle",
    choices: TEXT_VALIGNS,
    label: "Align Y",
    detail: "vertical alignment (top/middle/bottom)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "select",
  },
  wrap: {
    key: "wrap",
    type: "enum",
    defaultValue: "wrap",
    choices: TEXT_WRAPS,
    label: "Wrap",
    detail: "word wrap mode (wrap/nowrap/clip)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "select",
  },
  lineHeight: {
    key: "lineHeight",
    aliases: ["line_height"],
    type: "number",
    defaultValue: 1.25,
    min: 0.5,
    max: 4,
    step: 0.1,
    precision: 2,
    boundsMode: "clamp",
    label: "lh",
    detail: "line height multiplier (0.5..4)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  letterSpacing: {
    key: "letterSpacing",
    aliases: ["letter_spacing"],
    type: "number",
    defaultValue: 0,
    step: 0.5,
    precision: 2,
    label: "ls",
    detail: "letter spacing in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  bbcode: {
    key: "bbcode",
    type: "boolean",
    defaultValue: true,
    label: "BBCode",
    detail: "parse BBCode formatting tags",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "toggle",
  },
  visibleChars: {
    key: "visibleChars",
    aliases: ["visible_chars"],
    type: "number",
    defaultValue: -1,
    min: -1,
    step: 1,
    integer: true,
    boundsMode: "clamp",
    label: "Visible Chars",
    detail: "visible character count (-1 = all)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  opacity: {
    key: "opacity",
    type: "number",
    defaultValue: 1,
    min: 0,
    max: 1,
    step: 0.05,
    precision: 2,
    boundsMode: "clamp",
    label: "Text Opacity",
    detail: "per-text opacity (0..1)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  translationKey: {
    key: "translationKey",
    aliases: ["translation_key"],
    type: "string",
    defaultValue: "",
    label: "Translation Key",
    detail: "optional localization key",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "text",
  },
});

const ANIMATION_FIELDS = defineFields<AnimationComponent>({
  id: {
    key: "id",
    type: "string",
    label: "ID",
    detail: "internal component id",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  type: {
    key: "type",
    type: "string",
    label: "Type",
    detail: "internal component type",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  clipId: {
    key: "clipId",
    aliases: ["clip_id"],
    type: "string",
    defaultValue: "",
    label: "Clip",
    detail: "animation clip id",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "select",
  },
  frames: {
    key: "frames",
    type: "array",
    label: "Frames",
    detail: "legacy internal frames array",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  fps: {
    key: "fps",
    type: "number",
    defaultValue: 12,
    min: 1,
    step: 1,
    integer: true,
    boundsMode: "clamp",
    label: "FPS",
    detail: "legacy fps setting",
    inspectorVisible: false,
    scriptVisible: true,
    widget: "number",
  },
  playing: {
    key: "playing",
    type: "boolean",
    defaultValue: false,
    label: "Playing",
    detail: "internal runtime playback state (use is_anim_playing)",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  autoplay: {
    key: "autoplay",
    type: "boolean",
    defaultValue: true,
    label: "Autoplay",
    detail: "play automatically on Run",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "toggle",
  },
  loop: {
    key: "loop",
    type: "boolean",
    defaultValue: true,
    label: "Loop",
    detail: "loop animation clip",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "toggle",
  },
  speed: {
    key: "speed",
    type: "number",
    defaultValue: 1,
    min: 0,
    step: 0.1,
    precision: 2,
    boundsMode: "clamp",
    label: "Speed",
    detail: "playback speed multiplier",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  _idx: {
    key: "_idx",
    type: "number",
    label: "Frame Index",
    detail: "internal animation frame index",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  _lastTime: {
    key: "_lastTime",
    type: "number",
    label: "Last Time",
    detail: "internal animation timestamp",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  _elapsed: {
    key: "_elapsed",
    type: "number",
    label: "Elapsed",
    detail: "internal animation elapsed time",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  _finished: {
    key: "_finished",
    type: "boolean",
    label: "Finished",
    detail: "internal animation finished flag",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
});

const WHEEL_FIELDS = defineFields<WheelComponent>({
  id: {
    key: "id",
    type: "string",
    label: "ID",
    detail: "internal component id",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  type: {
    key: "type",
    type: "string",
    label: "Type",
    detail: "internal component type",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  targetId: {
    key: "targetId",
    aliases: ["target_id"],
    type: "object_ref",
    defaultValue: "",
    label: "Target chassis",
    detail: "chassis object id (empty = parent)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "object_ref",
    onMutate: "rebuild_physics",
  },
  stiffness: {
    key: "stiffness",
    type: "number",
    defaultValue: 4,
    min: 0,
    step: 0.5,
    boundsMode: "clamp",
    label: "Stiffness (Hz)",
    detail: "suspension spring frequency Hz (0 = rigid)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    onMutate: "rebuild_physics",
  },
  damping: {
    key: "damping",
    type: "number",
    defaultValue: 0.6,
    min: 0,
    max: 1,
    step: 0.05,
    boundsMode: "clamp",
    label: "Damping",
    detail: "suspension damping ratio (0..1)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    onMutate: "rebuild_physics",
  },
  travel: {
    key: "travel",
    type: "number",
    defaultValue: 10,
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "Travel",
    detail: "legacy symmetric suspension travel in px",
    inspectorVisible: false,
    scriptVisible: true,
    widget: "number",
    onMutate: "rebuild_physics",
  },
  collide: {
    key: "collide",
    type: "boolean",
    defaultValue: false,
    label: "Collide with chassis",
    detail: "whether wheel collides with chassis body",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "toggle",
    onMutate: "rebuild_physics",
  },
  axisX: {
    key: "axisX",
    aliases: ["axis_x"],
    type: "number",
    defaultValue: 0,
    step: 0.1,
    label: "Axis X",
    detail: "legacy suspension axis x",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    onMutate: "rebuild_physics",
  },
  axisY: {
    key: "axisY",
    aliases: ["axis_y"],
    type: "number",
    defaultValue: 1,
    step: 0.1,
    label: "Axis Y",
    detail: "legacy suspension axis y",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    onMutate: "rebuild_physics",
  },
  travelMin: {
    key: "travelMin",
    aliases: ["travel_min"],
    type: "number",
    defaultValue: -10,
    step: 1,
    label: "min ↑ (up)",
    detail: "minimum Y travel limit in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    onMutate: "rebuild_physics",
  },
  travelMax: {
    key: "travelMax",
    aliases: ["travel_max"],
    type: "number",
    defaultValue: 10,
    step: 1,
    label: "max ↓ (down)",
    detail: "maximum Y travel limit in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    onMutate: "rebuild_physics",
  },
  moveX: {
    key: "moveX",
    aliases: ["move_x"],
    type: "boolean",
    defaultValue: false,
    label: "Move X",
    detail: "allow wheel movement along chassis X axis",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "toggle",
    onMutate: "rebuild_physics",
  },
  moveY: {
    key: "moveY",
    aliases: ["move_y"],
    type: "boolean",
    defaultValue: true,
    label: "Move Y",
    detail: "allow wheel movement along chassis Y axis",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "toggle",
    onMutate: "rebuild_physics",
  },
  travelMinX: {
    key: "travelMinX",
    aliases: ["travel_min_x"],
    type: "number",
    defaultValue: -10,
    step: 1,
    label: "min ← (left)",
    detail: "minimum X travel limit in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    onMutate: "rebuild_physics",
  },
  travelMaxX: {
    key: "travelMaxX",
    aliases: ["travel_max_x"],
    type: "number",
    defaultValue: 10,
    step: 1,
    label: "max → (right)",
    detail: "maximum X travel limit in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    onMutate: "rebuild_physics",
  },
});

// Komponen script: semua medan disekat daripada API scripting awam.
const SCRIPT_FIELDS = defineFields<ScriptComponent>({
  id: {
    key: "id",
    type: "string",
    label: "ID",
    detail: "internal component id",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  type: {
    key: "type",
    type: "string",
    label: "Type",
    detail: "internal component type",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  name: {
    key: "name",
    type: "string",
    defaultValue: "New Script",
    label: "Script Name",
    detail: "editor script label (not exposed to runtime scripts)",
    inspectorVisible: true,
    scriptVisible: false,
    readOnly: true,
    widget: "text",
  },
  nodes: {
    key: "nodes",
    type: "array",
    label: "Nodes",
    detail: "internal visual script nodes",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  wires: {
    key: "wires",
    type: "array",
    label: "Wires",
    detail: "internal visual script wires",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  localVars: {
    key: "localVars",
    type: "array",
    label: "Local Vars",
    detail: "internal script local variable definitions",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  code: {
    key: "code",
    type: "string",
    label: "Code",
    detail: "internal script source code (never writable/readable via script API)",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  useCode: {
    key: "useCode",
    type: "boolean",
    label: "Use Code",
    detail: "internal script mode toggle",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  editorMode: {
    key: "editorMode",
    type: "enum",
    choices: ["code", "visual"],
    label: "Editor Mode",
    detail: "internal script editor presentation mode",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  visualCodeSnapshot: {
    key: "visualCodeSnapshot",
    type: "string",
    label: "Visual Code Snapshot",
    detail: "internal visual-mode snapshot",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
});

const UI_CONTROL_FIELDS = defineFields<UIControlConfig>({
  kind: {
    key: "kind",
    type: "enum",
    choices: UI_CONTROL_KINDS,
    label: "Kind",
    detail: "control kind (read-only)",
    inspectorVisible: true,
    scriptVisible: true,
    readOnly: true,
  },
  label: {
    key: "label",
    type: "string",
    defaultValue: "",
    label: "Label",
    detail: "control label text",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "text",
  },
  value: {
    key: "value",
    type: "json",
    defaultValue: "",
    label: "Initial",
    detail: "control value (string or boolean depending on kind)",
    inspectorVisible: true,
    scriptVisible: true,
  },
  placeholder: {
    key: "placeholder",
    type: "string",
    defaultValue: "",
    label: "Placeholder",
    detail: "placeholder or tooltip text",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "text",
    uiControlKinds: ["text_input", "tooltip", "dropdown"],
  },
  placeholderColor: {
    key: "placeholderColor",
    aliases: ["placeholder_color"],
    type: "color",
    defaultValue: "#999999",
    label: "Placeholder",
    detail: "placeholder text color",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "color",
    uiControlKinds: ["text_input", "dropdown"],
  },
  menuBackgroundColor: {
    key: "menuBackgroundColor",
    aliases: ["menu_background_color"],
    type: "color",
    defaultValue: "#292929",
    label: "Menu bg",
    detail: "dropdown menu background color",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "color",
    uiControlKinds: ["dropdown"],
  },
  menuTextColor: {
    key: "menuTextColor",
    aliases: ["menu_text_color"],
    type: "color",
    defaultValue: "#ffffff",
    label: "Menu text",
    detail: "dropdown menu text color",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "color",
    uiControlKinds: ["dropdown"],
  },
  options: {
    key: "options",
    type: "array",
    defaultValue: [],
    label: "Options",
    detail: "dropdown/tab option items ({ label, value })",
    inspectorVisible: true,
    scriptVisible: true,
    uiControlKinds: ["dropdown", "tab"],
  },
  targetObjectId: {
    key: "targetObjectId",
    aliases: ["target_object_id"],
    type: "object_ref",
    defaultValue: "",
    label: "Target",
    detail: "tooltip target object id",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "object_ref",
    uiControlKinds: ["tooltip"],
  },
  disabled: {
    key: "disabled",
    type: "boolean",
    defaultValue: false,
    label: "Disabled",
    detail: "disable user interaction",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "toggle",
  },
  backgroundColor: {
    key: "backgroundColor",
    aliases: ["background_color"],
    type: "color",
    defaultValue: "#292929",
    label: "Background",
    detail: "control background color",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "color",
  },
  textColor: {
    key: "textColor",
    aliases: ["text_color"],
    type: "color",
    defaultValue: "#ffffff",
    label: "Text",
    detail: "control text color",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "color",
  },
  borderColor: {
    key: "borderColor",
    aliases: ["border_color"],
    type: "color",
    defaultValue: "#555555",
    label: "Border",
    detail: "control border color",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "color",
  },
  borderWidth: {
    key: "borderWidth",
    aliases: ["border_width"],
    type: "number",
    defaultValue: 1,
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "Border W",
    detail: "control border width in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  cornerRadius: {
    key: "cornerRadius",
    aliases: ["corner_radius"],
    type: "number",
    defaultValue: 4,
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "Radius",
    detail: "control corner radius in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  padding: {
    key: "padding",
    type: "number",
    defaultValue: 8,
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "Padding",
    detail: "control inner padding in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  fontFamily: {
    key: "fontFamily",
    aliases: ["font_family", "font"],
    type: "string",
    defaultValue: "sans-serif",
    label: "Font",
    detail: "control font family",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "font",
  },
  fontSize: {
    key: "fontSize",
    aliases: ["font_size", "size"],
    type: "number",
    defaultValue: 14,
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "Font size",
    detail: "control font size in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  fontWeight: {
    key: "fontWeight",
    aliases: ["font_weight"],
    type: "enum",
    defaultValue: "400",
    choices: UI_FONT_WEIGHTS,
    label: "Weight",
    detail: "font weight (100..900)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "select",
  },
  textAlign: {
    key: "textAlign",
    aliases: ["text_align"],
    type: "enum",
    defaultValue: "center",
    choices: UI_TEXT_ALIGNS,
    label: "Align",
    detail: "text alignment (left/center/right)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "select",
  },
  contentGap: {
    key: "contentGap",
    aliases: ["content_gap"],
    type: "number",
    defaultValue: 8,
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "Gap",
    detail: "gap between control elements in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  toggleWidth: {
    key: "toggleWidth",
    aliases: ["toggle_width"],
    type: "number",
    defaultValue: 34,
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "Toggle W",
    detail: "toggle track width in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    uiControlKinds: ["toggle"],
  },
  toggleHeight: {
    key: "toggleHeight",
    aliases: ["toggle_height"],
    type: "number",
    defaultValue: 20,
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "Toggle H",
    detail: "toggle track height in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    uiControlKinds: ["toggle"],
  },
  toggleKnobSize: {
    key: "toggleKnobSize",
    aliases: ["toggle_knob_size"],
    type: "number",
    defaultValue: 16,
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "Knob size",
    detail: "toggle knob size in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    uiControlKinds: ["toggle"],
  },
  toggleRadius: {
    key: "toggleRadius",
    aliases: ["toggle_radius"],
    type: "number",
    defaultValue: 99,
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "Toggle rad",
    detail: "toggle track/knob border radius in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    uiControlKinds: ["toggle"],
  },
  toggleInset: {
    key: "toggleInset",
    aliases: ["toggle_inset"],
    type: "number",
    defaultValue: 2,
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "Inset",
    detail: "toggle inner inset in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    uiControlKinds: ["toggle"],
  },
  knobColor: {
    key: "knobColor",
    aliases: ["knob_color"],
    type: "color",
    defaultValue: "#ffffff",
    label: "Knob",
    detail: "toggle knob color",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "color",
    uiControlKinds: ["toggle"],
  },
  tabIndicatorSize: {
    key: "tabIndicatorSize",
    aliases: ["tab_indicator_size"],
    type: "number",
    defaultValue: 2,
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "Indicator",
    detail: "tab indicator height in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
    uiControlKinds: ["tab"],
  },
  opacity: {
    key: "opacity",
    type: "number",
    defaultValue: 1,
    min: 0,
    max: 1,
    step: 0.1,
    precision: 2,
    boundsMode: "clamp",
    label: "Opacity",
    detail: "control opacity (0..1)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  hoverColor: {
    key: "hoverColor",
    aliases: ["hover_color"],
    type: "color",
    defaultValue: "#3a3a3a",
    label: "Hover",
    detail: "control hover color",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "color",
  },
  activeColor: {
    key: "activeColor",
    aliases: ["active_color"],
    type: "color",
    defaultValue: "#4a90e2",
    label: "Active",
    detail: "active selection color",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "color",
    uiControlKinds: ["dropdown", "tab"],
  },
  disabledColor: {
    key: "disabledColor",
    aliases: ["disabled_color"],
    type: "color",
    defaultValue: "#555555",
    label: "Off track",
    detail: "toggle OFF track / disabled color",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "color",
    uiControlKinds: ["toggle"],
  },
  accentColor: {
    key: "accentColor",
    aliases: ["accent_color"],
    type: "color",
    defaultValue: "#4a90e2",
    label: "Accent",
    detail: "toggle ON / tab accent color",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "color",
    uiControlKinds: ["toggle", "tab"],
  },
});

const CLIP_FIELDS = defineFields<ClipConfigFields>({
  clipShape: {
    key: "clipShape",
    aliases: ["shape", "clip_shape"],
    type: "enum",
    defaultValue: "rect",
    choices: CLIP_SHAPES,
    label: "Shape",
    detail: "clip shape (rect/polygon)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "select",
  },
  clipInset: {
    key: "clipInset",
    aliases: ["inset", "clip_inset"],
    type: "number",
    defaultValue: 0,
    min: 0,
    step: 1,
    integer: true,
    boundsMode: "clamp",
    label: "Inset",
    detail: "rect clip inset in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  clipPoints: {
    key: "clipPoints",
    aliases: ["points", "clip_points"],
    type: "array",
    defaultValue: [],
    label: "Clip Vertices",
    detail: "polygon clip vertices",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "polygon_vertices",
  },
});

const GRID_FIELDS = defineFields<GridConfig>({
  columns: {
    key: "columns",
    type: "number",
    defaultValue: 3,
    min: 1,
    step: 1,
    integer: true,
    boundsMode: "clamp",
    label: "Columns",
    detail: "grid column count",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  cellW: {
    key: "cellW",
    aliases: ["cell_w"],
    type: "number",
    defaultValue: 64,
    min: 1,
    step: 1,
    boundsMode: "clamp",
    label: "Cell W",
    detail: "grid cell width in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  cellH: {
    key: "cellH",
    aliases: ["cell_h"],
    type: "number",
    defaultValue: 64,
    min: 1,
    step: 1,
    boundsMode: "clamp",
    label: "Cell H",
    detail: "grid cell height in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  gapX: {
    key: "gapX",
    aliases: ["gap_x"],
    type: "number",
    defaultValue: 8,
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "Gap X",
    detail: "horizontal cell gap in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  gapY: {
    key: "gapY",
    aliases: ["gap_y"],
    type: "number",
    defaultValue: 8,
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "Gap Y",
    detail: "vertical cell gap in px",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  align: {
    key: "align",
    type: "enum",
    defaultValue: "start",
    choices: GRID_ALIGNS,
    label: "Align",
    detail: "horizontal grid alignment (start/center)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "select",
  },
  repeat: {
    key: "repeat",
    type: "json",
    label: "Template + Data Repeat",
    detail: "data-driven grid repeat config",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "json",
  },
});

const TILEMAP_FIELDS = defineFields<TilemapData>({
  assetUrl: {
    key: "assetUrl",
    aliases: ["asset_url", "image"],
    type: "asset",
    defaultValue: "",
    label: "Tileset Image",
    detail: "tileset image url",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "asset",
  },
  tileW: {
    key: "tileW",
    aliases: ["tile_w"],
    type: "number",
    defaultValue: 32,
    min: 1,
    step: 1,
    integer: true,
    boundsMode: "clamp",
    label: "W",
    detail: "tile width in source image (px)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  tileH: {
    key: "tileH",
    aliases: ["tile_h"],
    type: "number",
    defaultValue: 32,
    min: 1,
    step: 1,
    integer: true,
    boundsMode: "clamp",
    label: "H",
    detail: "tile height in source image (px)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  cellW: {
    key: "cellW",
    aliases: ["cell_w"],
    type: "number",
    defaultValue: 32,
    min: 1,
    step: 1,
    integer: true,
    boundsMode: "clamp",
    label: "W",
    detail: "world cell width (px)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  cellH: {
    key: "cellH",
    aliases: ["cell_h"],
    type: "number",
    defaultValue: 32,
    min: 1,
    step: 1,
    integer: true,
    boundsMode: "clamp",
    label: "H",
    detail: "world cell height (px)",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  chunks: {
    key: "chunks",
    type: "json",
    label: "Chunks",
    detail: "internal painted tile chunks",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  collision: {
    key: "collision",
    type: "json",
    label: "Collision",
    detail: "internal tile collision map",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  patterns: {
    key: "patterns",
    type: "array",
    label: "Patterns",
    detail: "internal saved tile patterns",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  animations: {
    key: "animations",
    type: "json",
    label: "Animations",
    detail: "internal tile animation map",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  patternAnimations: {
    key: "patternAnimations",
    type: "array",
    label: "Pattern Animations",
    detail: "internal pattern animation list",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  terrains: {
    key: "terrains",
    type: "array",
    label: "Terrains",
    detail: "internal autotile terrain configs",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
  rev: {
    key: "rev",
    type: "number",
    label: "Revision",
    detail: "internal tilemap revision counter",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
});

const PARALLAX_FIELDS = defineFields<ParallaxConfig>({
  factorX: {
    key: "factorX",
    aliases: ["factor_x"],
    type: "number",
    defaultValue: 0.5,
    step: 0.1,
    precision: 2,
    label: "Factor X",
    detail: "camera scroll speed factor x",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
  factorY: {
    key: "factorY",
    aliases: ["factor_y"],
    type: "number",
    defaultValue: 0.5,
    step: 0.1,
    precision: 2,
    label: "Factor Y",
    detail: "camera scroll speed factor y",
    inspectorVisible: true,
    scriptVisible: true,
    widget: "number",
  },
});

// Skop tambahan: tiada seksyen Properties Panel khusus dalam GameEngineApp.tsx.
const SCROLL_FIELDS = defineFields<ScrollConfig>({
  x: {
    key: "x",
    type: "number",
    defaultValue: 0,
    step: 1,
    label: "Scroll X",
    detail: "scroll offset x",
    inspectorVisible: false,
    scriptVisible: true,
    widget: "number",
  },
  y: {
    key: "y",
    type: "number",
    defaultValue: 0,
    step: 1,
    label: "Scroll Y",
    detail: "scroll offset y",
    inspectorVisible: false,
    scriptVisible: true,
    widget: "number",
  },
  contentW: {
    key: "contentW",
    aliases: ["content_w"],
    type: "number",
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "Content W",
    detail: "manual content width (0 = auto)",
    inspectorVisible: false,
    scriptVisible: true,
    widget: "number",
  },
  contentH: {
    key: "contentH",
    aliases: ["content_h"],
    type: "number",
    min: 0,
    step: 1,
    boundsMode: "clamp",
    label: "Content H",
    detail: "manual content height (0 = auto)",
    inspectorVisible: false,
    scriptVisible: true,
    widget: "number",
  },
  direction: {
    key: "direction",
    type: "enum",
    defaultValue: "both",
    choices: SCROLL_DIRECTIONS,
    label: "Direction",
    detail: "scrollable axis (both/horizontal/vertical)",
    inspectorVisible: false,
    scriptVisible: true,
    widget: "select",
  },
  dragScroll: {
    key: "dragScroll",
    aliases: ["drag_scroll"],
    type: "boolean",
    defaultValue: true,
    label: "Drag Scroll",
    detail: "allow drag-to-scroll at runtime",
    inspectorVisible: false,
    scriptVisible: true,
    widget: "toggle",
  },
  scrollbar: {
    key: "scrollbar",
    type: "json",
    label: "Scrollbar",
    detail: "scrollbar visual configuration",
    inspectorVisible: false,
    scriptVisible: true,
    widget: "json",
  },
});

const SCENE_INSTANCE_FIELDS = defineFields<SceneInstanceConfig>({
  sceneId: {
    key: "sceneId",
    aliases: ["scene_id"],
    type: "string",
    label: "Scene ID",
    detail: "referenced source scene id (read-only)",
    inspectorVisible: false,
    scriptVisible: true,
    readOnly: true,
  },
  visible: {
    key: "visible",
    type: "boolean",
    defaultValue: true,
    label: "Visible",
    detail: "instance visibility",
    inspectorVisible: false,
    scriptVisible: true,
    widget: "toggle",
  },
  overrides: {
    key: "overrides",
    type: "json",
    label: "Overrides",
    detail: "internal editor per-instance override map",
    inspectorVisible: false,
    scriptVisible: false,
    readOnly: true,
  },
});

// ---------------------------------------------------------------------------
// Master registry table
// ---------------------------------------------------------------------------

export const PROPERTY_SCHEMA_GROUPS: readonly PropertyGroupDef[] = [
  {
    id: "object",
    kind: "object",
    objectKey: null,
    fnPrefix: "object",
    category: "object",
    inspectorVisible: true,
    scriptVisible: true,
    fields: OBJECT_FIELDS,
  },
  {
    id: "transform",
    kind: "transform",
    objectKey: "transform",
    fnPrefix: "transform",
    category: "movement",
    inspectorVisible: true,
    scriptVisible: true,
    fields: TRANSFORM_FIELDS,
  },
  {
    id: "sprite",
    kind: "component",
    componentType: "sprite",
    objectKey: "sprite",
    fnPrefix: "sprite",
    category: "sprite",
    inspectorVisible: true,
    scriptVisible: true,
    fields: SPRITE_FIELDS,
  },
  {
    id: "rigidbody",
    kind: "component",
    componentType: "rigidbody",
    objectKey: "rigidbody",
    fnPrefix: "rigidbody",
    category: "physics",
    inspectorVisible: true,
    scriptVisible: true,
    fields: RIGIDBODY_FIELDS,
  },
  {
    id: "collision",
    kind: "component",
    componentType: "collision",
    objectKey: "collision",
    fnPrefix: "collision",
    category: "physics",
    inspectorVisible: true,
    scriptVisible: true,
    fields: COLLISION_FIELDS,
  },
  {
    id: "text",
    kind: "component",
    componentType: "text",
    objectKey: "text",
    fnPrefix: "text",
    category: "text",
    inspectorVisible: true,
    scriptVisible: true,
    fields: TEXT_FIELDS,
  },
  {
    id: "animation",
    kind: "component",
    componentType: "animation",
    objectKey: "animation",
    fnPrefix: "animation",
    category: "animation",
    inspectorVisible: true,
    scriptVisible: true,
    fields: ANIMATION_FIELDS,
  },
  {
    id: "wheel",
    kind: "component",
    componentType: "wheel",
    objectKey: "wheel",
    fnPrefix: "wheel",
    category: "physics",
    inspectorVisible: true,
    scriptVisible: true,
    fields: WHEEL_FIELDS,
  },
  {
    id: "script",
    kind: "component",
    componentType: "script",
    objectKey: "script",
    fnPrefix: "script",
    category: "component",
    inspectorVisible: true,
    scriptVisible: false,
    fields: SCRIPT_FIELDS,
  },
  {
    id: "uiControl",
    aliases: ["ui", "ui_control", "uicontrol"],
    kind: "object-config",
    objectType: "ui-control",
    objectKey: "uiControl",
    fnPrefix: "ui_control",
    category: "ui",
    inspectorVisible: true,
    scriptVisible: true,
    fields: UI_CONTROL_FIELDS,
  },
  {
    id: "clip",
    kind: "object-config",
    objectType: "clip",
    objectKey: null,
    fnPrefix: "clip",
    category: "object",
    inspectorVisible: true,
    scriptVisible: true,
    fields: CLIP_FIELDS,
  },
  {
    id: "grid",
    kind: "object-config",
    objectType: "grid",
    objectKey: "grid",
    fnPrefix: "grid",
    category: "object",
    inspectorVisible: true,
    scriptVisible: true,
    fields: GRID_FIELDS,
  },
  {
    id: "tilemap",
    kind: "object-config",
    objectType: "tilemap",
    objectKey: "tilemap",
    fnPrefix: "tilemap",
    category: "object",
    inspectorVisible: true,
    scriptVisible: true,
    fields: TILEMAP_FIELDS,
  },
  {
    id: "parallax",
    kind: "object-config",
    objectType: "parallax",
    objectKey: "parallax",
    fnPrefix: "parallax",
    category: "object",
    inspectorVisible: true,
    scriptVisible: true,
    fields: PARALLAX_FIELDS,
  },
  {
    id: "scroll",
    kind: "object-config",
    objectType: "scroll",
    objectKey: "scroll",
    fnPrefix: "scroll",
    category: "object",
    inspectorVisible: false,
    scriptVisible: true,
    fields: SCROLL_FIELDS,
  },
  {
    id: "sceneInstance",
    aliases: ["scene_instance", "sceneinstance"],
    kind: "object-config",
    objectType: "scene",
    objectKey: "sceneInstance",
    fnPrefix: "scene_instance",
    category: "object",
    inspectorVisible: false,
    scriptVisible: true,
    fields: SCENE_INSTANCE_FIELDS,
  },
] as const;

export const PROPERTY_SCHEMA_MAP: Readonly<Record<string, PropertyGroupDef>> = Object.fromEntries(
  PROPERTY_SCHEMA_GROUPS.map((g) => [g.id, g]),
);

const GROUP_LOOKUP_MAP = new Map<string, PropertyGroupDef>();
for (const group of PROPERTY_SCHEMA_GROUPS) {
  GROUP_LOOKUP_MAP.set(group.id.toLowerCase(), group);
  GROUP_LOOKUP_MAP.set(group.fnPrefix.toLowerCase(), group);
  for (const alias of group.aliases || []) {
    GROUP_LOOKUP_MAP.set(alias.toLowerCase(), group);
  }
}

// ---------------------------------------------------------------------------
// Lookup & metadata helpers
// ---------------------------------------------------------------------------

export function isInternalOrBlockedFieldName(name: string): boolean {
  if (!name) return true;
  if (name.startsWith("_")) return true;
  if (name === "allowAddComponent") return true;
  return false;
}

export function getPropertyGroup(idOrAlias: string): PropertyGroupDef | undefined {
  return GROUP_LOOKUP_MAP.get(String(idOrAlias || "").toLowerCase());
}

export function getPropertyField(groupIdOrAlias: string, nameOrAlias: string): PropertyFieldDef | undefined {
  const group = getPropertyGroup(groupIdOrAlias);
  if (!group) return undefined;
  if (nameOrAlias === undefined || nameOrAlias === null || nameOrAlias === "") return undefined;
  return (
    group.fields.find((f) => f.key === nameOrAlias) ||
    group.fields.find((f) => f.aliases?.includes(nameOrAlias))
  );
}

/** Lookup strict mengikut nama kanonik untuk Properties Panel. */
export function getInspectorField(groupId: string, key: string): PropertyFieldDef {
  const group = PROPERTY_SCHEMA_MAP[groupId];
  const field = group?.fields.find((f) => f.key === key);
  if (!field) {
    throw new Error(`Missing schema field "${groupId}.${key}" in propertySchemaRegistry.`);
  }
  return field;
}

// ---------------------------------------------------------------------------
// Fuzzy matching (Levenshtein <= 2) untuk "Did you mean...?"
// ---------------------------------------------------------------------------

function levenshtein(a: string, b: string): number {
  if (a.length > 32 || b.length > 32) return Infinity;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const m = a.length;
  const n = b.length;
  const d: number[] = new Array((m + 1) * (n + 1));
  for (let i = 0; i <= m; i++) d[i * (n + 1)] = i;
  for (let j = 0; j <= n; j++) d[j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i * (n + 1) + j] = Math.min(
        d[(i - 1) * (n + 1) + j] + 1,
        d[i * (n + 1) + (j - 1)] + 1,
        d[(i - 1) * (n + 1) + (j - 1)] + cost,
      );
    }
  }
  return d[m * (n + 1) + n];
}

function closestCandidate(input: string, candidates: string[]): string | undefined {
  const lower = input.toLowerCase();
  let best: string | undefined;
  let bestDist = Infinity;
  for (const cand of candidates) {
    const cl = cand.toLowerCase();
    if (cl === lower) return cand;
    const d = levenshtein(lower, cl);
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return bestDist <= 2 ? best : undefined;
}

export function findSimilarField(
  group: PropertyGroupDef,
  input: string,
  onlyScriptVisible = true,
): string | undefined {
  const candidates: string[] = [];
  for (const f of group.fields) {
    if (onlyScriptVisible && !f.scriptVisible) continue;
    candidates.push(f.key);
    if (f.aliases) candidates.push(...f.aliases);
  }
  return closestCandidate(input, candidates);
}

export function findSimilarGroup(input: string, onlyScriptVisible = true): string | undefined {
  const candidates: string[] = [];
  for (const g of PROPERTY_SCHEMA_GROUPS) {
    if (onlyScriptVisible && !g.scriptVisible) continue;
    candidates.push(g.id, g.fnPrefix);
  }
  return closestCandidate(input, candidates);
}

// ---------------------------------------------------------------------------
// Public API projections (auto-filtered strictly by scriptVisible!)
// ---------------------------------------------------------------------------

export type PublicPropertyEntry = {
  name: string;
  detail: string;
  type?: string;
};

/**
 * Unjuran kumpulan property awam untuk `scriptApiRegistry.ts` & autocomplete.
 * Hanya menyertakan kumpulan dan medan dengan `scriptVisible: true`.
 */
export function getPublicPropertyGroups(): Record<string, PublicPropertyEntry[]> {
  const out: Record<string, PublicPropertyEntry[]> = {};
  for (const group of PROPERTY_SCHEMA_GROUPS) {
    if (!group.scriptVisible) continue;
    if (group.kind === "object") continue; // object-level ada dalam OBJECT_PROPERTIES
    const entries: PublicPropertyEntry[] = [];
    for (const f of group.fields) {
      if (!f.scriptVisible) continue;
      entries.push({ name: f.key, detail: f.detail, type: f.type });
    }
    if (entries.length > 0) {
      out[group.id] = entries;
    }
  }
  return out;
}

export function getPublicObjectProperties(): PublicPropertyEntry[] {
  const out: PublicPropertyEntry[] = [];
  const objGroup = PROPERTY_SCHEMA_MAP.object;
  if (objGroup?.scriptVisible) {
    for (const f of objGroup.fields) {
      if (!f.scriptVisible) continue;
      out.push({ name: f.key, detail: f.detail, type: f.type });
    }
  }
  // Komponen / object-config yang boleh diakses secara awam pada objek
  for (const group of PROPERTY_SCHEMA_GROUPS) {
    if (!group.scriptVisible || group.kind === "object") continue;
    if (group.id === "clip") continue; // clipShape/clipInset/clipPoints disimpan terus pada objek
    out.push({
      name: group.objectKey || group.id,
      detail: `${group.id} ${group.kind === "component" ? "component" : "config"}`,
      type: group.kind,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Value validation & normalization
// ---------------------------------------------------------------------------

export type FieldValidationResult =
  | { ok: true; value: unknown; warning?: string }
  | { ok: false; warning: string };

export function validateAndNormalizeFieldValue(
  field: PropertyFieldDef,
  raw: unknown,
): FieldValidationResult {
  if (field.readOnly) {
    return {
      ok: false,
      warning: `Property "${field.key}" is read-only and cannot be modified by script.`,
    };
  }
  if (!field.scriptVisible) {
    return {
      ok: false,
      warning: `Property "${field.key}" is internal and cannot be modified by script.`,
    };
  }

  switch (field.type) {
    case "number": {
      if (typeof raw === "boolean" || raw === null || raw === undefined || raw === "") {
        return {
          ok: false,
          warning: `Invalid number for "${field.key}" (got ${JSON.stringify(raw)}).`,
        };
      }
      const num = Number(raw);
      if (!Number.isFinite(num)) {
        return {
          ok: false,
          warning: `Invalid number for "${field.key}" (got ${String(raw)}).`,
        };
      }
      let next = num;
      let warning: string | undefined;
      if (field.integer && !Number.isInteger(next)) {
        if (field.boundsMode === "reject") {
          return {
            ok: false,
            warning: `Property "${field.key}" must be an integer (got ${num}).`,
          };
        }
        next = Math.round(next);
        warning = `Property "${field.key}" rounded to integer ${next} (got ${num}).`;
      }
      if (field.min !== undefined && next < field.min) {
        if (field.boundsMode === "reject") {
          return {
            ok: false,
            warning: `Property "${field.key}" must be >= ${field.min} (got ${num}).`,
          };
        }
        next = field.min;
        warning = `Property "${field.key}" clamped to min ${field.min} (got ${num}).`;
      }
      if (field.max !== undefined && next > field.max) {
        if (field.boundsMode === "reject") {
          return {
            ok: false,
            warning: `Property "${field.key}" must be <= ${field.max} (got ${num}).`,
          };
        }
        next = field.max;
        warning = `Property "${field.key}" clamped to max ${field.max} (got ${num}).`;
      }
      return warning ? { ok: true, value: next, warning } : { ok: true, value: next };
    }

    case "boolean": {
      if (typeof raw === "boolean") return { ok: true, value: raw };
      if (raw === 1 || raw === 0) return { ok: true, value: Boolean(raw) };
      if (typeof raw === "string") {
        const lower = raw.trim().toLowerCase();
        if (lower === "true") return { ok: true, value: true };
        if (lower === "false") return { ok: true, value: false };
      }
      return {
        ok: false,
        warning: `Invalid boolean for "${field.key}" (expected True/False, got ${JSON.stringify(raw)}).`,
      };
    }

    case "enum": {
      const str = String(raw ?? "");
      if (field.choices && field.choices.length > 0 && !field.choices.includes(str)) {
        const hint = closestCandidate(str, [...field.choices]);
        const didYouMean = hint ? ` Did you mean "${hint}"?` : "";
        return {
          ok: false,
          warning: `Invalid value "${str}" for "${field.key}". Allowed: ${field.choices.join(", ")}.${didYouMean}`,
        };
      }
      return { ok: true, value: str };
    }

    case "string":
    case "color":
    case "asset":
    case "object_ref": {
      if (raw === null || raw === undefined) {
        return { ok: true, value: field.type === "object_ref" ? "" : "" };
      }
      return { ok: true, value: String(raw) };
    }

    case "array": {
      if (!Array.isArray(raw)) {
        return {
          ok: false,
          warning: `Invalid array for "${field.key}" (expected list, got ${typeof raw}).`,
        };
      }
      return { ok: true, value: raw };
    }

    case "json": {
      return { ok: true, value: raw };
    }
  }
}

// ---------------------------------------------------------------------------
// Schema path resolution & mutation helpers
// ---------------------------------------------------------------------------

export interface SchemaDiagnosticCtx {
  warn?: (msg: string) => void;
  onMutate?: (
    effect: PropertyMutationEffect,
    owner: any,
    container: any,
    fieldKey: string,
  ) => void;
}

export type SchemaPathResolution =
  | {
      ok: true;
      mode: "schema";
      group: PropertyGroupDef;
      field: PropertyFieldDef;
      container: any;
      owner: any;
      missingContainer: boolean;
    }
  | {
      ok: true;
      mode: "props";
      container: any;
      owner: any;
      subPath: string[];
    }
  | {
      ok: true;
      mode: "raw";
      container: any;
      owner: any;
      key: string;
    }
  | {
      ok: false;
      reason: "blocked" | "missing_group" | "missing_component" | "unknown_field";
      warning: string;
    };

function getGroupContainer(target: any, group: PropertyGroupDef): any {
  if (!target || typeof target !== "object") return null;
  if (group.kind === "object") return target;
  if (group.kind === "transform") return target.transform ?? null;
  if (group.kind === "component" && group.componentType) {
    return (target.components || []).find((c: any) => c?.type === group.componentType) ?? null;
  }
  if (group.id === "clip") return target;
  if (group.objectKey) return target[group.objectKey] ?? null;
  return null;
}

export function resolveSchemaPath(target: any, propPath: string): SchemaPathResolution {
  if (!target || typeof target !== "object") {
    return { ok: false, reason: "missing_group", warning: `Cannot resolve property "${propPath}" on empty target.` };
  }
  const cleanPath = String(propPath || "").trim();
  if (!cleanPath) {
    return { ok: false, reason: "unknown_field", warning: "Property path cannot be empty." };
  }
  const parts = cleanPath.split(".").filter((p) => p.length > 0);
  if (parts.length === 0) {
    return { ok: false, reason: "unknown_field", warning: `Invalid property path "${propPath}".` };
  }

  // Sekat mana-mana segmen dalaman (`_*` atau `allowAddComponent`).
  for (const part of parts) {
    if (isInternalOrBlockedFieldName(part)) {
      return {
        ok: false,
        reason: "blocked",
        warning: `Property path "${propPath}" accesses internal field "${part}" and is not exposed to scripts.`,
      };
    }
  }

  // 1-segmen: semak sama ada object-level property atau alias transform ringkas.
  if (parts.length === 1) {
    const key = parts[0];
    const objField = getPropertyField("object", key);
    if (objField) {
      if (!objField.scriptVisible) {
        return {
          ok: false,
          reason: "blocked",
          warning: `Property "${key}" is internal and cannot be accessed by script.`,
        };
      }
      return {
        ok: true,
        mode: "schema",
        group: PROPERTY_SCHEMA_MAP.object,
        field: objField,
        container: target,
        owner: target,
        missingContainer: false,
      };
    }
    const txField = getPropertyField("transform", key);
    if (txField && txField.scriptVisible && target.transform) {
      return {
        ok: true,
        mode: "schema",
        group: PROPERTY_SCHEMA_MAP.transform,
        field: txField,
        container: target.transform,
        owner: target,
        missingContainer: false,
      };
    }
    const clipField = getPropertyField("clip", key);
    if (clipField && clipField.scriptVisible && (target.type === "clip" || target.clipShape !== undefined)) {
      return {
        ok: true,
        mode: "schema",
        group: PROPERTY_SCHEMA_MAP.clip,
        field: clipField,
        container: target,
        owner: target,
        missingContainer: false,
      };
    }
    const hint = findSimilarField(PROPERTY_SCHEMA_MAP.object, key) || findSimilarField(PROPERTY_SCHEMA_MAP.transform, key);
    const didYouMean = hint ? ` Did you mean "${hint}"?` : "";
    return {
      ok: false,
      reason: "unknown_field",
      warning: `Unknown property "${key}" on object "${target.name || target.id || "object"}".${didYouMean}`,
    };
  }

  // Custom user dictionary: `props.foo.bar` sentiasa dibenarkan (data pengguna bebas).
  const first = parts[0];
  if (first === "props" || first === "data") {
    return {
      ok: true,
      mode: "props",
      container: target,
      owner: target,
      subPath: parts.slice(1),
    };
  }

  // Sokong path indeks legacy `components.0.color` dengan penguatkuasaan schema & scriptVisible.
  if (first === "components" && parts.length >= 3 && /^\d+$/.test(parts[1])) {
    const idx = Number(parts[1]);
    const comp = (target.components || [])[idx];
    if (!comp) {
      return {
        ok: false,
        reason: "missing_component",
        warning: `Object "${target.name || target.id}" has no component at index ${idx}.`,
      };
    }
    const compGroup = getPropertyGroup(comp.type);
    if (!compGroup) {
      return {
        ok: false,
        reason: "missing_group",
        warning: `Unknown component type "${String(comp.type)}".`,
      };
    }
    if (!compGroup.scriptVisible) {
      return {
        ok: false,
        reason: "blocked",
        warning: `Component "${compGroup.id}" is internal and cannot be accessed by script.`,
      };
    }
    const fieldName = parts[2];
    const field = getPropertyField(compGroup.id, fieldName);
    if (!field) {
      const hint = findSimilarField(compGroup, fieldName);
      const didYouMean = hint ? ` Did you mean "${hint}"?` : "";
      return {
        ok: false,
        reason: "unknown_field",
        warning: `Unknown property "${fieldName}" on "${compGroup.id}".${didYouMean}`,
      };
    }
    if (!field.scriptVisible) {
      return {
        ok: false,
        reason: "blocked",
        warning: `Property "${compGroup.id}.${field.key}" is internal and cannot be accessed by script.`,
      };
    }
    return {
      ok: true,
      mode: "schema",
      group: compGroup,
      field,
      container: comp,
      owner: target,
      missingContainer: false,
    };
  }

  // Penyelesaian kumpulan kanonik atau alias: `sprite.tile_scale`, `uiControl.backgroundColor`, dll.
  const group = getPropertyGroup(first);
  if (group) {
    if (!group.scriptVisible) {
      return {
        ok: false,
        reason: "blocked",
        warning: `Property group "${group.id}" is internal and cannot be accessed by script.`,
      };
    }
    const container = getGroupContainer(target, group);
    if (!container) {
      return {
        ok: false,
        reason: "missing_component",
        warning: `Object "${target.name || target.id || "object"}" has no "${group.id}" ${group.kind === "component" ? "component" : "config"}.`,
      };
    }
    const fieldName = parts[1];
    const field = getPropertyField(group.id, fieldName);
    if (!field) {
      const hint = findSimilarField(group, fieldName);
      const didYouMean = hint ? ` Did you mean "${hint}"?` : "";
      return {
        ok: false,
        reason: "unknown_field",
        warning: `Unknown property "${fieldName}" on "${group.id}".${didYouMean}`,
      };
    }
    if (!field.scriptVisible) {
      return {
        ok: false,
        reason: "blocked",
        warning: `Property "${group.id}.${field.key}" is internal and cannot be accessed by script.`,
      };
    }
    // Nested property dalam medan json (cth. `scroll.scrollbar.thickness` atau `grid.repeat.sourcePath`)
    if (parts.length > 2) {
      const nestedContainer = container[field.key];
      if (nestedContainer && typeof nestedContainer === "object") {
        let cur: any = nestedContainer;
        for (let i = 2; i < parts.length - 1; i++) {
          cur = cur?.[parts[i]];
          if (cur == null || typeof cur !== "object") {
            return {
              ok: false,
              reason: "unknown_field",
              warning: `Nested path "${propPath}" could not be traversed at "${parts[i]}".`,
            };
          }
        }
        return {
          ok: true,
          mode: "raw",
          container: cur,
          owner: target,
          key: parts[parts.length - 1],
        };
      }
      return {
        ok: false,
        reason: "unknown_field",
        warning: `Cannot traverse nested property "${propPath}" on "${group.id}.${field.key}".`,
      };
    }
    return {
      ok: true,
      mode: "schema",
      group,
      field,
      container,
      owner: target,
      missingContainer: false,
    };
  }

  const groupHint = findSimilarGroup(first);
  const didYouMean = groupHint ? ` Did you mean "${groupHint}"?` : "";
  return {
    ok: false,
    reason: "unknown_field",
    warning: `Unknown property group "${first}" in path "${propPath}".${didYouMean}`,
  };
}

export function applyFieldSideEffects(
  field: PropertyFieldDef,
  owner: any,
  container: any,
  value: unknown,
  ctx?: SchemaDiagnosticCtx,
): void {
  if (!field.onMutate || !container || typeof container !== "object") return;
  if (field.onMutate === "exclusive_stretch_tile") {
    if (field.key === "stretch" && value === true) container.tile = false;
    if (field.key === "tile" && value === true) container.stretch = false;
  } else if (field.onMutate === "clear_translation_key") {
    if (field.key === "text") delete container.translationKey;
  } else if (field.onMutate === "clear_frame_rect") {
    if (field.key === "assetUrl") container.frameRect = null;
  }
  ctx?.onMutate?.(field.onMutate, owner, container, field.key);
}

export function getPropertyBySchema(
  target: any,
  propPath: string,
  ctx?: SchemaDiagnosticCtx,
): unknown {
  const res = resolveSchemaPath(target, propPath);
  if (!res.ok) {
    ctx?.warn?.(res.warning);
    return undefined;
  }
  if (res.mode === "props") {
    let cur = res.container?.props;
    for (const seg of res.subPath) {
      if (cur == null) return undefined;
      cur = cur[seg];
    }
    return cur;
  }
  if (res.mode === "raw") {
    return res.container?.[res.key];
  }
  const value = res.container[res.field.key];
  if (value === undefined && res.field.defaultValue !== undefined) {
    return res.field.defaultValue;
  }
  return value;
}

export function setPropertyBySchema(
  target: any,
  propPath: string,
  rawValue: unknown,
  ctx?: SchemaDiagnosticCtx,
): boolean {
  const res = resolveSchemaPath(target, propPath);
  if (!res.ok) {
    ctx?.warn?.(res.warning);
    return false;
  }
  if (res.mode === "props") {
    if (!res.container.props || typeof res.container.props !== "object") {
      res.container.props = {};
    }
    let cur = res.container.props;
    for (let i = 0; i < res.subPath.length - 1; i++) {
      const seg = res.subPath[i];
      if (!cur[seg] || typeof cur[seg] !== "object") cur[seg] = {};
      cur = cur[seg];
    }
    cur[res.subPath[res.subPath.length - 1]] = rawValue;
    return true;
  }
  if (res.mode === "raw") {
    if (isInternalOrBlockedFieldName(res.key)) {
      ctx?.warn?.(`Property "${res.key}" is internal and cannot be modified by script.`);
      return false;
    }
    res.container[res.key] = rawValue;
    return true;
  }
  const check = validateAndNormalizeFieldValue(res.field, rawValue);
  if (!check.ok) {
    ctx?.warn?.(check.warning);
    return false;
  }
  if (check.warning) ctx?.warn?.(check.warning);
  res.container[res.field.key] = check.value;
  applyFieldSideEffects(res.field, res.owner, res.container, check.value, ctx);
  return true;
}

/**
 * Snapshot awam untuk satu kumpulan (hanya medan dengan `scriptVisible: true`).
 * Mengembalikan `null` jika kumpulan tiada atau tidak terdedah kepada skrip.
 */
export function readGroupSnapshot(
  target: any,
  groupIdOrAlias: string,
): Record<string, unknown> | null {
  const group = getPropertyGroup(groupIdOrAlias);
  if (!group || !group.scriptVisible) return null;
  const container = getGroupContainer(target, group);
  if (!container) return null;
  const snap: Record<string, unknown> = {};
  for (const field of group.fields) {
    if (!field.scriptVisible) continue;
    const raw = container[field.key];
    snap[field.key] = raw !== undefined ? raw : field.defaultValue;
  }
  return snap;
}

/**
 * Pemasang kwargs generik berasaskan registry (sedia untuk Fasa B).
 * Menolak medan dalaman/readOnly/tidak dikenali dengan amaran diagnostik.
 */
export function applyGroupKwargs(
  target: any,
  groupIdOrAlias: string,
  kwargs: Record<string, unknown>,
  ctx?: SchemaDiagnosticCtx,
): { applied: number; warnings: string[] } {
  const warnings: string[] = [];
  const warn = (msg: string) => {
    warnings.push(msg);
    ctx?.warn?.(msg);
  };
  const group = getPropertyGroup(groupIdOrAlias);
  if (!group || !group.scriptVisible) {
    warn(`Unknown or internal property group "${groupIdOrAlias}".`);
    return { applied: 0, warnings };
  }
  const container = getGroupContainer(target, group);
  if (!container) {
    warn(`Object "${target?.name || target?.id || "object"}" has no "${group.id}" ${group.kind === "component" ? "component" : "config"}.`);
    return { applied: 0, warnings };
  }
  let applied = 0;
  for (const [rawKey, rawVal] of Object.entries(kwargs)) {
    if (isInternalOrBlockedFieldName(rawKey)) {
      warn(`Property "${group.id}.${rawKey}" is internal and cannot be modified by script.`);
      continue;
    }
    const field = getPropertyField(group.id, rawKey);
    if (!field) {
      const hint = findSimilarField(group, rawKey);
      const didYouMean = hint ? ` Did you mean "${hint}"?` : "";
      warn(`Unknown property "${rawKey}" on "${group.id}".${didYouMean}`);
      continue;
    }
    const check = validateAndNormalizeFieldValue(field, rawVal);
    if (!check.ok) {
      warn(check.warning);
      continue;
    }
    if (check.warning) warn(check.warning);
    container[field.key] = check.value;
    applyFieldSideEffects(field, target, container, check.value, ctx);
    applied++;
  }
  return { applied, warnings };
}
