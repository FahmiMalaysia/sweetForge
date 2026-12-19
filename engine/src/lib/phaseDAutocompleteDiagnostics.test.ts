// @vitest-environment happy-dom
/**
 * Phase D Comprehensive Test Suite — Auto Popup, Autocomplete, Highlight & Diagnostics:
 *  1. CodeEditor BUILTIN_FUNCS generated directly from SCRIPT_ALL_FUNCTIONS (no stale hard-coded list)
 *  2. scriptDiagnostics KNOWN_FUNCTIONS generated directly from SCRIPT_ALL_FUNCTIONS
 *  3. New APIs recognized by syntax highlighting (unified families, lifecycle, ui_value, world, UI events)
 *  4. Removed legacy APIs no longer highlighted, suggested, or emitted as blocks; flagged by diagnostics
 *  5. Autocomplete covers all public functions, scriptVisible properties, valid aliases, kwargs, enums, target/by-ID
 *  6. Property typos produce accurate Levenshtein <= 2 suggestions via findSimilarProperty/findSimilarField
 *  7. Internal & scriptVisible: false properties/groups never suggested; readOnly writes & internal access warned
 *  8. scriptBlocks.ts palette contains zero unregistered/ghost functions
 *  9. 4 UI events (bare + named), Component Lifecycle APIs, and world()/world_obj() remain available across all tools
 * 10. Valid keywords, events, user def functions, and internal compatibility helpers produce zero false positives
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BUILTIN_FUNCS, tokenizeLine } from "@/app/components/CodeEditor";
import { buildSuggestions } from "@/app/components/AutocompletePopup";
import {
  KNOWN_FUNCTIONS,
  REMOVED_LEGACY_FUNCTIONS,
  checkPropertyDiagnostic,
  diagnoseScript,
  findSimilarField,
  findSimilarFunction,
  findSimilarProperty,
  suggestFix,
} from "./scriptDiagnostics";
import {
  PROPERTY_SCHEMA_GROUPS,
  PROPERTY_SCHEMA_MAP,
  getPropertyGroup,
} from "./propertySchemaRegistry";
import {
  OBJECT_PROPERTIES,
  PROPERTY_GROUPS,
  SCRIPT_ALL_FUNCTIONS,
  SCRIPT_EVENTS,
  SCRIPT_FUNCTIONS,
} from "./scriptApiRegistry";
import { buildBlockPalette, buildBlockPaletteByCategory } from "./scriptBlocks";

const EMPTY_CTX = {
  globalVars: [],
  localVars: [],
  objectNames: [{ name: "Hero", id: "hero1" }, { name: "Car.Tire", id: "tire1" }],
  userFunctions: [],
  propsVars: ["hp"],
};

const REMOVED_LEGACY_LIST = [
  "set_text", "set_text_obj", "set_text_obj_by_id", "set_text_visible", "set_text_color",
  "set_text_font", "set_text_size", "set_text_align", "set_text_opacity", "style_text",
  "set_sprite", "set_sprite_obj", "set_rigidbody", "set_gravity", "set_collision",
  "set_collision_layer", "get_collision_layer", "get_collision_mask", "set_wheel_limits",
  "set_opacity", "set_layer", "set_stretch", "position", "position_obj", "scale", "scale_obj",
  "rotation", "rotation_obj", "opacity", "opacity_obj", "color", "color_obj",
  "scroll_to", "create_obj", "typewriter", "typewriter_obj", "pause_typewriter",
  "resume_typewriter", "stop_typewriter", "get_position_x", "get_position_y", "get_scroll_x",
  "get_scroll_y", "get_sprite_url", "get_color", "get_opacity", "get_rotation", "get_scale_x",
  "get_scale_y", "get_z", "get_name", "get_id", "get_text", "get_text_color", "get_text_size",
  "get_text_font", "get_text_align", "get_prop", "set", "get",
];

describe("Phase D — 1 & 2. Registry-derived BUILTIN_FUNCS & KNOWN_FUNCTIONS", () => {
  const registryNames = new Set(SCRIPT_ALL_FUNCTIONS.map((f) => f.name));

  it("CodeEditor BUILTIN_FUNCS matches SCRIPT_ALL_FUNCTIONS with no hard-coded legacy list", () => {
    expect(BUILTIN_FUNCS.size).toBe(registryNames.size);
    for (const name of registryNames) {
      expect(BUILTIN_FUNCS.has(name), `BUILTIN_FUNCS missing ${name}`).toBe(true);
    }
    for (const legacy of REMOVED_LEGACY_LIST) {
      expect(BUILTIN_FUNCS.has(legacy), `BUILTIN_FUNCS still has legacy ${legacy}`).toBe(false);
    }
    const editorSrc = readFileSync(resolve(__dirname, "../app/components/CodeEditor.tsx"), "utf8");
    expect(editorSrc).toContain("SCRIPT_ALL_FUNCTIONS.map");
    expect(editorSrc).not.toContain('"set_text_obj_by_id"');
    expect(editorSrc).not.toContain('"pause_typewriter"');
    expect(editorSrc).not.toContain('"get_position_x"');
  });

  it("scriptDiagnostics KNOWN_FUNCTIONS matches SCRIPT_ALL_FUNCTIONS with no hard-coded legacy list", () => {
    const knownSet = new Set(KNOWN_FUNCTIONS);
    expect(knownSet.size).toBe(registryNames.size);
    for (const name of registryNames) {
      expect(knownSet.has(name), `KNOWN_FUNCTIONS missing ${name}`).toBe(true);
    }
    for (const legacy of REMOVED_LEGACY_LIST) {
      expect(knownSet.has(legacy), `KNOWN_FUNCTIONS still has legacy ${legacy}`).toBe(false);
    }
    const diagSrc = readFileSync(resolve(__dirname, "./scriptDiagnostics.ts"), "utf8");
    expect(diagSrc).toContain("SCRIPT_ALL_FUNCTIONS.map");
    expect(diagSrc).toContain("propertySchemaRegistry");
  });
});

describe("Phase D — 3 & 4. Syntax highlighting for new APIs, events, keywords & exclusion of legacy APIs", () => {
  it("highlights new unified APIs, lifecycle APIs, ui_value, world/world_obj, and UI events", () => {
    for (const fn of [
      "object", "transform", "sprite", "rigidbody", "collision", "text", "animation",
      "wheel", "ui_control", "clip", "grid", "tilemap", "parallax", "scroll",
      "transform_obj", "transform_obj_by_id", "ui_control_obj_by_id", "wheel_obj",
      "ui_value", "set_ui_value", "world", "world_obj",
      "add_component", "remove_component", "has_component",
      "text_write", "text_skip", "text_pause", "text_resume", "is_text_writing",
      "play_anim", "play_anim_obj", "get_velocity_x", "get_world_x",
    ]) {
      const toks = tokenizeLine(`${fn}()`);
      expect(toks[0], `${fn} should be tokenized as func`).toEqual({ type: "func", value: fn });
    }

    // Preserves keywords, operators, builtin vars, and event names
    expect(tokenizeLine("if x == 1 and not False:")[0]).toEqual({ type: "keyword", value: "if" });
    expect(tokenizeLine("lambda x: x + 1")[0]).toEqual({ type: "keyword", value: "lambda" });
    expect(tokenizeLine("delta + fixed_delta")[0]).toEqual({ type: "var", value: "delta" });
    expect(tokenizeLine("delta + fixed_delta")[4]).toEqual({ type: "var", value: "fixed_delta" });
    expect(tokenizeLine('on ui_change("name"):').slice(0, 3)).toEqual([
      { type: "keyword", value: "on" },
      { type: "whitespace", value: " " },
      { type: "event", value: "ui_change" },
    ]);
    for (const ev of ["ui_submit", "ui_focus", "ui_blur", "tick", "run"]) {
      const toks = tokenizeLine(`on ${ev}:`);
      expect(toks[2], `event ${ev}`).toEqual({ type: "event", value: ev });
    }
    expect(tokenizeLine("a == b && c != d").filter((t) => t.type === "op").map((t) => t.value)).toEqual(["==", "&&", "!="]);
  });

  it("does NOT highlight removed legacy APIs as public functions", () => {
    for (const legacy of ["set_text", "set_sprite", "set_gravity", "position", "typewriter", "get_position_x", "get_prop"]) {
      const toks = tokenizeLine(`${legacy}("x")`);
      expect(toks[0].type, `${legacy} must not highlight as func`).toBe("ident");
    }
  });
});

describe("Phase D — 5. Registry-driven Autocomplete (functions, properties, aliases, kwargs, enums, lifecycle, UI events)", () => {
  it("suggests every registered public function (including target, by-ID, lifecycle, world)", () => {
    for (const fn of SCRIPT_FUNCTIONS) {
      const res = buildSuggestions(fn.name, fn.name.length, EMPTY_CTX);
      expect(res, `no suggestions for ${fn.name}`).not.toBeNull();
      expect(
        res!.suggestions.some((s) => s.insertText === fn.name),
        `autocomplete missing public function ${fn.name}`,
      ).toBe(true);
    }
  });

  it("never suggests removed legacy APIs as functions", () => {
    for (const legacy of REMOVED_LEGACY_LIST) {
      const res = buildSuggestions(legacy, legacy.length, EMPTY_CTX);
      if (!res) continue;
      expect(
        res.suggestions.some((s) => s.category === "function" && s.insertText === legacy),
        `autocomplete must not suggest removed legacy function ${legacy}`,
      ).toBe(false);
    }
  });

  it("suggests scriptVisible properties and valid aliases across self., group aliases, and object dot paths", () => {
    const selfAll = buildSuggestions("self.", 5, EMPTY_CTX);
    expect(selfAll).not.toBeNull();
    const selfInserts = new Set(selfAll!.suggestions.map((s) => s.insertText));
    for (const prop of ["sprite", "rigidbody", "collision", "text", "animation", "wheel", "uiControl", "ui_control", "ui", "parallax", "grid", "tilemap", "scroll", "x", "y", "visible"]) {
      expect(selfInserts.has(prop), `self. missing ${prop}`).toBe(true);
    }

    // Aliases on self.<group>.<partial>
    const txAlias = buildSuggestions("self.transform.position_", 24, EMPTY_CTX);
    expect(txAlias?.suggestions.some((s) => s.insertText === "position_x")).toBe(true);
    expect(txAlias?.suggestions.some((s) => s.insertText === "position_y")).toBe(true);

    const spriteAlias = buildSuggestions("self.sprite.asset_", 18, EMPTY_CTX);
    expect(spriteAlias?.suggestions.some((s) => s.insertText === "asset_url")).toBe(true);
    expect(spriteAlias?.suggestions.some((s) => s.insertText === "assetUrl")).toBe(false); // filtered by partial

    // Group alias dot completion (`self.ui_control.background` & `self.ui_control.background_`)
    const uiAlias = buildSuggestions("self.ui_control.background_", 27, EMPTY_CTX);
    expect(uiAlias?.suggestions.some((s) => s.insertText === "background_color")).toBe(true);
    expect(uiAlias?.suggestions.some((s) => s.insertText === "backgroundColor")).toBe(false);
    const uiBoth = buildSuggestions("self.ui_control.background", 26, EMPTY_CTX);
    expect(uiBoth?.suggestions.some((s) => s.insertText === "background_color")).toBe(true);
    expect(uiBoth?.suggestions.some((s) => s.insertText === "backgroundColor")).toBe(true);

    // Object dot completion (`Hero.rigidbody.body_`)
    const heroRb = buildSuggestions("Hero.rigidbody.body_", 20, EMPTY_CTX);
    expect(heroRb?.suggestions.some((s) => s.insertText === "body_type")).toBe(true);
    expect(heroRb?.suggestions.some((s) => s.insertText === "bodyType")).toBe(false);
    const heroRbBoth = buildSuggestions("Hero.rigidbody.body", 19, EMPTY_CTX);
    expect(heroRbBoth?.suggestions.some((s) => s.insertText === "body_type")).toBe(true);
    expect(heroRbBoth?.suggestions.some((s) => s.insertText === "bodyType")).toBe(true);
  });

  it("suggests kwargs immediately after '(', ',' or partial kwarg (incl. aliases & add_component kwargs)", () => {
    const rbOpen = buildSuggestions("rigidbody(", 10, EMPTY_CTX);
    expect(rbOpen?.suggestions.some((s) => s.insertText === "mass=")).toBe(true);
    expect(rbOpen?.suggestions.some((s) => s.insertText === "bodyType=")).toBe(true);
    expect(rbOpen?.suggestions.some((s) => s.insertText === "body_type=")).toBe(true);
    expect(rbOpen?.suggestions.some((s) => s.insertText === "friction=")).toBe(true);

    const txObjKw = buildSuggestions('transform_obj("Hero", pos', 25, EMPTY_CTX);
    expect(txObjKw?.suggestions.some((s) => s.insertText === "position_x=")).toBe(true);
    expect(txObjKw?.suggestions.some((s) => s.insertText === "position_y=")).toBe(true);

    // Typing inside object name string must NOT trigger kwarg popup
    const inString = buildSuggestions('transform_obj("Her', 18, EMPTY_CTX);
    expect(inString?.suggestions.some((s) => s.insertText === "position_x=")).toBe(false);

    // Component lifecycle kwargs inferred from 2nd string argument
    const addCompKw = buildSuggestions('add_component("Hero", "wheel", stiff', 36, EMPTY_CTX);
    expect(addCompKw?.suggestions.some((s) => s.insertText === "stiffness=")).toBe(true);

    // readOnly fields must NOT be suggested as writable kwargs
    const objOpen = buildSuggestions("object(", 7, EMPTY_CTX);
    expect(objOpen?.suggestions.some((s) => s.insertText === "id=")).toBe(false);
    expect(objOpen?.suggestions.some((s) => s.insertText === "children=")).toBe(false);
    expect(objOpen?.suggestions.some((s) => s.insertText === "components=")).toBe(false);
    expect(objOpen?.suggestions.some((s) => s.insertText === "color=")).toBe(true);
  });

  it("suggests enum values from registry metadata for kwargs, assignments, and component types", () => {
    const rbEnum = buildSuggestions('rigidbody(bodyType="', 20, EMPTY_CTX);
    expect(rbEnum?.suggestions.map((s) => s.insertText)).toEqual(["dynamic", "static"]);

    const colAliasEnum = buildSuggestions('collision(shape="c', 18, EMPTY_CTX);
    expect(colAliasEnum?.suggestions.map((s) => s.insertText)).toEqual(["circle"]);

    const assignEnum = buildSuggestions('self.rigidbody.body_type = "', 28, EMPTY_CTX);
    expect(assignEnum?.suggestions.map((s) => s.insertText)).toEqual(["dynamic", "static"]);

    const anchorEnum = buildSuggestions('self.transform.anchor = "', 25, EMPTY_CTX);
    expect(anchorEnum?.suggestions.map((s) => s.insertText)).toContain("mc");
    expect(anchorEnum?.suggestions.map((s) => s.insertText)).toContain("stretch");

    // add_component / remove_component exclude "script"; has_component includes "script"
    const addTypes = buildSuggestions('add_component("Hero", "', 23, EMPTY_CTX);
    expect(addTypes?.suggestions.map((s) => s.insertText)).toEqual(["sprite", "rigidbody", "collision", "text", "animation", "wheel"]);
    const rmTypes = buildSuggestions('remove_component("Hero", "', 26, EMPTY_CTX);
    expect(rmTypes?.suggestions.map((s) => s.insertText)).not.toContain("script");
    const hasTypes = buildSuggestions('has_component("Hero", "', 23, EMPTY_CTX);
    expect(hasTypes?.suggestions.map((s) => s.insertText)).toContain("script");
  });

  it("suggests all 4 UI events (bare & named) after 'on ' and 'on ui_'", () => {
    const onAll = buildSuggestions("on ", 3, EMPTY_CTX);
    const onUi = buildSuggestions("on ui_", 6, EMPTY_CTX);
    const expectedUiEvents = [
      "ui_change:", 'ui_change("control_name"):',
      "ui_submit:", 'ui_submit("input_name"):',
      "ui_focus:", 'ui_focus("input_name"):',
      "ui_blur:", 'ui_blur("input_name"):',
    ];
    for (const ev of expectedUiEvents) {
      expect(onAll?.suggestions.some((s) => s.insertText === ev), `on  missing ${ev}`).toBe(true);
      expect(onUi?.suggestions.some((s) => s.insertText === ev), `on ui_ missing ${ev}`).toBe(true);
    }
    expect(onUi?.suggestions.every((s) => s.category === "event")).toBe(true);
  });
});

describe("Phase D — 6, 7 & 10. Diagnostics (typos, schema visibility, readOnly, legacy warnings, no false positives)", () => {
  it("detects property typos with Levenshtein <= 2 via findSimilarProperty & findSimilarField", () => {
    expect(findSimilarProperty("sprite", "colr")).toBe("color");
    expect(findSimilarProperty("sprite", "strtch")).toBe("stretch");
    expect(findSimilarProperty("rigidbody", "bdyType")).toBe("bodyType");
    expect(findSimilarProperty("collision", "widht")).toBe("width");
    expect(findSimilarProperty("wheel", "dampng")).toBe("damping");
    expect(findSimilarProperty("ui_control", "placelolder")).toBe("placeholder");
    expect(findSimilarField(PROPERTY_SCHEMA_MAP.text, "algin")).toBe("align");
    expect(findSimilarProperty("sprite", "completely_unrelated_xyz")).toBeUndefined();

    // Never suggests internal fields even within Levenshtein <= 2
    expect(findSimilarProperty("sprite", "frameRec")).toBeUndefined();
    expect(findSimilarProperty("animation", "playin")).toBeUndefined();
    expect(findSimilarProperty("script", "cod")).toBeUndefined();

    const tip = suggestFix('Unknown property "colr" on "sprite"');
    expect(tip).toContain("color");
  });

  it("warns on removed legacy APIs and unknown functions without false-matching short functions on variables", () => {
    for (const legacy of ["set_text", "set_gravity", "position_obj", "typewriter", "get_position_x"]) {
      expect(REMOVED_LEGACY_FUNCTIONS[legacy]).toBeDefined();
      const tip = suggestFix(`${legacy} is not defined`);
      expect(tip, `suggestFix for ${legacy}`).toContain("removed");
    }
    // Variable names starting with short math/i18n fn prefixes must NOT match functions
    expect(findSimilarFunction("trigger")).toBeUndefined();
    expect(findSimilarFunction("login_btn")).toBeUndefined();
    expect(findSimilarFunction("strength")).toBeUndefined();
    expect(findSimilarFunction("player_x")).toBeUndefined();

    const diags = diagnoseScript([
      "on run:",
      '    set_text("hello")',
      '    printt("oops")',
      '    self.sprite.colr = "#fff"',
      '    sprite(strtch=True)',
      '    set_property("Hero", "collision.widht", 40)',
    ].join("\n"));
    expect(diags.some((d) => d.code === "removed_api" && d.message.includes("set_text"))).toBe(true);
    expect(diags.some((d) => d.code === "unknown_function" && d.suggestion === "print")).toBe(true);
    expect(diags.some((d) => d.code === "unknown_property" && d.suggestion === "color")).toBe(true);
    expect(diags.some((d) => d.code === "unknown_property" && d.suggestion === "stretch")).toBe(true);
    expect(diags.some((d) => d.code === "unknown_property" && d.suggestion === "width")).toBe(true);
  });

  it("enforces scriptVisible: false exclusion in autocomplete and warns in diagnostics (plus readOnly writes)", () => {
    const forbidden = [
      "allowAddComponent", "_instanceOf", "_instanceId", "_instanceSrcId",
      "frameRect", "playing", "_idx", "_lastTime", "_elapsed", "_finished",
      "code", "editorMode", "visualCodeSnapshot", "chunks", "overrides", "_lastCreatedId",
    ];
    for (const token of forbidden) {
      const bare = buildSuggestions(token, token.length, EMPTY_CTX);
      expect(bare?.suggestions.some((s) => s.insertText === token), `bare leaked ${token}`).not.toBe(true);
    }

    // Group & field blocking inside dot paths
    expect(buildSuggestions("self.script.", 12, EMPTY_CTX)).toBeNull();
    expect(buildSuggestions("Hero.script.", 12, EMPTY_CTX)).toBeNull();
    expect(buildSuggestions("self.sprite.frame", 17, EMPTY_CTX)?.suggestions.some((s) => s.insertText === "frameRect")).not.toBe(true);
    expect(buildSuggestions("self.animation.play", 19, EMPTY_CTX)?.suggestions.some((s) => s.insertText === "playing")).not.toBe(true);
    expect(buildSuggestions("self.tilemap.chu", 16, EMPTY_CTX)?.suggestions.some((s) => s.insertText === "chunks")).not.toBe(true);
    expect(buildSuggestions("self.sceneInstance.over", 23, EMPTY_CTX)?.suggestions.some((s) => s.insertText === "overrides")).not.toBe(true);

    // Diagnostics flags internal access and readOnly writes, allows readOnly reads & aliases
    expect(checkPropertyDiagnostic("script", "code")?.code).toBe("internal_property");
    expect(checkPropertyDiagnostic("sprite", "frameRect")?.code).toBe("internal_property");
    expect(checkPropertyDiagnostic("animation", "playing")?.code).toBe("internal_property");
    expect(checkPropertyDiagnostic("tilemap", "chunks")?.code).toBe("internal_property");
    expect(checkPropertyDiagnostic("self", "allowAddComponent")?.code).toBe("internal_property");
    expect(checkPropertyDiagnostic("object", "id", { isWrite: true })?.code).toBe("readonly_property");
    expect(checkPropertyDiagnostic("object", "id", { isWrite: false })).toBeNull();
    expect(checkPropertyDiagnostic("uiControl", "kind", { isWrite: true })?.code).toBe("readonly_property");
    expect(checkPropertyDiagnostic("sprite", "asset_url", { isWrite: true })).toBeNull();
    expect(checkPropertyDiagnostic("transform", "position_x", { isWrite: true })).toBeNull();

    // Also verifies scriptDiagnostics warns on add_component(target, "script")
    const scDiag = diagnoseScript('on run:\n    add_component("Hero", "script")');
    expect(scDiag.some((d) => d.code === "invalid_component")).toBe(true);
  });

  it("produces zero false positives for valid keywords, events, aliases, internal helpers, and user functions", () => {
    const cleanScript = [
      "def helper(v):",
      "    return clamp(v, 0, 10)",
      "",
      "on run:",
      '    set_var("started", True)',
      '    set_local("tmp", 1)',
      '    g.x = get_var("started")',
      '    say("ready")',
      '    transform(x=10, position_y=20, scale=2, opacity=0.8)',
      '    sprite(asset_url="hero.png", tile_scale=1.5)',
      '    rigidbody(body_type="dynamic", sensor_type="solid")',
      '    collision(shape="box", layer=1, mask=65535)',
      '    text_obj("Score", "0", font_size=24)',
      '    add_component("Hero", "wheel", stiffness=5)',
      '    if has_component("Hero", "rigidbody"):',
      '        g.w = world_obj("Hero")',
      '    g.id_val = self.id',
      '    g.h = helper(5)',
      '    self.props.hp = 100',
      '    self.parent.transform.x = 5',
      "",
      'on ui_change("NameInput"):',
      '    g.val = ui_value("NameInput")',
      "on ui_submit:",
      '    print(g.val)',
      "on ui_focus:",
      "    pass",
      "on ui_blur:",
      "    pass",
    ].join("\n");
    expect(diagnoseScript(cleanScript)).toEqual([]);
  });
});

describe("Phase D — 8 & 9. scriptBlocks.ts consistency with registry", () => {
  it("contains zero unregistered/ghost function blocks and keeps lifecycle, world, and 4 UI events", () => {
    const palette = buildBlockPalette();
    const byCategory = buildBlockPaletteByCategory();
    const validFns = new Set(SCRIPT_ALL_FUNCTIONS.map((f) => f.name));

    // Check every stack block (except control block wait(1) which IS registered) calls a registered function
    for (const entry of palette) {
      if (entry.shape === "stack") {
        const call = entry.code.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\(/);
        if (call) {
          expect(validFns.has(call[1]), `ghost block function ${call[1]} in "${entry.label}"`).toBe(true);
        }
      }
    }

    // Legacy APIs must not appear in palette
    for (const legacy of REMOVED_LEGACY_LIST) {
      const re = new RegExp(`^${legacy}\\(`);
      expect(palette.some((b) => re.test(b.code)), `palette leaked legacy ${legacy}`).toBe(false);
    }

    // Component Lifecycle & world/world_obj blocks exist with friendly labels & icons
    for (const fn of ["add_component", "remove_component", "has_component", "world", "world_obj"]) {
      const block = palette.find((b) => b.code.startsWith(`${fn}(`));
      expect(block, `missing block for ${fn}`).toBeDefined();
      expect(block!.icon, `missing icon for ${fn}`).toBeTruthy();
      expect(block!.label, `missing label for ${fn}`).not.toBe(fn);
    }

    // All 4 UI events exist in Events tab (bare & named)
    const eventCodes = byCategory.events.map((b) => b.code);
    for (const ev of SCRIPT_EVENTS.filter((e) => e.name.startsWith("ui_"))) {
      expect(
        eventCodes.some((c) => c.startsWith(`on ${ev.insertText}`)),
        `missing UI event block on ${ev.insertText}`,
      ).toBe(true);
    }

    // Internal schema groups/fields never leak into OBJECT_PROPERTIES or PROPERTY_GROUPS
    expect(PROPERTY_GROUPS.script).toBeUndefined();
    expect(getPropertyGroup("script")?.scriptVisible).toBe(false);
    expect(OBJECT_PROPERTIES.some((p) => p.name === "allowAddComponent" || p.name === "script")).toBe(false);
    expect(PROPERTY_SCHEMA_GROUPS.filter((g) => g.scriptVisible).every((g) => g.id !== "script")).toBe(true);
  });
});
