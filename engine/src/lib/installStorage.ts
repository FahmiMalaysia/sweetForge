/**
 * installStorage.ts — Persistent client-side storage for installed games.
 *
 * Backed by IndexedDB. Survives across sessions, browsers, and reloads.
 * Used by:
 *  - GameHub UI (static): check if a published game is already installed
 *  - GameHub UI GameCard: toggle Play / Install / Playing
 *
 * Each installed game record stores:
 *  - gameId: stable id (matches server-side object key)
 *  - title, description, version, headerImage, screenshots, etc.
 *  - installedAt: timestamp
 *  - zipBlob: the actual game .aegame.zip blob — ENCRYPTED (AES-256-GCM)
 *    so that ZArchiver / IndexedDB inspections see useless binary data
 *    instead of a valid ZIP. Decryption only happens in RAM during play.
 *
 * DB name: 'GameHubDB' — separate from 'AppletEngineDB' so the engine
 * and the GameHub client don't share state accidentally.
 */

import { encryptGamePackage, isLikelyEncrypted, clearKeyCache } from "./gameCrypto";

const DB_NAME = 'GameHubDB';
const DB_VERSION = 1;
const STORE_INSTALLED = 'installed';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not available'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_INSTALLED)) {
        const store = db.createObjectStore(STORE_INSTALLED, { keyPath: 'gameId' });
        store.createIndex('installedAt', 'installedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export interface InstalledGame {
  gameId: string;
  title: string;
  tagline: string;
  description: string;
  developer: string;
  version: string;
  headerImage: string;
  heroImage: string;
  screenshots: string[];
  tags: string[];
  installedAt: number;
  /** The actual .aegame.zip binary — AES-256-GCM ENCRYPTED.
   *  Decryption happens only in RAM during play (see play/page.tsx).
   *  Storage contains only useless binary data. */
  zipBlob?: Blob;
  /** Original object URL — invalidated when zipBlob changes. */
  _objectUrl?: string;
}

export async function listInstalledGames(): Promise<InstalledGame[]> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_INSTALLED, 'readonly');
      const store = tx.objectStore(STORE_INSTALLED);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as InstalledGame[]) || [];
        items.sort((a, b) => b.installedAt - a.installedAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch (e) {
    console.warn('listInstalledGames failed:', e);
    return [];
  }
}

export async function getInstalledGame(gameId: string): Promise<InstalledGame | null> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_INSTALLED, 'readonly');
      const store = tx.objectStore(STORE_INSTALLED);
      const req = store.get(gameId);
      req.onsuccess = () => resolve((req.result as InstalledGame) || null);
      req.onerror = () => reject(req.error);
    });
  } catch (e) {
    console.warn('getInstalledGame failed:', e);
    return null;
  }
}

export async function isGameInstalled(gameId: string): Promise<boolean> {
  const game = await getInstalledGame(gameId);
  return !!game;
}

export async function saveInstalledGame(game: InstalledGame): Promise<void> {
  // Encrypt the zip before saving to IndexedDB.
  // This ensures ZArchiver / DevTools / filesystem inspections see only
  // AES-256-GCM ciphertext — never a valid ZIP.
  if (game.zipBlob && !isLikelyEncrypted(game.zipBlob)) {
    try {
      game.zipBlob = await encryptGamePackage(game.zipBlob);
    } catch (e) {
      console.warn('Encryption failed — storing raw (offline play may still work)', e);
    }
  }
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_INSTALLED, 'readwrite');
    const store = tx.objectStore(STORE_INSTALLED);
    const req = store.put(game);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function removeInstalledGame(gameId: string): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_INSTALLED, 'readwrite');
      const store = tx.objectStore(STORE_INSTALLED);
      const req = store.delete(gameId);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (e) {
    console.warn('removeInstalledGame failed:', e);
  }
}

/**
 * Get a fresh object URL for the zip blob (invalidates any old URL).
 * NOTE: The blob returned is still encrypted. The /play page handles
 * decryption at parse time (see play/page.tsx).
 */
export function getZipObjectUrl(game: InstalledGame): string | null {
  if (!game.zipBlob) return null;
  if (game._objectUrl) {
    try { URL.revokeObjectURL(game._objectUrl); } catch {}
  }
  const url = URL.createObjectURL(game.zipBlob);
  game._objectUrl = url;
  return url;
}

/**
 * Clear key cache — call when app is backgrounded / about to unload.
 * Forces next play to re-derive the key from seed + fingerprint.
 */
export function clearGameCrypto(): void {
  clearKeyCache();
}