/**
 * gamePackageCompress.ts — Optimize game package size by stripping redundant data.
 *
 * WHY THIS FILE EXISTS
 * ====================
 * The default JSON export includes a LOT of redundant data that the engine
 * already knows how to restore:
 *
 * 1. Default values repeated everywhere (e.g., every object has
 *    `transform.rot: 0` even when 0 is the default).
 *
 * 2. Pretty-printed JSON with 2-space indent (wastes ~30% of size on whitespace).
 *
 * 3. Default game settings (orientation: "landscape", displayMode: "cover",
 *    themeColor: "#1e1e1e", etc.) — engine has DEFAULT_GAME_SETTINGS.
 *
 * 4. Empty arrays (children: [], components: []) — engine treats missing
 *    arrays same as empty.
 *
 * This module strips all of those on export, and the engine's normalize
 * functions (normalizeGameSettings, migrateProjectData) restore them on import.
 *
 * Active project data is preserved. Redundant defaults are stripped, and the
 * retired sprite UV Pan fields are intentionally omitted from new packages.
 *
 * BACKWARD COMPATIBILITY
 * ======================
 * The compressed package has `_c: 1` marker. Old packages without this marker
 * are parsed as-is (no decompression). New packages always compress.
 *
 * SIZE REDUCTION
 * ==============
 * Typical project: ~40-60% smaller JSON string.
 *   - Pretty-print removal: ~30%
 *   - Default stripping: ~15-25%
 *   - Empty array removal: ~5%
 */
import { normalizeTilemapData } from "./tilemap";

/**
 * Default transform values — if a transform field matches these, strip it.
 * The engine's migrateObjectIds + repairObjectTreeIds restore defaults.
 */
const DEFAULT_TRANSFORM = {
  x: 0,
  y: 0,
  sX: 1,
  sY: 1,
  rot: 0,
  opacity: 1,
  anchor: "free",
};

/**
 * Default game settings — if a field matches these, strip it.
 * normalizeGameSettings() restores them on import.
 */
const DEFAULT_GAME_SETTINGS = {
  appName: "My Game",
  packageName: "com.example.mygame",
  version: "1.0.0",
  orientation: "landscape",
  displayMode: "cover",
  themeColor: "#1e1e1e",
  author: "",
  description: "",
};

const REMOVED_SPRITE_FIELDS = new Set(["uvMode", "uvX", "uvY"]);

/**
 * Compress a project by stripping default values + empty arrays.
 *
 * Walks the entire project tree (scenes → objects → components → children)
 * and removes:
 *   - transform fields that match DEFAULT_TRANSFORM
 *   - empty `children` and `components` arrays
 *   - `visible: true` (default)
 *   - `allowAddComponent: false` (default)
 *   - game settings fields that match DEFAULT_GAME_SETTINGS
 *   - default clip values (clipShape: "rect", clipInset: 0, clipPoints: [])
 *   - legacy UV Pan fields (uvMode/uvX/uvY) on sprite components
 *
 * Returns a NEW object — does not mutate input.
 */
export function compressProject(project: any): any {
  if (!project || typeof project !== "object") return project;
  const out: any = { ...project };

  // Compress game settings — strip default values.
  if (out.gameSettings && typeof out.gameSettings === "object") {
    out.gameSettings = compressGameSettings(out.gameSettings);
  }

  // Compress scenes — walk objects + strip defaults.
  if (Array.isArray(out.scenes)) {
    out.scenes = out.scenes.map(compressScene);
  }

  // Compress assets — strip empty/null fields.
  if (Array.isArray(out.assets)) {
    out.assets = out.assets.map(compressAsset);
  }

  // Strip top-level defaults. Landscape is only implicit when the app-level
  // orientation would also resolve to landscape (or auto). If the app is
  // portrait-locked, keep an explicit logical landscape override so package
  // compression cannot silently turn the game canvas back into portrait.
  const orientationResolutionFallback = out.gameSettings?.orientation === "portrait"
    ? "portrait"
    : "landscape";
  if (out.resolutionMode === orientationResolutionFallback) delete out.resolutionMode;
  if (out.devicePreview === "native") delete out.devicePreview;
  if (out.displayMode === "cover") delete out.displayMode;
  if (out.editorGrid === false) delete out.editorGrid;
  if (out.gridSnap === false) delete out.gridSnap;
  if (out.graphicsQuality === "balance") delete out.graphicsQuality;

  return out;
}

