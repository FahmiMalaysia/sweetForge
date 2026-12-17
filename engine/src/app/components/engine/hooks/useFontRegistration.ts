"use client";

import { useEffect, useRef } from "react";

export interface RuntimeFontAsset {
  family: string;
  url: string;
}

/** Register imported font assets once for editor and Run Preview rendering. */
export function useFontRegistration(fonts: RuntimeFontAsset[]) {
  const registeredRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    for (const font of fonts || []) {
      if (!font.family || !font.url) continue;
      if (registeredRef.current.has(font.family)) continue;
      
      try {
        const face = new FontFace(font.family, `url(${font.url})`);
        registeredRef.current.add(font.family);
        face.load()
          .then(() => {
            document.fonts.add(face);
            console.log(`[FontRegistration] Successfully registered font face: ${font.family}`);
          })
          .catch((err) => {
            registeredRef.current.delete(font.family);
            console.warn(`[FontRegistration] Failed to load font face ${font.family}:`, err);
          });
      } catch (err) {
        console.warn(`[FontRegistration] Failed to create font face ${font.family}:`, err);
      }
    }
  }, [fonts]);
}
