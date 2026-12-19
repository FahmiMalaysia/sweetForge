import { describe, expect, it } from "vitest";
import { SCRIPT_GUIDE_CHAPTERS } from "./ScriptingGuidePopup";
import {
  SCRIPT_ALL_FUNCTIONS,
  SCRIPT_EVENTS,
  SCRIPT_GLOBALS,
  SCRIPT_KEYWORDS,
  SCRIPT_METHODS,
  OBJECT_PROPERTIES,
  PROPERTY_GROUPS,
} from "@/lib/scriptApiRegistry";
import { createComponent, createUIControlConfig } from "@/lib/objectFactories";

const guideText = SCRIPT_GUIDE_CHAPTERS.flatMap((chapter) => [
  chapter.id,
  chapter.titleEn,
  chapter.titleMs,
  chapter.pitchEn,
  chapter.pitchMs,
  ...chapter.sections.flatMap((section) => [
    section.headingEn || "",
    section.headingMs || "",
    section.bodyEn || "",
    section.bodyMs || "",
    section.code || "",
  ]),
]).join("\n");

describe("Scripting Guide API coverage", () => {
  it("documents every registered function, event, global, keyword, and method", () => {
    for (const fn of SCRIPT_ALL_FUNCTIONS) expect(guideText, `function ${fn.name}`).toContain(fn.name);
    for (const event of SCRIPT_EVENTS) expect(guideText, `event ${event.name}`).toContain(`on ${event.insertText}`);
    for (const global of SCRIPT_GLOBALS) expect(guideText, `global ${global.name}`).toContain(global.name);
    for (const keyword of SCRIPT_KEYWORDS) expect(guideText, `keyword ${keyword}`).toContain(keyword);
    for (const method of SCRIPT_METHODS) expect(guideText, `method ${method.target}.${method.name}`).toContain(`value.${method.name}`);
  });

  it("documents every object and component property", () => {
    for (const property of OBJECT_PROPERTIES) expect(guideText, `object property ${property.name}`).toContain(`self.${property.name}`);
    for (const [group, properties] of Object.entries(PROPERTY_GROUPS)) {
      for (const property of properties) expect(guideText, `${group}.${property.name}`).toContain(`self.${group}.${property.name}`);
    }
  });

  it("teaches valid compound conditions and previously hidden compatibility APIs", () => {
    expect(guideText).toContain("if kanan or kiri == True:");
    expect(guideText).toContain("if (kanan || kiri) == True:");
    expect(guideText).toContain("if g.po and g.jp == True:");
    expect(guideText).toContain("get_world_x");
    expect(guideText).toContain("position_obj");
    expect(guideText).toContain("screen_space");
    expect(guideText).toContain('create("localStorage.EnemyTemplate")');
  });

  it("covers every schema field of the UI control and component defaults", () => {
    // "Apa yang wujud di Properties itulah yang script boleh kawal" —
    // setiap field schema MESTI ada entri dalam PROPERTY_GROUPS supaya
    // ia boleh dikawal melalui kod (ui_control/sprite/text/... dan
    // set_property). Bila field baharu ditambah pada schema/factory,
    // test ini GAGAL sehingga entri registry didaftarkan.
    const uiConfig = createUIControlConfig("toggle");
    const uiNames = new Set(PROPERTY_GROUPS.uiControl.map((p) => p.name));
    for (const key of Object.keys(uiConfig)) {
      expect(uiNames.has(key), `uiControl.${key} mesti didaftarkan dalam PROPERTY_GROUPS`).toBe(true);
    }
    const transformSample = { x: 0, y: 0, sX: 1, sY: 1, rot: 0, opacity: 1, z: 0, ui: false, anchor: "free", visible: true };
    const transformNames = new Set(PROPERTY_GROUPS.transform.map((p) => p.name));
    for (const key of Object.keys(transformSample)) {
      expect(transformNames.has(key), `transform.${key} mesti didaftarkan dalam PROPERTY_GROUPS`).toBe(true);
    }
    const groupByType: Record<string, string> = {
      sprite: "sprite",
      rigidbody: "rigidbody",
      collision: "collision",
      text: "text",
      animation: "animation",
    };
    for (const [type, group] of Object.entries(groupByType)) {
      const comp = createComponent(type as any);
      const names = new Set(PROPERTY_GROUPS[group].map((p) => p.name));
      for (const key of Object.keys(comp)) {
        if (key === "id" || key === "type") continue;
        expect(names.has(key), `${group}.${key} mesti didaftarkan dalam PROPERTY_GROUPS`).toBe(true);
      }
    }
  });

  it("documents the logical resolution switch syntax and keeps it separate from device orientation lock", () => {
    const resolution = SCRIPT_GUIDE_CHAPTERS.find((chapter) => chapter.id === "resolution");
    expect(resolution).toBeDefined();
    const text = [resolution?.pitchEn, resolution?.pitchMs, ...(resolution?.sections.flatMap((section) => [
      section.bodyEn,
      section.bodyMs,
      section.code,
    ]) || [])].join("\\n");
    expect(text).toContain('set_resolution_mode("portrait")');
    expect(text).toContain('set_resolution_mode("landscape")');
    expect(text).toContain("get_resolution_mode()");
    expect(text).toContain("orientation lock");
  });

  it("documents Ads/AdMob as a REAL native integration (APK) that stays fail-closed on web", () => {
    const ads = SCRIPT_GUIDE_CHAPTERS.find((chapter) => chapter.id === "ads");
    expect(ads).toBeDefined();
    const text = [ads?.pitchEn, ads?.pitchMs, ...(ads?.sections.flatMap((section) => [
      section.bodyEn,
      section.bodyMs,
      section.code,
    ]) || [])].join("\\n");
    // REAL plugin shipped in android-template (official Google Mobile Ads SDK)
    expect(text).toContain("AdMobPlugin.java");
    expect(text).toContain("play-services-ads");
    // Activation rules: APK + App ID → real ads; web → fail-closed
    expect(text).toContain("Game Settings → AdMob");
    expect(text).toContain("fail-closed");
    // The guide must not promise server-side ad campaigns or rewarded payouts
    expect(text).not.toMatch(/server|platform|campaign|token/i);
  });
});
