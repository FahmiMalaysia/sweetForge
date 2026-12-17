/**
 * project-sync.ts — delta-aware project sync over Yjs (v2: GRANULAR).
 *
 * HISTORY:
 *   v0 — the ENTIRE project was ONE JSON string (`project.projectData`);
 *        every tiny edit re-serialized everything (including multi-MB
 *        base64 assets) and re-broadcast it. Root cause of "high ping".
 *   v1 — per-top-level-SECTION entries (scenes, assets, ...). Only changed
 *        sections were rewritten — but moving ONE object inside a scene
 *        still re-sent the WHOLE `scenes` section, and adding ONE image
 *        re-sent the WHOLE `assets` section (every base64 blob).
 *   v2 (this version) — GRANULAR per-item keys, so "only what changed
 *        goes over the wire":
 *
 *        s:<sceneId>          → scene meta (name, variables, ...) +
 *                               objectIds order (NO objects)
 *        s:<sceneId>:o:<oid>  → ONE full render object
 *        a:<assetId>          → ONE asset (base64 payload)
 *        f:<fontId>           → ONE font
 *        d:<drawAssetId>      → ONE drawing
 *        c:<clipId>           → ONE animation clip
 *        gameSettings, joysticks, resolutionMode, devicePreview,
 *        displayMode, activeSceneId → tiny section-level entries
 *
 *   Every entry is a JSON string tagged with the writing peer's clientID +
 *   timestamp (TaggedSection). `publishProjectDelta()` fingerprints each
 *   key (cheap, cached for blobs) and only rewrites keys whose content
 *   changed; deleted items delete their key. Moving one object in a
 *   100-object project therefore broadcasts ~1-2 KB instead of hundreds.
 *
 * The receiver (`readRemoteProject`) reassembles the granular keys back
 * into the SAME partial-snapshot shape the apply path in GameEngineApp
 * already handles (`if (Array.isArray(s.assets))` per section), so no UI
 * rewrite is needed. Legacy v1 section keys (`scenes`, `assets`, ...) are
 * still readable for old rooms and deleted on the next publish.
 *
 * This module is pure logic — no transport, no React — so it is unit
 * testable in isolation.
 */

import * as Y from "yjs";

/** Top-level project sections synced independently. */
export const PROJECT_KEYS = [
  "scenes",
  "assets",
  "fonts",
  "drawAssets",
  "animationClips",
  "gameSettings",
  "joysticks",
  "resolutionMode",
  "devicePreview",
  "displayMode",
  "activeSceneId",
] as const;

export type ProjectKey = (typeof PROJECT_KEYS)[number];

/** Envelope stored per section: who wrote it and when. */
export interface TaggedSection {
  peerId: number;
  ts: number;
  /** The section value (arbitrary JSON). */
  value: unknown;
}

/**
 * Sections that may contain large binary payloads (usually base64 data URLs).
 * Their signatures hash the payload instead of JSON-stringifying the full
 * section on every edit. A length-only signature is not sufficient: replacing
 * an image with different bytes of the same length must still sync.
 */
const BLOB_SECTION_KEYS = new Set(["assets", "fonts", "drawAssets"]);
const blobItemFingerprintCache = new WeakMap<object, {
  id: string;
  payload: string;
  metadata: string;
  signature: string;
}>();

/** Two small non-cryptographic hashes used only for change detection. */
function fingerprintString(value: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193);
    h2 = Math.imul(h2 ^ code, 0x5bd1e995);
  }
  return `${value.length}:${(h1 >>> 0).toString(16)}:${(h2 >>> 0).toString(16)}`;
}

