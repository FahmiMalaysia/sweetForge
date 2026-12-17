/**
 * Game localization data model and runtime helpers.
 *
 * This is intentionally separate from `i18n.ts`:
 * - `i18n.ts` translates the ENGINE EDITOR interface.
 * - this file translates the GAME made with the engine.
 *
 * Language files use a portable JSON shape:
 * {
 *   "format": "applet-engine-game-i18n",
 *   "version": 1,
 *   "locale": "ms-MY",
 *   "name": "Bahasa Melayu",
 *   "strings": { "menu.play": "Main" }
 * }
 */

export const GAME_I18N_FORMAT = "applet-engine-game-i18n";
export const GAME_I18N_VERSION = 1;

export type GameLocaleMode = "device" | "default";

export interface GameLanguageFile {
  format: typeof GAME_I18N_FORMAT;
  version: number;
  /** BCP-47 locale, for example `en`, `ms-MY`, or `id`. */
  locale: string;
  /** Human-readable label shown in Game Settings. */
  name?: string;
  /** Text direction is retained for future RTL UI support. */
  direction?: "ltr" | "rtl";
  /** Flat dot-key → translated string map. */
  strings: Record<string, string>;
}

export interface GameLocalizationSettings {
  version: typeof GAME_I18N_VERSION;
  /** `device` uses the player's browser/device language when available. */
  localeMode: GameLocaleMode;
  /** Project's guaranteed default locale. */
  defaultLocale: string;
  /** Fallback used when a key is missing from the requested locale. */
  fallbackLocale: string;
  /** Locale used by the editor canvas preview. */
  previewLocale: string;
  languages: GameLanguageFile[];
}

export interface LanguageFileParseSuccess {
  ok: true;
  file: GameLanguageFile;
}

export interface LanguageFileParseFailure {
  ok: false;
  error: string;
}

export type LanguageFileParseResult = LanguageFileParseSuccess | LanguageFileParseFailure;

const LOCALE_PATTERN = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
const RTL_LANGUAGES = new Set(["ar", "fa", "he", "ur"]);

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function asStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const cleanKey = String(key).trim();
    // Protect object/prototype keys and avoid accidental giant/blank entries.
    if (!cleanKey || cleanKey === "__proto__" || cleanKey === "prototype" || cleanKey === "constructor") continue;
    if (typeof raw === "string") result[cleanKey] = raw;
    else if (typeof raw === "number" || typeof raw === "boolean") result[cleanKey] = String(raw);
  }
  return result;
}

/** Canonicalize a BCP-47-ish locale without requiring Intl support. */
export function normalizeGameLocale(value: unknown, fallback = "en"): string {
  const raw = String(value || "").trim().replace(/_/g, "-");
  if (!raw || !LOCALE_PATTERN.test(raw)) return fallback;
  try {
    if (typeof Intl !== "undefined" && typeof Intl.getCanonicalLocales === "function") {
      return Intl.getCanonicalLocales(raw)[0] || fallback;
    }
  } catch {
    // Fall through to the predictable lightweight normalization below.
  }
  const parts = raw.split("-");
  return [parts[0].toLowerCase(), ...parts.slice(1).map((part) => part.length === 2 ? part.toUpperCase() : part)].join("-");
}

export function localeBase(locale: string): string {
  return normalizeGameLocale(locale).split("-")[0].toLowerCase();
}

export function defaultGameLanguageFile(locale = "en", name?: string): GameLanguageFile {
  const normalized = normalizeGameLocale(locale);
  return {
    format: GAME_I18N_FORMAT,
    version: GAME_I18N_VERSION,
    locale: normalized,
    name: name?.trim() || normalized,
    direction: RTL_LANGUAGES.has(localeBase(normalized)) ? "rtl" : "ltr",
    strings: {},
  };
}

export function createDefaultGameLocalization(): GameLocalizationSettings {
  const english = defaultGameLanguageFile("en", "English");
  return {
    version: GAME_I18N_VERSION,
    localeMode: "device",
    defaultLocale: "en",
    fallbackLocale: "en",
    previewLocale: "en",
    languages: [english],
  };
}

/**
 * Safely migrate/normalize project data from older projects. No existing text is
 * discarded; duplicate language files are merged with the later file winning.
 */
