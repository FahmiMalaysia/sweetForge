/**
 * scriptBlocks.ts — palet blok gaya Scratch untuk editor Visual Script.
 *
 * Prinsip penting (docs/VISUAL_SCRIPT_BEGINNER_PLAN.md): blok BUKAN format
 * baharu — setiap blok menjana sumber Python-like yang SAMA dengan Code mode
 * (ScriptComponent.code). Parser, bytecode, runtime dan export semuanya
 * membaca rentetan itu, jadi tiada perubahan runtime diperlukan.
 *
 * Kategori & warna mengikut konvensyen Scratch (Events/Motion/Looks/Sound/
 * Control/Sensing/Variables) + tab "Advanced" untuk semua fungsi lain dan
 * blok kod bebas.
 */
import { SCRIPT_ALL_FUNCTIONS, SCRIPT_EVENTS, SCRIPT_GLOBALS, SCRIPT_KEYWORDS } from "./scriptApiRegistry";

// ---------------------------------------------------------------------------
// Kategori — susunan tab + warna gaya Scratch (sedikit digelapkan untuk UI gelap)
// ---------------------------------------------------------------------------

export type BlockCategory =
  | "events"
  | "motion"
  | "looks"
  | "sound"
  | "control"
  | "sensing"
  | "variables"
  | "advanced";

export interface BlockCategoryMeta {
  label: string;
  /** Warna isi blok (bg). */
  color: string;
  /** Warna border gelap untuk kontras. */
  border: string;
}

export const BLOCK_CATEGORY_ORDER: BlockCategory[] = [
  "events",
  "motion",
  "looks",
  "sound",
  "control",
  "sensing",
  "variables",
  "advanced",
];

export const BLOCK_CATEGORY_META: Record<BlockCategory, BlockCategoryMeta> = {
  events: { label: "Events", color: "#ffbf00", border: "#cc9900" },
  motion: { label: "Motion", color: "#4c97ff", border: "#3373cc" },
  looks: { label: "Looks", color: "#9966ff", border: "#774dcb" },
  sound: { label: "Sound", color: "#cf63cf", border: "#bd42bd" },
  control: { label: "Control", color: "#ffab19", border: "#cf8b17" },
  sensing: { label: "Sensing", color: "#5cb1d6", border: "#2e8eb8" },
  variables: { label: "Variables", color: "#ff8c1a", border: "#db6e00" },
  advanced: { label: "Advanced", color: "#64748b", border: "#475569" },
};

// ---------------------------------------------------------------------------
// Bentuk blok — hat (topi event), c (pembalut if/for/def), cap (penamat),
// stack (biasa), raw (kod bebas).
// ---------------------------------------------------------------------------

export type BlockShape = "hat" | "c" | "cap" | "stack" | "raw";

export interface BlockPaletteEntry {
  /** Label mesra (dipaparkan besar). */
  label: string;
  /** Kod yang dilakukan bila blok dipilih/diletak. Multi-baris dibenarkan. */
  code: string;
  category: BlockCategory;
  shape: BlockShape;
  detail?: string;
  /** Nama ikon lucide (hanya sebahagian blok ada ikon — bukan semua). */
  icon?: string;
}

/**
 * Ikon lucide untuk sebahagian blok (bukan semua — ikut permintaan: hanya blok
 * yang paling kerap). Nama ikon dipetakan ke komponen dalam VisualScriptEditor
 * supaya fail ini kekal bebas React.
 */
