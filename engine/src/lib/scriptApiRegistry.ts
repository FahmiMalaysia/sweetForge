import {
  getPublicObjectProperties,
  getPublicPropertyGroups,
  getPropertyGroup,
} from "./propertySchemaRegistry";

export type ApiArg = {
  name: string;
  type?: string;
  optional?: boolean;
  detail?: string;
};

export type ApiFunction = {
  name: string;
  category: "movement" | "object" | "animation" | "input" | "camera" | "display" | "text" | "audio" | "storage" | "debug" | "math" | "string" | "physics" | "dynamic" | "sprite" | "ui" | "component";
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
  { name: "ui_change", insertText: "ui_change:", detail: "this UI control value changed" },
  { name: "ui_change", insertText: 'ui_change("control_name"):', detail: "named UI control value changed" },
  { name: "ui_submit", insertText: "ui_submit:", detail: "this text input submitted (Enter)" },
  { name: "ui_submit", insertText: 'ui_submit("input_name"):', detail: "named text input submitted (Enter)" },
  { name: "ui_focus", insertText: "ui_focus:", detail: "this UI control received focus" },
  { name: "ui_focus", insertText: 'ui_focus("input_name"):', detail: "named UI control received focus" },
  { name: "ui_blur", insertText: "ui_blur:", detail: "this UI control lost focus" },
  { name: "ui_blur", insertText: 'ui_blur("input_name"):', detail: "named UI control lost focus" },
];

const UNIFIED_API_FAMILIES: Array<{
  prefix: string;
  groupId: string;
  category: ApiFunction["category"];
  selfSnippet: string;
  objSnippet: string;
  byIdSnippet: string;
}> = [
  { prefix: "object", groupId: "object", category: "object", selfSnippet: '(layer="solid")', objSnippet: '("player", layer="solid")', byIdSnippet: '("id", layer="solid")' },
  { prefix: "transform", groupId: "transform", category: "movement", selfSnippet: "(x=0, y=0)", objSnippet: '("player", x=0, y=0)', byIdSnippet: '("id", x=0, y=0)' },
  { prefix: "sprite", groupId: "sprite", category: "sprite", selfSnippet: '("hero.png")', objSnippet: '("player", "hero.png")', byIdSnippet: '("id", "hero.png")' },
  { prefix: "rigidbody", groupId: "rigidbody", category: "physics", selfSnippet: "(mass=2, gravity=1)", objSnippet: '("player", mass=2)', byIdSnippet: '("id", mass=2)' },
  { prefix: "collision", groupId: "collision", category: "physics", selfSnippet: '("box", width=50)', objSnippet: '("player", "box", width=50)', byIdSnippet: '("id", "box", width=50)' },
  { prefix: "text", groupId: "text", category: "text", selfSnippet: '("Hello")', objSnippet: '("Score", "100", color="#ff0", fontSize=28)', byIdSnippet: '("id", "100")' },
  { prefix: "animation", groupId: "animation", category: "animation", selfSnippet: '(clipId="walk", loop=True)', objSnippet: '("player", clipId="walk")', byIdSnippet: '("id", clipId="walk")' },
  { prefix: "wheel", groupId: "wheel", category: "physics", selfSnippet: "(stiffness=6, damping=0.7)", objSnippet: '("tire_front", stiffness=6)', byIdSnippet: '("id", stiffness=6)' },
  { prefix: "ui_control", groupId: "uiControl", category: "ui", selfSnippet: '(label="Play", opacity=1)', objSnippet: '("btn", label="Play")', byIdSnippet: '("id", label="Play")' },
  { prefix: "clip", groupId: "clip", category: "object", selfSnippet: '(clipShape="rect")', objSnippet: '("mask", clipShape="rect")', byIdSnippet: '("id", clipShape="rect")' },
  { prefix: "grid", groupId: "grid", category: "object", selfSnippet: "(columns=3, cellW=64)", objSnippet: '("inventory", columns=3)', byIdSnippet: '("id", columns=3)' },
  { prefix: "tilemap", groupId: "tilemap", category: "object", selfSnippet: "(tileW=16, tileH=16)", objSnippet: '("map", tileW=16)', byIdSnippet: '("id", tileW=16)' },
  { prefix: "parallax", groupId: "parallax", category: "camera", selfSnippet: "(factorX=0.5, factorY=0.5)", objSnippet: '("bg", factorX=0.5)', byIdSnippet: '("id", factorX=0.5)' },
  { prefix: "scroll", groupId: "scroll", category: "ui", selfSnippet: "(x=0, y=100)", objSnippet: '("list", x=0, y=100)', byIdSnippet: '("id", x=0, y=100)' },
];

