/**
 * Capacitor-aware file saving.
 *
 * In a plain browser, we trigger a normal `<a download>` download.
 * In a Capacitor app (APK), the WebView is sandboxed so we bridge to
 * native via Capacitor Filesystem + Share plugins.
 *
 * FIX (ANDROID SCOPED STORAGE): Android 10+ (API 29+) menggunakan scoped
 * storage yang menyekat akses terus ke /sdcard/Download. Sebelum ni
 * `Directory.External` gagal pada sesetengah Android (Xiaomi, Oppo, Samsung).
 *
 * Sekarang strategy baru:
 *   1. Cuba `Directory.Cache` (selalu boleh, app-private) → kemudian Share
 *   2. Kalau Cache gagal, cuba `Directory.Documents`
 *   3. Kalau semua gagal, guna Share sahaja dengan base64 data URL
 *   4. Browser fallback: `<a download>` biasa
 *
 * Native Share sheet membenarkan user simpan ke mana-mana folder (Downloads,
 * Documents, Drive, dll) tanpa perlu permission tambahan.
 */

export function isNativeCapacitor(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } };
  return !!w.Capacitor?.isNativePlatform?.();
}

/**
 * URL of the game-player route for the current platform.
 *
 * FIX (PLAY LIKE EXPORT IN APK):
 * -------------------------------
 * On the web we can use the clean Next.js route "/play". Inside the APK,
 * Capacitor's WebViewLocalServer (html5mode=true by default) serves
 * index.html — the EDITOR — for every extension-less path, so an iframe
 * pointing at /play loaded the editor homepage instead of the player.
 *
 * In native we therefore address the route by its literal exported file
 * name "play.html" (relative → resolves against the WebView origin root,
 * e.g. http://localhost/play.html). Paths that contain a "." are always
 * served as real files by WebViewLocalServer, and Capacitor still injects
 * its native bridge into .html responses, so the player page behaves
 * exactly like the /play route on the web. Works fully offline.
 *
 * @param query Optional query string WITHOUT the leading "?".
 */
export function getPlayPlayerUrl(query?: string): string {
  const base = isNativeCapacitor() ? "play.html" : "/play";
  return query ? `${base}?${query}` : base;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string | null;
      if (typeof result === "string") resolve(result.split(",")[1] ?? "");
      else reject(new Error("Failed to read blob."));
    };
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read blob."));
    reader.readAsDataURL(blob);
  });
}

/** Convert blob to data URL for Share API (fallback when Filesystem fails). */
function blobToDataURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read blob."));
    reader.readAsDataURL(blob);
  });
}

/** Trigger a plain browser download (works when not running inside a WebView). */
function saveBlobBrowser(blob: Blob, filename: string): { ok: boolean; method: "browser"; message: string } {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
  return { ok: true, method: "browser", message: filename };
}

export interface SaveBlobResult {
  ok: boolean;
  method: "capacitor" | "capacitor-share" | "capacitor-fallback" | "browser";
  message: string;
}

/**
 * Save `blob` to the device.
 *
 * Strategy untuk APK (Capacitor):
 *   1. Cuba tulis ke Cache directory (app-private, selalu boleh)
 *   2. Share native share sheet — user boleh pilih simpan ke Downloads, Drive, dll
 *   3. Kalau Filesystem gagal, Share dengan data URL terus
 *
 * Untuk web: guna `<a download>` biasa.
 */
export async function saveBlob(blob: Blob, filename: string): Promise<SaveBlobResult> {
  if (isNativeCapacitor()) {
    const { Filesystem, Directory } = await import("@capacitor/filesystem");
    const { Share } = await import("@capacitor/share");

    // Cuba tulis ke Cache directory (app-private, selalu boleh tanpa permission).
    // Kemudian guna native Share supaya user boleh pilih destinasi.
    let writeUri: string | null = null;
    try {
      const base64 = await blobToBase64(blob);
      const writeResult = await Filesystem.writeFile({
        path: filename,
        data: base64,
        directory: Directory.Cache,
        recursive: true,
      });
      writeUri = writeResult.uri;
    } catch (err) {
      console.warn("[saveBlob] Cache write failed, will try data URL share:", err);
    }

    // Cuba Documents directory sebagai fallback (kadang-kadang boleh pada Android lama).
    if (!writeUri) {
      try {
        const base64 = await blobToBase64(blob);
        const writeResult = await Filesystem.writeFile({
          path: filename,
          data: base64,
          directory: Directory.Documents,
          recursive: true,
        });
        writeUri = writeResult.uri;
      } catch (err) {
        console.warn("[saveBlob] Documents write failed:", err);
      }
    }

    // Native Share — jika ada URI, share file; kalau tak, share sebagai data URL.
    try {
      if (writeUri) {
        await Share.share({
          title: filename,
          text: `Export: ${filename}`,
          url: writeUri,
          dialogTitle: "Save or share export",
        });
        return { ok: true, method: "capacitor", message: filename };
      } else {
        // Fallback: convert ke data URL dan share terus (tak perlu Filesystem).
        const dataUrl = await blobToDataURL(blob);
        await Share.share({
          title: filename,
          text: `Export: ${filename}`,
          url: dataUrl,
          dialogTitle: "Save or share export",
        });
        return { ok: true, method: "capacitor-share", message: filename };
      }
    } catch (shareErr) {
      console.warn("[saveBlob] Share failed, falling back to browser download:", shareErr);
      // Last resort: browser download (kadang-kadang berfungsi dalam WebView)
      return { ...saveBlobBrowser(blob, filename), method: "capacitor-fallback" };
    }
  }

  return saveBlobBrowser(blob, filename);
}
