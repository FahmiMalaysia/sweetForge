export type ApiArg = {
  name: string;
  type?: string;
  optional?: boolean;
  detail?: string;
};

export type ApiFunction = {
  name: string;
  category: "movement" | "object" | "animation" | "input" | "camera" | "display" | "text" | "audio" | "storage" | "debug" | "math" | "string" | "physics" | "dynamic" | "component" | "ui" | "sprite";
  detail: string;
  snippet?: string;
  args?: ApiArg[];
  kwargs?: ApiArg[];
};

export type ApiEvent = {
  name: string;
  insertText: string;
  detail: string;
  args?: ApiArg[];
};

export type ApiProperty = {
  name: string;
  detail: string;
  type?: string;
  /** Canonical data field bila `name` ialah alias (contoh: "image" → "assetUrl").
   *  Diproses oleh applyGroupKwargs dalam scriptEngine. */
  key?: string;
};

export const SCRIPT_GLOBALS: ApiProperty[] = [
  { name: "delta", detail: "real frame delta seconds" },
  { name: "fixed_delta", detail: "physics step seconds" },
  { name: "resolution_mode", detail: "current logical canvas mode: landscape or portrait" },
  { name: "current_time", detail: "current time in ms" },
  { name: "current_time_ms", detail: "current time in ms" },
  { name: "current_time_sec", detail: "current time in seconds" },
  { name: "last_touch_x", detail: "last touch world x" },
  { name: "last_touch_y", detail: "last touch world y" },
  { name: "last_touch_screen_x", detail: "last touch UI/screen x" },
  { name: "last_touch_screen_y", detail: "last touch UI/screen y" },
  { name: "touchdown_x", detail: "touch down world x" },
  { name: "touchdown_y", detail: "touch down world y" },
  { name: "touchdown_screen_x", detail: "touch down UI x" },
  { name: "touchdown_screen_y", detail: "touch down UI y" },
  { name: "touchdelta_x", detail: "touch movement delta x" },
  { name: "touchdelta_y", detail: "touch movement delta y" },
  { name: "event_target_name", detail: "touched object name" },
  { name: "event_target_id", detail: "touched object id" },
  { name: "key_name", detail: "last normalized key name" },
  { name: "key_raw", detail: "raw browser key" },
  { name: "key_type", detail: "down/up" },
  { name: "collision_name", detail: "collided object name" },
  { name: "collision_id", detail: "collided object id" },
  { name: "collision_self_name", detail: "self object name in collision event" },
  { name: "collision_self_id", detail: "self object id in collision event" },
  { name: "collision_normal_x", detail: "collision normal x" },
  { name: "collision_normal_y", detail: "collision normal y" },
  { name: "collision_overlap_x", detail: "collision overlap x" },
  { name: "collision_overlap_y", detail: "collision overlap y" },
  { name: "animation_name", detail: "finished animation clip name" },
  { name: "animation_id", detail: "finished animation clip id" },
  { name: "anim_name", detail: "alias for animation_name" },
  { name: "anim_id", detail: "alias for animation_id" },
  { name: "world_gravity", detail: "global gravity acceleration scale" },
  { name: "terminal_velocity", detail: "max vertical falling speed" },
  { name: "_lastCreatedId", detail: "id returned by last create()" },
  { name: "ui_control_name", detail: "name of the UI control that fired ui_change/ui_submit/ui_focus/ui_blur" },
  { name: "ui_control_value", detail: "new value of the UI control that fired the event" },
];

export const SCRIPT_EVENTS: ApiEvent[] = [
  { name: "run", insertText: "run:", detail: "once when Play starts" },
  { name: "load", insertText: "load:", detail: "object loaded or cloned" },
  { name: "tick", insertText: "tick:", detail: "every frame before physics" },
  { name: "stop", insertText: "stop:", detail: "when Run stops" },
  { name: "pause", insertText: "pause:", detail: "when paused" },
  { name: "resume", insertText: "resume:", detail: "when resumed from pause" },
  { name: "scene_enter", insertText: "scene_enter:", detail: "when scene loads" },
  { name: "scene_exit", insertText: "scene_exit:", detail: "when scene unloads" },
  { name: "screen_touch", insertText: 'screen_touch("down"):', detail: "screen touch down" },
  { name: "screen_touch", insertText: 'screen_touch("move"):', detail: "screen drag" },
  { name: "screen_touch", insertText: 'screen_touch("up"):', detail: "screen release" },
  { name: "obj_touch", insertText: 'obj_touch("down"):', detail: "this object touched" },
  { name: "obj_touch", insertText: 'obj_touch("down", "name"):', detail: "object name/tag/layer touched" },
  { name: "obj_touch", insertText: 'obj_touch("up", "name"):', detail: "touch release on object" },
  { name: "joystick", insertText: 'joystick("joy1"):', detail: "built-in joystick moved" },
  { name: "key", insertText: 'key("W"):', detail: "key W pressed (any case)" },
  { name: "key", insertText: 'key("down", "w"):', detail: "key down (backward compat)" },
  { name: "key", insertText: 'key("up", "w"):', detail: "key released" },
  { name: "key", insertText: 'key("W", "A", "S", "D"):', detail: "multi-key (ANY match)" },
  { name: "collision_enter", insertText: 'collision_enter("ground"):', detail: "first collision frame" },
  { name: "collision_stay", insertText: 'collision_stay("ground"):', detail: "while colliding" },
  { name: "collision_exit", insertText: 'collision_exit("ground"):', detail: "collision ended" },
  { name: "animation_finish", insertText: 'animation_finish("clip"):', detail: "non-loop animation finished" },
  { name: "ui_change", insertText: 'ui_change("button"):', detail: "UI control value changed (toggle/dropdown/tab/text_input)" },
  { name: "ui_submit", insertText: 'ui_submit("input"):', detail: "text input confirmed (Enter/Done)" },
  { name: "ui_focus", insertText: 'ui_focus("input"):', detail: "UI control gained focus" },
  { name: "ui_blur", insertText: 'ui_blur("input"):', detail: "UI control lost focus" },
];