function generateUnifiedSchemaFunctions(): ApiFunction[] {
  const out: ApiFunction[] = [];
  for (const fam of UNIFIED_API_FAMILIES) {
    const group = getPropertyGroup(fam.groupId);
    const kwargs: ApiArg[] = (group?.fields || [])
      .filter((f) => f.scriptVisible && !f.readOnly)
      .map((f) => ({ name: f.key, type: f.type, optional: true, detail: f.detail }));
    out.push(
      {
        name: fam.prefix,
        category: fam.category,
        detail: `get or set self ${fam.prefix} properties (no args = snapshot dict)`,
        snippet: fam.selfSnippet,
        kwargs,
      },
      {
        name: `${fam.prefix}_obj`,
        category: fam.category,
        detail: `get or set target ${fam.prefix} properties by name/#tag/.layer/path`,
        snippet: fam.objSnippet,
        args: [{ name: "target", detail: 'name, "parent", "self", "#tag", ".layer", or list' }],
        kwargs,
      },
      {
        name: `${fam.prefix}_obj_by_id`,
        category: fam.category,
        detail: `get or set target ${fam.prefix} properties by exact id`,
        snippet: fam.byIdSnippet,
        args: [{ name: "id", detail: "exact object id" }],
        kwargs,
      },
    );
  }
  return out;
}

