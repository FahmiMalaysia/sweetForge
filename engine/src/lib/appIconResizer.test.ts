/**
 * Ujian appIconResizer — set mipmap icon DITANAM ke laluan res Android
 * yang betul supaya launcher phone guna icon dev, bukan icon default.
 * happy-dom/node tiada Image + canvas 2D sepenuhnya, jadi kedua-duanya
 * disuntik (fake loader + fake canvas yang balut Blob PNG kecil tetap).
 */
import { describe, it, expect } from "vitest";
import {
  buildMipmapIcons,
  MIPMAP_DENSITIES,
  mipmapFileNames,
} from "./appIconResizer";

const TINY_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4,
]);

function makeFakeCanvasFactory() {
  return () => {
    const canvas = {
      width: 0,
      height: 0,
      getContext: (_: string) => ({
        imageSmoothingEnabled: false,
        imageSmoothingQuality: "",
        clearRect: () => {},
        drawImage: () => {},
      }),
      toBlob: (cb: (b: Blob | null) => void) => {
        cb(new Blob([TINY_PNG as unknown as BlobPart], { type: "image/png" }));
      },
    };
    return canvas as unknown as HTMLCanvasElement;
  };
}

function makeFakeLoader() {
  return async () => ({ width: 512, height: 512 }) as unknown as HTMLImageElement;
}

const ICON = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==";

describe("buildMipmapIcons", () => {
  it("jana satu ic_launcher + ic_launcher_round bagi setiap density", async () => {
    const icons = await buildMipmapIcons(ICON, makeFakeCanvasFactory(), makeFakeLoader());
    // 5 density × 2 nama fail = 10 entri.
    expect(icons.length).toBe(MIPMAP_DENSITIES.length * mipmapFileNames().length);
    for (const d of MIPMAP_DENSITIES) {
      for (const name of mipmapFileNames()) {
        const hit = icons.find(
          (m) => m.relPath === `app/src/main/res/${d.dir}/${name}`,
        );
        expect(hit, `tiada ${d.dir}/${name}`).toBeTruthy();
      }
    }
  });

  it("semua blob PNG dan saiz canvas dilaraskan sebelum render", async () => {
    const seen: number[] = [];
    const factory = () => {
      const canvas: any = {
        getContext: (_: string) => ({
          imageSmoothingEnabled: false,
          imageSmoothingQuality: "",
          clearRect: () => {},
          drawImage: () => {},
        }),
        toBlob: (cb: (b: Blob | null) => void) => {
          cb(new Blob([TINY_PNG as unknown as BlobPart], { type: "image/png" }));
        },
      };
      // Rekod saiz yang dilaraskan — accessor width/height.
      return new Proxy(canvas, {
        set(target, prop, value) {
          if (prop === "width") seen.push(Number(value));
          target[prop] = value;
          return true;
        },
      }) as unknown as HTMLCanvasElement;
    };
    const icons = await buildMipmapIcons(ICON, factory, makeFakeLoader());
    expect(icons.length).toBeGreaterThan(0);
    const sizes = new Set(seen);
    for (const d of MIPMAP_DENSITIES) expect(sizes.has(d.size), `size ${d.size}`).toBe(true);
    for (const m of icons) expect(m.blob.type).toBe("image/png");
  });

  it("reject dengan mesej jelas bila appIcon kosong / bukan data URL", async () => {
    await expect(buildMipmapIcons("", makeFakeCanvasFactory(), makeFakeLoader())).rejects.toThrow(/appIcon kosong/);
    await expect(buildMipmapIcons("https://example.com/i.png", makeFakeCanvasFactory(), makeFakeLoader())).rejects.toThrow(/appIcon kosong/);
  });

  it("reject bila icon tidak boleh dimuat (loader gagal — onerror)", async () => {
    const brokenLoader = async () => {
      throw new Error("Icon Game Settings tidak boleh dimuat (data URL tidak sah)");
    };
    await expect(
      buildMipmapIcons("data:image/png;base64,XXXX", makeFakeCanvasFactory(), brokenLoader),
    ).rejects.toThrow(/tidak boleh dimuat/);
  });

  it("laluan mipmap sepadan dengan rujukan AndroidManifest (@mipmap/ic_launcher)", () => {
    // AndroidManifest template guna @mipmap/ic_launcher + @mipmap/ic_launcher_round
    // → fail mesti app/src/main/res/mipmap-*/ic_launcher[_round].png.
    for (const d of MIPMAP_DENSITIES) {
      expect(d.dir.startsWith("mipmap-")).toBe(true);
      expect([48, 72, 96, 144, 192]).toContain(d.size);
    }
  });
});