// ============================================================
// SCHEMA REGISTRY — sumber kebenaran untuk SEMUA property yang
// boleh dikawal melalui script. PROPERTY_GROUPS ialah senarai
// canonical data field per kumpulan (nama field sebenar dalam
// data objek/component). PROPERTY_ALIASES pula memetakan nama
// script-friendly (tile_scale) ke field canonical (tileScale).
//
// "Apa yang wujud di Properties itulah yang script boleh kawal" —
// bila field baharu ditambah pada UIControlConfig/component dan
// didaftarkan di sini, syntax, autocomplete dan guide hidup
// secara automatik (lihat ScriptingGuideCoverage.test.ts yang
// paksa kelengkapan registry lawan schema).
// ============================================================
export const OBJECT_PROPERTIES: ApiProperty[] = [
  { name: "x", detail: "position x" }, { name: "y", detail: "position y" },
  { name: "position", detail: "position proxy" }, { name: "pos", detail: "position proxy" },
  { name: "width", detail: "visual width / sX" }, { name: "height", detail: "visual height / sY" },
  { name: "scale", detail: "scale proxy" }, { name: "size", detail: "size proxy" },
  { name: "rotation", detail: "rotation degrees" }, { name: "rot", detail: "rotation degrees" }, { name: "angle", detail: "rotation degrees" },
  { name: "opacity", detail: "0..1 opacity" }, { name: "z", detail: "z order" }, { name: "ui", detail: "screen-space UI object" },
  { name: "sprite", detail: "Sprite component" }, { name: "rigidbody", detail: "Rigidbody component" }, { name: "collision", detail: "Collision component" }, { name: "text", detail: "Text component" }, { name: "animation", detail: "Animation component" },
  { name: "props", detail: "custom data dictionary" }, { name: "tags", detail: "tag list" }, { name: "tag", detail: "first tag" }, { name: "layer", detail: "layer name" }, { name: "groups", detail: "group list" },
  { name: "parent", detail: "parent object" }, { name: "children", detail: "child objects" }, { name: "components", detail: "component array" },
  { name: "grounded", detail: "is grounded" }, { name: "ground_name", detail: "ground object name" }, { name: "velocity", detail: "velocity object" },
];

export const PROPERTY_GROUPS: Record<string, ApiProperty[]> = {
  transform: [
    { name: "x", detail: "position x" }, { name: "y", detail: "position y" }, { name: "sX", detail: "width / scale x" }, { name: "sY", detail: "height / scale y" }, { name: "rot", detail: "rotation" }, { name: "opacity", detail: "0..1" }, { name: "z", detail: "z order" }, { name: "ui", detail: "screen-space" }, { name: "anchor", detail: "anchor preset" }, { name: "visible", detail: "render visibility (false = sembunyi)" },
  ],
  position: [{ name: "x", detail: "position x" }, { name: "y", detail: "position y" }],
  pos: [{ name: "x", detail: "position x" }, { name: "y", detail: "position y" }],
  scale: [{ name: "x", detail: "width / sX" }, { name: "y", detail: "height / sY" }],
  size: [{ name: "x", detail: "width / sX" }, { name: "y", detail: "height / sY" }],
  velocity: [{ name: "vx", detail: "velocity x" }, { name: "vy", detail: "velocity y" }, { name: "vrot", detail: "angular velocity" }],
  sprite: [
    { name: "color", detail: "sprite color / tint source" }, { name: "assetUrl", detail: "image url (resolved from Resources)" }, { name: "stretch", detail: "stretch image" }, { name: "tint", detail: "multiply-blend color into image" }, { name: "tile", detail: "repeat image as tiles" }, { name: "tileScale", detail: "per-tile scale (tile=true)" }, { name: "tileOffsetX", detail: "tile pattern offset x px" }, { name: "tileOffsetY", detail: "tile pattern offset y px" },
  ],
  rigidbody: [
    { name: "gravity", detail: "gravity scale" }, { name: "bodyType", detail: "dynamic/static" }, { name: "sensorType", detail: "solid/sensor/none" }, { name: "mass", detail: "weight (pushes lighter bodies)" }, { name: "freezeRotation", detail: "keep upright (vrot=0)" }, { name: "restitution", detail: "bounce 0..1" }, { name: "friction", detail: "0 frictionless .. 1 sticky" },
  ],
  collision: [
    { name: "collisionType", detail: "box/circle/polygon" }, { name: "width", detail: "collision width" }, { name: "height", detail: "collision height" }, { name: "offsetX", detail: "offset x" }, { name: "offsetY", detail: "offset y" }, { name: "points", detail: "polygon points" }, { name: "layer", detail: "collision layer 1-32" }, { name: "mask", detail: "layer bitmask yang dilanggar" },
  ],
  text: [
    { name: "text", detail: "text content" }, { name: "color", detail: "text color" }, { name: "fontSize", detail: "font size" }, { name: "fontFamily", detail: "font" }, { name: "align", detail: "left/center/right/justify" }, { name: "valign", detail: "top/middle/bottom" }, { name: "wrap", detail: "wrap/nowrap/clip" }, { name: "lineHeight", detail: "line height multiplier" }, { name: "letterSpacing", detail: "letter spacing px" }, { name: "shadow", detail: "shadow" }, { name: "outlineWidth", detail: "outline width" }, { name: "outlineColor", detail: "outline color" }, { name: "bbcode", detail: "parse [wave] BBCode tags" }, { name: "visibleChars", detail: "Godot visible_characters (-1 = all)" }, { name: "opacity", detail: "0..1 text opacity" },
  ],
  animation: [
    { name: "clipId", detail: "animation clip id" }, { name: "autoplay", detail: "play on run" }, { name: "playing", detail: "runtime playing" }, { name: "loop", detail: "loop" }, { name: "speed", detail: "speed multiplier" }, { name: "fps", detail: "legacy fps" }, { name: "frames", detail: "legacy per-object frame list" },
  ],
  uiControl: [
    { name: "kind", detail: "toggle/text_input/dropdown/tab/tooltip" }, { name: "label", detail: "label text" }, { name: "value", detail: "current value (bool/string)" }, { name: "placeholder", detail: "text input placeholder" }, { name: "placeholderColor", detail: "placeholder color" }, { name: "menuBackgroundColor", detail: "dropdown menu background" }, { name: "menuTextColor", detail: "dropdown menu text" }, { name: "options", detail: "dropdown/tab option list" }, { name: "targetObjectId", detail: "bound target object id" }, { name: "disabled", detail: "disable interaction" }, { name: "backgroundColor", detail: "control background" }, { name: "textColor", detail: "label text color" }, { name: "borderColor", detail: "border color" }, { name: "borderWidth", detail: "border width px" }, { name: "cornerRadius", detail: "corner radius px" }, { name: "padding", detail: "inner padding px" }, { name: "fontFamily", detail: "label font" }, { name: "fontSize", detail: "label font size" }, { name: "fontWeight", detail: "label font weight" }, { name: "textAlign", detail: "left/center/right" }, { name: "contentGap", detail: "gap px" }, { name: "toggleWidth", detail: "toggle track width" }, { name: "toggleHeight", detail: "toggle track height" }, { name: "toggleKnobSize", detail: "toggle knob size" }, { name: "toggleRadius", detail: "toggle track radius" }, { name: "toggleInset", detail: "toggle knob inset" }, { name: "knobColor", detail: "toggle knob color" }, { name: "tabIndicatorSize", detail: "tab indicator px" }, { name: "opacity", detail: "0..1" }, { name: "hoverColor", detail: "hover state color" }, { name: "activeColor", detail: "active/on state color" }, { name: "disabledColor", detail: "disabled state color" }, { name: "accentColor", detail: "accent (focus/selection)" },
  ],
  props: [{ name: "hp", detail: "custom hp example" }, { name: "damage", detail: "custom damage example" }, { name: "item_id", detail: "custom item id example" }],
};

