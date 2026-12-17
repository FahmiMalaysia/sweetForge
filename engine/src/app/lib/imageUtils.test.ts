import { afterEach, describe, expect, it, vi } from "vitest";
import { compressImage } from "./imageUtils";

describe("compressImage alpha preservation", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function installBrowserMocks(alphaValues: number[]) {
    const context = {
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({
        data: new Uint8ClampedArray(alphaValues.flatMap((alpha) => [20, 40, 60, alpha])),
      })),
    };
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => context),
      toDataURL: vi.fn((mime: string) => `data:${mime};base64,encoded`),
    };

    class MockFileReader {
      result: string | null = null;
      onload: ((event: any) => void) | null = null;
      onerror: ((event: any) => void) | null = null;

      readAsDataURL() {
        this.result = "data:image/png;base64,source";
        this.onload?.({ target: { result: this.result } });
      }
    }

    class MockImage {
      width = 2;
      height = 1;
      onload: ((event?: any) => void) | null = null;
      onerror: ((event?: any) => void) | null = null;
      private source = "";

      set src(value: string) {
        this.source = value;
        queueMicrotask(() => this.onload?.({ target: this }));
      }

      get src() {
        return this.source;
      }
    }

    vi.stubGlobal("FileReader", MockFileReader);
    vi.stubGlobal("Image", MockImage);
    vi.stubGlobal("document", {
      createElement: vi.fn(() => canvas),
    });

    return { canvas, context };
  }

  it("keeps any image with transparent pixels lossless as PNG", async () => {
    const { canvas } = installBrowserMocks([255, 128, 0]);

    const result = await compressImage({ type: "image/png" } as File);

    expect(canvas.toDataURL).toHaveBeenCalledTimes(1);
    expect(canvas.toDataURL).toHaveBeenCalledWith("image/png");
    expect(result).toBe("data:image/png;base64,encoded");
  });

  it("uses WebP compression only for fully opaque images", async () => {
    const { canvas } = installBrowserMocks([255, 255]);

    const result = await compressImage({ type: "image/jpeg" } as File);

    expect(canvas.toDataURL).toHaveBeenCalledWith("image/webp", 0.6);
    expect(result).toBe("data:image/webp;base64,encoded");
  });
});