function compressGameSettings(gs: any): any {
  const out: any = {};
  for (const key of Object.keys(gs)) {
    const val = gs[key];
    // Skip if value matches default.
    if (key in DEFAULT_GAME_SETTINGS && DEFAULT_GAME_SETTINGS[key as keyof typeof DEFAULT_GAME_SETTINGS] === val) {
      continue;
    }
    // Skip empty strings.
    if (val === "" || val == null) continue;
    // Skip undefined appIcon/splashScreen.
    if (val === undefined) continue;
    out[key] = val;
  }
  return out;
}

function compressScene(scene: any): any {
  const out: any = {};
  if (scene.id) out.id = scene.id;
  if (scene.name) out.name = scene.name;
  // Strip empty variables array.
  if (Array.isArray(scene.variables) && scene.variables.length > 0) {
    out.variables = scene.variables;
  }
  // Objects — always include (even if empty, scene needs objects array).
  out.objects = (scene.objects || []).map(compressObject);
  return out;
}

function compressObject(obj: any): any {
  const out: any = {};
  if (obj.id) out.id = obj.id;
  if (obj.name) out.name = obj.name;
  if (obj.type) out.type = obj.type;
  if (obj.color) out.color = obj.color;

  // Transform — strip default values.
  if (obj.transform) {
    const t = compressTransform(obj.transform);
    if (Object.keys(t).length > 0) out.transform = t;
  }

  // Components — strip empty.
  if (Array.isArray(obj.components) && obj.components.length > 0) {
    out.components = obj.components.map(compressComponent);
  }

  // Children — recurse + strip empty.
  if (Array.isArray(obj.children) && obj.children.length > 0) {
    out.children = obj.children.map(compressObject);
  }

  // Strip default flags.
  // NOTE: visible is now handled in compressTransform (transform.visible).
  // Legacy obj.visible is also preserved for backward compat.
  if (obj.visible === false) out.visible = false;
  if (obj.allowAddComponent === true) out.allowAddComponent = true;  // default false → strip
  if (obj.parentId) out.parentId = obj.parentId;

  // Clip-specific fields — strip defaults.
  if (obj.type === "clip" || obj.clipShape !== undefined) {
    if (obj.clipShape && obj.clipShape !== "rect") out.clipShape = obj.clipShape;
    if (obj.clipInset && obj.clipInset !== 0) out.clipInset = obj.clipInset;
    if (Array.isArray(obj.clipPoints) && obj.clipPoints.length > 0) out.clipPoints = obj.clipPoints;
  }

  // FIX (CRITICAL): Preserve parallax/scroll/grid configs.
  // Previously these were silently dropped by compressObject, meaning
  // parallax factorX/Y, scroll offsets, and grid layouts were LOST on export.
  // The runtime depends on these for correct rendering.
  // FIX: For type="parallax" objects, ALWAYS include the parallax config
  // (even if obj.parallax is missing — use defaults so decompress can restore).
  if (obj.type === "parallax") {
    out.parallax = compressParallax(obj.parallax || { factorX: 0.5, factorY: 0.5 });
  } else if (obj.parallax && typeof obj.parallax === "object") {
    out.parallax = compressParallax(obj.parallax);
  }
  if (obj.type === "scroll") {
    out.scroll = compressScroll(obj.scroll || { x: 0, y: 0, direction: "both", dragScroll: true });
  } else if (obj.scroll && typeof obj.scroll === "object") {
    out.scroll = compressScroll(obj.scroll);
  }
  if (obj.type === "grid") {
    out.grid = compressGrid(obj.grid || { columns: 3, cellW: 64, cellH: 64, gapX: 8, gapY: 8, align: "start" });
  } else if (obj.grid && typeof obj.grid === "object") {
    out.grid = compressGrid(obj.grid);
  }

  // TILEMAP (v1.6.0): data petak WAJIB ikut pakej — tanpanya peta kosong di
  // /play, web export dan APK (pepijat sama yang pernah menimpa parallax).
  if (obj.type === "tilemap" && obj.tilemap && typeof obj.tilemap === "object") {
    out.tilemap = obj.tilemap;
  }

  // Tags — strip empty.
  if (Array.isArray(obj.tags) && obj.tags.length > 0) out.tags = obj.tags;

  // Layer — strip default.
  if (obj.layer && obj.layer !== "default") out.layer = obj.layer;

  // Groups — keep if present.
  if (Array.isArray(obj.groups) && obj.groups.length > 0) out.groups = obj.groups;

  // Props — keep if present.
  if (obj.props && typeof obj.props === "object" && Object.keys(obj.props).length > 0) {
    out.props = obj.props;
  }

  // Scene instance config — live reference MUST survive the package round-trip,
  // otherwise embedded scenes come out empty in /play and standalone exports.
  if (obj.type === "scene" && obj.sceneInstance && typeof obj.sceneInstance === "object") {
    const inst: any = { sceneId: obj.sceneInstance.sceneId };
    if (obj.sceneInstance.visible === false) inst.visible = false;
    if (obj.sceneInstance.overrides && typeof obj.sceneInstance.overrides === "object"
        && Object.keys(obj.sceneInstance.overrides).length > 0) {
      inst.overrides = obj.sceneInstance.overrides;
    }
    out.sceneInstance = inst;
  }

  return out;
}

