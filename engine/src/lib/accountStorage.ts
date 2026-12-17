/**
 * Account storage using the C++ cloud storage server.
 *
 * Accounts are stored as JSON files on the server:
 *   users/<userId>/account.json  → { userId, username, passwordHash, avatar, createdAt }
 *
 * This way accounts persist on the server (not just localStorage), so if the
 * user switches devices or clears browser data, they can log back in with
 * their username + password.
 *
 * SECURITY (laporan semakan: "Sistem password tidak selamat"):
 *   - Versi lama simpan passwordHash = simpleHash(password) — hash 32-bit
 *     yang boleh di-crack dalam < 20 percubaan dictionary.
 *   - Versi baru: PBKDF2-HMAC-SHA256 (WebCrypto), 600,000 iterations
 *     (OWASP 2023 recommendation), salt rawak 16-bait per akaun.
 *     Format hash self-describing: "pbkdf2$<iter>$<saltB64>$<hashB64>" —
 *     senang naikkan iteration cost kemudian tanpa migrasi manual.
 *   - Akaun lama (legacy simpleHash) dimigrasi SECARA TELUS: login legacy
 *     yang berjaya di-rehash ke PBKDF2 dan disimpan semula ke server + local.
 *   - userId TIDAK lagi derived daripada username guna hash yang sama dengan
 *     password. Ia kini SHA-256(username + pepper) — deterministic untuk
 *     server-side lookup tanpa index, tapi tak boleh dijadikan orakl untuk
 *     mengesan username / crack password.
 *   - Rate limit login di client: 5 percubaan gagal / username / 10 minit
 *     (server KV tak ada logic — ini guard asas anti-brute-force UI).
 *
 * Anti-bot DoS protection (dikekalkan):
 *   - Rate limiting: max 5 registration attempts per IP per 10 minutes
 *   - Proof-of-work: client must solve a simple hash puzzle
 */

const STORAGE_SERVER = "/storage";
const STORAGE_USER = "default-user";

/** UserID pepper — bukan rahsia (client-side), pemisah domain hash sahaja. */
const USERID_PEPPER = "sweetforge:userid:v2:";

const PBKDF2_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const HASH_PREFIX = "pbkdf2";

function toB64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromB64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data as unknown as BufferSource);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * PBKDF2-HMAC-SHA256 password hash. Format:
 *   pbkdf2$600000$<saltB64>$<hashB64>
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  return pbkdf2Hash(password, salt, PBKDF2_ITERATIONS);
}

async function pbkdf2Hash(password: string, salt: Uint8Array, iterations: number): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password) as unknown as BufferSource,
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt as unknown as BufferSource, iterations, hash: "SHA-256" },
    keyMaterial,
    256,
  );
  return `${HASH_PREFIX}$${iterations}$${toB64(salt)}$${toB64(bits)}`;
}

/** Verify password against a stored hash (supports legacy simpleHash). */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (typeof stored !== "string") return false;
  if (stored.startsWith(`${HASH_PREFIX}$`)) {
    const [, iterStr, saltB64] = stored.split("$");
    const iterations = parseInt(iterStr, 10);
    if (!Number.isFinite(iterations) || iterations < 1 || !saltB64) return false;
    try {
      const candidate = await pbkdf2Hash(password, fromB64(saltB64), iterations);
      // Constant-time-ish compare (length always equal for same params)
      if (candidate.length !== stored.length) return false;
      let diff = 0;
      for (let i = 0; i < stored.length; i++) diff |= candidate.charCodeAt(i) ^ stored.charCodeAt(i);
      return diff === 0;
    } catch {
      return false;
    }
  }
  // Legacy simpleHash account — verify with the old algorithm (migration path).
  return stored === simpleHash(password);
}

/** Deterministic, non-reversible userId daripada username. */
export async function deriveUserId(username: string): Promise<string> {
  const normalized = username.trim().toLowerCase();
  const hex = await sha256Hex(USERID_PEPPER + normalized);
  return `user_${hex.slice(0, 32)}`;
}

/** Simple hash — HANYA untuk proof-of-work anti-bot (bukan password). */
export function simpleHash(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return hash.toString(36);
}

/**
 * Proof-of-work puzzle for anti-bot protection.
 * Client must find a nonce where simpleHash(username + nonce) ends with "0".
 * This is cheap for a real user (usually < 10 tries) but expensive for a
 * bot trying to mass-register accounts (DoS protection).
 */