const BLOCK_ICONS: Record<string, string> = {
  play_sound: "Volume2", stop_sound: "VolumeX", loop_sound: "Repeat1", set_volume: "Volume2",
  load_scene: "LogIn", stream_scene: "Download",
  camera_follow: "Video", camera_set: "Video", camera_set_offset: "Video", camera_move: "Video", camera_shake: "Video",
  velocity: "Move", velocity_obj: "Move", velocity_obj_by_id: "Move",
  apply_force: "Zap", apply_torque: "Zap",
  wheel_joint: "Car", set_wheel_motor: "Gauge", wheel: "Car", wheel_obj: "Car", wheel_obj_by_id: "Car",
  collision: "Layers", collision_obj: "Layers", collision_obj_by_id: "Layers",
  rigidbody: "Zap", rigidbody_obj: "Zap", rigidbody_obj_by_id: "Zap",
  sprite: "Image", sprite_obj: "Image", sprite_obj_by_id: "Image",
  text: "Type", text_obj: "Type", text_obj_by_id: "Type",
  text_write: "Type", text_skip: "Type", text_pause: "Type", text_resume: "Type", is_text_writing: "Type",
  ui_control: "Sliders", ui_control_obj: "Sliders", ui_control_obj_by_id: "Sliders", ui_value: "Sliders", set_ui_value: "Sliders",
  world: "Compass", world_obj: "Compass",
  add_component: "PlusCircle", remove_component: "Trash2", has_component: "Search",
  play_anim: "Film", play_anim_obj: "Film", stop_anim: "Square", stop_anim_obj: "Square",
  key_down: "Keyboard", key_pressed: "Keyboard", key_released: "Keyboard",
  obj_exists: "Search", obj_count: "Search", find_obj: "Search", find_obj_by_id: "Search",
  is_grounded: "ArrowDownToLine", collide_with: "Hand",
  save_storage: "Save", load_storage: "Save", save_ram: "Save", load_ram: "Save",
  clear_storage: "Trash2",
  say: "MessageSquare", print: "Terminal", print_debug: "Terminal",
  wait: "Timer", create: "Copy", destroy: "Trash2", destroy_obj: "Trash2", destroy_obj_by_id: "Trash2",
};

/** Ikon khusus untuk blok event (topi). */
const EVENT_ICONS: Record<string, string> = {
  run: "Flag", load: "LogIn", tick: "RefreshCw", stop: "Square",
  pause: "Pause", resume: "Play", scene_enter: "LogIn", scene_exit: "LogOut",
  screen_touch: "Hand", obj_touch: "MousePointerClick",
  collision_enter: "Zap", collision_stay: "Link", collision_exit: "Unlink",
  key: "Keyboard", joystick: "Gamepad2", animation_finish: "Film",
  ui_change: "Sliders", ui_submit: "CornerDownLeft", ui_focus: "Focus", ui_blur: "EyeOff",
};

