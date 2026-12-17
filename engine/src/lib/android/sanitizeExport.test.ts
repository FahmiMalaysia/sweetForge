/**
 * Tests untuk sanitizeExport — security hardening APK export.
 * Laporan: nama projek boleh menyebabkan kod jalan pada komputer developer
 * (gradle Groovy injection, capacitor.config.ts ts-node execution, zip-slip).
 */
import { describe, it, expect } from "vitest";
import {
  sanitizePackageName,
  sanitizeAppName,
  sanitizeVersion,
  sanitizeVersionCode,
  sanitizeHexColor,
  sanitizeAdmobId,
  sanitizeOrientationLock,
  tsStringLiteral,
  shellSingleQuote,
} from "./sanitizeExport";

describe("sanitizePackageName", () => {
  it("terima package name sah", () => {
    expect(sanitizePackageName("com.example.mygame")).toBe("com.example.mygame");
    expect(sanitizePackageName("my.studio.game_2")).toBe("my.studio.game_2");
    expect(sanitizePackageName("  COM.Example  ")).toBe("com.example");
  });

  it("tolak Groovy/gradle injection", () => {
    // laporan: `" + Runtime.getRuntime().exec(...)` style
    const evil = 'com.x"; Runtime.getRuntime().exec("calc"); "';
    expect(sanitizePackageName(evil)).toBe("com.example.mygame");
  });

  it("tolak zip-slip path traversal", () => {
    expect(sanitizePackageName("../../etc/passwd")).toBe("com.example.mygame");
    expect(sanitizePackageName("com..evil")).toBe("com.example.mygame");
    expect(sanitizePackageName("com.evil;rm")).toBe("com.example.mygame");
  });

  it("tolak single segment & kosong", () => {
    expect(sanitizePackageName("justone")).toBe("com.example.mygame");
    expect(sanitizePackageName("")).toBe("com.example.mygame");
    expect(sanitizePackageName(undefined)).toBe("com.example.mygame");
  });
});

describe("sanitizeAppName", () => {
  it("buang control chars & newline (string literal TS tak boleh pecah)", () => {
    expect(sanitizeAppName("My\nGame'; evil(); //")).toBe("My Game'; evil(); //");
    expect(sanitizeAppName("A\u0000B")).toBe("A B");
  });
  it("fallback bila kosong", () => {
    expect(sanitizeAppName("")).toBe("My Game");
  });
  it("had panjang 80", () => {
    expect(sanitizeAppName("x".repeat(200)).length).toBe(80);
  });
});

describe("sanitizeVersion / versionCode", () => {
  it("terima 1.0.0 style, tolak injection", () => {
    expect(sanitizeVersion("1.2.3")).toBe("1.2.3");
    expect(sanitizeVersion('1.0"; exec("x"); "')).toBe("1.0.0");
    expect(sanitizeVersion("")).toBe("1.0.0");
  });
  it("versionCode integer positif", () => {
    expect(sanitizeVersionCode(5)).toBe(5);
    expect(sanitizeVersionCode("12")).toBe(12);
    expect(sanitizeVersionCode(NaN)).toBe(1);
    expect(sanitizeVersionCode(-4)).toBe(1);
  });
});

describe("sanitizeHexColor", () => {
  it("terima hex sah, tolak injection", () => {
    expect(sanitizeHexColor("#ff8800")).toBe("#ff8800");
    expect(sanitizeHexColor("#fff")).toBe("#fff");
    expect(sanitizeHexColor("#FF8800AA")).toBe("#FF8800AA");
    expect(sanitizeHexColor("red")).toBe("#1a1a1a");
    expect(sanitizeHexColor("'; drop table; //")).toBe("#1a1a1a");
  });
});

describe("sanitizeAdmobId", () => {
  it("whitelist format rasmi sahaja", () => {
    expect(sanitizeAdmobId("ca-app-pub-3940256099942544~3347511713", "app")).toBe(
      "ca-app-pub-3940256099942544~3347511713"
    );
    expect(sanitizeAdmobId("ca-app-pub-3940256099942544/6300978111", "unit")).toBe(
      "ca-app-pub-3940256099942544/6300978111"
    );
    expect(sanitizeAdmobId("x', evil: '", "app")).toBe("");
    expect(sanitizeAdmobId("ca-app-pub-1~2", "app")).toBe("");
  });
});

describe("sanitizeOrientationLock", () => {
  it("whitelist sahaja", () => {
    expect(sanitizeOrientationLock("landscape")).toBe("landscape");
    expect(sanitizeOrientationLock("portrait")).toBe("portrait");
    expect(sanitizeOrientationLock("auto")).toBe("fullSensor");
    expect(sanitizeOrientationLock('portrait"; x="')).toBe("fullSensor");
  });
});

describe("literal helpers", () => {
  it("tsStringLiteral escape JSON betul", () => {
    const evil = "x'; require('fs'); '";
    expect(JSON.parse(tsStringLiteral(evil))).toBe(evil);
    const backslash = "a\\b'c";
    expect(JSON.parse(tsStringLiteral(backslash))).toBe(backslash);
  });
  it("shellSingleQuote copy-paste safe", () => {
    expect(shellSingleQuote("My Game")).toBe("'My Game'");
    expect(shellSingleQuote("it's")).toBe("'it'\\''s'");
  });
});