/** Alias script-friendly → canonical field, per kumpulan. Diproses oleh
 *  applyGroupKwargs dalam scriptEngine; autocomplete turut mencadang. */
export const PROPERTY_ALIASES: Record<string, Record<string, string>> = {
  transform: { alpha: "opacity", screen_space: "ui", visibility: "visible", width: "sX", height: "sY" },
  sprite: { image: "assetUrl", asset: "assetUrl", tile_scale: "tileScale", tile_offset_x: "tileOffsetX", tile_offset_y: "tileOffsetY" },
  rigidbody: { body_type: "bodyType", sensor_type: "sensorType" },
  collision: { shape: "collisionType" },
  text: { value: "text", size: "fontSize", font: "fontFamily", line_height: "lineHeight", letter_spacing: "letterSpacing", outline: "outlineWidth", outline_color: "outlineColor", visible_chars: "visibleChars" },
  animation: { clip: "clipId" },
};

/** Jana senarai kwargs autocomplete daripada registry — nama canonical
 *  + alias, supaya fungsi keluarga baharu sentiasa sync dengan schema. */
function groupKwargs(group: string): ApiArg[] {
  const props = PROPERTY_GROUPS[group] || [];
  const aliases = PROPERTY_ALIASES[group] || {};
  return [
    ...props.map((p) => ({ name: p.name, detail: p.detail })),
    ...Object.keys(aliases).map((a) => ({ name: a, detail: `alias for ${aliases[a]}` })),
  ];
}

