

/**
 * Anchor preset untuk responsive layout.
 *
 * Anchor menentukan bagaimana objek diposisikan relatif kepada VISIBLE REGION
 * (bukan full canvas) pada runtime. Ini selesaikan masalah "SafeZone" lama —
 * object yang anchored akan auto-reposition supaya sentiasa nampak pada
 * kedudukan yang sama RELATIVE TO DEVICE SCREEN, tak kira aspect ratio device.
 *
 * - "free"     : world object stays in centre-origin logical coordinates.
 *                If `ui=true`, free X/Y become top-left screen offsets instead.
 * - "tl".."br" : screen/layout anchor grid. Object's (x, y) are offsets from
 *                the selected anchor; the runtime converts that screen layout
 *                back to the centre-origin render coordinates.
 * - "stretch"  : object auto-scale untuk fill ENTIRE visible region. sX/sY diabaikan.
 *                Bagus untuk background, full-screen overlay, dan UI panel.
 */
export type AnchorPreset =
  | "free"
  | "tl" | "tc" | "tr"
  | "ml" | "mc" | "mr"
  | "bl" | "bc" | "br"
  | "stretch";

export type Transform = {
  x: number;
  y: number;
  sX: number;
  sY: number;
  rot: number;
  opacity?: number;
  anchor?: AnchorPreset;
  /**
   * Z-order — menentukan susunan render (objek depan/belakang).
   * - Nilai lebih besar = lebih depan (atas)
   * - Nilai lebih kecil = lebih belakang (bawah)
   * - Default 0
   *
   * Contoh: Background z=-10, Player z=0, UI z=10, Popup z=100
   */
  z?: number;
  /**
   * UI flag — kalau true, object render TANPA camera offset.
   * Maksudnya: object "melekat" pada screen, tak ikut camera movement.
   * Bagus untuk: HP bar, score, minimap, joystick, dialog box.
   *
   * Berbeza dari anchor: anchor reposition object berdasarkan visible region
   * (responsive layout). UI flag pula bypass camera offset (screen-space).
   *
   * Boleh combine: anchor="tl" + ui=true = HP bar di top-left, tak ikut camera.
   *
   * Default false. Object dengan rigidbody + ui=true = "floating frame"
   * (ada physics tapi render di screen space — jarang tapi possible).
   */
  ui?: boolean;
  /**
   * Visibility — false = object (dan semua child) TIDAK di-render (sembunyi).
   * Render-only: physics/collision/script masih aktif (macam opacity 0 penuh,
   * tapi tanpa kos render). Default true.
   *
   * Python: obj.visible = False  /  transform(visible=False)
   */
  visible?: boolean;
};

export type ComponentType = "rigidbody" | "sprite" | "collision" | "script" | "text" | "animation" | "wheel";

export interface BaseComponent {
  id: string;
  type: ComponentType;
}

/**
 * Satu petak frame yang "dipotong" daripada sprite sheet.
 * Ini BUKAN crop sebenar — hanya koordinat (x, y, w, h) dalam image asal.
 * Rendering guna sub-rectangle rujukan, jadi 1 image = berapa-banyak frame
 * pun tanpa salinan memori tambahan.
 */
export interface SpriteSheetFrameRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AnimationClip {
  id: string;
  name: string;
  /** Frames reference existing image/drawing assets by asset id. */
  frameAssetIds: string[];
  /**
   * Sprite-sheet mode — frames dipotong dari SATU image (tanpa crop betul-betul).
   * Bila `sheetAssetId` + `sheetFrames` ada, mode ini menang atas `frameAssetIds`.
   */
  sheetAssetId?: string;
  sheetFrames?: SpriteSheetFrameRect[];
  /**
   * Cutter settings semasa clip ini dicipta/di-edit — supaya "Re-cut"
   * boleh RESTORE semua nilai (grid/auto, offset, spacing, fps, loop)
   * dan user tak perlu set semula manual.
   */
  cutter?: SheetCutterParams;
  fps: number;
  loop: boolean;
  pingPong?: boolean;
  createdAt: number;
  updatedAt: number;
}