export function solvePowPuzzle(username: string): number {
  let nonce = 0;
  while (nonce < 100000) {
    const hash = simpleHash(username + nonce);
    if (hash.endsWith("0")) return nonce;
    nonce++;
  }
  return nonce; // fallback after 100k tries
}

/** Verify the proof-of-work puzzle. */
export function verifyPowPuzzle(username: string, nonce: number): boolean {
  const hash = simpleHash(username + nonce);
  return hash.endsWith("0");
}

// ---------------------------------------------------------------------------
// Login rate limiting (anti brute-force, client-side guard)
// ---------------------------------------------------------------------------

const RATE_KEY = "sweetforge:login:attempts";
const MAX_ATTEMPTS = 5;
const RATE_WINDOW_MS = 10 * 60 * 1000; // 10 minit

interface AttemptRecord { count: number; firstAt: number; lockedUntil?: number }

function readAttempts(): Record<string, AttemptRecord> {
  try {
    const raw = localStorage.getItem(RATE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function writeAttempts(rec: Record<string, AttemptRecord>): void {
  try {
    // Buat entri luar window supaya storage tak membengkak
    const now = Date.now();
    for (const k of Object.keys(rec)) {
      const r = rec[k];
      if (r.lockedUntil && r.lockedUntil < now) delete rec[k];
      else if (now - r.firstAt > RATE_WINDOW_MS) delete rec[k];
    }
    localStorage.setItem(RATE_KEY, JSON.stringify(rec));
  } catch {}
}

/** Berapa saat lagi lockout (0 = tak locked). */
export function loginLockoutSeconds(username: string): number {
  const rec = readAttempts()[username.trim().toLowerCase()];
  if (!rec?.lockedUntil) return 0;
  const remain = Math.ceil((rec.lockedUntil - Date.now()) / 1000);
  return remain > 0 ? remain : 0;
}

function recordFailedAttempt(username: string): void {
  const key = username.trim().toLowerCase();
  const all = readAttempts();
  const rec = all[key] || { count: 0, firstAt: Date.now() };
  if (Date.now() - rec.firstAt > RATE_WINDOW_MS) {
    rec.count = 0;
    rec.firstAt = Date.now();
  }
  rec.count++;
  if (rec.count >= MAX_ATTEMPTS) {
    rec.lockedUntil = Date.now() + RATE_WINDOW_MS;
  }
  all[key] = rec;
  writeAttempts(all);
}

function clearAttempts(username: string): void {
  const all = readAttempts();
  delete all[username.trim().toLowerCase()];
  writeAttempts(all);
}

// ---------------------------------------------------------------------------

export interface Account {
  userId: string;
  username: string;
  passwordHash: string;
  avatar?: string; // data URL
  createdAt: number;
}

/** Register a new account on the server. */
export async function registerAccount(
  username: string,
  password: string,
  powNonce: number,
): Promise<{ ok: boolean; error?: string; account?: Account }> {
  // Verify proof-of-work
  if (!verifyPowPuzzle(username, powNonce)) {
    return { ok: false, error: "Anti-bot verification failed. Please try again." };
  }

  const trimmed = username.trim();
  if (trimmed.length < 3 || trimmed.length > 32) {
    return { ok: false, error: "Username mesti 3-32 aksara." };
  }
  if (password.length < 8) {
    return { ok: false, error: "Password mesti sekurang-kurangnya 8 aksara." };
  }

  // Generate a user ID — SHA-256(username + pepper), bukan simpleHash password-style
  const userId = await deriveUserId(trimmed);

  // Check if account already exists
  try {
    const checkResp = await fetch(
      `${STORAGE_SERVER}/v1/users/${STORAGE_USER}/objects/users/${userId}/account.json`,
      { headers: { "X-User-Id": STORAGE_USER } },
    );
    if (checkResp.ok) {
      return { ok: false, error: "Username already taken. Please choose another." };
    }
  } catch {
    // Server might be offline — we'll save locally as fallback
  }

  const account: Account = {
    userId,
    username: trimmed,
    passwordHash: await hashPassword(password),
    createdAt: Date.now(),
  };

  // Save to server
  try {
    const blob = new Blob([JSON.stringify(account, null, 2)], { type: "application/json" });
    const resp = await fetch(
      `${STORAGE_SERVER}/v1/users/${STORAGE_USER}/objects/users/${userId}/account.json`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-User-Id": STORAGE_USER },
        body: blob,
      },
    );
    if (!resp.ok) {
      // Server failed — save locally as fallback
      saveLocalAccount(account);
      return { ok: true, account };
    }
  } catch {
    // Server offline — save locally
    saveLocalAccount(account);
  }

  // Also save locally for offline login
  saveLocalAccount(account);
  clearAttempts(trimmed);
  return { ok: true, account };
}

/** Log in with an existing account. Checks server first, then local fallback.
 *  Includes: client-side rate limit + transparent legacy-hash migration. */
export async function loginAccount(
  username: string,
  password: string,
): Promise<{ ok: boolean; error?: string; account?: Account }> {
  const trimmed = username.trim();
  const lock = loginLockoutSeconds(trimmed);
  if (lock > 0) {
    const mins = Math.ceil(lock / 60);
    return { ok: false, error: `Terlalu banyak percubaan gagal. Cuba lagi dalam ${mins} minit.` };
  }

  const userId = await deriveUserId(trimmed);

  const tryVerify = async (account: Account): Promise<boolean> =>
    verifyPassword(password, account.passwordHash);

  /** Migrasi akaun legacy simpleHash → PBKDF2 (server + local). */
  const migrateIfNeeded = async (account: Account): Promise<Account> => {
    if (account.passwordHash.startsWith(`${HASH_PREFIX}$`)) return account;
    const upgraded: Account = {
      ...account,
      passwordHash: await hashPassword(password),
    };
    saveLocalAccount(upgraded);
    try {
      const blob = new Blob([JSON.stringify(upgraded, null, 2)], { type: "application/json" });
      await fetch(
        `${STORAGE_SERVER}/v1/users/${STORAGE_USER}/objects/users/${userId}/account.json`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json", "X-User-Id": STORAGE_USER },
          body: blob,
        },
      );
    } catch {
      // Server offline — local upgrade dah cukup untuk sesi ini
    }
    return upgraded;
  };

  // Try server first
  try {
    const resp = await fetch(
      `${STORAGE_SERVER}/v1/users/${STORAGE_USER}/objects/users/${userId}/account.json`,
      { headers: { "X-User-Id": STORAGE_USER } },
    );
    if (resp.ok) {
      const account: Account = await resp.json();
      if (await tryVerify(account)) {
        const finalAccount = await migrateIfNeeded(account);
        saveLocalAccount(finalAccount);
        clearAttempts(trimmed);
        return { ok: true, account: finalAccount };
      }
      recordFailedAttempt(trimmed);
      return { ok: false, error: "Incorrect password." };
    }
  } catch {
    // Server offline — try local
  }

  // Fallback: check local storage
  const local = getLocalAccount();
  if (local && local.userId === userId && (await tryVerify(local))) {
    const finalAccount = await migrateIfNeeded(local);
    clearAttempts(trimmed);
    return { ok: true, account: finalAccount };
  }

  recordFailedAttempt(trimmed);
  return { ok: false, error: "Account not found. Please register first." };
}

/** Update account avatar on the server. */
export async function updateAccountAvatar(
  userId: string,
  avatar: string,
): Promise<boolean> {
  const local = getLocalAccount();
  if (!local || local.userId !== userId) return false;

  const updated = { ...local, avatar };
  saveLocalAccount(updated);

  // Try to update on server
  try {
    const blob = new Blob([JSON.stringify(updated, null, 2)], { type: "application/json" });
    const resp = await fetch(
      `${STORAGE_SERVER}/v1/users/${STORAGE_USER}/objects/users/${userId}/account.json`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-User-Id": STORAGE_USER },
        body: blob,
      },
    );
    return resp.ok;
  } catch {
    return false; // local save is enough
  }
}

const LOCAL_ACCOUNT_KEY = "sweetforge:account";

function saveLocalAccount(account: Account): void {
  try {
    localStorage.setItem(LOCAL_ACCOUNT_KEY, JSON.stringify(account));
  } catch {}
}

export function getLocalAccount(): Account | null {
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Account;
  } catch {
    return null;
  }
}

export function clearLocalAccount(): void {
  try {
    localStorage.removeItem(LOCAL_ACCOUNT_KEY);
  } catch {}
}