export const SCRIPT_FUNCTIONS: ApiFunction[] = [
  { name: "velocity", category: "movement", detail: "set self velocity", snippet: "(vx=0, vy=0)", kwargs: [{ name: "vx", detail: "velocity x" }, { name: "vy", detail: "velocity y" }, { name: "vrot", detail: "rotation velocity" }] },
  { name: "velocity_obj", category: "movement", detail: "set velocity by name/parent/#tag/layer", snippet: '("parent", vx=300)', args: [{ name: "target", detail: "name, \"parent\", \"self\", \"grandparent\", \"#tag\", \".layer\"" }], kwargs: [{ name: "vx" }, { name: "vy" }, { name: "vrot" }] },
  { name: "velocity_obj_by_id", category: "movement", detail: "set velocity by id", snippet: '("id", vx=300)', kwargs: [{ name: "vx" }, { name: "vy" }, { name: "vrot" }] },
  { name: "get_velocity", category: "movement", detail: "returns {vx, vy, vrot}", snippet: '("player")' },
  { name: "transform", category: "movement", detail: "set self transform", snippet: "(x=0, y=0)", kwargs: [{ name: "x" }, { name: "y" }, { name: "sX" }, { name: "sY" }, { name: "rot" }, { name: "z" }, { name: "opacity" }] },
  { name: "transform_obj", category: "movement", detail: "set other object transform", snippet: '("player", x=0, y=0)', kwargs: [{ name: "x" }, { name: "y" }, { name: "sX" }, { name: "sY" }, { name: "rot" }, { name: "z" }, { name: "opacity" }] },
  { name: "transform_obj_by_id", category: "movement", detail: "set transform by id", snippet: '("id", x=0)' },
  { name: "set_gravity", category: "physics", detail: "set rigidbody gravity scale", snippet: '("player", 1)' },
  { name: "set_rigidbody", category: "physics", detail: "configure mass, freeze rotation, restitution", snippet: '("player", mass=2, freezeRotation=False, restitution=0.5)', kwargs: [{ name: "mass" }, { name: "freezeRotation" }, { name: "restitution" }] },
  { name: "apply_torque", category: "physics", detail: "apply rotational force (Δvrot = τ / inertia × dt)", snippet: '("player", 100)' },
  { name: "apply_force", category: "physics", detail: "apply linear force, off-center generates torque (τ = offset_x × F_y - offset_y × F_x)", snippet: '("player", fx=100, fy=0, offset_x=0, offset_y=0)', kwargs: [{ name: "fx" }, { name: "fy" }, { name: "offset_x" }, { name: "offset_y" }] },
  { name: "is_grounded", category: "physics", detail: "true when standing on solid contact", snippet: '("player")' },
  { name: "collide_with", category: "physics", detail: "simple overlap check", snippet: '("wall")' },
  { name: "set_collision", category: "physics", detail: "add or modify collision", snippet: '("player", "box", width=50)', kwargs: [{ name: "width" }, { name: "height" }, { name: "offsetX" }, { name: "offsetY" }] },
  { name: "wheel_joint", category: "physics", detail: "sistem tayar kereta — sambung tayar ke badan dengan suspensi spring (macam WheelCollider enjin lain)", snippet: '("tire_front", "car", axis_y=1, stiffness=4, damping=0.6)', kwargs: [{ name: "axis_x", detail: "paksi suspensi x (default 0)" }, { name: "axis_y", detail: "paksi suspensi y, enjin y-ke-bawah (default 1)" }, { name: "stiffness", detail: "frekuensi spring Hz, 0 = keras (default 4)" }, { name: "damping", detail: "nisbah redaman 0–1 (default 0.6)" }, { name: "collide", detail: "tayar langgar badan sendiri (default False)" }, { name: "travel", detail: "had luncur simetri ±px (legacy)" }, { name: "travel_min", detail: "had luncur MIN px sepanjang paksi (default −travel)" }, { name: "travel_max", detail: "had luncur MAX px sepanjang paksi (default +travel)" }, { name: "move_y", detail: "benarkan tayar naik/turun (paksi Y badan kereta); False = kunci" }, { name: "move_x", detail: "benarkan tayar kiri/kanan (paksi X badan kereta); False = kunci" }, { name: "travel_min_x", detail: "had X MIN px, negatif = kiri (perlu move_x=True)" }, { name: "travel_max_x", detail: "had X MAX px, positif = kanan (perlu move_x=True)" }] },
  { name: "set_wheel_limits", category: "physics", detail: "kawal RUNTIME had luncur suspensi min/max tayar (px sepanjang paksi) — perlu wheel_joint dahulu", snippet: '("tire_front", min=-4, max=12)', kwargs: [{ name: "min", detail: "had MIN px (arah sangkan paksi; default −travel)" }, { name: "max", detail: "had MAX px (arah paksi; default +travel)" }, { name: "min_x", detail: "had X MIN px, negatif = kiri (Move X)" }, { name: "max_x", detail: "had X MAX px, positif = kanan (Move X)" }] },
  { name: "set_wheel_motor", category: "physics", detail: "pacu tayar wheel_joint — speed px/s (POSITIF = ke kanan), ikut radius tayar sendiri; (0, 0) = bebas", snippet: "(speed=200, max_torque=40)", kwargs: [{ name: "speed", detail: "kelajuan tanah sasaran px/s; positif = kanan" }, { name: "max_torque", detail: "tork maksimum N·m (tipikal 20–80)" }] },
  { name: "set_collision_layer", category: "physics", detail: "collision layer/mask runtime (pola Godot) — layer 1–32, mask bitmask; semua bentuk (box/circle/polygon)", snippet: '("player", layer=1, mask=3)', kwargs: [{ name: "layer", detail: "nombor lapisan 1–32 objek BERADA (default 1)" }, { name: "mask", detail: "bitmask lapisan yang DILANGGAR: 3 = layer 1+2, 65535 = semua (default 65535)" }] },
  { name: "get_collision_layer", category: "physics", detail: "baca nombor collision layer objek (1–32)", snippet: '("player")' },
  { name: "get_collision_mask", category: "physics", detail: "baca collision mask objek (bitmask 0–65535)", snippet: '("player")' },
  { name: "create", category: "object", detail: "clone template object", snippet: '("bullet", relative_to="player", forward=10)', kwargs: [{ name: "x" }, { name: "y" }, { name: "vx" }, { name: "vy" }, { name: "vrot" }, { name: "rot" }, { name: "sX" }, { name: "sY" }, { name: "name" }, { name: "tags" }, { name: "layer" }, { name: "props" }, { name: "relative_to" }, { name: "offset_x" }, { name: "offset_y" }, { name: "forward" }, { name: "side" }, { name: "inherit_rot" }, { name: "parent" }] },
  { name: "destroy", category: "object", detail: "destroy self", snippet: "()" },
  { name: "destroy_obj", category: "object", detail: "destroy by name/tag/layer", snippet: '("#enemy")' },
  { name: "destroy_obj_by_id", category: "object", detail: "destroy exact id", snippet: '("id")' },
  { name: "find_obj", category: "object", detail: "find id by name", snippet: '("player")' },
  { name: "find_obj_by_id", category: "object", detail: "find name by id", snippet: '("id")' },
  { name: "obj_exists", category: "object", detail: "object exists", snippet: '("player")' },
  { name: "obj_count", category: "object", detail: "count objects", snippet: '("#enemy")' },
  { name: "add_tag", category: "object", detail: "add tag", snippet: '("enemy", "enemy")' },
  { name: "remove_tag", category: "object", detail: "remove tag", snippet: '("enemy", "enemy")' },
  { name: "has_tag", category: "object", detail: "check tag", snippet: '("enemy", "enemy")' },
  { name: "set_layer", category: "object", detail: "set layer", snippet: '("ground", "solid")' },
  { name: "play_anim", category: "animation", detail: "play clip — child script auto → parent", snippet: '("walk")', kwargs: [{ name: "loop" }, { name: "restart" }, { name: "speed" }] },
  { name: "play_anim_obj", category: "animation", detail: "play clip on object / parent / self", snippet: '("parent", "walk")', args: [{ name: "target", detail: "name, \"parent\", \"self\", \"grandparent\", \"#tag\"" }], kwargs: [{ name: "loop" }, { name: "restart" }, { name: "speed" }] },
  { name: "set_sprite", category: "sprite", detail: "change this object's sprite image (from Resources), color, tint, stretch, or tile", snippet: '("hero_jump.png")', args: [{ name: "image", detail: "image asset name from Resources (or empty string to clear)" }], kwargs: [{ name: "image" }, { name: "color" }, { name: "tint" }, { name: "stretch" }, { name: "tile" }, { name: "tile_scale" }] },
  { name: "set_sprite_obj", category: "sprite", detail: "change another object's sprite image (from Resources), color, tint, stretch, or tile", snippet: '("player", "hero_jump.png")', args: [{ name: "target", detail: "object name, \"parent\", \"self\", or \"#tag\"" }, { name: "image", detail: "image asset name from Resources" }], kwargs: [{ name: "image" }, { name: "color" }, { name: "tint" }, { name: "stretch" }, { name: "tile" }, { name: "tile_scale" }] },
  { name: "stop_anim", category: "animation", detail: "stop animation — child script auto → parent", snippet: "()" },
  { name: "stop_anim_obj", category: "animation", detail: "stop animation on object / parent", snippet: '("parent")' },
  { name: "is_anim_playing", category: "animation", detail: 'animation state ("self"/"parent"/name)', snippet: '("parent", "walk")' },
  { name: "key_down", category: "input", detail: "true while key held", snippet: '("w")' },
  { name: "key_pressed", category: "input", detail: "true on first press frame", snippet: '("space")' },
  { name: "key_released", category: "input", detail: "true on release frame", snippet: '("space")' },
  { name: "touch_joystick", category: "input", detail: "custom object joystick", snippet: '("joy_base", "joy_base.knob", 50, var="move")', kwargs: [{ name: "deadzone" }, { name: "outer_radius" }, { name: "var" }] },
  { name: "reset_joystick", category: "input", detail: "reset custom joystick", snippet: '("joy_base", "joy_base.knob", 50, var="move")' },
  { name: "camera_follow", category: "camera", detail: "follow object with optional bounds + zoom", snippet: '("player", smooth=3)', kwargs: [
    { name: "smooth", detail: "0..10 smoothing" },
    { name: "offset_x", detail: "camera center offset x" },
    { name: "offset_y", detail: "camera center offset y" },
    { name: "deadzone", detail: "radius where player can move without camera follow" },
    { name: "limit_x", detail: "[min, max] clamp x OR single max (min=0)" },
    { name: "limit_y", detail: "[min, max] clamp y OR single max (min=0)" },
    { name: "limit_x_min", detail: "min x bound (alternative to limit_x list)" },
    { name: "limit_x_max", detail: "max x bound" },
    { name: "limit_y_min", detail: "min y bound" },
    { name: "limit_y_max", detail: "max y bound" },
    { name: "left", detail: "alias for limit_x_min" },
    { name: "right", detail: "alias for limit_x_max" },
    { name: "top", detail: "alias for limit_y_max" },
    { name: "bottom", detail: "alias for limit_y_min" },
    { name: "zoom", detail: "scale 1.0=normal 2.0=zoom in 0.5=zoom out" },
    { name: "scale", detail: "alias for zoom" },
  ] },
  { name: "camera_set_offset", category: "camera", detail: "update camera offset/limits/zoom without re-set target", snippet: "(offset_y=150)", kwargs: [
    { name: "offset_x" }, { name: "offset_y" }, { name: "deadzone" },
    { name: "limit_x", detail: "[min, max] clamp x" },
    { name: "limit_y", detail: "[min, max] clamp y" },
    { name: "limit_x_min" }, { name: "limit_x_max" },
    { name: "limit_y_min" }, { name: "limit_y_max" },
    { name: "left" }, { name: "right" }, { name: "top" }, { name: "bottom" },
    { name: "zoom" }, { name: "scale" },
  ] },
  { name: "camera_set", category: "camera", detail: "manual camera position", snippet: "(x=0, y=0)", kwargs: [{ name: "x" }, { name: "y" }] },
  { name: "camera_move", category: "camera", detail: "move camera delta", snippet: "(dx=10, dy=0)", kwargs: [{ name: "dx" }, { name: "dy" }] },
  { name: "set_resolution_mode", category: "display", detail: "switch the logical canvas mode for this Run", snippet: '("portrait")', args: [{ name: "mode", type: "string", detail: "portrait or landscape" }] },
  { name: "get_resolution_mode", category: "display", detail: "read the current logical canvas mode", snippet: "()" },

  { name: "camera_get", category: "camera", detail: "returns camera object", snippet: "()" },
  { name: "camera_shake", category: "camera", detail: "screen shake", snippet: "(20, 0.3)" },
  { name: "set_text", category: "text", detail: "set self text", snippet: '("Hello")' },
  { name: "set_text_obj", category: "text", detail: "set object text", snippet: '("label", "Hello")' },
  { name: "style_text", category: "text", detail: "style self text", snippet: '(color="#fff", size=24)', kwargs: [{ name: "color" }, { name: "size" }, { name: "align" }, { name: "font" }, { name: "shadow" }, { name: "outline" }, { name: "outline_color" }, { name: "opacity" }] },
  { name: "style_text_obj", category: "text", detail: "style object text", snippet: '("label", color="#fff")' },
  { name: "set_text_opacity", category: "text", detail: "set self text opacity (0..1)", snippet: "(0.5)" },
  { name: "set_text_opacity_obj", category: "text", detail: "set object text opacity by name", snippet: '("label", 0.5)' },
  { name: "text_write", category: "text", detail: "Godot-style zero-jump typewriter with BBCode, cps, sound blip & 10 effects", snippet: '("Dialog", "Hello [wave]World[/wave]!", cps=35, effect="fade_char")', kwargs: [{ name: "cps", detail: "characters per second (default 35)" }, { name: "duration", detail: "total seconds (overrides cps)" }, { name: "effect", detail: "char | fade_char | pop | word | line | scramble | glitch | reverse | fade | erase" }, { name: "sound", detail: "audio asset name for typing blip" }, { name: "sound_every", detail: "play sound every N chars (default 1)" }, { name: "cursor" }, { name: "blink" }, { name: "pause_punct" }, { name: "loop" }, { name: "loop_delay" }, { name: "on_complete" }] },
  { name: "set_text_visible", category: "text", detail: "set visible characters count or ratio (0..1) without shifting layout", snippet: '("Dialog", chars=10)', kwargs: [{ name: "chars", detail: "visible characters (-1 = all)" }, { name: "ratio", detail: "visible ratio 0.0..1.0" }] },
  { name: "text_skip", category: "text", detail: "finish active typewriter immediately", snippet: '("Dialog")' },
  { name: "text_pause", category: "text", detail: "pause active typewriter", snippet: '("Dialog")' },
  { name: "text_resume", category: "text", detail: "resume paused typewriter", snippet: '("Dialog")' },
  { name: "is_text_writing", category: "text", detail: "returns True if typewriter is still typing on self or target object", snippet: '("Dialog")' },
  { name: "typewriter", category: "text", detail: "animate text reveal — type: char, fade_char, pop, word, line, scramble, glitch, reverse, fade, erase", snippet: '("Hello", 2.0, type="char")', kwargs: [{ name: "type", detail: "char | fade_char | pop | word | line | scramble | glitch | reverse | fade | erase" }, { name: "cps" }, { name: "sound" }, { name: "cursor" }, { name: "blink" }, { name: "start_delay" }, { name: "pause_punct" }, { name: "loop" }, { name: "loop_delay" }, { name: "on_complete" }] },
  { name: "typewriter_obj", category: "text", detail: "animate text reveal on another object", snippet: '("dialog", "Hello", 2.0, type="char")', kwargs: [{ name: "type", detail: "char | fade_char | pop | word | line | scramble | glitch | reverse | fade | erase" }, { name: "cps" }, { name: "sound" }, { name: "cursor" }, { name: "blink" }, { name: "start_delay" }, { name: "pause_punct" }, { name: "loop" }, { name: "loop_delay" }, { name: "on_complete" }] },
  { name: "pause_typewriter", category: "text", detail: "pause typewriter", snippet: "()" },
  { name: "resume_typewriter", category: "text", detail: "resume typewriter", snippet: "()" },
  { name: "stop_typewriter", category: "text", detail: "finish typewriter", snippet: "()" },
  { name: "play_sound", category: "audio", detail: "play sound asset", snippet: '("sound", 1.0)' },
  { name: "stop_sound", category: "audio", detail: "stop and rewind sound by id/name", snippet: '("sound")' },
  { name: "pause_sound", category: "audio", detail: "pause playing sound by id/name", snippet: '("sound")' },
  { name: "resume_sound", category: "audio", detail: "resume paused sound by id/name", snippet: '("sound")' },
  { name: "set_volume", category: "audio", detail: "set volume 0..1 for sound id/name", snippet: '("sound", 0.5)' },
  { name: "loop_sound", category: "audio", detail: "toggle loop for sound id/name", snippet: '("music", True)' },
  { name: "save_storage", category: "storage", detail: "persist to localStorage (survives restart)", snippet: '("highscore", g.score)' },
  { name: "load_storage", category: "storage", detail: "load from localStorage with optional default", snippet: '("highscore", "highscore", default=0)', kwargs: [{ name: "default", detail: "fallback value if key not found" }] },
  { name: "has_storage", category: "storage", detail: "check if storage key exists", snippet: '("highscore")' },
  { name: "clear_storage", category: "storage", detail: "delete storage key (or all game keys if no arg)", snippet: '("highscore")' },
  { name: "save_ram", category: "storage", detail: "save runtime RAM (volatile, lost on close)", snippet: '("key", value)' },
  { name: "load_ram", category: "storage", detail: "load runtime RAM with optional default", snippet: '("key", "varname", default=0)', kwargs: [{ name: "default", detail: "fallback value if key not found" }] },
  { name: "tr", category: "text", detail: "translate Game Settings i18 key", snippet: '("menu.play", "Play")', kwargs: [{ name: "player", detail: "replaces {player} in translated text" }] },
  { name: "set_locale", category: "text", detail: "switch active game locale", snippet: '("ms-MY")' },
  { name: "get_locale", category: "text", detail: "current game locale", snippet: "()" },
  { name: "available_locales", category: "text", detail: "configured locale codes", snippet: "()" },
  { name: "has_translation", category: "text", detail: "whether active locale has a key", snippet: '("menu.play")' },
  { name: "load_scene", category: "object", detail: "replace runtime scene (name or ID; editor stays untouched)", snippet: '("Level 2")' },
  { name: "stream_scene", category: "object", detail: "preload scene async (no replace) — like Godot streaming", snippet: '("Level2", signal="level2_loaded")', kwargs: [{ name: "signal", detail: "event name fired when done" }, { name: "on_loaded", detail: "alias for signal" }] },
  { name: "merge_streamed_scene", category: "object", detail: "merge preloaded scene with optional parent + transform offset", snippet: '("Level2", x=500, y=0, rot=0)', kwargs: [{ name: "parent", detail: "attach as children of this node" }, { name: "x", detail: "world position x (creates wrapper)" }, { name: "y", detail: "world position y" }, { name: "rot", detail: "rotation degrees" }, { name: "sX", detail: "scale x (default 1)" }, { name: "sY", detail: "scale y (default 1)" }] },
  { name: "unload_streamed_scene", category: "object", detail: "remove streamed scene objects from world", snippet: '("Level2")' },
  { name: "get_loading_progress", category: "object", detail: "returns 0..1 progress of streamed scene", snippet: '("Level2")' },
  { name: "is_scene_loaded", category: "object", detail: "true if streamed scene fully loaded", snippet: '("Level2")' },
  { name: "get_active_scene", category: "object", detail: "returns current scene name", snippet: "()" },
  { name: "wait", category: "debug", detail: "pause script coroutine", snippet: "(1.0)" },
  { name: "print", category: "debug", detail: "normal console log", snippet: '("hello")' },
  { name: "print_debug", category: "debug", detail: "top debug watch/line", snippet: '("hp", g.hp)' },
  { name: "clear_debug", category: "debug", detail: "clear debug watch", snippet: "()" },
  { name: "set", category: "dynamic", detail: "dynamic setter", snippet: "(target, width=50)" },
  { name: "get", category: "dynamic", detail: "dynamic getter", snippet: '(target, "width")' },
  { name: "set_property", category: "dynamic", detail: "set by string path", snippet: '("player", "transform.x", 100)' },
  { name: "get_property", category: "dynamic", detail: "get by string path", snippet: '("player", "transform.x")' },
  // === COMPONENT PROPERTY FAMILIES (v2.0.14) — gaya transform(), kwargs
  // diproses generik dari PROPERTY_GROUPS supaya property baharu pada
  // component masa depan automatik boleh dikawal melalui kod. ===
  { name: "sprite", category: "component", detail: "set self sprite properties — component dicipta automatik jika tiada", snippet: '(color="#ff0000")', kwargs: groupKwargs("sprite") },
  { name: "sprite_obj", category: "component", detail: "set another object's sprite properties", snippet: '("player", color="#ff0000")', args: [{ name: "target", detail: "name, \"parent\", \"self\", \"#tag\", \".layer\"" }], kwargs: groupKwargs("sprite") },
  { name: "rigidbody", category: "component", detail: "set self rigidbody properties — auto-create jika tiada", snippet: "(mass=2, gravity=1)", kwargs: groupKwargs("rigidbody") },
  { name: "rigidbody_obj", category: "component", detail: "set another object's rigidbody properties", snippet: '("player", mass=2)', args: [{ name: "target" }], kwargs: groupKwargs("rigidbody") },
  { name: "collision", category: "component", detail: "set self collision properties — auto-create jika tiada", snippet: '(shape="box", width=50)', kwargs: groupKwargs("collision") },
  { name: "collision_obj", category: "component", detail: "set another object's collision properties", snippet: '("player", shape="box")', args: [{ name: "target" }, { name: "shape", detail: "optional positional shape: box/circle/polygon" }], kwargs: groupKwargs("collision") },
  { name: "text", category: "component", detail: "set self text component properties — auto-create jika tiada", snippet: '(value="Hello", size=24)', kwargs: groupKwargs("text") },
  { name: "text_obj", category: "component", detail: "set another object's text component properties", snippet: '("label", value="Hello")', args: [{ name: "target" }, { name: "value", detail: "optional positional text" }], kwargs: groupKwargs("text") },
  { name: "animation", category: "component", detail: "set self animation component properties — auto-create jika tiada", snippet: '(clip="walk", autoplay=True)', kwargs: groupKwargs("animation") },
  { name: "animation_obj", category: "component", detail: "set another object's animation component properties", snippet: '("player", clip="walk")', args: [{ name: "target" }], kwargs: groupKwargs("animation") },

  // === UI CONTROL FAMILY (v2.0.14) — kawal 100% property UIControl dari kod. ===
  { name: "ui_control", category: "ui", detail: "set self UI control properties (objek ui-control)", snippet: '(label="Music", value=True)', kwargs: groupKwargs("uiControl") },
  { name: "ui_control_obj", category: "ui", detail: "set another object's UI control properties", snippet: '("btnStart", label="GO")', args: [{ name: "target" }], kwargs: groupKwargs("uiControl") },
  { name: "ui_control_by_id", category: "ui", detail: "set UI control properties by object id", snippet: '("id", label="GO")', args: [{ name: "id" }], kwargs: groupKwargs("uiControl") },
  { name: "ui_value", category: "ui", detail: "read current UI control value (True/False/string)", snippet: '("btnMusic")' },
  { name: "set_ui_value", category: "ui", detail: "set UI control value from code (toggle/input/dropdown)", snippet: '("btnMusic", False)' },
  { name: "close_keyboard", category: "ui", detail: "close the on-device keyboard (blur active input)", snippet: "()" },

  // === COMPONENT LIFECYCLE (v2.0.14) — add/adjust/delete component dari kod. ===
  { name: "add_component", category: "component", detail: "add component to object (idempotent — kalau dah ada, adjust sahaja) dan pulangkan component", snippet: '("player", "rigidbody", mass=2)', args: [{ name: "target", detail: "optional — object name/#tag; ketik pertama boleh jadi jenis untuk self" }, { name: "type", detail: "sprite, rigidbody, collision, text, animation, wheel, ui" }] },
  { name: "remove_component", category: "component", detail: "remove first component of type from object", snippet: '("player", "rigidbody")' },
  { name: "has_component", category: "component", detail: "true when object has component of type", snippet: '("player", "collision")' },
  { name: "component_obj", category: "component", detail: "get component reference (guna dengan set()/get()) atau None", snippet: '("player", "collision")' },
  { name: "component_count", category: "component", detail: "number of components on object", snippet: '("player")' },

  { name: "get_position_x", category: "object", detail: "object x", snippet: '("player")' },
  { name: "get_position_y", category: "object", detail: "object y", snippet: '("player")' },
  { name: "get_velocity_x", category: "movement", detail: "object vx", snippet: '("player")' },
  { name: "get_velocity_y", category: "movement", detail: "object vy", snippet: '("player")' },
  { name: "get_text", category: "text", detail: "object text", snippet: '("label")' },
  { name: "get_sprite_url", category: "object", detail: "sprite URL", snippet: '("player")' },
  { name: "get_color", category: "object", detail: "sprite color", snippet: '("player")' },
  { name: "get_opacity", category: "object", detail: "opacity", snippet: '("player")' },
  { name: "get_rotation", category: "object", detail: "rotation", snippet: '("player")' },
  { name: "get_scale_x", category: "object", detail: "scale x / width", snippet: '("player")' },
  { name: "get_scale_y", category: "object", detail: "scale y / height", snippet: '("player")' },
];

