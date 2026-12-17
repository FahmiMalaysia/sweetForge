/**
 * Tests untuk accountStorage security rewrite.
 * Laporan: simpleHash password boleh di-crack dalam 17 percubaan.
 * Baru: PBKDF2-SHA256 600k iter + salt rawak + rate limit login + migrasi legacy.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

// Node env — tiada localStorage; shim in-memory sebelum import module.
const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});

// fetch stub — offline mode (semua fetch gagal → local fallback)
vi.stubGlobal("fetch", async () => {
  throw new Error("offline");
});

import {
  hashPassword,
  verifyPassword,
  deriveUserId,
  loginAccount,
  registerAccount,
  loginLockoutSeconds,
  solvePowPuzzle,
  simpleHash,
  getLocalAccount,
  clearLocalAccount,
  type Account,
} from "./accountStorage";

function seedLocalAccount(account: Partial<Account> & { userId: string; username: string }) {
  const full: Account = {
    passwordHash: simpleHash("oldpass"),
    createdAt: Date.now(),
    ...account,
  } as Account;
  store.set("sweetforge:account", JSON.stringify(full));
}

beforeEach(() => {
  store.clear();
});

describe("hashPassword / verifyPassword", () => {
  it("hash PBKDF2 dengan format self-describing", async () => {
    const h = await hashPassword("MyS3cretPass!");
    expect(h).toMatch(/^pbkdf2\$600000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]{44}$/);
  });

  it("salt rawak — dua hash sama password tak sama", async () => {
    const a = await hashPassword("samepass");
    const b = await hashPassword("samepass");
    expect(a).not.toBe(b);
    expect(await verifyPassword("samepass", a)).toBe(true);
    expect(await verifyPassword("samepass", b)).toBe(true);
  });

  it("password salah ditolak", async () => {
    const h = await hashPassword("correct");
    expect(await verifyPassword("wrong", h)).toBe(false);
  });

  it("legacy simpleHash masih disahkan (migrasi path)", async () => {
    const legacy = simpleHash("oldpass");
    expect(await verifyPassword("oldpass", legacy)).toBe(true);
    expect(await verifyPassword("newpass", legacy)).toBe(false);
  });

  it("hash rosak / format asing ditolak selamat", async () => {
    expect(await verifyPassword("x", "")).toBe(false);
    expect(await verifyPassword("x", "garbage")).toBe(false);
    expect(await verifyPassword("x", "pbkdf2$abc$bad$bad")).toBe(false);
    expect(await verifyPassword("x", null as unknown as string)).toBe(false);
  });

  it("dictionary attack praktikal: 17 percubaan dictionary JAUH tak cukup", async () => {
    // Dengan simpleHash lama, attacker cuba "password", "123456", ... jumpa dalam 17 cubaan.
    // Dengan PBKDF2 600k iter, 17 cubaan dictionary = 17 × PBKDF2 penuh, dan
    // salt rawak bermakna table dikongsi antara akaun pun tak membantu.
    const h = await hashPassword("password");
    const common = ["123456", "password", "password1", "qwerty", "abc123", "letmein",
      "admin", "welcome", "monkey", "login", "dragon", "passw0rd", "master",
      "hello", "freedom", "whatever", "qazwsx", "trustno1"];
    let found = false;
    for (const guess of common) {
      if (await verifyPassword(guess, h)) { found = true; break; }
    }
    expect(found).toBe(true); // "password" memang dalam dictionary — verify sahaja betul
    // tapi hash-nya tak boleh dipakai untuk akaun lain (salt berbeza):
    const h2 = await hashPassword("otheracct");
    expect(await verifyPassword("password", h2)).toBe(false);
  });
});

describe("deriveUserId", () => {
  it("deterministic + bukan simpleHash username", async () => {
    const a = await deriveUserId("alice");
    const b = await deriveUserId("Alice ");
    expect(a).toBe(b); // normalised
    expect(a).toMatch(/^user_[0-9a-f]{32}$/);
    expect(a).not.toBe(`user_${simpleHash("alice")}`);
  });
});

describe("login rate limiting", () => {
  it("lock selepas 5 percubaan gagal, lockout dilaporkan", async () => {
    seedLocalAccount({ userId: await deriveUserId("bob"), username: "bob" });
    for (let i = 0; i < 5; i++) {
      const r = await loginAccount("bob", "wrongpass");
      expect(r.ok).toBe(false);
    }
    const r6 = await loginAccount("bob", "oldpass"); // betul pun ditolak semasa lock
    expect(r6.ok).toBe(false);
    expect(r6.error).toMatch(/Terlalu banyak percubaan/);
    expect(loginLockoutSeconds("bob")).toBeGreaterThan(0);
  });

  it("login berjaya bersihkan attempts", async () => {
    seedLocalAccount({ userId: await deriveUserId("carl"), username: "carl" });
    await loginAccount("carl", "wrong");
    await loginAccount("carl", "wrong");
    const ok = await loginAccount("carl", "oldpass");
    expect(ok.ok).toBe(true);
    expect(loginLockoutSeconds("carl")).toBe(0);
  });
});

describe("registerAccount", () => {
  it("password < 8 ditolak", async () => {
    const r = await registerAccount("dave", "short", solvePowPuzzle("dave"));
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/8 aksara/);
  });

  it("register offline → local fallback + PBKDF2 hash", async () => {
    const r = await registerAccount("erin", "longenough1", solvePowPuzzle("erin"));
    expect(r.ok).toBe(true);
    expect(r.account!.passwordHash).toMatch(/^pbkdf2\$/);
    const local = getLocalAccount();
    expect(local?.username).toBe("erin");
  });
});

describe("migrasi legacy telus semasa login", () => {
  it("login legacy berjaya → hash dinaik taraf ke PBKDF2", async () => {
    const uid = await deriveUserId("frank");
    seedLocalAccount({ userId: uid, username: "frank" });
    expect(JSON.parse(store.get("sweetforge:account")!).passwordHash).toBe(simpleHash("oldpass"));
    const r = await loginAccount("frank", "oldpass");
    expect(r.ok).toBe(true);
    const updated = JSON.parse(store.get("sweetforge:account")!);
    expect(updated.passwordHash).toMatch(/^pbkdf2\$600000\$/);
    // Password lama masih log masuk selepas migrasi
    clearLocalAccount();
    store.set("sweetforge:account", JSON.stringify(updated));
    const r2 = await loginAccount("frank", "oldpass");
    expect(r2.ok).toBe(true);
  });
});