function stableJson(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function blobItemFingerprint(item: unknown): string {
  if (!item || typeof item !== "object") {
    return fingerprintString(stableJson(item));
  }

  const x = item as Record<string, unknown>;
  const id = String(x.id ?? x.name ?? x.family ?? "");
  const payloadKey = typeof x.url === "string"
    ? "url"
    : typeof x.data === "string"
      ? "data"
      : typeof x.dataUrl === "string"
        ? "dataUrl"
        : typeof x.base64 === "string"
          ? "base64"
          : null;
  const payload = payloadKey ? String(x[payloadKey]) : "";
  const metadata: Record<string, unknown> = { ...x };
  delete metadata.url;
  delete metadata.data;
  delete metadata.dataUrl;
  delete metadata.base64;
  const metadataJson = stableJson(metadata);

  const cached = blobItemFingerprintCache.get(item);
  if (cached && cached.id === id && cached.payload === payload && cached.metadata === metadataJson) {
    return cached.signature;
  }

  const signature = `${id}:${payloadKey ?? ""}:${fingerprintString(payload)}:${fingerprintString(metadataJson)}`;
  blobItemFingerprintCache.set(item, { id, payload, metadata: metadataJson, signature });
  return signature;
}

/** Fingerprint arrays containing large data without retaining serialized blobs. */
export function cheapArrayFingerprint(value: unknown): string {
  if (!Array.isArray(value)) return fingerprintString(stableJson(value));
  return `${value.length}|${value.map(blobItemFingerprint).join(",")}`;
}

/* ------------------------------------------------------------------ *
 * Granular key scheme (v2).
 *
 * Prefixes are single letters + ":" so they can never collide with the
 * legacy top-level section names ("scenes" starts with "s" but not "s:").
 * Scene/object ids produced by this engine never contain ":".
 * ------------------------------------------------------------------ */

const sceneMetaKey = (sceneId: string): string => `s:${sceneId}`;
const sceneObjectKey = (sceneId: string, objectId: string): string => `s:${sceneId}:o:${objectId}`;
const ITEM_PREFIXES = {
  assets: "a:",
  fonts: "f:",
  drawAssets: "d:",
  animationClips: "c:",
} as const;

/** Small scalar/config sections stay section-level (they are tiny). */
const SMALL_SECTION_KEYS = [
  "gameSettings",
  "joysticks",
  "resolutionMode",
  "devicePreview",
  "displayMode",
  "activeSceneId",
] as const;

/** Legacy v1 section keys — readable, and deleted on the next publish. */
const LEGACY_SECTION_KEYS = ["scenes", "assets", "fonts", "drawAssets", "animationClips"] as const;

function isGranularKey(key: string): boolean {
  return (
    key.startsWith("s:") ||
    key.startsWith(ITEM_PREFIXES.assets) ||
    key.startsWith(ITEM_PREFIXES.fonts) ||
    key.startsWith(ITEM_PREFIXES.drawAssets) ||
    key.startsWith(ITEM_PREFIXES.animationClips)
  );
}

/** Stable id used for granular item keys (falls back to a content hash). */
function itemKey(id: unknown, item: unknown): string {
  const idStr = String(id ?? "");
  if (idStr) return idStr;
  return `anon:${fingerprintString(stableJson(item))}`;
}

function serializeSection(peerId: number, value: unknown): string {
  return JSON.stringify({ peerId, ts: Date.now(), value } satisfies TaggedSection);
}

function parseSection(raw: unknown): TaggedSection | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.peerId === "number" &&
      typeof parsed.ts === "number" &&
      "value" in parsed
    ) {
      return parsed as TaggedSection;
    }
  } catch {
    /* malformed */
  }
  return null;
}

/**
 * Publish only the granular keys that changed since the last publish.
 *
 * The scenes array is exploded into per-scene meta + per-object keys, and
 * asset/font/draw/clip arrays into per-item keys, so a single moved object
 * or a single added image writes exactly ONE small Y.Map entry. Deleted
 * items delete their keys. Small config sections stay section-level.
 *
 * A partial snapshot (a section missing/undefined) NEVER deletes that
 * section's keys — deletion only happens for sections we can see as arrays.
 *
 * @param project the shared Y.Map (doc.getMap("project"))
 * @param peerId  the local Yjs clientID (tagged on every write)
 * @param snapshot the full local project snapshot (same shape the app builds)
 * @param lastPublished a per-instance Map<key, signature> tracking what we last sent
 * @returns the keys that changed (written or deleted) + total KB written
 */