export function normalizeGameLocalization(value: unknown): GameLocalizationSettings {
  const fallback = createDefaultGameLocalization();
  if (!value || typeof value !== "object") return fallback;
  const raw = value as Partial<GameLocalizationSettings> & { locales?: unknown; files?: unknown };
  const sourceLanguages = Array.isArray(raw.languages)
    ? raw.languages
    : Array.isArray(raw.locales)
      ? raw.locales
      : Array.isArray(raw.files)
        ? raw.files
        : [];

  const languageMap = new Map<string, GameLanguageFile>();
  for (const source of sourceLanguages) {
    if (!source || typeof source !== "object") continue;
    const item = source as Partial<GameLanguageFile> & { translations?: unknown; code?: unknown };
    const locale = normalizeGameLocale(item.locale || item.code, "");
    if (!locale) continue;
    const incoming: GameLanguageFile = {
      format: GAME_I18N_FORMAT,
      version: Number(item.version) || GAME_I18N_VERSION,
      locale,
      name: typeof item.name === "string" && item.name.trim() ? item.name.trim() : locale,
      direction: item.direction === "rtl" ? "rtl" : "ltr",
      strings: asStringRecord(item.strings || item.translations),
    };
    const current = languageMap.get(locale);
    languageMap.set(locale, current
      ? { ...current, ...incoming, strings: { ...current.strings, ...incoming.strings } }
      : incoming);
  }

  const languages = [...languageMap.values()];
  if (languages.length === 0) languages.push(...fallback.languages);

  const hasLocale = (locale: string) => languages.some((file) => file.locale === locale);
  const initialDefault = normalizeGameLocale(raw.defaultLocale, languages[0].locale);
  const defaultLocale = hasLocale(initialDefault) ? initialDefault : languages[0].locale;
  const initialFallback = normalizeGameLocale(raw.fallbackLocale, defaultLocale);
  const fallbackLocale = hasLocale(initialFallback) ? initialFallback : defaultLocale;
  const initialPreview = normalizeGameLocale(raw.previewLocale, defaultLocale);
  const previewLocale = hasLocale(initialPreview) ? initialPreview : defaultLocale;

  return {
    version: GAME_I18N_VERSION,
    localeMode: raw.localeMode === "default" ? "default" : "device",
    defaultLocale,
    fallbackLocale,
    previewLocale,
    languages,
  };
}

/** Resolve an exact locale, a matching language base, or the configured fallback. */
export function resolveGameLocale(
  settings: GameLocalizationSettings | undefined | null,
  requestedLocale?: string | null,
): string {
  const normalized = normalizeGameLocalization(settings);
  const requested = normalizeGameLocale(requestedLocale, "");
  const candidates = [
    requested,
    requested ? localeBase(requested) : "",
    normalized.defaultLocale,
    localeBase(normalized.defaultLocale),
    normalized.fallbackLocale,
    localeBase(normalized.fallbackLocale),
  ].filter(Boolean);

  for (const candidate of candidates) {
    const exact = normalized.languages.find((file) => file.locale.toLowerCase() === candidate.toLowerCase());
    if (exact) return exact.locale;
    const base = localeBase(candidate);
    const baseMatch = normalized.languages.find((file) => localeBase(file.locale) === base);
    if (baseMatch) return baseMatch.locale;
  }
  return normalized.languages[0]?.locale || "en";
}

/** Select locale at game startup according to Game Settings. */
export function resolveInitialGameLocale(
  settings: GameLocalizationSettings | undefined | null,
  deviceLocale?: string | null,
): string {
  const normalized = normalizeGameLocalization(settings);
  const requested = normalized.localeMode === "device" ? deviceLocale : normalized.defaultLocale;
  return resolveGameLocale(normalized, requested || normalized.defaultLocale);
}

function substitute(text: string, variables?: Record<string, unknown>): string {
  if (!variables) return text;
  return text.replace(/\{([A-Za-z0-9_.-]+)\}/g, (full, key) =>
    Object.prototype.hasOwnProperty.call(variables, key) ? String(variables[key]) : full,
  );
}

/**
 * Translate one game key. Fallback priority:
 * requested locale → configured fallback locale → default locale → supplied
 * fallback text → the key itself.
 */
export function translateGameText(
  settings: GameLocalizationSettings | undefined | null,
  key: string,
  requestedLocale?: string | null,
  fallbackText?: string,
  variables?: Record<string, unknown>,
): string {
  const cleanKey = String(key || "").trim();
  if (!cleanKey) return substitute(String(fallbackText || ""), variables);
  const normalized = normalizeGameLocalization(settings);
  const activeLocale = resolveGameLocale(normalized, requestedLocale);
  const candidates = [
    activeLocale,
    normalized.fallbackLocale,
    normalized.defaultLocale,
  ];
  for (const locale of candidates) {
    const pack = normalized.languages.find((file) => file.locale === resolveGameLocale(normalized, locale));
    const text = pack?.strings?.[cleanKey];
    if (typeof text === "string") return substitute(text, variables);
  }
  return substitute(fallbackText === undefined ? cleanKey : String(fallbackText), variables);
}

