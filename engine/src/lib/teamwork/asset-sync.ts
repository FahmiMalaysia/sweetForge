/**
 * Teamwork module — large asset sync.
 *
 * Yjs is great for structured state but terrible for binary blobs
 * (every byte gets base64-encoded and re-broadcast on every sync).
 * For assets (sprites, audio, fonts) we use a separate channel:
 *
 * This optional utility hashes blobs, stores them locally in IndexedDB, and
 * exposes a Yjs manifest. It does NOT implement peer transport or automatic
 * asset fetching: `resolve()` requires the caller to provide `fetchFromPeers`.
 * The active CollaborationManager does not wire this utility into rooms;
 * current project assets are synchronized as project sections through the
 * configured WebSocket relay. Do not treat this manifest as a working
 * WebRTC/peer-to-peer asset channel.
 */

import * as Y from "yjs";

const DB_NAME = "applet-engine-assets";
const DB_VERSION = 1;
const STORE_NAME = "blobs";

/** Manifest entry describing one asset. */
export interface AssetManifestEntry {
  hash: string;
  name: string;
  mime: string;
  size: number;
  addedBy: number;
  addedAt: number;
}

/** Open (or lazily create) the IndexedDB blob store. */
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Compute SHA-256 hex hash of a blob. */
export async function hashBlob(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (const b of bytes) hex += b.toString(16).padStart(2, "0");
  return hex;
}

/** Store a blob in IndexedDB, keyed by its hash. */
export async function putAsset(hash: string, blob: Blob): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(blob, hash);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

/** Retrieve a blob from IndexedDB by hash. Returns null if missing. */
export async function getAsset(hash: string): Promise<Blob | null> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(hash);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

/** AssetSync — binds a Yjs Map to local IndexedDB blob storage. */
export class AssetSync {
  readonly manifest: Y.Map<AssetManifestEntry>;
  private pendingRequests = new Set<string>();

  constructor(doc: Y.Doc) {
    this.manifest = doc.getMap<AssetManifestEntry>("assetsManifest");
  }

  /**
   * Add an asset to the manifest and store the blob locally.
   * Returns the hash so the caller can reference it in scene data.
   */
  async add(blob: Blob, name: string, addedBy: number): Promise<string> {
    const hash = await hashBlob(blob);
    const entry: AssetManifestEntry = {
      hash,
      name,
      mime: blob.type || "application/octet-stream",
      size: blob.size,
      addedBy,
      addedAt: Date.now(),
    };
    await putAsset(hash, blob);
    if (!this.manifest.has(hash)) {
      this.manifest.set(hash, entry);
    }
    return hash;
  }

  /** Resolve a hash to a usable object URL, fetching from peers if needed. */
  async resolve(
    hash: string,
    fetchFromPeers: (hash: string) => Promise<Blob | null>,
  ): Promise<string | null> {
    const local = await getAsset(hash);
    if (local) return URL.createObjectURL(local);
    if (this.pendingRequests.has(hash)) return null;
    this.pendingRequests.add(hash);
    try {
      const remote = await fetchFromPeers(hash);
      if (!remote) return null;
      await putAsset(hash, remote);
      return URL.createObjectURL(remote);
    } finally {
      this.pendingRequests.delete(hash);
    }
  }

  /** List all known asset manifest entries. */
  list(): AssetManifestEntry[] {
    return Array.from(this.manifest.values());
  }

  /** Remove an asset from the manifest (does not delete local blob). */
  remove(hash: string): void {
    this.manifest.delete(hash);
  }
}