/** Label mesra untuk fungsi API (dipakai palet & renderer blok). */
export const FRIENDLY_CALLS: Record<string, string> = {
  create: "Create Object (clone)",
  destroy: "Delete This Object",
  destroy_obj: "Delete Object",
  destroy_obj_by_id: "Delete Object by ID",
  say: "Say Text",
  print: "Print to Console",
  print_debug: "Show Debug Watch",
  clear_debug: "Clear Debug Watch",
  wheel_joint: "Attach Wheel to Car",
  set_wheel_motor: "Drive Wheel",
  object: "Get / Set My Object",
  object_obj: "Get / Set Object",
  object_obj_by_id: "Get / Set Object (by ID)",
  transform: "Get / Set My Transform",
  transform_obj: "Get / Set Object Transform",
  transform_obj_by_id: "Get / Set Object Transform (by ID)",
  sprite: "Get / Set My Sprite",
  sprite_obj: "Get / Set Object Sprite",
  sprite_obj_by_id: "Get / Set Object Sprite (by ID)",
  rigidbody: "Get / Set My Rigidbody",
  rigidbody_obj: "Get / Set Object Rigidbody",
  rigidbody_obj_by_id: "Get / Set Object Rigidbody (by ID)",
  collision: "Get / Set My Collision",
  collision_obj: "Get / Set Object Collision",
  collision_obj_by_id: "Get / Set Object Collision (by ID)",
  text: "Get / Set My Text",
  text_obj: "Get / Set Object Text",
  text_obj_by_id: "Get / Set Object Text (by ID)",
  animation: "Get / Set My Animation",
  animation_obj: "Get / Set Object Animation",
  animation_obj_by_id: "Get / Set Object Animation (by ID)",
  wheel: "Get / Set My Wheel",
  wheel_obj: "Get / Set Object Wheel",
  wheel_obj_by_id: "Get / Set Object Wheel (by ID)",
  ui_control: "Get / Set My UI Control",
  ui_control_obj: "Get / Set Object UI Control",
  ui_control_obj_by_id: "Get / Set Object UI Control (by ID)",
  ui_value: "Get UI Control Value",
  set_ui_value: "Set UI Control Value",
  clip: "Get / Set My Clip",
  clip_obj: "Get / Set Object Clip",
  clip_obj_by_id: "Get / Set Object Clip (by ID)",
  grid: "Get / Set My Grid",
  grid_obj: "Get / Set Object Grid",
  grid_obj_by_id: "Get / Set Object Grid (by ID)",
  tilemap: "Get / Set My Tilemap",
  tilemap_obj: "Get / Set Object Tilemap",
  tilemap_obj_by_id: "Get / Set Object Tilemap (by ID)",
  parallax: "Get / Set My Parallax",
  parallax_obj: "Get / Set Object Parallax",
  parallax_obj_by_id: "Get / Set Object Parallax (by ID)",
  scroll: "Get / Set My Scroll",
  scroll_obj: "Get / Set Object Scroll",
  scroll_obj_by_id: "Get / Set Object Scroll (by ID)",
  play_sound: "Play Sound",
  stop_sound: "Stop Sound",
  pause_sound: "Pause Sound",
  resume_sound: "Resume Sound",
  loop_sound: "Loop Sound",
  set_volume: "Set Sound Volume",
  load_scene: "Open Scene (level)",
  stream_scene: "Preload Scene",
  merge_streamed_scene: "Merge Preloaded Scene",
  unload_streamed_scene: "Remove Preloaded Scene",
  wait: "Wait (seconds)",
  velocity: "Set My Velocity",
  velocity_obj: "Set Object Velocity",
  velocity_obj_by_id: "Set Object Velocity (by ID)",
  get_velocity: "Get Velocity",
  get_velocity_x: "Get Velocity X",
  get_velocity_y: "Get Velocity Y",
  apply_force: "Apply Force",
  apply_torque: "Apply Torque",
  is_grounded: "Is Grounded?",
  collide_with: "Is Touching?",
  camera_follow: "Camera Follow Object",
  camera_set: "Set Camera Position",
  camera_set_offset: "Set Camera Offset",
  camera_move: "Move Camera",
  camera_shake: "Camera Shake",
  text_write: "Write Text (Typewriter)",
  text_skip: "Skip Text Writing",
  text_pause: "Pause Text Writing",
  text_resume: "Resume Text Writing",
  is_text_writing: "Is Text Writing?",
  play_anim: "Play Animation",
  play_anim_obj: "Play Animation on Object",
  stop_anim: "Stop Animation",
  stop_anim_obj: "Stop Animation on Object",
  is_anim_playing: "Is Animation Playing?",
  find_obj: "Find Object ID",
  find_obj_by_id: "Find Object Name (by ID)",
  obj_exists: "Object Exists?",
  obj_count: "Count Objects",
  get_world_x: "Get World X",
  get_world_y: "Get World Y",
  get_world_rotation: "Get World Rotation",
  add_tag: "Add Tag",
  remove_tag: "Remove Tag",
  has_tag: "Has Tag?",
  set_property: "Set Property (path)",
  get_property: "Get Property (path)",
  world: "Get / Set World Transform",
  world_obj: "Get Object World Transform",
  add_component: "Add Component",
  remove_component: "Remove Component",
  has_component: "Has Component?",
  key_down: "Is Key Held?",
  key_pressed: "Was Key Pressed?",
  key_released: "Was Key Released?",
  camera_get: "Get Camera State",
  available_locales: "Available Languages",
  has_translation: "Has Translation?",
  get_loading_progress: "Scene Loading Progress",
  is_scene_loaded: "Is Scene Loaded?",
  get_active_scene: "Get Active Scene",
  save_storage: "Save to Storage",
  load_storage: "Load from Storage",
  has_storage: "Storage Key Exists?",
  clear_storage: "Clear Storage",
  save_ram: "Save to RAM",
  load_ram: "Load from RAM",
  touch_joystick: "Attach Touch Joystick",
  reset_joystick: "Reset Touch Joystick",
  tr: "Translate Text",
  set_locale: "Set Language",
  get_locale: "Get Language",
  set_resolution_mode: "Set Canvas Mode",
  get_resolution_mode: "Get Canvas Mode",
};