/** Settings tool "Cut Frames from Sheet" — disimpan dalam clip untuk Re-cut. */
export interface SheetCutterParams {
  /** "grid" = cols/rows manual, "auto" = auto-detect, "custom" = frames edit manual (drag/edit/padam). */
  mode: "grid" | "auto" | "custom";
  assetId: string;
  cols: number;
  rows: number;
  spacing: number;
  offsetX: number;
  offsetY: number;
  count: number;
  fps: number;
  loop: boolean;
  /** Rects terakhir yang digunakan (exact restore tanpa re-detect). */
  frames?: SpriteSheetFrameRect[];
  /**
   * Index frame (dalam `frames`) yang DIBUANG dari animation — user boleh
   * select/unselect frame mana masuk. Klip main hanya frames TANPA index ini.
   */
  excluded?: number[];
}

export interface AnimationComponent extends BaseComponent {
  type: "animation";
  /** New reusable animation clip reference. */
  clipId?: string;
  /** Legacy per-object frames fallback (kept for old projects). */
  frames?: string[];
  fps: number;
  playing: boolean;
  /** If true, starts playing when Run begins. */
  autoplay?: boolean;
  loop: boolean;
  /** playback speed multiplier; 1 = normal */
  speed?: number;
  /** internal runtime state */
  _idx?: number;
  _lastTime?: number;
  _elapsed?: number;
  _finished?: boolean;
}

export interface CollisionComponent extends BaseComponent {
  type: "collision";
  collisionType?: "box" | "circle" | "polygon";
  points?: {x: number, y: number}[];
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  /**
   * COLLISION LAYER (v1.5.9, pola Godot): nombor lapisan 1–32 objek ini
   * BERADA padanya. Diterjemah ke Box2D categoryBits = 1 << (layer-1).
   * Default 1. Berkesan untuk SEMUA bentuk (box / circle / polygon).
   */
  layer?: number;
  /**
   * COLLISION MASK (v1.5.9, pola Godot): bitmask lapisan yang objek ini
   * LANGGAR — hasil tambah 2^(n-1) untuk setiap nombor lapisan (contoh:
   * 3 = layer 1+2, 65535 = semua). Diterjemah terus ke Box2D maskBits.
   * Default 65535 (langgar semua — perilaku enjin sebelum v1.5.9).
   */
  mask?: number;
}

export interface RigidbodyComponent extends BaseComponent {
  type: "rigidbody";
  gravity: number;
  bodyType: "dynamic" | "static";
  sensorType: "solid" | "sensor" | "none";
  // === RIGIDBODY PHYSICS FIELDS ===
  // Standard physics fields.

  // Mass — object weight. Default 1. When two dynamic bodies collide,
  // the heavier one pushes the lighter one. (F = m·a)
  mass?: number;

  // Freeze Rotation — when true, physics will not rotate the object
  // (vrot always 0). Good for characters that must stay upright.
  freezeRotation?: boolean;

  // Restitution — coefficient of bounce. 0 = absorb (default), 1 = perfect bounce.
  // Bila collide, velocity along normal di-multiplied dengan -(1 + restitution).
  restitution?: number;

  // Friction — coefficient of friction (0 = frictionless, 1 = sticky).
  // Determines how much tangential velocity is dampened on contact.
  // Used for sliding vs sticking behavior. Default 0.3.
  friction?: number;
}

/**
 * Komponen WHEEL (v1.5.7) — satu tayar kereta dengan suspensi spring,
 * disambung ke badan kereta (chassis). Pola enjin lain:
 *  - Unity WheelCollider: setup suspensi di Inspector, motorTorque diset
 *    dari skrip setiap frame (N·m).
 *  - Godot VehicleWheel3D: "a node used as a CHILD of a VehicleBody3D" —
 *    tayar ialah anak badan kereta.
 * Di enjin ini: objek tayar berkomponen "wheel" idealnya di-parent sebagai
 * ANAK badan kereta di Hierarchy (target lalai = parent). Motor dikawal
 * melalui skrip set_wheel_motor() — kelajuan tanah px/s + tork N·m.
 */