export function publishProjectDelta(
  project: Y.Map<unknown>,
  peerId: number,
  snapshot: Record<string, unknown>,
  lastPublished: Map<string, string>,
): { changed: string[]; sizeKB: number } {
  const changed: string[] = [];
  let sizeKB = 0;

  const writeKey = (key: string, value: unknown, sig: string): void => {
    if (lastPublished.get(key) === sig) return; // unchanged — skip
    const serialized = serializeSection(peerId, value);
    project.set(key, serialized);
    lastPublished.set(key, sig);
    changed.push(key);
    sizeKB += Math.round(serialized.length / 1024);
  };
  const deleteKey = (key: string): void => {
    lastPublished.delete(key);
    if (!project.has(key)) return;
    project.delete(key);
    changed.push(key);
  };

  project.doc?.transact(() => {
    /* ---------- scenes → s:<id> (meta) + s:<id>:o:<oid> (objects) ---------- */
    if (Array.isArray(snapshot.scenes)) {
      const liveSceneKeys = new Set<string>();
      for (const rawScene of snapshot.scenes as any[]) {
        const sceneId = String(rawScene?.id ?? "");
        if (!sceneId) continue;
        const objects: any[] = Array.isArray(rawScene.objects) ? rawScene.objects : [];
        const objectIds = objects.map((o) => String(o?.id ?? ""));
        // Scene meta WITHOUT the (potentially huge) objects array, plus the
        // object id order so receivers can rebuild the exact z-order.
        const meta: Record<string, unknown> = { ...rawScene, objects: undefined, objectIds };
        delete meta.objects;
        const metaKey = sceneMetaKey(sceneId);
        writeKey(metaKey, meta, fingerprintString(stableJson(meta)));
        liveSceneKeys.add(metaKey);

        const liveObjectKeys = new Set<string>();
        for (let i = 0; i < objects.length; i++) {
          const obj = objects[i];
          const objId = objectIds[i];
          if (!objId) continue;
          const oKey = sceneObjectKey(sceneId, objId);
          writeKey(oKey, obj, fingerprintString(stableJson(obj)));
          liveObjectKeys.add(oKey);
        }
        // Objects removed from this scene → delete their keys.
        for (const key of Array.from(lastPublished.keys())) {
          if (
            key.startsWith(`s:${sceneId}:o:`) &&
            !liveObjectKeys.has(key)
          ) {
            deleteKey(key);
          }
        }
      }
      // Scenes removed entirely → delete meta + all their object keys.
      for (const key of Array.from(lastPublished.keys())) {
        if (!key.startsWith("s:")) continue;
        const base = key.includes(":o:") ? key.slice(0, key.indexOf(":o:")) : key;
        if (!liveSceneKeys.has(base)) deleteKey(key);
      }
    }

    /* ---------- asset-like arrays → one key per item ---------- */
    for (const [snapshotKey, prefix] of Object.entries(ITEM_PREFIXES)) {
      const arr = snapshot[snapshotKey];
      if (!Array.isArray(arr)) continue;
      const fpFn = snapshotKey === "animationClips"
        ? (item: unknown) => fingerprintString(stableJson(item))
        : blobItemFingerprint;
      const liveKeys = new Set<string>();
      for (const item of arr as any[]) {
        const key = `${prefix}${itemKey(item?.id ?? item?.family, item)}`;
        writeKey(key, item, fpFn(item));
        liveKeys.add(key);
      }
      // Items removed from the array → delete their keys.
      for (const key of Array.from(lastPublished.keys())) {
        if (key.startsWith(prefix) && !liveKeys.has(key)) deleteKey(key);
      }
    }

    /* ---------- small sections: unchanged v1 behaviour ---------- */
    for (const key of SMALL_SECTION_KEYS) {
      const value = (snapshot as Record<string, unknown>)[key];
      if (value === undefined || value === null) {
        if (lastPublished.has(key)) deleteKey(key);
        continue;
      }
      writeKey(key, value, stableJson(value));
    }

    /* ---------- legacy v1 section keys → migrate (delete) ---------- */
    for (const key of LEGACY_SECTION_KEYS) {
      if (project.has(key)) {
        project.delete(key);
        lastPublished.delete(key);
        changed.push(key);
      }
    }
  });

  return { changed, sizeKB };
}