export const EVENT_NAMES: Record<string, string> = {
  run: "When Game Starts",
  load: "When Object Loads",
  tick: "Every Frame",
  stop: "When Game Stops",
  pause: "When Game Pauses",
  resume: "When Game Resumes",
  scene_enter: "When Scene Opens",
  scene_exit: "When Scene Closes",
  screen_touch: "When Screen Is Touched",
  obj_touch: "When Object Is Touched",
  collision_enter: "When Collision Starts",
  collision_stay: "While Colliding",
  collision_exit: "When Collision Ends",
  key: "When Key Is Pressed",
  joystick: "When Joystick Moves",
  animation_finish: "When Animation Finishes",
  ui_change: "When UI Value Changes",
  ui_submit: "When UI Input Submits",
  ui_focus: "When UI Control Focuses",
  ui_blur: "When UI Control Blurs",
};

// ---------------------------------------------------------------------------
// Fungsi → kategori palet. Apa yang tidak tersenarai jatuh ke "advanced".
// ---------------------------------------------------------------------------

const FN_CATEGORY: Record<string, BlockCategory> = {};
const put = (category: BlockCategory, names: string[]) => {
  for (const name of names) FN_CATEGORY[name] = category;
};
put("motion", [
  "velocity", "velocity_obj", "velocity_obj_by_id",
  "transform", "transform_obj", "transform_obj_by_id",
  "get_velocity", "get_velocity_x", "get_velocity_y",
  "apply_force", "apply_torque",
  "rigidbody", "rigidbody_obj", "rigidbody_obj_by_id",
  "collision", "collision_obj", "collision_obj_by_id",
  "wheel", "wheel_obj", "wheel_obj_by_id",
  "wheel_joint", "set_wheel_motor",
]);
put("looks", [
  "text", "text_obj", "text_obj_by_id",
  "text_write", "text_skip", "text_pause", "text_resume",
  "animation", "animation_obj", "animation_obj_by_id",
  "play_anim", "play_anim_obj", "stop_anim", "stop_anim_obj",
  "sprite", "sprite_obj", "sprite_obj_by_id",
  "ui_control", "ui_control_obj", "ui_control_obj_by_id",
  "ui_value", "set_ui_value",
  "clip", "clip_obj", "clip_obj_by_id",
  "grid", "grid_obj", "grid_obj_by_id",
  "tilemap", "tilemap_obj", "tilemap_obj_by_id",
  "parallax", "parallax_obj", "parallax_obj_by_id",
  "scroll", "scroll_obj", "scroll_obj_by_id",
]);
put("sound", [
  "play_sound", "stop_sound", "pause_sound", "resume_sound", "set_volume", "loop_sound",
]);
put("control", [
  "load_scene", "stream_scene", "merge_streamed_scene", "unload_streamed_scene",
  "get_loading_progress", "is_scene_loaded", "get_active_scene",
]);
put("sensing", [
  "key_down", "key_pressed", "key_released", "obj_exists", "obj_count", "find_obj",
  "find_obj_by_id", "is_grounded", "collide_with", "is_anim_playing",
  "get_world_x", "get_world_y", "get_world_rotation", "world", "world_obj",
  "has_component",
  "has_tag", "touch_joystick", "reset_joystick", "is_text_writing",
]);
put("variables", [
  "save_storage", "load_storage", "has_storage", "clear_storage",
  "save_ram", "load_ram", "print_debug", "clear_debug",
  "set_property", "get_property",
]);
put("advanced", [
  "object", "object_obj", "object_obj_by_id",
  "add_component", "remove_component",
  "create", "destroy", "destroy_obj", "destroy_obj_by_id", "add_tag", "remove_tag",
  "wait", "print", "tr", "set_locale", "get_locale", "available_locales",
  "has_translation", "camera_follow", "camera_set", "camera_set_offset", "camera_move",
  "camera_shake", "set_resolution_mode", "get_resolution_mode",
]);