export interface WheelComponent extends BaseComponent {
  type: "wheel";
  /** Id badan kereta. Kosong = parent objek ini (tayar sebagai anak). */
  targetId?: string;
  /** Frekuensi spring suspensi dalam Hz (0 = keras/aksle tetap). Default 4.
   * Ditukar ke N/m semasa materialize ikut b2LinearStiffness Box2D 2.4.1. */
  stiffness?: number;
  /** Nisbah redaman 0–1 (1 = hampir kritikal). Default 0.6. */
  damping?: number;
  /** Had luncur suspensi px (setiap arah). Default 10. */
  travel?: number;
  /** Tayar langgar badan kereta sendiri? Default false (Unity-style). */
  collide?: boolean;
  /** Paksi suspensi dalam ruang enjin (y ke bawah). Default (0, 1) menegak. */
  axisX?: number;
  axisY?: number;
  /**
   * HAD luncur suspensi MINIMUM px sepanjang paksi (arah SANGKAN paksi =
   * negatif). Default −10 (warisi travel lama simetri). Diuji dalam
   * wheelTravelLimits.test.ts — tayar TIDAK PERNAH melebihi had ini.
   */
  travelMin?: number;
  /** Had luncur suspensi MAKSIMUM px sepanjang paksi (arah paksi = positif).
   * Default +10. Contoh: tayar boleh turun 12px tapi hanya naik 4px →
   * travelMin=−4, travelMax=12. Visual min/max dilukis di kanvas editor
   * bila objek dipilih (gizmo dashed + label min/max). */
  travelMax?: number;
  /**
   * MOVE X / MOVE Y (v1.5.11) — arah mana tayar DIBENARKAN bergerak relatif
   * badan kereta. Paksi ikut badan kereta (X = kiri/kanan, Y = atas/bawah).
   *   moveY ON  → naik/turun antara travelMin (negatif = atas) .. travelMax (positif = bawah)
   *   moveX ON  → kiri/kanan antara travelMinX (negatif = kiri) .. travelMaxX (positif = kanan)
   *   OFF       → dikunci pada 0 di arah itu.
   * Tayar biasa: moveY ON, moveX OFF. Kedua-dua tak ditetapkan = projek
   * lama (guna axisX/axisY). Logik dikongsi dalam lib/wheelLimits.ts.
   */
  moveX?: boolean;
  moveY?: boolean;
  /** Had X minimum px (negatif = kiri). Default −10. Hanya bila moveX ON. */
  travelMinX?: number;
  /** Had X maksimum px (positif = kanan). Default +10. Hanya bila moveX ON. */
  travelMaxX?: number;
}

export interface SpriteComponent extends BaseComponent {
  type: "sprite";
  color: string;
  assetUrl?: string;
  stretch?: boolean;
  /** UV Tiling — bila true, image diulang (tile) dalam objek, bukan stretch.
   * Macam CSS background-repeat. Berguna untuk pattern, ground texture, dll. */
  tile?: boolean;
  /** Scale setiap tile (1 = saiz asal aset, 2 = 2× lebih besar).
   * Hanya berkesan bila tile=true. */
  tileScale?: number;
  /** Horizontal repeat-pattern offset in logical pixels; used only when tile=true. */
  tileOffsetX?: number;
  /** Vertical repeat-pattern offset in logical pixels; used only when tile=true. */
  tileOffsetY?: number;
  /**
   * Tint image with `color` (multiply blend, NOT an opaque overlay).
   * When true the image keeps its detail but is recolored toward `color`.
   * Default false (unticked) — color never affects an image until ticked.
   */
  tint?: boolean;
  /**
   * RUNTIME STATE (ditulis oleh animation playback, bukan inspector):
   * frame aktif yang "dipotong" dari sprite sheet (sub-rectangle rujukan
   * atas `assetUrl`). Null/undefined = render image penuh macam biasa.
   */
  frameRect?: SpriteSheetFrameRect | null;
}