export interface RemoteProjectResult {
  /** Cheap fingerprint of the remote state — changes only when remote data changes. */
  fingerprint: string;
  /**
   * Merged partial snapshot containing ONLY sections written by remote peers.
   * Null when there is no remote data at all (so the UI skips applying).
   */
  snapshot: Record<string, unknown> | null;
}

/**
 * Read the remote view of the project: reassemble granular keys written by
 * peers OTHER than `localClientId` into one partial snapshot (the same
 * shape the apply path expects). Echoes of our own writes are excluded —
 * a scene/item with NO remote-written keys is skipped entirely.
 *
 * Scenes are rebuilt from ALL keys (ours + remote) so structural fields
 * stay complete; only the fingerprint is computed from remote-written
 * keys. Legacy v1 section entries (`scenes`, `assets`, ...) are still
 * accepted when no granular keys exist (old room / old peer).
 */
export function readRemoteProject(
  project: Y.Map<unknown>,
  localClientId: number,
): RemoteProjectResult {
  const snapshot: Record<string, unknown> = {};
  const parts: string[] = [];
  let hasRemote = false;

  interface Entry {
    peerId: number;
    ts: number;
    value: unknown;
    fp: string;
  }

  // Single pass over the map: classify every key once.
  const sections = new Map<string, Entry>();
  const sceneMetas = new Map<string, Entry>();
  const sceneObjects = new Map<string, Map<string, Entry>>();
  const items = new Map<string, Map<string, Entry>>();
  for (const [key, raw] of project.entries()) {
    if (typeof raw !== "string") continue;
    const section = parseSection(raw);
    if (!section) continue;
    // Timestamp resolution is only milliseconds; include a content signature
    // so a second same-peer write in the same millisecond still invalidates
    // useRemoteProjectSnapshot's cache.
    const entry: Entry = {
      peerId: section.peerId,
      ts: section.ts,
      value: section.value,
      fp: fingerprintString(raw),
    };
    if (isGranularKey(key)) {
      if (key.startsWith("s:")) {
        const rest = key.slice(2);
        const oi = rest.indexOf(":o:");
        if (oi === -1) {
          sceneMetas.set(rest, entry);
        } else {
          const sceneId = rest.slice(0, oi);
          const objId = rest.slice(oi + 3);
          let m = sceneObjects.get(sceneId);
          if (!m) {
            m = new Map();
            sceneObjects.set(sceneId, m);
          }
          m.set(objId, entry);
        }
      } else {
        const prefix = key.slice(0, 2);
        let m = items.get(prefix);
        if (!m) {
          m = new Map();
          items.set(prefix, m);
        }
        m.set(key.slice(2), entry);
      }
    } else {
      sections.set(key, entry);
    }
  }

  const markRemote = (label: string, e: Entry): void => {
    parts.push(`${label}:${e.peerId}:${e.ts}:${e.fp}`);
    hasRemote = true;
  };

  /* ---------- small sections ---------- */
  for (const key of SMALL_SECTION_KEYS) {
    const e = sections.get(key);
    if (!e || e.peerId === localClientId) continue;
    snapshot[key] = e.value;
    markRemote(key, e);
  }

  /* ---------- asset-like item arrays (legacy fallback kept) ---------- */
  for (const [snapshotKey, prefix] of Object.entries(ITEM_PREFIXES)) {
    const m = items.get(prefix);
    const remoteEntries: Entry[] = [];
    if (m) {
      for (const [id, e] of m.entries()) {
        if (e.peerId !== localClientId) {
          remoteEntries.push(e);
          void id;
        }
      }
    }
    if (remoteEntries.length > 0) {
      const idOf = (e: Entry): string => {
        const v = e.value as any;
        return String((v && v.id) ?? "");
      };
      remoteEntries.sort((a, b) => idOf(a).localeCompare(idOf(b)));
      snapshot[snapshotKey] = remoteEntries.map((e) => e.value);
      for (const e of remoteEntries) markRemote(snapshotKey, e);
    } else {
      const legacy = sections.get(snapshotKey);
      if (legacy && legacy.peerId !== localClientId) {
        snapshot[snapshotKey] = legacy.value;
        markRemote(snapshotKey, legacy);
      }
    }
  }

  /* ---------- scenes ---------- */
  const hasGranularScenes = sceneMetas.size > 0 || sceneObjects.size > 0;
  if (!hasGranularScenes) {
    const legacy = sections.get("scenes");
    if (legacy && legacy.peerId !== localClientId) {
      snapshot.scenes = legacy.value;
      markRemote("scenes", legacy);
    }
  } else {
    const sceneIds = new Set<string>([...sceneMetas.keys(), ...sceneObjects.keys()]);
    const built: any[] = [];
    for (const sceneId of sceneIds) {
      const meta = sceneMetas.get(sceneId);
      const objs = sceneObjects.get(sceneId);
      const remoteKeys: Entry[] = [];
      if (meta && meta.peerId !== localClientId) remoteKeys.push(meta);
      if (objs) for (const e of objs.values()) if (e.peerId !== localClientId) remoteKeys.push(e);
      if (remoteKeys.length === 0) continue; // fully ours — echo, skip

      let scene: any;
      if (meta) {
        const metaValue = (meta.value ?? {}) as Record<string, unknown>;
        const order = Array.isArray(metaValue.objectIds)
          ? (metaValue.objectIds as string[])
          : [];
        scene = { ...metaValue };
        delete scene.objectIds;
        const objMap = objs ?? new Map<string, Entry>();
        const objects: unknown[] = [];
        const seen = new Set<string>();
        for (const oid of order) {
          const oe = objMap.get(oid);
          if (oe) {
            objects.push(oe.value);
            seen.add(oid);
          }
        }
        // Objects present but missing from the (possibly stale) order —
        // append so they can never be silently dropped.
        for (const [oid, oe] of objMap.entries()) {
          if (!seen.has(oid)) objects.push(oe.value);
        }
        scene.objects = objects;
      } else if (objs) {
        scene = { id: sceneId, objects: Array.from(objs.values()).map((e) => e.value) };
      } else {
        continue;
      }
      built.push(scene);
      for (const e of remoteKeys) markRemote(`s:${sceneId}`, e);
    }
    if (built.length > 0) snapshot.scenes = built;
  }

  if (!hasRemote) {
    return { fingerprint: "", snapshot: null };
  }

  // Sort so the fingerprint is independent of Yjs key iteration order.
  parts.sort();
  return {
    fingerprint: parts.join("|"),
    snapshot,
  };
}