/** Kamera diberi kategori sendiri? Tidak — kamera di bawah Motion untuk ringkas. */
FN_CATEGORY["camera_follow"] = "motion";
FN_CATEGORY["camera_set"] = "motion";
FN_CATEGORY["camera_set_offset"] = "motion";
FN_CATEGORY["camera_move"] = "motion";
FN_CATEGORY["camera_shake"] = "motion";

/** Blok tangan-curi: event, kawalan, pemboleh ubah, advanced. */
function eventBlocks(): BlockPaletteEntry[] {
  return SCRIPT_EVENTS.map((event) => ({
    label: EVENT_NAMES[event.name] || `When ${event.name}`,
    code: `on ${event.insertText}\n    pass`,
    category: "events" as const,
    shape: "hat" as const,
    detail: event.detail,
    icon: EVENT_ICONS[event.name],
  }));
}

function controlBlocks(): BlockPaletteEntry[] {
  return [
    { label: "If condition", code: "if True:\n    pass", category: "control", shape: "c", detail: "do blocks only when the condition is true", icon: "Split" },
    { label: "Else If", code: "elif True:\n    pass", category: "control", shape: "c", detail: "extra condition after an If", icon: "Split" },
    { label: "Else", code: "else:\n    pass", category: "control", shape: "c", detail: "do blocks when the If was false", icon: "Split" },
    { label: "Repeat 10 times", code: "for i in range(10):\n    pass", category: "control", shape: "c", detail: "counting loop", icon: "Repeat" },
    { label: "Loop over a list", code: "for item in my_list:\n    pass", category: "control", shape: "c", detail: "do blocks for every item", icon: "Repeat" },
    { label: "While condition", code: "while True:\n    pass", category: "control", shape: "c", detail: "repeat while condition holds (careful: use inside events, tick is the frame loop)", icon: "Repeat" },
    { label: "Define function", code: "def my_function():\n    pass", category: "control", shape: "c", detail: "reusable blocks, call it by name", icon: "Puzzle" },
    { label: "Return", code: "return", category: "control", shape: "cap", detail: "exit a function with a value", icon: "CornerUpLeft" },
    { label: "Wait", code: "wait(1)", category: "control", shape: "stack", detail: "pause this script for seconds", icon: "Timer" },
    { label: "Stop this loop", code: "break", category: "control", shape: "cap", detail: "exit the loop early", icon: "OctagonX" },
    { label: "Next loop", code: "continue", category: "control", shape: "cap", detail: "skip to the next loop round", icon: "SkipForward" },
    { label: "Do nothing", code: "pass", category: "control", shape: "cap", detail: "empty placeholder" },
  ];
}

function variableBlocks(): BlockPaletteEntry[] {
  return [
    { label: "Set global variable", code: "g.score = 0", category: "variables", shape: "stack", detail: "shared by every object (g.name)", icon: "Globe" },
    { label: "Change global by", code: "g.score += 1", category: "variables", shape: "stack", detail: "increase/decrease a global", icon: "TrendingUp" },
    { label: "Set local variable", code: "l.moves = 0", category: "variables", shape: "stack", detail: "only this script remembers (l.name)", icon: "Box" },
    { label: "Set variable", code: "lives = 3", category: "variables", shape: "stack", detail: "plain variable inside this script", icon: "Hash" },
    { label: "Set object property", code: "self.props.hp = 100", category: "variables", shape: "stack", detail: "custom data on this object (self.props)", icon: "Tag" },
    { label: "Comment", code: "# explain here", category: "advanced", shape: "raw", detail: "note for humans, ignored by the engine", icon: "MessageSquare" },
    { label: "Advanced Python", code: "pass", category: "advanced", shape: "raw", detail: "free-form code for anything without a block", icon: "Terminal" },
  ];
}

