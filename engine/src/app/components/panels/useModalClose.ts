"use client";
/**
 * useModalClose — behavior tutup modal yang konsisten pada SEMUA platform,
 * termasuk Chrome/Android:
 *
 * 1. ESC key tutup modal (desktop).
 * 2. Blur active element bila modal buka — fix Chrome/Android di mana
 *    native <select> dropdown kelihatan "melekat" / overlay susun atur jadi
 *    pelik bila modal dibuka/ditutup semasa element berfokus.
 * 3. Return handler `backdropClose` untuk outer backdrop (tap luar = tutup)
 *    dan `stopProp` untuk inner card (tap dalam = jangan tutup).
 *
 * FIX: Guna ref untuk onClose supaya effect tak re-run setiap render
 * sebab inline arrow function onChange. Sebelum ni, onClose dalam
 * dependency array menyebabkan effect re-run + blur setiap render,
 * yang boleh ganggu interaksi dengan modal (focus loss).
 */
import { useEffect, useCallback, useRef } from "react";

export function useModalClose(open: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  // Keep the latest callback without mutating a ref during render.
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    // Blur apa-apa element berfokus (native select, input) supaya dropdown
    // native Chrome/Android tak melekat selepas modal dibuka.
    if (
      typeof document !== "undefined" &&
      document.activeElement instanceof HTMLElement
    ) {
      document.activeElement.blur();
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        onCloseRef.current();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open]);

  const backdropClose = useCallback(() => {
    if (
      typeof document !== "undefined" &&
      document.activeElement instanceof HTMLElement
    ) {
      document.activeElement.blur();
    }
    onCloseRef.current();
  }, []);

  const stopProp = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
  }, []);

  return { backdropClose, stopProp };
}