export const SCRIPT_FUNCTIONS: ApiFunction[] = [
  ...generateUnifiedSchemaFunctions(),
  { name: "ui_value", category: "ui", detail: "read uiControl value on self or target object", snippet: '("input_name")', args: [{ name: "target", optional: true, detail: "object name (omit for self)" }] },
  { name: "set_ui_value", category: "ui", detail: "set uiControl value on self or target object", snippet: '("input_name", "value")', args: [{ name: "targetOrValue", detail: "value for self, or target name" }, { name: "value", optional: true, detail: "new control value" }] },
  { name: "velocity", category: "movement", detail: "set self velocity", snippet: "(vx=0, vy=0)", kwargs: [{ name: "vx", detail: "velocity x" }, { name: "vy", detail: "velocity y" }, { name: "vrot", detail: "rotation velocity" }] },
  { name: "velocity_obj", category: "movement", detail: "set velocity by name/parent/#tag/layer", snippet: '("parent", vx=300)', args: [{ name: "target", detail: "name, \"parent\", \"self\", \"grandparent\", \"#tag\", \".layer\"" }], kwargs: [{ name: "vx" }, { name: "vy" }, { name: "vrot" }] },
  { name: "velocity_obj_by_id", category: "movement", detail: "set velocity by id", snippet: '("id", vx=300)', kwargs: [{ name: "vx" }, { name: "vy" }, { name: "vrot" }] },
  { name: "get_velocity", category: "movement", detail: "returns {vx, vy, vrot}", snippet: '("player")' },
  { name: "get_velocity_x", category: "movement", detail: "object vx", snippet: '("player")' },
  { name: "get_velocity_y", category: "movement", detail: "object vy", snippet: '("player")' },
  { name: "apply_torque", category: "physics", detail: "apply rotational force (Δvrot = τ / inertia × dt)", snippet: '("player", 100)' },
  { name: "apply_force", category: "physics", detail: "apply linear force, off-center generates torque (τ = offset_x × F_y - offset_y × F_x)", snippet: '("player", fx=100, fy=0, offset_x=0, offset_y=0)', kwargs: [{ name: "fx" }, { name: "fy" }, { name: "offset_x" }, { name: "offset_y" }] },
  { name: "is_grounded", category: "physics", detail: "true when standing on solid contact", snippet: '("player")' },
  { name: "collide_with", category: "physics", detail: "simple overlap check", snippet: '("wall")' },
  { name: "wheel_joint", category: "physics", detail: "sistem tayar kereta — sambung tayar ke badan dengan suspensi spring (macam WheelCollider enjin lain)", snippet: '("tire_front", "car", axis_y=1, stiffness=4, damping=0.6)', kwargs: [{ name: "axis_x", detail: "paksi suspensi x (default 0)" }, { name: "axis_y", detail: "paksi suspensi y, enjin y-ke-bawah (default 1)" }, { name: "stiffness", detail: "frekuensi spring Hz, 0 = keras (default 4)" }, { name: "damping", detail: "nisbah redaman 0–1 (default 0.6)" }, { name: "collide", detail: "tayar langgar badan sendiri (default False)" }, { name: "travel", detail: "had luncur simetri ±px (legacy)" }, { name: "travel_min", detail: "had luncur MIN px sepanjang paksi (default −travel)" }, { name: "travel_max", detail: "had luncur MAX px sepanjang paksi (default +travel)" }, { name: "move_y", detail: "benarkan tayar naik/turun (paksi Y badan kereta); False = kunci" }, { name: "move_x", detail: "benarkan tayar kiri/kanan (paksi X badan kereta); False = kunci" }, { name: "travel_min_x", detail: "had X MIN px, negatif = kiri (perlu move_x=True)" }, { name: "travel_max_x", detail: "had X MAX px, positif = kanan (perlu move_x=True)" }] },
  { name: "set_wheel_motor", category: "physics", detail: "pacu tayar wheel_joint — speed px/s (POSITIF = ke kanan), ikut radius tayar sendiri; (0, 0) = bebas", snippet: "(speed=200, max_torque=40)", kwargs: [{ name: "speed", detail: "kelajuan tanah sasaran px/s; positif = kanan" }, { name: "max_torque", detail: "tork maksimum N·m (tipikal 20–80)" }] },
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
  { name: "get_world_x", category: "object", detail: "computed world x", snippet: '("player")' },
  { name: "get_world_y", category: "object", detail: "computed world y", snippet: '("player")' },
  { name: "get_world_rotation", category: "object", detail: "computed world rotation", snippet: '("player")' },
  { name: "world", category: "object", detail: "world transform {x, y, rot} of self or target (optional axis: wx/wy/wrot)", snippet: "()", args: [{ name: "targetOrAxis", optional: true, detail: "target object name or axis (wx/wy/wrot)" }, { name: "axis", optional: true, detail: "wx, wy, or wrot" }] },
  { name: "world_obj", category: "object", detail: "world transform {x, y, rot} of named object (optional axis: wx/wy/wrot)", snippet: '("player")', args: [{ name: "target", detail: "target object name, path, or relative ref" }, { name: "axis", optional: true, detail: "wx, wy, or wrot" }] },
  { name: "add_component", category: "component", detail: "attach a component (sprite, rigidbody, collision, text, animation, wheel) with optional schema-validated kwargs", snippet: '("player", "rigidbody", mass=2)', args: [{ name: "target", detail: "object name, id, path, or relative ref" }, { name: "component_type", detail: "sprite | rigidbody | collision | text | animation | wheel" }] },
  { name: "remove_component", category: "component", detail: "remove a component from target and clean up physics/wheel joints", snippet: '("player", "wheel")', args: [{ name: "target", detail: "object name, id, path, or relative ref" }, { name: "component_type", detail: "sprite | rigidbody | collision | text | animation | wheel" }] },
  { name: "has_component", category: "component", detail: "return true if target has the specified component type", snippet: '("player", "rigidbody")', args: [{ name: "target", detail: "object name, id, path, or relative ref" }, { name: "component_type", detail: "sprite | rigidbody | collision | text | animation | wheel | script" }] },
  { name: "play_anim", category: "animation", detail: "play clip — child script auto → parent", snippet: '("walk")', kwargs: [{ name: "loop" }, { name: "restart" }, { name: "speed" }] },
  { name: "play_anim_obj", category: "animation", detail: "play clip on object / parent / self", snippet: '("parent", "walk")', args: [{ name: "target", detail: "name, \"parent\", \"self\", \"grandparent\", \"#tag\"" }], kwargs: [{ name: "loop" }, { name: "restart" }, { name: "speed" }] },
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
  { name: "camera_set_offset", category: "camera", detail: "update camera offset/limits/zoom without re-set target", snippet: '(offset_y=150)', kwargs: [
    { name: "offset_x" }, { name: "offset_y" }, { name: "deadzone" },
    { name: "limit_x", detail: "[min, max] clamp x" },
    { name: "limit_y", detail: "[min, max] clamp y" },
    { name: "limit_x_min" }, { name: "limit_x_max" },
    { name: "limit_y_min" }, { name: "limit_y_max" },
    { name: "left" }, { name: "right" }, { name: "top" }, { name: "bottom" },
    { name: "zoom" }, { name: "scale" },
  ] },
  { name: "camera_set", category: "camera", detail: "manual camera position", snippet: '(x=0, y=0)', kwargs: [{ name: "x" }, { name: "y" }] },
  { name: "camera_move", category: "camera", detail: "move camera delta", snippet: '(dx=10, dy=0)', kwargs: [{ name: "dx" }, { name: "dy" }] },
  { name: "set_resolution_mode", category: "display", detail: "switch the logical canvas mode for this Run", snippet: '("portrait")', args: [{ name: "mode", type: "string", detail: "portrait or landscape" }] },
  { name: "get_resolution_mode", category: "display", detail: "read the current logical canvas mode", snippet: "()" },
  { name: "camera_get", category: "camera", detail: "returns camera object", snippet: "()" },
  { name: "camera_shake", category: "camera", detail: "screen shake", snippet: "(20, 0.3)" },
  { name: "text_write", category: "text", detail: "Godot-style zero-jump typewriter with BBCode, cps, sound blip & 10 effects", snippet: '("Dialog", "Hello [wave]World[/wave]!", cps=35, effect="fade_char")', kwargs: [{ name: "cps", detail: "characters per second (default 35)" }, { name: "duration", detail: "total seconds (overrides cps)" }, { name: "effect", detail: "char | fade_char | pop | word | line | scramble | glitch | reverse | fade | erase" }, { name: "sound", detail: "audio asset name for typing blip" }, { name: "sound_every", detail: "play sound every N chars (default 1)" }, { name: "cursor" }, { name: "blink" }, { name: "pause_punct" }, { name: "loop" }, { name: "loop_delay" }, { name: "on_complete" }] },
  { name: "text_skip", category: "text", detail: "finish active typewriter immediately", snippet: '("Dialog")' },
  { name: "text_pause", category: "text", detail: "pause active typewriter", snippet: '("Dialog")' },
  { name: "text_resume", category: "text", detail: "resume paused typewriter", snippet: '("Dialog")' },
  { name: "is_text_writing", category: "text", detail: "returns True if typewriter is still typing on self or target object", snippet: '("Dialog")' },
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
  { name: "set_property", category: "dynamic", detail: "set by string path", snippet: '("player", "transform.x", 100)' },
  { name: "get_property", category: "dynamic", detail: "get by string path", snippet: '("player", "transform.x")' },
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

const BASE_OBJECT_PROXY_PROPERTIES: ApiProperty[] = [
  { name: "x", detail: "position x" }, { name: "y", detail: "position y" },
  { name: "position", detail: "position proxy" }, { name: "pos", detail: "position proxy" },
  { name: "width", detail: "visual width / sX" }, { name: "height", detail: "visual height / sY" },
  { name: "scale", detail: "scale proxy" }, { name: "size", detail: "size proxy" },
  { name: "rotation", detail: "rotation degrees" }, { name: "rot", detail: "rotation degrees" }, { name: "angle", detail: "rotation degrees" },
  { name: "opacity", detail: "0..1 opacity" }, { name: "z", detail: "z order" }, { name: "ui", detail: "screen-space UI object" },
  { name: "tag", detail: "first tag" },
  { name: "parent", detail: "parent object" },
  { name: "grounded", detail: "is grounded" }, { name: "ground_name", detail: "ground object name" }, { name: "velocity", detail: "velocity object" },
];

function mergeUniqueProps(...lists: ApiProperty[][]): ApiProperty[] {
  const seen = new Set<string>();
  const out: ApiProperty[] = [];
  for (const list of lists) {
    for (const item of list) {
      if (seen.has(item.name)) continue;
      seen.add(item.name);
      out.push(item);
    }
  }
  return out;
}

export const OBJECT_PROPERTIES: ApiProperty[] = mergeUniqueProps(
  BASE_OBJECT_PROXY_PROPERTIES,
  getPublicObjectProperties(),
);

// Dijana terus dari propertySchemaRegistry.ts (ditapis ketat oleh scriptVisible: true).
// Proxy maya & alias sedia ada ditambah tanpa membenarkan medan dalaman bocor.
function buildPropertyGroups(): Record<string, ApiProperty[]> {
  const schemaGroups = getPublicPropertyGroups();
  const out: Record<string, ApiProperty[]> = { ...schemaGroups };

  // Tambah alias awam sedia ada yang masih dirujuk oleh autocomplete.
  const extraAliases: Record<string, string[]> = {
    sprite: ["image"],
    rigidbody: ["body_type", "sensor_type"],
    collision: ["shape"],
    text: ["value", "size", "font"],
  };
  for (const [groupId, aliases] of Object.entries(extraAliases)) {
    const groupDef = getPropertyGroup(groupId);
    if (!groupDef || !groupDef.scriptVisible) continue;
    const base = out[groupId] || [];
    const additions: ApiProperty[] = [];
    for (const alias of aliases) {
      const field = groupDef.fields.find((f) => f.scriptVisible && f.aliases?.includes(alias));
      if (!field) continue;
      additions.push({ name: alias, detail: `${field.key} alias`, type: field.type });
    }
    out[groupId] = mergeUniqueProps(base, additions);
  }

  // Kumpulan proxy maya / kamus data kustom pengguna.
  out.position = [{ name: "x", detail: "position x" }, { name: "y", detail: "position y" }];
  out.pos = [{ name: "x", detail: "position x" }, { name: "y", detail: "position y" }];
  out.scale = [{ name: "x", detail: "width / sX" }, { name: "y", detail: "height / sY" }];
  out.size = [{ name: "x", detail: "width / sX" }, { name: "y", detail: "height / sY" }];
  out.velocity = [{ name: "vx", detail: "velocity x" }, { name: "vy", detail: "velocity y" }, { name: "vrot", detail: "angular velocity" }];
  out.props = [{ name: "hp", detail: "custom hp example" }, { name: "damage", detail: "custom damage example" }, { name: "item_id", detail: "custom item id example" }];
  return out;
}

export const PROPERTY_GROUPS: Record<string, ApiProperty[]> = buildPropertyGroups();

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
  { name: "join", target: "array", detail: "join with separator", snippet: '(sep)' },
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
