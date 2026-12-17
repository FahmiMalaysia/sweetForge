/**
 * i18n types — shared type definitions untuk internationalization module.
 */

/** Editor-interface language code. Built-ins: en, ms, id, es. */
export type Language = string;

export const EDITOR_I18N_FORMAT = "applet-engine-editor-i18n";
export const EDITOR_I18N_VERSION = 1;

export interface EditorLanguagePack {
  format: typeof EDITOR_I18N_FORMAT;
  version: number;
  locale: Language;
  name?: string;
  strings: Record<string, string>;
}

export interface EditorLanguageOption {
  locale: Language;
  name: string;
  builtIn: boolean;
}

/**
 * Translation entry — setiap key boleh ada 4 bahasa.
 * `en` wajib (default fallback). Lain-lain optional.
 */
export interface TranslationEntry {
  en: string;
  ms?: string;
  id?: string;
  es?: string;
}

export type TranslationDict = Record<string, TranslationEntry>;