export const SCRIPT_MATH_FUNCTIONS: ApiFunction[] = [
  { name: "abs", category: "math", detail: "absolute value — abs(-5) → 5", snippet: "(x)" },
  { name: "min", category: "math", detail: "smallest of the numbers", snippet: "(a, b)" },
  { name: "max", category: "math", detail: "largest of the numbers", snippet: "(a, b)" },
  { name: "int", category: "math", detail: "truncate toward zero — int(3.9) → 3", snippet: "(x)" },
  { name: "float", category: "math", detail: "convert to decimal number", snippet: "(x)" },
  { name: "str", category: "math", detail: "convert to text — str(42) → \"42\"", snippet: "(x)" },
  { name: "len", category: "math", detail: "length of string/list/dict", snippet: "(x)" },
  { name: "random", category: "math", detail: "random 0.0–1.0", snippet: "()" },
  { name: "random_int", category: "math", detail: "random whole number in range", snippet: "(min, max)" },
  { name: "random_choice", category: "math", detail: "pick random item from a list", snippet: "(items)" },
  { name: "sin", category: "math", detail: "sine of radians", snippet: "(rad)" },
  { name: "cos", category: "math", detail: "cosine of radians", snippet: "(rad)" },
  { name: "tan", category: "math", detail: "tangent of radians", snippet: "(rad)" },
  { name: "asin", category: "math", detail: "arc sine → radians", snippet: "(x)" },
  { name: "acos", category: "math", detail: "arc cosine → radians", snippet: "(x)" },
  { name: "atan", category: "math", detail: "arc tangent → radians", snippet: "(x)" },
  { name: "atan2", category: "math", detail: "angle of a vector (y, x) → radians", snippet: "(y, x)" },
  { name: "sqrt", category: "math", detail: "square root — sqrt(16) → 4", snippet: "(x)" },
  { name: "pow", category: "math", detail: "power — pow(2, 10) → 1024", snippet: "(base, exp)" },
  { name: "exp", category: "math", detail: "e^x exponential", snippet: "(x)" },
  { name: "log", category: "math", detail: "natural log (base e)", snippet: "(x)" },
  { name: "log10", category: "math", detail: "log base 10", snippet: "(x)" },
  { name: "floor", category: "math", detail: "round DOWN — floor(3.7) → 3", snippet: "(x)" },
  { name: "ceil", category: "math", detail: "round UP — ceil(3.2) → 4", snippet: "(x)" },
  { name: "round", category: "math", detail: "round to nearest", snippet: "(x)" },
  { name: "sign", category: "math", detail: "-1, 0 or 1 by the sign", snippet: "(x)" },
  { name: "clamp", category: "math", detail: "keep value between min and max", snippet: "(x, min, max)" },
  { name: "lerp", category: "math", detail: "linear interpolate a→b by t 0–1", snippet: "(a, b, t)" },
  { name: "dist", category: "math", detail: "distance between two points", snippet: "(x1, y1, x2, y2)" },
  { name: "range", category: "math", detail: "list of numbers — range(3) → [0,1,2]", snippet: "(n)" },
  { name: "sum", category: "math", detail: "total of a list of numbers", snippet: "(items)" },
  { name: "avg", category: "math", detail: "average of a list of numbers", snippet: "(items)" },
  { name: "sorted", category: "math", detail: "new sorted list (small → large)", snippet: "(items)" },
  { name: "reversed", category: "math", detail: "new list in reverse order", snippet: "(items)" },
  { name: "keys", category: "math", detail: "list of dict keys", snippet: "(d)" },
  { name: "values", category: "math", detail: "list of dict values", snippet: "(d)" },
  { name: "type", category: "math", detail: "type name: number, string, list, dict", snippet: "(x)" },
];