export interface TextComponent extends BaseComponent {
  type: "text";
  text: string;
  fontSize: number;
  color: string;
  fontFamily?: string;
  shadow?: boolean;
  outlineWidth?: number;
  outlineColor?: string;
  /** Text alignment: "left", "center", "right", "justify". */
  align?: "left" | "center" | "right" | "justify";
  /** Vertical alignment inside text box: "top", "middle", "bottom". */
  valign?: "top" | "middle" | "bottom";
  /** Word wrap / overflow: "wrap" (default), "nowrap", "clip". */
  wrap?: "wrap" | "nowrap" | "clip";
  /** Line height multiplier (default 1.25). */
  lineHeight?: number;
  /** Letter spacing in px (default 0). */
  letterSpacing?: number;
  /** Parse Godot-style BBCode tags ([color], [b], [wave], [shake], [pause=0.5], etc.). Default true. */
  bbcode?: boolean;
  /** Godot-style visible_characters: -1 = show all; 0..N = reveal first N chars without shifting layout! */
  visibleChars?: number;
  /** Per-text opacity (0..1). Independent from object transform.opacity. */
  opacity?: number;
  /** Optional key from Game Settings → Localization language files.
   * When present, runtime displays the translated string and uses `text` as its fallback. */
  translationKey?: string;
}

export type EntityComponent =
  | BaseComponent
  | CollisionComponent
  | RigidbodyComponent
  | SpriteComponent
  | AnimationComponent
  | ScriptComponent
  | TextComponent
  | WheelComponent;

export type GlobalVariableType = "number" | "string" | "boolean";

export interface GlobalVariable {
  id: string;
  name: string;
  type: GlobalVariableType;
  value: any;
  logToConsole: boolean;
}

export type BlockType =
  | "event_run"
  | "event_load"
  | "event_screen_touch"
  | "event_obj_touch"
  | "event_tick"
  | "event_joystick"
  | "action_set_var"
  | "action_set_text"
  | "action_get_prop"
  | "action_destroy"
  | "action_create"
  | "action_set_sprite"
  | "action_set_opacity"
  | "action_play_sound"
  | "action_transform"
  | "action_velocity"
  | "action_camera_follow"
  | "action_save_ram"
  | "action_load_ram"
  | "action_save_storage"
  | "action_load_storage"
  | "control_if_var"
  | "control_if_col"
  | "control_wait"
  | "control_repeat"
  | "control_load_scene";

export interface ScriptNode {
  id: string;
  type: BlockType;
  x: number;
  y: number;
  params: Record<string, string>;
}

export interface ScriptWire {
  id: string;
  fromNode: string;
  fromPin: string;
  toNode: string;
  toPin: string;
}

export interface ScriptComponent extends BaseComponent {
  type: "script";
  name: string;
  nodes: ScriptNode[];
  wires: ScriptWire[];
  localVars: GlobalVariable[];
  /**
   * Code mode (Python-like). Jika di-set, engine akan execute code ini
   * dan ignore nodes/wires (visual script legacy). Editor akan tunjuk
   * CodeEditor VS Code-style, bukan node graph.
   */
  code?: string;
  /** Toggle: kalau true, guna `code`. Kalau false, guna nodes+wires (legacy). */
  useCode?: boolean;
  /** Editor presentation only. Visual mode edits the same `code` source and
   * therefore executes identically to manual Code mode. */
  editorMode?: "code" | "visual";
  /** Last source emitted by Visual mode. Code-mode changes are compared with
   * this snapshot to mark affected blocks as "Edited in Code". */
  visualCodeSnapshot?: string;
}

/**
 * SCENE INSTANCE config — only for type="scene" objects (scene composition).
 *
 * A scene instance is a LIVE REFERENCE to another scene: it stores only the
 * source sceneId (never a copy of the objects). Every view (editor canvas,
 * hierarchy, run, export) re-reads the source scene content at resolve time,
 * so editing the source scene automatically updates every scene that embeds
 * it. See src/lib/sceneInstances.ts (resolveSceneInstances).
 */
export interface SceneInstanceConfig {
  /** Source scene id (live reference — id first, matching load_scene rules). */
  sceneId: string;
  /** Per-instance overrides keyed by SOURCE object id. Only a safe subset is
   * applied (name/color/visible/props + transform merge). Fasa 2 adds editor
   * UI; the resolver already applies them at every view. */
  overrides?: Record<string, SceneObjectOverride>;
  /** Hide the whole instance without deleting it (content is not expanded). */
  visible?: boolean;
}