export function hasGameTranslation(
  settings: GameLocalizationSettings | undefined | null,
  key: string,
  requestedLocale?: string | null,
): boolean {
  const cleanKey = String(key || "").trim();
  if (!cleanKey) return false;
  const normalized = normalizeGameLocalization(settings);
  const locale = resolveGameLocale(normalized, requestedLocale);
  const pack = normalized.languages.find((file) => file.locale === locale);
  return typeof pack?.strings?.[cleanKey] === "string";
}

export function upsertGameLanguageFile(
  settings: GameLocalizationSettings | undefined | null,
  file: GameLanguageFile,
): GameLocalizationSettings {
  const normalized = normalizeGameLocalization(settings);
  const locale = normalizeGameLocale(file.locale);
  const nextFile: GameLanguageFile = {
    ...defaultGameLanguageFile(locale, file.name),
    ...clone(file),
    format: GAME_I18N_FORMAT,
    version: GAME_I18N_VERSION,
    locale,
    strings: asStringRecord(file.strings),
  };
  const index = normalized.languages.findIndex((entry) => entry.locale === locale);
  const languages = [...normalized.languages];
  if (index >= 0) {
    // Import replaces the file intentionally — export/import is a safe edit loop.
    languages[index] = nextFile;
  } else {
    languages.push(nextFile);
  }
  return normalizeGameLocalization({ ...normalized, languages });
}

export function removeGameLanguageFile(
  settings: GameLocalizationSettings | undefined | null,
  locale: string,
): GameLocalizationSettings {
  const normalized = normalizeGameLocalization(settings);
  const target = resolveGameLocale(normalized, locale);
  const languages = normalized.languages.filter((file) => file.locale !== target);
  // Keep one editable language file so a project always has a valid locale.
  if (languages.length === 0) return createDefaultGameLocalization();
  return normalizeGameLocalization({
    ...normalized,
    languages,
    defaultLocale: normalized.defaultLocale === target ? languages[0].locale : normalized.defaultLocale,
    fallbackLocale: normalized.fallbackLocale === target ? languages[0].locale : normalized.fallbackLocale,
    previewLocale: normalized.previewLocale === target ? languages[0].locale : normalized.previewLocale,
  });
}

export function parseGameLanguageFile(input: string | unknown): LanguageFileParseResult {
  let data: unknown = input;
  if (typeof input === "string") {
    try {
      data = JSON.parse(input);
    } catch {
      return { ok: false, error: "Fail JSON tidak sah. Pastikan fail i18 ialah JSON yang lengkap." };
    }
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, error: "Fail i18 mesti berupa objek JSON." };
  }

  const raw = data as Partial<GameLanguageFile> & { translations?: unknown; code?: unknown };
  if (raw.format && raw.format !== GAME_I18N_FORMAT) {
    return { ok: false, error: `Format fail tidak disokong: ${String(raw.format)}.` };
  }
  const locale = normalizeGameLocale(raw.locale || raw.code, "");
  if (!locale) return { ok: false, error: "Fail i18 memerlukan locale BCP-47, contohnya en, ms-MY atau id." };
  const strings = asStringRecord(raw.strings || raw.translations);
  if (Object.keys(strings).length === 0) {
    return { ok: false, error: "Fail i18 tidak mempunyai objek strings/translations yang sah." };
  }

  return {
    ok: true,
    file: {
      format: GAME_I18N_FORMAT,
      version: GAME_I18N_VERSION,
      locale,
      name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : locale,
      direction: raw.direction === "rtl" ? "rtl" : "ltr",
      strings,
    },
  };
}

export function stringifyGameLanguageFile(file: GameLanguageFile): string {
  const clean = {
    format: GAME_I18N_FORMAT,
    version: GAME_I18N_VERSION,
    locale: normalizeGameLocale(file.locale),
    name: file.name || normalizeGameLocale(file.locale),
    direction: file.direction === "rtl" ? "rtl" : "ltr",
    strings: asStringRecord(file.strings),
  };
  return `${JSON.stringify(clean, null, 2)}\n`;
}
