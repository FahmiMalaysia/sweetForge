/**
 * i18n index — public API untuk internationalization.
 *
 * Struktur:
 *   src/lib/i18n/
 *     index.ts   — public API (t, useLanguage, setLanguage, dll)
 *     types.ts   — type definitions
 *     en.ts      — English (default, wajib lengkap)
 *     ms.ts      — Bahasa Melayu
 *     id.ts      — Bahasa Indonesia
 *     es.ts      — Español
 *
 * Untuk tambah bahasa baru:
 *   1. Buat fail baru cth `fr.ts` dengan export `fr: TranslationDict`
 *   2. Import di sini
 *   3. Tambah ke BUILTIN_EDITOR_LANGUAGES
 *   4. Tambah ke BUILTIN_LANGUAGE_BASES
 *
 * Kalau fail bahasa baru tak ada sesetengah key, ia akan fallback ke English.
 */

import { useEffect, useReducer } from "react";
import type {
  Language,
  EditorLanguagePack,
  EditorLanguageOption,
  TranslationDict,
} from "./types";
import { en } from "./en";
import { ms } from "./ms";
import { id } from "./id";
import { es } from "./es";

export * from "./types";

// ===== Built-in languages =====

const BUILTIN_EDITOR_LANGUAGES: EditorLanguageOption[] = [
  { locale: "en", name: "English", builtIn: true },
  { locale: "ms", name: "Bahasa Melayu", builtIn: true },
  { locale: "id", name: "Bahasa Indonesia", builtIn: true },
  { locale: "es", name: "Español", builtIn: true },
];

const BUILTIN_LANGUAGE_BASES = new Set(["en", "ms", "id", "es"]);

// ===== Merge all built-in translations =====

/**
 * Merge semua translation modules jadi satu dictionary.
 * Setiap key akan ada semua 4 bahasa (kalau ada).
 */
export const translations: TranslationDict = (() => {
  const merged: TranslationDict = {};
  // English sebagai base (wajib ada semua key)
  for (const [key, entry] of Object.entries(en)) {
    merged[key] = { ...entry };
  }
  // Merge bahasa lain — tambah field ms/id/es ke entries yang sedia ada
  for (const [key, entry] of Object.entries(ms)) {
    if (merged[key]) {
      merged[key] = { ...merged[key], ms: entry.ms };
    }
  }
  for (const [key, entry] of Object.entries(id)) {
    if (merged[key]) {
      merged[key] = { ...merged[key], id: entry.id };
    }
  }
  for (const [key, entry] of Object.entries(es)) {
    if (merged[key]) {
      merged[key] = { ...merged[key], es: entry.es };
    }
  }
  return merged;
})();

// ===== Custom language packs (imported JSON) =====

const LANGUAGE_STORAGE_KEY = "applet_language";
const LANGUAGE_PACKS_STORAGE_KEY = "applet_editor_language_packs_v1";

function normalizeLanguageCode(value: unknown, fallback = "en"): Language {
  const raw = String(value || "").trim().replace(/_/g, "-");
  if (!/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(raw)) return fallback;
  try {
    if (typeof Intl !== "undefined" && typeof Intl.getCanonicalLocales === "function") {
      return Intl.getCanonicalLocales(raw)[0] || fallback;
    }
  } catch {}
  const parts = raw.split("-");
  return [parts[0].toLowerCase(), ...parts.slice(1).map((part) => part.length === 2 ? part.toUpperCase() : part)].join("-");
}

function languageBase(locale: Language): string {
  return normalizeLanguageCode(locale).split("-")[0].toLowerCase();
}

function sanitizeStrings(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const strings: Record<string, string> = {};
  for (const [key, text] of Object.entries(value as Record<string, unknown>)) {
    const cleanKey = String(key).trim();
    if (!cleanKey || cleanKey === "__proto__" || cleanKey === "prototype" || cleanKey === "constructor") continue;
    if (typeof text === "string") strings[cleanKey] = text;
    else if (typeof text === "number" || typeof text === "boolean") strings[cleanKey] = String(text);
  }
  return strings;
}