export const SCRIPT_STRING_FUNCTIONS: ApiFunction[] = [
  "string_char", "string_length", "string_slice", "string_find", "string_replace", "string_upper", "string_lower", "string_concat", "string_split", "string_repeat", "string_trim", "string_starts", "string_ends", "string_contains",
].map((name) => ({ name, category: "string", detail: "string helper", snippet: "()" }));

export const SCRIPT_ALL_FUNCTIONS: ApiFunction[] = [
  ...SCRIPT_FUNCTIONS,
  ...SCRIPT_MATH_FUNCTIONS,
  ...SCRIPT_STRING_FUNCTIONS.filter((fn) => !SCRIPT_FUNCTIONS.some((f) => f.name === fn.name)),
];

export const SCRIPT_KEYWORDS = ["if", "elif", "else", "for", "while", "in", "range", "break", "continue", "return", "def", "pass", "True", "False", "None", "and", "or", "not", "is", "lambda"];

// === METHOD-STYLE API ===
// These are called on values: arr.append(x), s.upper(), dict.get(k, default).
// They are NOT standalone functions — they require a target before the dot.
// Listed here so the autocomplete popup can suggest them when the user
// types a variable name followed by a dot.
export type ApiMethod = {
  name: string;
  target: "array" | "string" | "dict" | "any";
  detail: string;
  snippet?: string;
  args?: { name: string; detail?: string }[];
};

