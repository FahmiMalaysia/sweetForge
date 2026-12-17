import { describe, expect, it } from "vitest";
import {
  createDefaultGameLocalization,
  parseGameLanguageFile,
  resolveInitialGameLocale,
  translateGameText,
  upsertGameLanguageFile,
} from "./gameI18n";

describe("game localization", () => {
  it("uses locale, named substitutions and fallback in a deterministic order", () => {
    let settings = createDefaultGameLocalization();
    settings = upsertGameLanguageFile(settings, {
      format: "applet-engine-game-i18n",
      version: 1,
      locale: "ms-MY",
      name: "Bahasa Melayu",
      strings: {
        "menu.play": "Main",
        "hud.coins": "Syiling: {count}",
      },
    });

    expect(translateGameText(settings, "menu.play", "ms", "Play")).toBe("Main");
    expect(translateGameText(settings, "hud.coins", "ms-MY", "Coins: {count}", { count: 12 })).toBe("Syiling: 12");
    expect(translateGameText(settings, "missing.key", "ms", "Fallback")).toBe("Fallback");
  });

  it("accepts a portable JSON file and resolves a matching device locale", () => {
    const parsed = parseGameLanguageFile(JSON.stringify({
      format: "applet-engine-game-i18n",
      version: 1,
      locale: "id",
      name: "Bahasa Indonesia",
      strings: { "menu.play": "Main" },
    }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    let settings = createDefaultGameLocalization();
    settings = upsertGameLanguageFile(settings, parsed.file);
    expect(resolveInitialGameLocale(settings, "id-ID")).toBe("id");
  });
});