/**
 * Clear every project entry (sections + all granular keys). Used when the
 * host wants to reset the room's shared state (e.g. "start a new project"
 * while collaborating).
 */
export function clearProject(project: Y.Map<unknown>): void {
  project.doc?.transact(() => {
    for (const key of Array.from(project.keys())) {
      if (PROJECT_KEYS.includes(key as ProjectKey) || isGranularKey(key)) {
        project.delete(key);
      }
    }
  });
}

/**
 * Cheap fingerprint for a WHOLE scenes array — used by the editor's publish
 * guard (collabContentKey) so it never JSON-stringifies the full project on
 * the hot path. Per-object signatures are still exact JSON hashes (objects
 * are small); the win vs the old `JSON.stringify(s.scenes)` is that a large
 * project hashes scene-by-scene into one short string instead of one huge
 * intermediate string.
 */
export function cheapScenesFingerprint(scenes: unknown): string {
  if (!Array.isArray(scenes)) return fingerprintString(stableJson(scenes));
  return `${scenes.length}|${scenes
    .map((sc: any) => {
      const objects: any[] = Array.isArray(sc?.objects) ? sc.objects : [];
      const meta: Record<string, unknown> = { ...sc, objects: undefined };
      delete meta.objects;
      return `${String(sc?.id ?? "")}:${objects.length}:${fingerprintString(stableJson(meta))}:${objects
        .map((o) => fingerprintString(stableJson(o)))
        .join(",")}`;
    })
    .join("|")}`;
}