/**
 * Compress parallax config — strip defaults (factorX: 0.5, factorY: 0.5).
 * Default factors are the standard parallax behavior; runtime restores them.
 * FIX: Always return at least an empty object marker so the type="parallax"
 * object retains its parallax config through compress→decompress round-trip.
 */
function compressParallax(p: any): any {
  const out: any = {};
  if (typeof p.factorX === "number" && p.factorX !== 0.5) out.factorX = p.factorX;
  if (typeof p.factorY === "number" && p.factorY !== 0.5) out.factorY = p.factorY;
  return out;
}

/**
 * Compress scroll config — strip defaults.
 * Default scroll: x=0, y=0, direction="both", dragScroll=true.
 */
function compressScroll(s: any): any {
  const out: any = {};
  if (typeof s.x === "number" && s.x !== 0) out.x = s.x;
  if (typeof s.y === "number" && s.y !== 0) out.y = s.y;
  if (typeof s.contentW === "number" && s.contentW !== 0) out.contentW = s.contentW;
  if (typeof s.contentH === "number" && s.contentH !== 0) out.contentH = s.contentH;
  if (s.direction && s.direction !== "both") out.direction = s.direction;
  if (s.dragScroll === false) out.dragScroll = false; // default true → only keep if false
  if (s.scrollbar && typeof s.scrollbar === "object") {
    out.scrollbar = compressScrollbar(s.scrollbar);
  }
  return out;
}

/** Compress scrollbar config — strip defaults. */
function compressScrollbar(sb: any): any {
  const out: any = {};
  if (sb.show && sb.show !== "auto") out.show = sb.show;
  if (sb.trackImage) out.trackImage = sb.trackImage;
  if (sb.thumbImage) out.thumbImage = sb.thumbImage;
  if (typeof sb.thickness === "number" && sb.thickness !== 8) out.thickness = sb.thickness;
  if (typeof sb.thumbMin === "number" && sb.thumbMin !== 24) out.thumbMin = sb.thumbMin;
  if (sb.color && sb.color !== "#ffffff") out.color = sb.color;
  if (typeof sb.opacity === "number" && sb.opacity !== 0.6) out.opacity = sb.opacity;
  if (typeof sb.margin === "number" && sb.margin !== 2) out.margin = sb.margin;
  return out;
}

/**
 * Compress grid config — strip defaults (columns: 3, cellW: 64, cellH: 64, gapX: 8, gapY: 8).
 */
function compressGrid(g: any): any {
  const out: any = {};
  if (typeof g.columns === "number" && g.columns !== 3) out.columns = g.columns;
  if (typeof g.cellW === "number" && g.cellW !== 64) out.cellW = g.cellW;
  if (typeof g.cellH === "number" && g.cellH !== 64) out.cellH = g.cellH;
  if (typeof g.gapX === "number" && g.gapX !== 8) out.gapX = g.gapX;
  if (typeof g.gapY === "number" && g.gapY !== 8) out.gapY = g.gapY;
  if (g.align && g.align !== "start") out.align = g.align;
  return out;
}

function compressTransform(t: any): any {
  const out: any = {};
  for (const key of Object.keys(DEFAULT_TRANSFORM)) {
    const val = t[key];
    if (val === undefined) continue;
    // Skip if matches default.
    if (DEFAULT_TRANSFORM[key as keyof typeof DEFAULT_TRANSFORM] === val) continue;
    out[key] = val;
  }
  // Keep ui flag if true.
  if (t.ui === true) out.ui = true;
  // Keep z if non-zero.
  if (typeof t.z === "number" && t.z !== 0) out.z = t.z;
  // FIX: Keep visible if false (default = true/undefined = visible).
  // Previously this was only checked at the object level (obj.visible)
  // but the data model stores it on the transform.
  if (t.visible === false) out.visible = false;
  return out;
}