function loadCustomLanguagePacks(): Record<string, EditorLanguagePack> {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(LANGUAGE_PACKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const result: Record<string, EditorLanguagePack> = {};
    for (const value of Object.values(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== "object") continue;
      const file = value as Partial<EditorLanguagePack> & { translations?: unknown; code?: unknown };
      const locale = normalizeLanguageCode(file.locale || file.code, "");
      const strings = sanitizeStrings(file.strings || file.translations);
      if (!locale || Object.keys(strings).length === 0) continue;
      result[locale] = {
        format: "applet-engine-editor-i18n",
        version: 1,
        locale,
        name: typeof file.name === "string" && file.name.trim() ? file.name.trim() : locale,
        strings,
      };
    }
    return result;
  } catch {
    return {};
  }
}

let customLanguagePacks: Record<string, EditorLanguagePack> = loadCustomLanguagePacks();

function persistCustomLanguagePacks(): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(LANGUAGE_PACKS_STORAGE_KEY, JSON.stringify(customLanguagePacks));
    }
  } catch {}
}

// ===== Language detection =====

let currentLanguage: Language = detectLanguage();
const listeners = new Set<(lang: Language) => void>();

function detectLanguage(): Language {
  try {
    if (typeof localStorage !== "undefined") {
      const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (saved) return normalizeLanguageCode(saved);
    }
  } catch {}

  try {
    if (typeof navigator !== "undefined") {
      const browserLanguage = normalizeLanguageCode(navigator.language || "en");
      const exactCustom = customLanguagePacks[browserLanguage];
      if (exactCustom) return exactCustom.locale;
      const baseCustom = Object.values(customLanguagePacks).find((pack) => languageBase(pack.locale) === languageBase(browserLanguage));
      if (baseCustom) return baseCustom.locale;
      const base = languageBase(browserLanguage);
      if (BUILTIN_LANGUAGE_BASES.has(base)) return base;
      return "en";
    }
  } catch {}

  return "en";
}

// ===== Public API =====

export function getLanguage(): Language {
  return currentLanguage;
}

export function getAvailableEditorLanguages(): EditorLanguageOption[] {
  const custom = Object.values(customLanguagePacks)
    .sort((a, b) => a.locale.localeCompare(b.locale))
    .map((pack) => ({ locale: pack.locale, name: pack.name || pack.locale, builtIn: false }));
  return [...BUILTIN_EDITOR_LANGUAGES, ...custom];
}

export function setLanguage(lang: Language): void {
  currentLanguage = normalizeLanguageCode(lang);
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(LANGUAGE_STORAGE_KEY, currentLanguage);
  } catch {}
  listeners.forEach((fn) => {
    try { fn(currentLanguage); } catch {}
  });
}

export function onLanguageChange(fn: (lang: Language) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function isNativeCapacitor(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
  return !!w.Capacitor?.isNativePlatform?.();
}

/**
 * Translate a key to current language.
 * Priority: custom pack → built-in translation → English fallback → key.
 */
export function t(key: string): string {
  const cleanKey = String(key || "").trim();
  const entry = translations[cleanKey];
  const customPack = customLanguagePacks[normalizeLanguageCode(currentLanguage)];
  const customText = customPack?.strings?.[cleanKey];
  if (typeof customText === "string") return customText;
  if (!entry) {
    if (typeof console !== "undefined") {
      console.warn(`[i18n] Missing translation key: "${cleanKey}"`);
    }
    return cleanKey;
  }
  const base = languageBase(currentLanguage);
  if (base === "ms" && entry.ms) return entry.ms;
  if (base === "id" && entry.id) return entry.id;
  if (base === "es" && entry.es) return entry.es;
  return entry.en || cleanKey;
}

export function tf(key: string, vars: Record<string, string | number>): string {
  let result = t(key);
  for (const [k, v] of Object.entries(vars)) {
    result = result.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
  }
  return result;
}

export function useLanguage(): Language {
  const [, forceRender] = useReducer((count: number) => count + 1, 0);
  useEffect(() => onLanguageChange(() => forceRender()), []);
  return currentLanguage;
}
