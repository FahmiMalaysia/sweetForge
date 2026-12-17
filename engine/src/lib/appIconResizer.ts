/**
 * appIconResizer.ts — jana set launcher icon Android daripada icon Game
 * Settings (base64 data URL) untuk DITANAM TERUS ke fail android masa
 * Export ("tanam ke plugin file android").
 *
 * Output: satu ikon ic_launcher.png (+ ic_launcher_round.png, Android
 * memMask-nya sendiri) bagi setiap density mipmap standard:
 *   mdpi 48 / hdpi 72 / xhdpi 96 / xxhdpi 144 / xxxhdpi 192.
 *
 * Fail-fail ini ditulis ke android-override/app/src/main/res/mipmap-x/
 * (setiap folder density) dalam ZIP export — bila dev merge
 * android-override/ ke atas android/
 * (atau penukar ZIP→APK membacanya), launcher phone terus menunjukkan
 * icon dev, bukan icon default Capacitor.
 *
 * Resize berlaku dalam browser melalui <canvas> (high-quality downscale).
 * `createCanvas` boleh disuntik untuk ujian (happy-dom tiada canvas 2D).
 */

export interface MipmapDensity {
  /** Nama folder res Android, cth "mipmap-xhdpi". */
  dir: string;
  /** Saiz petak ikon dalam px untuk density ini. */
  size: number;
}

export const MIPMAP_DENSITIES: readonly MipmapDensity[] = [
  { dir: "mipmap-mdpi", size: 48 },
  { dir: "mipmap-hdpi", size: 72 },
  { dir: "mipmap-xhdpi", size: 96 },
  { dir: "mipmap-xxhdpi", size: 144 },
  { dir: "mipmap-xxxhdpi", size: 192 },
];

export interface MipmapIcon {
  /** Laluan relatif DALAM folder android-override/. */
  relPath: string;
  blob: Blob;
}

/** Nama fail res bagi satu density — ic_launcher + ic_launcher_round. */
export function mipmapFileNames(): string[] {
  return ["ic_launcher.png", "ic_launcher_round.png"];
}

/**
 * Muat HTMLImageElement daripada data URL. Reject jika data URL rosak.
 */
function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Icon Game Settings tidak boleh dimuat (data URL tidak sah)"));
    img.src = dataUrl;
  });
}

/**
 * Resize ke petak `size` px dan pulangkan PNG Blob. `createCanvas`
 * disuntik dalam ujian; default = document.createElement("canvas").
 */
async function renderSize(
  img: HTMLImageElement,
  size: number,
  createCanvas?: () => HTMLCanvasElement | null,
): Promise<Blob> {
  const canvas = createCanvas
    ? createCanvas()
    : document.createElement("canvas");
  if (!canvas) throw new Error("Canvas tidak tersedia");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context tidak tersedia");
  // Alpha kekal (icon boleh berbentuk bukan petak); smoothing untuk
  // downscale berkualiti tinggi (512 → 48 px).
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(img, 0, 0, size, size);
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("canvas.toBlob gagal"));
    }, "image/png");
  });
}

/**
 * Jana semua mipmap icon daripada satu data URL icon. Kalau `dataUrl`
 * kosong/tidak sah, exception dibaling — pemanggil tangkap dan export
 * terus TANPA icon android (tiada kegagalan export disebabkan icon).
 *
 * `createCanvas` / `loadImageFn` boleh disuntik untuk ujian (env node
 * vitest tiada Image/canvas 2D).
 */
export async function buildMipmapIcons(
  appIconDataUrl: string,
  createCanvas?: () => HTMLCanvasElement | null,
  loadImageFn?: (dataUrl: string) => Promise<HTMLImageElement>,
): Promise<MipmapIcon[]> {
  if (!appIconDataUrl || !appIconDataUrl.startsWith("data:")) {
    throw new Error("appIcon kosong — tiada icon untuk ditanam");
  }
  const img = await (loadImageFn ? loadImageFn(appIconDataUrl) : loadImage(appIconDataUrl));
  const out: MipmapIcon[] = [];
  for (const { dir, size } of MIPMAP_DENSITIES) {
    const blob = await renderSize(img, size, createCanvas);
    for (const name of mipmapFileNames()) {
      out.push({ relPath: `app/src/main/res/${dir}/${name}`, blob });
    }
  }
  return out;
}

/**
 * Normalkan mana-mana data URL image (webp/jpeg/png) kepada **PNG** data URL
 * melalui canvas — PENTING: Game Settings menyimpan icon sebagai WebP, dan
 * penukar ZIP→APK hanya terima PNG magic (0x89PNG) untuk launcher icon.
 * Pulangkan null bila browser gagal decode. `createCanvas` boleh disuntik
 * untuk ujian.
 */
export async function toPngDataUrl(
  dataUrl: string,
  createCanvas?: () => HTMLCanvasElement | null,
): Promise<string | null> {
  if (!dataUrl || !dataUrl.startsWith("data:")) return null;
  let img: HTMLImageElement;
  try {
    img = await loadImage(dataUrl);
  } catch {
    return null;
  }
  const w = img.naturalWidth || 512;
  const h = img.naturalHeight || 512;
  const canvas = createCanvas ? createCanvas() : document.createElement("canvas");
  if (!canvas) return null;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error("canvas.toBlob gagal"));
    }, "image/png");
  });
  return await new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || "") || null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}