/** Safe per-object override patch (source-object-id keyed). */
export interface SceneObjectOverride {
  name?: string;
  color?: string;
  visible?: boolean;
  props?: Record<string, any>;
  /** Merged key-by-key onto the source transform (partial patch). */
  transform?: Partial<Transform>;
}

export type RenderObject = {
  id: string;
  name: string;
  /** Object type — "clip"/"node"/"scroll"/"grid"/"parallax" for special
   *  containers, undefined for regular objects (backward compatible).
   *  "scene" = live reference to another scene (sceneInstance config). */
  type?: "clip" | "node" | "scroll" | "grid" | "parallax" | "localStorage" | "scene" | "tilemap" | "text" | "ui-control";
  /** TILEMAP (v1.6.0) — data lapisan petak untuk type="tilemap" (lib/tilemap). */
  tilemap?: import("./tilemap").TilemapData;
  transform: Transform;
  color: string;
  components: EntityComponent[];
  /** Child objects — inherit parent transform (position, rotation, scale).
   * Nested children supported (children of children).
   * Python access: velocity_obj("parent.child") — dot notation path. */
  children?: RenderObject[];
  /** Parent ID — null/undefined untuk root object. */
  parentId?: string | null;
  /** User-defined runtime/editor properties for scripts: player.props.hp = 100 */
  props?: Record<string, any>;
  /** Optional raw UI primitive; its appearance is authored in Properties. */
  uiControl?: UIControlConfig;
  /** Tags for queries/collision filters: #enemy, #ground */
  tags?: string[];
  /** Optional physics/render layer name. Default: "default" */
  layer?: string;
  /** Optional groups, also matched by .group filters. */
  groups?: string[];
  /** Whether user can add more components via "+ Comp" button in Properties.
   * Default: true (undefined = true). Set false for UI-specific objects
   * (like Clip) yang dah ada fixed behavior. */
  allowAddComponent?: boolean;
  /** Clip shape mode — only for type="clip" objects.
   * "rect" = clip children to object bounds. "polygon" = custom shape. */
  clipShape?: "rect" | "polygon";
  /** Clip inset (px) — for rect mode. Shrinks clip area inward from each edge. */
  clipInset?: number;
  /** Clip polygon points — for polygon mode. Relative to object's top-left. */
  clipPoints?: { x: number; y: number }[];
  /**
   * SCROLL container config — only for type="scroll".
   * The object's transform = VIEWPORT (position + size). `scroll.x/y` is the
   * content offset applied to all children (children world = viewport + child
   * local − offset). Content is NOT clipped by default (bleed-through), per
   * design — nest inside a Clip object to crop.
   */
  scroll?: ScrollConfig;
  /**
   * GRID layout config — only for type="grid".
   * Auto-positions children by their index (columns/cells/gaps). A child's
   * transform.x/y becomes an offset WITHIN its cell.
   */
  grid?: GridConfig;
  /**
   * PARALLAX config — only for type="parallax".
   * The container (and its children) move with the CAMERA at a scaled speed:
   *   screen = world − camera × factor
   *   factor 0 = stuck to screen (like UI), 1 = normal, 0.5 = half speed.
   * Render-only: physics/collision/scripts still use true world coordinates.
   * Python: MyParallax.parallax.factorX = 0.5  (plain dot-notation, no new fn)
   */
  parallax?: ParallaxConfig;
  /**
   * SCENE INSTANCE config — only for type="scene" objects.
   * The object acts as an anchor: its transform positions the whole embedded
   * scene; children are resolved from the source scene at view/run time.
   */
  sceneInstance?: SceneInstanceConfig;
  /** Runtime provenance tags (added by resolveSceneInstances / run bootstrap,
   * never serialized by the editor): which scene instance an expanded object
   * came from. Mirrors the existing _streamedFrom pattern. */
  _instanceOf?: string;
  _instanceId?: string;
  _instanceSrcId?: string;
};
export interface ParallaxConfig {
  /** Camera speed factor on X. Default 0.5. */
  factorX: number;
  /** Camera speed factor on Y. Default 0.5. */
  factorY: number;
}
export interface ScrollConfig {
  /** Current content offset (px, world units). Clamped to [0, maxScroll]. */
  x: number;
  y: number;
  /** Manual content size (px). 0/undefined = auto-measure children bounds. */
  contentW?: number;
  contentH?: number;
  /** Scrollable axis. Default "both". */
  direction?: "both" | "horizontal" | "vertical";
  /** Allow drag-to-scroll at runtime. Default true. */
  dragScroll?: boolean;
  /** Scrollbar visual config. */
  scrollbar?: ScrollbarConfig;
}
export interface ScrollbarConfig {
  /** "always" | "auto" (show only when scrollable) | "never". Default "auto". */
  show?: "always" | "auto" | "never";
  /** Asset id/url of the bar track image (optional). */
  trackImage?: string;
  /** Asset id/url of the bar thumb image (optional). */
  thumbImage?: string;
  /** Bar thickness (px). Default 8. */
  thickness?: number;
  /** Minimum thumb size (px). Default 24. */
  thumbMin?: number;
  /** Bar color when no image. Default "#ffffff". */
  color?: string;
  /** Bar opacity (0..1). Default 0.6. */
  opacity?: number;
  /** Margin from the viewport edge (px). Default 2. */
  margin?: number;
}
export interface GridConfig {
  /** Number of columns. Default 3. */
  columns: number;
  /** Cell size (px). Default 64. */
  cellW: number;
  cellH: number;
  /** Spacing between cells (px). Default 8. */
  gapX: number;
  gapY: number;
  /** Horizontal alignment of the whole grid within the container. */
  align?: "start" | "center";
  /** Optional data-driven repeat source; omitted = current manual-child mode. */
  repeat?: GridRepeatConfig;
};