function functionBlocks(): BlockPaletteEntry[] {
  const registeredNames = new Set(SCRIPT_ALL_FUNCTIONS.map((f) => f.name));
  return SCRIPT_ALL_FUNCTIONS
    .filter((fn) => registeredNames.has(fn.name) && fn.name.length > 0 && !fn.name.startsWith("_"))
    .map((fn) => {
    const snippet = fn.snippet
      ? fn.snippet.replace(/\$\{\d+:([^}]+)\}/g, "$1").replace(/\$\d+/g, "")
      : `(${(fn.args || []).map((arg) => (arg.optional ? `${arg.name}=...` : arg.name)).join(", ")})`;
    const code = `${fn.name}${snippet}`;
    return {
      label: FRIENDLY_CALLS[fn.name] || fn.name.replace(/_/g, " "),
      code,
      category: FN_CATEGORY[fn.name] || "advanced",
      shape: "stack" as const,
      detail: fn.detail,
      icon: BLOCK_ICONS[fn.name],
    };
  });
}

function keywordGlobalsBlocks(): BlockPaletteEntry[] {
  // Hanya nilai/ekspresi sah (elak kata kunci terpencil macam "if", "and",
  // "in" yang terus jadi ralat sintaks bila diletak dalam editor blok —
  // struktur kawalan penuh sudah ada dalam controlBlocks()).
  const VALID_STANDALONE_KEYWORDS = new Set(["True", "False", "None"]);
  return [
    ...SCRIPT_KEYWORDS.filter((kw) => VALID_STANDALONE_KEYWORDS.has(kw)).map((keyword) => ({
      label: keyword,
      code: keyword,
      category: "advanced" as const,
      shape: "raw" as const,
      detail: "Python literal",
    })),
    ...SCRIPT_GLOBALS.map((item) => ({
      label: item.name,
      code: item.name,
      category: "sensing" as const,
      shape: "raw" as const,
      detail: `value: ${item.detail}`,
    })),
  ];
}

let cachedPalette: BlockPaletteEntry[] | null = null;

/** Palet penuh — event dahulu, kemudian kategori lain. Dipanggul per kategori. */
export function buildBlockPalette(): BlockPaletteEntry[] {
  if (cachedPalette) return cachedPalette;
  const list: BlockPaletteEntry[] = [
    ...eventBlocks(),
    ...controlBlocks(),
    ...variableBlocks(),
    ...functionBlocks(),
    ...keywordGlobalsBlocks(),
  ];
  cachedPalette = list;
  return list;
}

/** Palet yang sudah dipanggulkan ikut kategori (untuk tab). */
export function buildBlockPaletteByCategory(): Record<BlockCategory, BlockPaletteEntry[]> {
  const by: Record<BlockCategory, BlockPaletteEntry[]> = {
    events: [], motion: [], looks: [], sound: [], control: [],
    sensing: [], variables: [], advanced: [],
  };
  for (const entry of buildBlockPalette()) by[entry.category].push(entry);
  return by;
}

/**
 * Bentuk blok untuk baris kod sedia ada (renderer). Menggunakan kind daripada
 * classifyLine + corak teks untuk C/cap.
 */
export function classifyBlockShape(kind: string, text: string): BlockShape {
  const value = text.trim();
  if (kind === "event") return "hat";
  if (/^(if|elif|else|for|while|def)\b/.test(value)) return "c";
  if (/^(break|continue|return|pass)\b/.test(value)) return "cap";
  if (kind === "comment" || kind === "raw") return "raw";
  return "stack";
}
