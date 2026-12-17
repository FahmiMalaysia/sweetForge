export async function compressImage(file: File, maxBytes = 100000): Promise<string> {
  return new Promise((resolve, reject) => {
    // If it's not an image or SVG, just read as data url natively
    if (!file.type.startsWith('image/') || file.type.includes('svg')) {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target?.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const originalDataUrl = e.target?.result as string;
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        // Max dimension scaling down
        const MAX_DIM = 1024;
        if (width > MAX_DIM || height > MAX_DIM) {
          if (width > height) {
            height *= MAX_DIM / width;
            width = MAX_DIM;
          } else {
            width *= MAX_DIM / height;
            height = MAX_DIM;
          }
        }

        canvas.width = Math.max(1, Math.floor(width));
        canvas.height = Math.max(1, Math.floor(height));
        const ctx = canvas.getContext('2d', { alpha: true });
        if (!ctx) {
          resolve(originalDataUrl);
          return;
        }

        try {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          // WebP's lossy encoder can alter transparent-edge alpha and create
          // colored fringes around PNG sprites in exported/published games.
          // Keep any image with non-opaque pixels lossless as PNG; only fully
          // opaque images are eligible for lossy WebP compression.
          const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let hasTransparency = false;
          for (let i = 3; i < pixels.length; i += 4) {
            if (pixels[i] < 255) {
              hasTransparency = true;
              break;
            }
          }
          const dataUrl = hasTransparency
            ? canvas.toDataURL('image/png')
            : canvas.toDataURL('image/webp', 0.6);
          resolve(dataUrl);
        } catch {
          // If pixel inspection or encoding is unavailable (for example, a
          // browser denies canvas access), preserve the source bytes instead
          // of risking a flattened/opaque export.
          resolve(originalDataUrl);
        }
      };
      img.onerror = () => resolve(originalDataUrl);
      img.src = originalDataUrl;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
