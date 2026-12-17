/**
 * gameCrypto.ts — AES-256-GCM encryption for installed game packages.
 *
 * Konsep:
 *   - ZIP game di-encrypt semasa Install.
 *   - Hanya decrypt dalam RAM (via WebCrypto SubtleCrypto) semasa Play.
 *   - Bila app tutup, IndexedDB simpan data terencrypt — tak boleh di-import.
 *   - Key derivation: PBKDF2(seed + device fingerprint) — key tak statik,
 *     tak boleh extract dari APK.
 *
 * Kenapa ini bukan security mutlak:
 *   - WebCrypto berjalan dalam JavaScript — orang boleh patch runtime.
 *   - Tapi untuk pengguna biasa yang guna ZArchiver atau inspect IndexedDB
 *     content, data Nampak sebagai binary raw tak berguna.
 *   - Untuk reverse engineering tahap tinggi (Frida, hook WebCrypto),
 *     perlu native Android KeyStore — itu upgrade akan datang.
 */

import { CRYPTO_SEED, BUILD_SALT } from "./cryptoSeed";

// The seed + salt are generated per build by scripts/generate-crypto-seed.mjs.
// Changing either invalidates ALL previously encrypted packages.
// BuildSalt adds another factor so two app builds with the same seed still
// produce different ciphertexts.

// SECURITY (laporan semakan: "Sistem encryption game tidak cukup selamat" +
// "Game boleh gagal dibuka selepas perubahan peranti"):
//   - Lama: key = PBKDF2(CRYPTO_SEED + BUILD_SALT, fingerprint peranti —
//     userAgent, timezone, screen, dll). Dua masalah:
//     1) Nilai "rahsia" itu boleh dibaca daripada app (obfuscation sahaja), dan
//     2) DST / update WebView / tukar bahasa → fingerprint berubah → kunci
//        berubah → game yang dipasang TAK BOLEH dibuka lagi (dah diuji).
//   - Baru: key deriving daripada bahan build sahaja (CRYPTO_SEED + BUILD_SALT),
//     stabil merentas peranti & masa. Binding peranti bukan lagi matlamat —
//     tujuan encryption ni hanya supaya pakej dalam IndexedDB tak boleh
//     diekstrak dengan mudah oleh tools biasa. Rotasi kunci melalui
//     generate-crypto-seed.mjs + reinstall game (pemulihan: muat turun semula).

/**
 * Derive an AES-256-GCM key from the build seed + salt (STABIL — tiada
 * maklumat peranti). This runs once per session (key cached in memory).
 */
let cachedKey: CryptoKey | null = null;

async function deriveKey(): Promise<CryptoKey> {
  if (cachedKey) return cachedKey;

  const keyMaterial = new TextEncoder().encode(CRYPTO_SEED + BUILD_SALT);
  const salt = new TextEncoder().encode("sweetforge:gamekey:v2");

  // Import raw key material
  const baseKey = await crypto.subtle.importKey(
    "raw",
    keyMaterial,
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );

  // Derive AES-256-GCM key using PBKDF2
  const key = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt,
      iterations: 600000, // OWASP recommended for PBKDF2-HMAC-SHA256
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false, // Key not extractable — cannot be exported from WebCrypto
    ["encrypt", "decrypt"]
  );

  cachedKey = key;
  return key;
}

/**
 * Reset the key cache (called when app session ends).
 */
export function clearKeyCache(): void {
  cachedKey = null;
}

// Generate a random 12-byte IV for AES-GCM.
function generateIV(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(12));
}

/**
 * Encrypt a Blob (the game zip) using AES-256-GCM.
 * Returns a Blob containing: IV (12 bytes) + ciphertext.
 */
export async function encryptGamePackage(blob: Blob): Promise<Blob> {
  try {
    const key = await deriveKey();
    const iv = generateIV();
    const plaintext = await blob.arrayBuffer();
    const encryptResult = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: iv as unknown as BufferSource },
      key,
      plaintext as unknown as BufferSource
    );
    const encData = encryptResult as ArrayBuffer;
    // Prepend the IV to the ciphertext (we need it for decryption)
    const result = new Uint8Array(iv.length + encData.byteLength);
    result.set(iv, 0);
    result.set(new Uint8Array(encData), iv.length);
    return new Blob([result], { type: "application/octet-stream" });
  } catch (e) {
    console.error("encryptGamePackage failed:", e);
    throw new Error("Encryption failed");
  }
}

/**
 * Decrypt an encrypted game blob (IV + ciphertext).
 * Returns the original plaintext Blob (the raw zip).
 * Only runs in memory — result is a Blob URL that gets revoked on cleanup.
 */
export async function decryptGamePackage(
  encryptedBlob: Blob
): Promise<ArrayBuffer> {
  try {
    const key = await deriveKey();
    const data = await encryptedBlob.arrayBuffer();
    // First 12 bytes = IV, rest is AES-GCM ciphertext.
    // TS 5.9+ strict mode requires explicit narrowing of generic ArrayBuffer.
    const iv: ArrayBuffer = (data.byteLength >= 12 ? data.slice(0, 12) : new ArrayBuffer(12)) as ArrayBuffer;
    const ciphertext: ArrayBuffer = (data.byteLength > 12 ? data.slice(12) : new ArrayBuffer(0)) as ArrayBuffer;
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
    return plaintext;
  } catch (e) {
    console.error("decryptGamePackage failed:", e);
    throw new Error("Decryption failed — corrupted or tampered game package");
  }
}

/**
 * Quick check if a blob is likely encrypted (has the IV prefix).
 * Used by the play page to detect if it needs decryption.
 */
export function isLikelyEncrypted(blob: Blob): boolean {
  return blob.size > 12 && blob.type === "application/octet-stream";
}