function compressComponent(comp: any): any {
  const out: any = {};
  if (comp.id) out.id = comp.id;
  if (comp.type) out.type = comp.type;
  // Copy all other fields, stripping undefined/null/empty. Old UV Pan fields
  // are dropped only on sprites; UV Repeat tile fields remain supported.
  for (const key of Object.keys(comp)) {
    if (key === "id" || key === "type") continue;
    if (key.startsWith("_tw")) continue; // runtime typewriter transient state
    if (comp.type === "sprite" && REMOVED_SPRITE_FIELDS.has(key)) continue;
    const val = comp[key];
    if (val === undefined || val === null) continue;
    if (typeof val === "string" && val === "") continue;
    out[key] = val;
  }
  return out;
}

function compressAsset(asset: any): any {
  const out: any = {};
  if (asset.id) out.id = asset.id;
  if (asset.name) out.name = asset.name;
  if (asset.url) out.url = asset.url;
  // Strip empty fields.
  for (const key of Object.keys(asset)) {
    if (key === "id" || key === "name" || key === "url") continue;
    const val = asset[key];
    if (val === undefined || val === null) continue;
    if (typeof val === "string" && val === "") continue;
    out[key] = val;
  }
  return out;
}

/**
 * Decompress is a no-op — the engine's existing normalize functions
 * (normalizeGameSettings, migrateProjectData, repairObjectTreeIds) restore
 * all defaults automatically. We just need to ensure the project structure
 * is valid (arrays exist, transform exists, etc.).
 *
 * This function does MINIMAL restoration — just ensures arrays/objects exist
 * so downstream code doesn't crash on `undefined.components` etc.
 */
export function decompressProject(compressed: any): any {
  if (!compressed || typeof compressed !== "object") return compressed;
  const out: any = { ...compressed };

  // FIX: Restore gameSettings defaults that compression may strip.
  // The runtime reads orientation, displayMode, themeColor, etc. from gameSettings.
  // If they were all defaults, compression would leave gameSettings as {}.
  if (out.gameSettings && typeof out.gameSettings === "object") {
    out.gameSettings = {
      appName: "My Game",
      packageName: "com.example.mygame",
      version: "1.0.0",
      orientation: "landscape",
      displayMode: "cover",
      themeColor: "#1e1e1e",
      author: "",
      description: "",
      ...out.gameSettings,
    };
  } else if (!out.gameSettings) {
    out.gameSettings = { ...DEFAULT_GAME_SETTINGS };
  }

  // Ensure scenes array exists.
  if (!Array.isArray(out.scenes)) out.scenes = [];

  // Walk objects + ensure transform/components/children exist.
  out.scenes = out.scenes.map((scene: any) => {
    const s = { ...scene };
    s.objects = (s.objects || []).map(decompressObject);
    if (!Array.isArray(s.variables)) s.variables = [];
    return s;
  });

  // Ensure assets array exists.
  if (!Array.isArray(out.assets)) out.assets = [];

  // Restore the logical canvas mode. Older packages may not have a top-level
  // resolutionMode; use a fixed app orientation as a migration hint, while
  // `auto` (and missing orientation) keeps the historical landscape default.
  if (!out.resolutionMode) {
    out.resolutionMode = out.gameSettings?.orientation === "portrait" ? "portrait" : "landscape";
  }
  if (!out.devicePreview) out.devicePreview = "native";

  return out;
}

function decompressObject(obj: any): any {
  const out: any = { ...obj };
  // Ensure transform exists with defaults.
  out.transform = {
    x: 0, y: 0, sX: 1, sY: 1, rot: 0, opacity: 1, anchor: "free",
    ...obj.transform,
  };
  // Ensure arrays exist.
  if (!Array.isArray(out.components)) out.components = [];
  if (!Array.isArray(out.children)) out.children = [];
  // Recurse into children.
  if (out.children.length > 0) {
    out.children = out.children.map(decompressObject);
  }
  // Mirror transform visibility when restoring the legacy root-level field.
  // Otherwise transform.visible=false is overwritten by visible=true before
  // runtimes that prefer the legacy field can inherit/hide descendants.
  if (out.visible === undefined) out.visible = out.transform.visible === false ? false : true;
  // FIX: Restore parallax/scroll/grid defaults that compression may strip.
  if (obj.type === "parallax") {
    out.parallax = { factorX: 0.5, factorY: 0.5, ...obj.parallax };
  }
  if (obj.type === "scroll") {
    out.scroll = { x: 0, y: 0, direction: "both", dragScroll: true, ...obj.scroll };
  }
  if (obj.type === "grid") {
    out.grid = { columns: 3, cellW: 64, cellH: 64, gapX: 8, gapY: 8, align: "start", ...obj.grid };
  }
  if (obj.type === "tilemap") {
    out.tilemap = normalizeTilemapData(obj.tilemap);
  }
  return out;
}
