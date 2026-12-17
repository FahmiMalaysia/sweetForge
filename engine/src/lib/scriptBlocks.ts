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
  wheel_joint: "Car", set_wheel_motor: "Gauge", set_wheel_limits: "Gauge",
  set_collision_layer: "Layers", get_collision_layer: "Layers",
  set_collision_mask: "Layers", get_collision_mask: "Layers",
  set_text: "Type", set_text_obj: "Type", typewriter: "Type", typewriter_obj: "Type",
  text_write: "Type", set_text_visible: "Type", text_skip: "Type", text_pause: "Type", text_resume: "Type", is_text_writing: "Type",
  play_anim: "Film", play_anim_obj: "Film", stop_anim: "Square", stop_anim_obj: "Square",
  key_down: "Keyboard", key_pressed: "Keyboard", key_released: "Keyboard",
  obj_exists: "Search", obj_count: "Search", find_obj: "Search", find_obj_by_id: "Search",
  is_grounded: "ArrowDownToLine", collide_with: "Hand",
  save_storage: "Save", load_storage: "Save", save_ram: "Save", load_ram: "Save",
  clear_storage: "Trash2", set_var: "Hash",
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
  set_wheel_limits: "Set Wheel Limits",
  set_collision_layer: "Set Collision Layer",
  get_collision_layer: "Get Collision Layer",
  set_collision_mask: "Set Collision Mask",
  get_collision_mask: "Get Collision Mask",
  set_visible: "Show / Hide Object",
  get_visible: "Is Object Visible?",
  set_sprite: "Set My Sprite",
  set_sprite_obj: "Set Object Sprite",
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
  transform: "Set My Transform",
  transform_obj: "Set Object Transform",
  transform_obj_by_id: "Set Object Transform (by ID)",
  position: "Set My Position",
  position_obj: "Set Object Position",
  scale: "Set My Scale",
  rotation: "Set My Rotation",
  opacity: "Set My Opacity",
  velocity: "Set My Velocity",
  velocity_obj: "Set Object Velocity",
  velocity_obj_by_id: "Set Object Velocity (by ID)",
  get_velocity: "Get Velocity",
  get_velocity_x: "Get Velocity X",
  get_velocity_y: "Get Velocity Y",
  apply_force: "Apply Force",
  apply_torque: "Apply Torque",
  set_gravity: "Set Gravity Scale",
  set_rigidbody: "Configure Rigidbody",
  set_collision: "Configure Collision",
  is_grounded: "Is Grounded?",
  collide_with: "Is Touching?",
  camera_follow: "Camera Follow Object",
  camera_set: "Set Camera Position",
  camera_set_offset: "Set Camera Offset",
  camera_move: "Move Camera",
  camera_shake: "Camera Shake",
  set_text: "Set My Text",
  set_text_obj: "Set Object Text",
  style_text: "Style My Text",
  style_text_obj: "Style Object Text",
  set_text_opacity: "Set My Text Opacity",
  set_text_opacity_obj: "Set Object Text Opacity",
  typewriter: "Typewriter My Text",
  typewriter_obj: "Typewriter Object Text",
  text_write: "Write Text (Typewriter)",
  set_text_visible: "Set Visible Characters",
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
  add_tag: "Add Tag",
  remove_tag: "Remove Tag",
  has_tag: "Has Tag?",
  set_layer: "Set Layer",
  set_var: "Set Variable",
  set: "Dynamic Set",
  get: "Dynamic Get",
  set_property: "Set Property (path)",
  get_property: "Get Property (path)",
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
};

// ---------------------------------------------------------------------------
// Fungsi → kategori palet. Apa yang tidak tersenarai jatuh ke "advanced".
// ---------------------------------------------------------------------------

const FN_CATEGORY: Record<string, BlockCategory> = {};
const put = (category: BlockCategory, names: string[]) => {
  for (const name of names) FN_CATEGORY[name] = category;
};
put("motion", [
  "velocity", "velocity_obj", "velocity_obj_by_id", "transform", "transform_obj",
  "transform_obj_by_id", "position", "position_obj", "scale", "rotation", "opacity",
  "get_velocity_x", "get_velocity_y", "apply_force", "apply_torque",
  "set_gravity", "set_rigidbody", "set_collision",
  "set_collision_layer", "set_collision_mask",
  "wheel_joint", "set_wheel_motor", "set_wheel_limits",
]);
put("looks", [
  "set_text", "set_text_obj", "style_text", "style_text_obj", "set_text_opacity",
  "set_text_opacity_obj", "typewriter", "typewriter_obj", "text_write", "set_text_visible", "text_skip", "text_pause", "text_resume", "pause_typewriter",
  "resume_typewriter", "stop_typewriter", "play_anim", "play_anim_obj",
  "stop_anim", "stop_anim_obj", "set_sprite", "set_sprite_obj", "set_opacity", "set_stretch",
  "set_visible",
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
  "find_obj_by_id", "is_grounded", "collide_with", "is_anim_playing", "get_position_x",
  "get_position_y", "get_rotation", "get_scale_x", "get_scale_y", "get_opacity",
  "get_color", "get_text", "get_sprite_url", "has_tag", "touch_joystick", "reset_joystick",
  "get_collision_layer", "get_collision_mask", "get_visible", "is_text_writing",
]);
put("variables", [
  "set_var", "save_storage", "load_storage", "has_storage", "clear_storage",
  "save_ram", "load_ram", "print_debug", "clear_debug", "set", "get",
  "set_property", "get_property",
]);
put("advanced", [
  "create", "destroy", "destroy_obj", "destroy_obj_by_id", "add_tag", "remove_tag",
  "set_layer", "wait", "print", "tr", "set_locale", "get_locale", "available_locales",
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
  return SCRIPT_ALL_FUNCTIONS.map((fn) => {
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