/* ------------------------------------------------------------------ *
 * Field patches — "command"-based sync (the real fix for edit lag).
 *
 * Instead of re-sending a whole object (or worse, a whole scene) when the
 * user moves a gizmo, edits a property or types code, the editor diffs the
 * object against its last-published version and broadcasts ONLY the changed
 * fields as tiny commands, e.g.:
 *
 *     [collab] cmd: scene_1.A.name = "batu A"
 *     [collab] cmd: scene_1.A.transform.x = 42
 *     [collab] cmd: scene_1.A.components.0.code = text op @120 (+14 chars)
 *
 * Large strings (script code, 1k lines) are diffed with a prefix/suffix trim
 * and sent as an insert/delete OP — typing 5 chars sends 5 chars, not the
 * whole file. The debounced full-scenes publish remains the source of truth
 * (reconciliation), so a dropped patch can never corrupt state.
 * ------------------------------------------------------------------ */

const FIELD_PATCHES_KEY = "fieldPatches";

/** One string edit operation (insert/delete at an offset). */
export interface StringOp {
  /** Offset in the CURRENT string. */
  start: number;
  /** Characters to remove starting at `start`. */
  deleteCount: number;
  /** Characters to insert at `start`. */
  insert: string;
  /** Length of the string the sender had BEFORE editing (sanity check). */
  baseLen: number;
}

/** A single field-level change (a "command"). */
export interface FieldPatch {
  sceneId: string;
  objectId: string;
  /** Dotted path with numeric array indices, e.g. "name", "transform.x", "components.0.code". */
  path: string;
  /** New value for the field (primitives + small strings). */
  value?: unknown;
  /** For large strings: a minimal edit op instead of the full value. */
  op?: StringOp;
  /** True when the field was REMOVED (delete the key). */
  remove?: boolean;
  peerId: number;
  ts: number;
}

/** Strings longer than this are synced as edit ops, not full values. */
const STRING_OP_MIN_LEN = 200;

function fieldPatchesMap(doc: Y.Doc): Y.Map<string> {
  return doc.getMap(FIELD_PATCHES_KEY);
}

/**
 * Diff two versions of an object and return field-level patches for only the
 * changed leaves. `prev` is the object as of the last publish; `next` is the
 * current object. Returns [] when nothing changed.
 */
export function diffObjectFields(
  prev: unknown,
  next: unknown,
  sceneId: string,
  objectId: string,
  path = "",
): Omit<FieldPatch, "peerId" | "ts">[] {
  if (prev === next) return [];
  const out: Omit<FieldPatch, "peerId" | "ts">[] = [];

  // Large strings → minimal insert/delete op (the "1k-line code" fix).
  if (
    typeof prev === "string" &&
    typeof next === "string" &&
    next.length >= STRING_OP_MIN_LEN
  ) {
    out.push({ sceneId, objectId, path, op: stringTrimOp(prev, next) });
    return out;
  }

  const isPlain = (v: unknown): v is Record<string, unknown> =>
    !!v && typeof v === "object" && !Array.isArray(v);

  if (isPlain(prev) && isPlain(next)) {
    const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
    for (const k of keys) {
      const childPath = path ? `${path}.${k}` : k;
      if (!(k in next)) {
        // Key removed.
        out.push({ sceneId, objectId, path: childPath, remove: true });
        continue;
      }
      const pv = prev[k];
      const nv = next[k];
      if (pv === nv) continue;
      out.push(...diffObjectFields(pv, nv, sceneId, objectId, childPath));
    }
    return out;
  }

  if (Array.isArray(prev) && Array.isArray(next)) {
    if (prev.length === next.length) {
      for (let i = 0; i < next.length; i++) {
        if (prev[i] === next[i]) continue;
        out.push(...diffObjectFields(prev[i], next[i], sceneId, objectId, `${path}.${i}`));
      }
      return out;
    }
    // Array size changed → replace the whole array.
  }

  // Fallback: replace the whole field.
  out.push({ sceneId, objectId, path, value: next });
  return out;
}