export const SCRIPT_METHODS: ApiMethod[] = [
  // Array methods
  { name: "append", target: "array", detail: "add item to end", snippet: "(x)", args: [{ name: "x", detail: "item to add" }] },
  { name: "pop", target: "array", detail: "remove last (or at index)", snippet: "(idx?)" },
  { name: "len", target: "array", detail: "array length" },
  { name: "length", target: "array", detail: "array length (alias)" },
  { name: "count", target: "array", detail: "count occurrences of x", snippet: "(x)" },
  { name: "insert", target: "array", detail: "insert at index", snippet: "(idx, x)" },
  { name: "remove", target: "array", detail: "remove first occurrence of x", snippet: "(x)" },
  { name: "reverse", target: "array", detail: "reverse in-place" },
  { name: "sort", target: "array", detail: "sort in-place" },
  { name: "copy", target: "array", detail: "shallow copy" },
  { name: "extend", target: "array", detail: "extend with another list", snippet: "(other)" },
  { name: "clear", target: "array", detail: "remove all items" },
  { name: "index", target: "array", detail: "first index of x", snippet: "(x)" },
  { name: "first", target: "array", detail: "first item" },
  { name: "last", target: "array", detail: "last item" },
  { name: "join", target: "array", detail: "join with separator", snippet: "(sep)" },
  // String methods
  { name: "upper", target: "string", detail: "uppercase" },
  { name: "lower", target: "string", detail: "lowercase" },
  { name: "strip", target: "string", detail: "trim whitespace" },
  { name: "trim", target: "string", detail: "trim (alias)" },
  { name: "lstrip", target: "string", detail: "trim left" },
  { name: "rstrip", target: "string", detail: "trim right" },
  { name: "split", target: "string", detail: "split by separator", snippet: "(sep?)" },
  { name: "replace", target: "string", detail: "replace all", snippet: "(old, new)" },
  { name: "find", target: "string", detail: "first index of substr", snippet: "(sub)" },
  { name: "startswith", target: "string", detail: "starts with prefix?", snippet: "(prefix)" },
  { name: "endswith", target: "string", detail: "ends with suffix?", snippet: "(suffix)" },
  { name: "contains", target: "string", detail: "contains substr?", snippet: "(sub)" },
  { name: "format", target: "string", detail: "format with {}", snippet: "(*args)" },
  { name: "count", target: "string", detail: "count occurrences", snippet: "(sub)" },
  { name: "index", target: "string", detail: "index of substr", snippet: "(sub)" },
  { name: "char", target: "string", detail: "char at index", snippet: "(i)" },
  // Dict methods
  { name: "get", target: "dict", detail: "get value (with default)", snippet: "(key, default?)" },
  { name: "keys", target: "dict", detail: "list of keys" },
  { name: "values", target: "dict", detail: "list of values" },
  { name: "items", target: "dict", detail: "list of [key, value] pairs" },
  { name: "pop", target: "dict", detail: "remove key", snippet: "(key, default?)" },
  { name: "has", target: "dict", detail: "has key?", snippet: "(key)" },
  { name: "contains", target: "dict", detail: "has key? (alias)", snippet: "(key)" },
  { name: "update", target: "dict", detail: "merge another dict", snippet: "(other)" },
  { name: "clear", target: "dict", detail: "remove all keys" },
  { name: "copy", target: "dict", detail: "shallow copy" },
  { name: "len", target: "dict", detail: "number of keys" },
];
