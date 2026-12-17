import { describe, expect, it } from "vitest";
import { extractRuntimeStamp } from "./exportRuntimeStamp";

describe("extractRuntimeStamp", () => {
  it("mengekstrak cap dengan git rev", () => {
    const js = `console.log("[Applet] runtime build: \${__EXPORT_BUILD__}");
var __EXPORT_BUILD__ = "build 2026-12-01 12:23 (fcfce5c)";`;
    expect(extractRuntimeStamp(js)).toBe("build 2026-12-01 12:23 (fcfce5c)");
  });

  it("mengekstrak cap tanpa git rev (build tanpa repo)", () => {
    const js = `var __EXPORT_BUILD__ = "build 2026-12-02 09:05";`;
    expect(extractRuntimeStamp(js)).toBe("build 2026-12-02 09:05");
  });

  it("pulangkan null untuk runtime pra-P10 (tanpa cap)", () => {
    const js = `var old = "build tanpa format masa"; console.log(old);`;
    expect(extractRuntimeStamp(js)).toBeNull();
  });

  it("mengesan cap pertama sahaja walaupun ada beberapa string 'build'", () => {
    const js = `var a="build 2026-11-05 13:26 (9e2b23e)", b="build 2099-01-01 00:00 (abcdef0)";`;
    expect(extractRuntimeStamp(js)).toBe("build 2026-11-05 13:26 (9e2b23e)");
  });
});