/** Minimal prefix/suffix trim diff between two strings (O(n), tiny payload). */
export function stringTrimOp(prev: string, next: string): StringOp {
  let start = 0;
  const maxPrefix = Math.min(prev.length, next.length);
  while (start < maxPrefix && prev.charCodeAt(start) === next.charCodeAt(start)) start++;
  let endPrev = prev.length;
  let endNext = next.length;
  while (
    endPrev > start &&
    endNext > start &&
    prev.charCodeAt(endPrev - 1) === next.charCodeAt(endNext - 1)
  ) {
    endPrev--;
    endNext--;
  }
  return {
    start,
    deleteCount: endPrev - start,
    insert: next.slice(start, endNext),
    baseLen: prev.length,
  };
}

/** Apply a StringOp to a string. Returns null if the base doesn't match. */
export function applyStringOp(current: string, op: StringOp): string | null {
  if (current.length !== op.baseLen) return null; // mismatch — skip, snapshot heals
  return current.slice(0, op.start) + op.insert + current.slice(op.start + op.deleteCount);
}

/**
 * Apply a FieldPatch to an object, returning a new object (or the SAME
 * reference when the patch is a no-op, so React can bail out and echo loops
 * are impossible).
 */
export function setAtPath(obj: any, path: string, patch: FieldPatch): any {
  return setSeg(obj, path.split("."), 0, patch);
}

function setSeg(node: any, segs: string[], i: number, patch: FieldPatch): any {
  if (i >= segs.length) {
    if (patch.remove) return undefined;
    if (patch.op) {
      if (typeof node !== "string") return node;
      const applied = applyStringOp(node, patch.op);
      return applied === null ? node : applied;
    }
    return Object.is(node, patch.value) ? node : patch.value;
  }
  const seg = segs[i];
  if (Array.isArray(node)) {
    const idx = Number(seg);
    if (!Number.isInteger(idx) || idx < 0 || idx >= node.length) return node;
    const child = setSeg(node[idx], segs, i + 1, patch);
    if (child === node[idx]) return node; // no change → same ref
    const copy = node.slice();
    copy[idx] = child;
    return copy;
  }
  if (node && typeof node === "object") {
    const child = setSeg(node[seg], segs, i + 1, patch);
    if (child === undefined) {
      if (!(seg in node)) return node;
      const copy: Record<string, unknown> = { ...node };
      delete copy[seg];
      return copy;
    }
    if (child === node[seg]) return node; // no change → same ref
    return { ...node, [seg]: child };
  }
  return node; // cannot descend into a primitive — leave unchanged
}

/**
 * Broadcast a list of field patches. Keyed by sceneId:objectId:path so
 * repeated edits to the same field overwrite the same slot (no unbounded
 * growth while dragging a gizmo or typing).
 */
export function publishFieldPatches(doc: Y.Doc, patches: FieldPatch[]): void {
  if (patches.length === 0) return;
  const map = fieldPatchesMap(doc);
  doc.transact(() => {
    for (const p of patches) {
      const key = `${p.sceneId}:${p.objectId}:${p.path}`;
      map.set(key, JSON.stringify(p));
    }
  });
}

/** Read all field patches written by REMOTE peers (own echoes excluded). */
export function readFieldPatches(doc: Y.Doc, localClientId: number): FieldPatch[] {
  const map = fieldPatchesMap(doc);
  const out: FieldPatch[] = [];
  for (const raw of map.values()) {
    try {
      const p = JSON.parse(raw) as FieldPatch;
      if (
        p &&
        typeof p === "object" &&
        p.peerId !== localClientId &&
        p.objectId &&
        p.sceneId &&
        p.path
      ) {
        out.push(p);
      }
    } catch {
      /* malformed */
    }
  }
  return out;
}

/**
 * Drop all field patches. Called by the full-scenes publisher after a
 * successful reconciliation publish — the full snapshot supersedes any patch,
 * so clearing keeps the patch map bounded.
 */
export function clearFieldPatches(doc: Y.Doc): void {
  const map = fieldPatchesMap(doc);
  doc.transact(() => map.clear());
}

