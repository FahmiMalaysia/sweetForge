import { migrateProjectData, PROJECT_SCHEMA_VERSION } from "./projectSchema";
import { migrateNodesToCode } from "./scriptEngine";
import { collectAssetUsage } from "./assetUsage";
import { compressProject, decompressProject } from "./gamePackageCompress";

export const GAME_PACKAGE_FORMAT = "applet-engine-game-package";
export const GAME_PACKAGE_VERSION = 1;

export interface GamePackageIssue {
  severity: "error" | "warning";
  code: string;
  message: string;
  path?: string;
}

export interface AssetManifestEntry {
  id: string;
  name: string;
  mime: string;
  bytes: number;
  hash: string;
  embedded: boolean;
  used: boolean;
}

export interface GamePackage {
  format: typeof GAME_PACKAGE_FORMAT;
  version: typeof GAME_PACKAGE_VERSION;
  engineSchemaVersion: number;
  exportedAt: string;
  assetManifest: AssetManifestEntry[];
  project: any;
  /**
   * Compression marker. If `_c: 1`, the project has been compressed (default
   * values stripped) and should be decompressed on import. Old packages
   * without this field are parsed as-is (backward compatible).
   */
  _c?: 1;
}

export interface GamePackageBuildResult {
  package: GamePackage;
  issues: GamePackageIssue[];
  ready: boolean;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

/** Lightweight deterministic content hash for portable manifest comparison. */
function hashText(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function dataUrlInfo(url: string) {
  const match = /^data:([^;,]+)?(?:;base64)?,/i.exec(url);
  const mime = match?.[1] || "application/octet-stream";
  const payload = url.slice(url.indexOf(",") + 1);
  const base64 = /;base64,/i.test(url);
  let bytes = 0;
  try {
    bytes = base64 ? Math.floor((payload.length * 3) / 4) : new TextEncoder().encode(decodeURIComponent(payload)).length;
  } catch {
    bytes = payload.length;
  }
  return { mime, bytes };
}

export function buildAssetManifest(assets: any[], usage?: ReturnType<typeof collectAssetUsage>): AssetManifestEntry[] {
  return (assets || []).map((asset) => { 
    const url = String(asset?.url || "");
    const embedded = url.startsWith("data:");
    const info = embedded ? dataUrlInfo(url) : { mime: "external/url", bytes: 0 };
    return {
      id: String(asset?.id || ""),
      name: String(asset?.name || asset?.id || "asset"),
      mime: info.mime,
      bytes: info.bytes,
      hash: hashText(url),
      embedded,
      used: usage ? !usage.unusedAssetIds.includes(String(asset?.id || "")) : true,
    };
  });
}

function walkObjects(objects: any[], callback: (object: any, path: string) => void, path = "objects") {
  (objects || []).forEach((object, index) => {
    const currentPath = `${path}[${index}]`;
    callback(object, currentPath);
    walkObjects(object.children || [], callback, `${currentPath}.children`);
  });
}

/**
 * Preflight validation shared by future web/APK exporters. It intentionally
 * does not mutate user state; migration happens on a cloned package source.
 */
export function validateGamePackageProject(project: any): GamePackageIssue[] {
  const issues: GamePackageIssue[] = [];
  const scenes = project?.scenes || [];
  if (!Array.isArray(scenes) || scenes.length === 0) {
    issues.push({ severity: "error", code: "NO_SCENES", message: "Project has no scenes." });
    return issues;
  }

  const sceneNames = new Set<string>();
  for (const scene of scenes) {
    const normalizedName = String(scene.name || "").trim().toLowerCase();
    if (!normalizedName) {
      issues.push({ severity: "error", code: "SCENE_NAME_EMPTY", message: `Scene ${scene.id} has no name.` });
    } else if (sceneNames.has(normalizedName)) {
      issues.push({ severity: "error", code: "SCENE_NAME_DUPLICATE", message: `Duplicate scene name: ${scene.name}. Use unique names for script references.` });
    } else {
      sceneNames.add(normalizedName);
    }

    const objectIds = new Set<string>();
    walkObjects(scene.objects || [], (object, path) => {
      if (!object?.id) {
        issues.push({ severity: "error", code: "OBJECT_ID_EMPTY", message: `Object at ${path} has no ID.`, path });
      } else if (objectIds.has(object.id)) {
        issues.push({ severity: "error", code: "OBJECT_ID_DUPLICATE", message: `Duplicate object ID ${object.id} in scene ${scene.name}.`, path });
      } else {
        objectIds.add(object.id);
      }
      for (const component of object?.components || []) {
        if (!component?.id) {
          issues.push({ severity: "error", code: "COMPONENT_ID_EMPTY", message: `A component on ${object.name || object.id} has no ID.`, path });
        }
      }
    });
  }

  const assetIds = new Set<string>();
  for (const asset of project?.assets || []) {
    const id = String(asset?.id || "").trim();
    if (!id) {
      issues.push({ severity: "error", code: "ASSET_ID_EMPTY", message: "An asset has no ID." });
    } else if (assetIds.has(id)) {
      issues.push({ severity: "error", code: "ASSET_ID_DUPLICATE", message: `Duplicate asset ID: ${id}.` });
    } else {
      assetIds.add(id);
    }
    const url = String(asset?.url || "");
    if (!url) issues.push({ severity: "error", code: "ASSET_URL_EMPTY", message: `Asset ${asset?.name || id || "unknown"} has no URL.` });
    else if (!url.startsWith("data:")) issues.push({ severity: "warning", code: "ASSET_EXTERNAL_URL", message: `Asset ${asset?.name || id} uses an external URL and may not work offline.` });
  }

  const settings = project?.gameSettings;
  if (!settings?.appName?.trim()) {
    issues.push({ severity: "warning", code: "APP_NAME_EMPTY", message: "Game Settings does not contain an app name." });
  }
  if (!settings?.packageName?.trim()) {
    issues.push({ severity: "warning", code: "PACKAGE_NAME_EMPTY", message: "Game Settings does not contain a package name." });
  }
  if (settings?.startupSceneId && !scenes.some((scene: any) => scene.id === settings.startupSceneId)) {
    issues.push({ severity: "error", code: "STARTUP_SCENE_MISSING", message: "Configured startup scene no longer exists." });
  }

  const localization = settings?.localization;
  if (localization?.languages?.length) {
    const locales = new Set(localization.languages.map((language: any) => language.locale));
    if (!locales.has(localization.defaultLocale)) {
      issues.push({ severity: "error", code: "DEFAULT_LOCALE_MISSING", message: "Default localization locale has no language pack." });
    }
    if (!locales.has(localization.fallbackLocale)) {
      issues.push({ severity: "error", code: "FALLBACK_LOCALE_MISSING", message: "Fallback localization locale has no language pack." });
    }
  }

  return issues;
}

/**
 * Legacy visual scripts are converted once into the portable code format. The
 * editor keeps its original node graph; only the exported package is changed.
 */
function migrateVisualScriptsForExport(project: any, issues: GamePackageIssue[]) {
  for (const scene of project.scenes || []) {
    walkObjects(scene.objects || [], (object, path) => {
      for (const component of object.components || []) {
        if (component.type !== "script") continue;
        if (component.useCode !== false && String(component.code || "").trim()) continue;
        component.code = migrateNodesToCode(component.nodes || [], component.wires || [], component.localVars || []);
        component.useCode = true;
        issues.push({
          severity: "warning",
          code: "VISUAL_SCRIPT_MIGRATED",
          message: `Converted visual script on ${object.name || object.id} to portable code for export.`,
          path,
        });
      }
    });
  }
}

/** Build a portable, editor-independent project package. */
export function buildGamePackage(project: any, now = new Date()): GamePackageBuildResult {
  const migration = migrateProjectData(project || {});
  const normalizedProject = clone(migration.project);
  const issues: GamePackageIssue[] = [
    ...migration.notes.map((message) => ({ severity: "warning" as const, code: "MIGRATED", message })),
  ];
  migrateVisualScriptsForExport(normalizedProject, issues);
  issues.push(...validateGamePackageProject(normalizedProject));
  const usage = collectAssetUsage(normalizedProject);
  for (const assetId of usage.unusedAssetIds) {
    const asset = (normalizedProject.assets || []).find((entry: any) => String(entry.id) === assetId);
    issues.push({
      severity: "warning",
      code: "ASSET_UNUSED",
      message: `Asset ${asset?.name || assetId} is not referenced by any scene or animation and can be removed.`,
    });
  }

  return {
    package: {
      format: GAME_PACKAGE_FORMAT,
      version: GAME_PACKAGE_VERSION,
      engineSchemaVersion: PROJECT_SCHEMA_VERSION,
      exportedAt: now.toISOString(),
      assetManifest: buildAssetManifest(normalizedProject.assets || [], usage),
      // FIX (COMPRESS): Compress project before export — strips default values
      // + empty arrays. Engine's normalize functions restore them on import.
      // Typical size reduction: 40-60%.
      project: compressProject(normalizedProject),
      _c: 1,  // compression marker — tells parser to decompress on import
    },
    issues,
    ready: !issues.some((issue) => issue.severity === "error"),
  };
}

/**
 * Stringify a game package as COMPACT JSON (no indent).
 *
 * FIX (COMPRESS): Previously used JSON.stringify(pkg, null, 2) which wasted
 * ~30% of size on whitespace. Now uses no-indent JSON. The .json file is
 * still valid JSON — just denser. Any JSON parser can read it.
 */
export function stringifyGamePackage(pkg: GamePackage): string {
  return JSON.stringify(pkg);
}

export function parseGamePackage(input: string | unknown): { ok: true; package: GamePackage } | { ok: false; error: string } {
  let value: unknown = input;
  if (typeof input === "string") {
    try {
      value = JSON.parse(input);
    } catch {
      return { ok: false, error: "Game package JSON is invalid." };
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "Game package must be a JSON object." };
  }
  const raw = value as Partial<GamePackage> & { _c?: number };
  if (raw.format !== GAME_PACKAGE_FORMAT) {
    return { ok: false, error: `Unsupported package format: ${String(raw.format || "unknown")}.` };
  }
  if (raw.version !== GAME_PACKAGE_VERSION) {
    return { ok: false, error: `Unsupported game package version: ${String(raw.version)}.` };
  }
  if (!raw.project || typeof raw.project !== "object") {
    return { ok: false, error: "Game package has no project payload." };
  }
  // FIX (COMPRESS): If compression marker is present, decompress the project.
  // Old packages without the marker are parsed as-is (backward compatible).
  // Either way, decompressProject is safe — it only ensures arrays/objects
  // exist, doesn't break uncompressed data.
  const project = raw._c === 1 ? decompressProject(raw.project) : raw.project;
  return {
    ok: true,
    package: {
      format: GAME_PACKAGE_FORMAT,
      version: GAME_PACKAGE_VERSION,
      engineSchemaVersion: Number(raw.engineSchemaVersion) || PROJECT_SCHEMA_VERSION,
      exportedAt: typeof raw.exportedAt === "string" ? raw.exportedAt : new Date(0).toISOString(),
      assetManifest: Array.isArray(raw.assetManifest) ? clone(raw.assetManifest) : buildAssetManifest(project.assets || []),
      project: clone(project),
    },
  };
}