/**
 * Optional data-driven Grid mode. A child marked as `templateObjectId` is a
 * single authorable scene template; runtime/editor preview instantiate it for
 * each item from `sourcePath`, applying explicit property bindings. The
 * template itself remains in the hierarchy and editable in Properties.
 */
export interface GridRepeatConfig {
  /** Dot path from the grid object (for example `self.props.items`). */
  sourcePath: string;
  /** ID of the one child object used as the repeated template. */
  templateObjectId: string;
  /** Optional stable field used to identify entries across refreshes. */
  keyField?: string;
  /** Optional inline data list; sourcePath can instead point to any object props path. */
  data?: any[];
  /** Map template object property paths to fields on each data item. */
  bindings: GridRepeatBinding[];
}

export interface GridRepeatBinding {
  /** Target path relative to the template root, e.g. `Icon.sprite.assetUrl`. */
  targetPath: string;
  /** Source path relative to the current item, e.g. `icon`. */
  sourcePath: string;
}

export type UIControlKind = "toggle" | "text_input" | "dropdown" | "tab" | "tooltip";

export interface UIControlOption {
  label: string;
  value: string;
}

/**
 * Raw, property-driven runtime control. This stores authored appearance and
 * behavior as data on a normal scene object; controls are not prebuilt widget
 * trees, so every visual token can be edited by the developer.
 */
export interface UIControlConfig {
  kind: UIControlKind;
  label: string;
  value: string | boolean;
  placeholder?: string;
  placeholderColor?: string;
  menuBackgroundColor?: string;
  menuTextColor?: string;
  options?: UIControlOption[];
  targetObjectId?: string;
  disabled?: boolean;
  /** Common, fully authored visual properties. */
  backgroundColor: string;
  textColor: string;
  borderColor: string;
  borderWidth: number;
  cornerRadius: number;
  padding: number;
  fontFamily: string;
  fontSize: number;
  fontWeight?: string;
  textAlign?: "left" | "center" | "right";
  contentGap?: number;
  toggleWidth?: number;
  toggleHeight?: number;
  toggleKnobSize?: number;
  toggleRadius?: number;
  toggleInset?: number;
  knobColor?: string;
  tabIndicatorSize?: number;
  opacity: number;
  hoverColor: string;
  activeColor: string;
  disabledColor: string;
  accentColor: string;
}
export interface JoystickSetting {
  id: string;
  name: string;
  x: number;
  y: number;
  size: number;
  knobSize: number;
}
