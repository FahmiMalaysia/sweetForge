import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import FontFamilyField, { ENGINE_FONT_FAMILIES } from "./FontFamilyField";

describe("FontFamilyField", () => {
  it("renders a native dropdown with Engine fonts, Installed fonts, and Import option", () => {
    const html = renderToStaticMarkup(
      <FontFamilyField
        value="PixelFont"
        fonts={[{ id: "f1", name: "Pixel Font", family: "PixelFont", url: "data:font/woff2;base64,AA==", format: "woff2" }]}
        onChange={vi.fn()}
        onImport={vi.fn()}
      />,
    );
    expect(html).toContain("<select");
    expect(html).not.toContain("<input");
    expect(html).toContain("Engine");
    expect(html).toContain("Installed (1)");
    expect(html).toContain("Pixel Font");
    expect(html).toContain("Import font");
    for (const f of ENGINE_FONT_FAMILIES.slice(0, 3)) {
      expect(html).toContain(f.label);
    }
  });

  it("preserves unknown legacy font names as a custom option", () => {
    const html = renderToStaticMarkup(
      <FontFamilyField value="LegacyFontXYZ" fonts={[]} onChange={vi.fn()} />,
    );
    expect(html).toContain("LegacyFontXYZ (custom)");
  });
});
