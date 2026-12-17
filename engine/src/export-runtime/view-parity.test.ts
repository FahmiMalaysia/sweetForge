// @vitest-environment happy-dom
/**
 * VIEW PARITY REGRESSION — kunci supaya "view dalam editor ≠ view dalam
 * export" tak berulang.
 *
 * Latar: ujian side-by-side (editor Run vs export index.html, 15 objek)
 * menemui 4 pencabulan:
 *
 *   1. CHILD sprite objectFit double-prefix `object-${resolveSpriteObjectFit()}`
 *      → class "object-object-contain" invalid → img default FILL (stretch).
 *      Editor nampak child image ter-sembur, export nampak CONTAIN.
 *      FIX: guna nilai helper terus (design view + RunPreview).
 *
 *   2. RunPreview ROOT loop tak semak opacity ≤ 0 → kotak warna kelihatan
 *      dalam Run walaupun opacity 0, tapi HILANG dalam export + design view.
 *      FIX: opacity ≤ 0 → backgroundColor transparent.
 *
 *   3. Export stage bg #181818 vs editor canvas #383838 — game tanpa
 *      background objek nampak gelap dalam export tapi kelabu dalam editor.
 *      FIX: .applet-stage background #383838.
 *
 *   4. .applet-message kosong MEREgang 628×698px bg 85% hitam menutup tengah
 *      skrin export (template CSS bottom:12px + runtime inline top:10px →
 *      top+bottom bukan-auto = stretch). Inilah punca utama "view export
 *      gelap/tak sama dengan editor". FIX: right/bottom auto + display:none
 *      bila kosong.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");

describe("VIEW PARITY — editor design vs RunPreview vs export runtime", () => {
  it("child sprite objectFit TIDAK double-prefix (design view + RunPreview)", () => {
    const appSrc = read("../app/components/GameEngineApp.tsx");
    const runSrc = read("../app/components/panels/RunPreview.tsx");

    // Kedua-dua fail TAK BOLEH ada corak double-prefix lagi.
    expect(appSrc).not.toMatch(/object-\$\{resolveSpriteObjectFit/);
    expect(runSrc).not.toMatch(/object-\$\{resolveSpriteObjectFit/);

    // Dan kedua-duanya mesti pass nilai helper TERUS pada SpriteVisual child.
    expect(appSrc).toMatch(/objectFit=\{resolveSpriteObjectFit\(childSprite\.stretch, forceChildFill\)\}/);
    expect(runSrc).toMatch(/objectFit=\{resolveSpriteObjectFit\(childSprite\.stretch, forceChildFill\)\}/);
  });

  it("RunPreview root loop semak opacity <= 0 → transparent bg", () => {
    const runSrc = read("../app/components/panels/RunPreview.tsx");
    // Root loop (obj) mesti ada guard opacity sebelum return bgColor.
    // Anchor pada `return bgColor;` — unik untuk root loop (child loop
    // return childBg).
    const rootStyle = runSrc.match(/backgroundColor: \(\(\) => \{[\s\S]{0,900}?return bgColor;[\s\S]{0,60}?\}\)\(\)/);
    expect(rootStyle).not.toBeNull();
    expect(rootStyle![0]).toContain("op <= 0");
    expect(rootStyle![0]).toContain('return "transparent"');
  });

  it("export stage bg = #383838 (sama macam editor canvas)", () => {
    const tpl = read("../lib/webExportClient.ts");
    expect(tpl).toMatch(/\.applet-stage\s*\{[^}]*background:\s*#383838/);
    // #181818 takkan kembali.
    expect(tpl).not.toMatch(/\.applet-stage\s*\{[^}]*#181818/);
  });

  it(".applet-message kosong TIDAK meregang jadi overlay hitam (boot DOM)", async () => {
    // Boot runtime sebenar dengan project 1 objek, pastikan div mesej
    // shrink-wrap + tersembunyi bila tiada output say()/print().
    const { StandaloneGame } = await import("@/export-runtime/entry");
    const project = {
      id: "msg-overlay-test",
      name: "MsgOverlay",
      resolutionMode: "landscape",
      assets: [],
      joysticks: [],
      animationClips: [],
      gameSettings: {
        appName: "MsgOverlay",
        packageName: "com.test.msg",
        version: "1.0.0",
        orientation: "landscape",
        displayMode: "cover",
        themeColor: "#000",
        startupSceneId: "s1",
      },
      scenes: [{
        id: "s1",
        name: "S",
        variables: [],
        objects: [{
          id: "o1",
          name: "O",
          type: "node",
          transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free", opacity: 1, ui: false, visible: true },
          components: [{ id: "o1-sp", type: "sprite", color: "#123456" }],
          children: [],
        }],
      }],
    };
    const pkg = { format: "applet-engine-game-package", version: 1, engineSchemaVersion: 1, project } as any;
    if (document.getElementById("app")) document.getElementById("app")!.remove();
    const root = document.createElement("div");
    root.id = "app";
    document.body.appendChild(root);
    const game = new StandaloneGame(pkg, root);
    game.start();
    const msg = root.querySelector(".applet-message") as HTMLElement;
    expect(msg).not.toBeNull();
    const r = msg.getBoundingClientRect();
    // Punca bug: div kosong meregang ~628×698 (top+bottom bukan-auto).
    expect(r.height).toBeLessThan(60);
    // display:none bila kosong — padding takkan tonjolkan pil hitam.
    expect(msg.style.display).toBe("none");
    // Dan cssText mesti neutral-kan bottom/right dari template CSS.
    expect(msg.style.cssText).toContain("bottom: auto");
    expect(msg.style.cssText).toContain("right: auto");
    // Bila ada mesej → papar; bila clear → sembunyi semula.
    (game as any).log("HELLO", "log");
    expect(msg.style.display).toBe("block");
    expect(msg.textContent).toBe("HELLO");
    game.stop();
    document.getElementById("app")!.remove();
  });
});
