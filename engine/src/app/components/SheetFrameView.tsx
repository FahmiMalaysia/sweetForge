"use client";

import React, { useEffect, useRef, useState } from "react";
import { sheetFrameInnerStyle, type SheetFrameRect } from "@/lib/spriteRender";

/**
 * Shared sprite-sheet frame renderer — "potong tanpa crop".
 *
 * Memaparkan SATU frame (sub-rectangle) daripada image sheet yang sama.
 * Tiada piksel diduplikasi: background-image rujuk url asal, jadi 1 image
 * dalam memori cukup untuk seluruh animasi. Guna di editor preview,
 * Animation Clip Editor, Sprite Sheet Cutter, dan SpriteVisual (Run).
 */

const sizeCache = new Map<string, { w: number; h: number }>();
const pending = new Map<string, Promise<{ w: number; h: number }>>();

/** Ukur saiz asal image sekali per url (cache dikongsi seluruh app). */
export function measureImageSize(url: string): Promise<{ w: number; h: number }> {
  const cached = sizeCache.get(url);
  if (cached) return Promise.resolve(cached);
  const inflight = pending.get(url);
  if (inflight) return inflight;
  const task = new Promise<{ w: number; h: number }>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const size = { w: img.naturalWidth || 0, h: img.naturalHeight || 0 };
      sizeCache.set(url, size);
      pending.delete(url);
      resolve(size);
    };
    img.onerror = () => {
      pending.delete(url);
      resolve({ w: 0, h: 0 });
    };
    img.src = url;
  });
  pending.set(url, task);
  return task;
}

/** Hook saiz asal image (0,0 semasa loading/gagal). */
export function useImageSize(url: string): { w: number; h: number } {
  const [size, setSize] = useState<{ w: number; h: number }>(() => sizeCache.get(url) || { w: 0, h: 0 });
  useEffect(() => {
    let alive = true;
    if (!url) {
      setSize({ w: 0, h: 0 });
      return;
    }
    const cached = sizeCache.get(url);
    if (cached) {
      setSize(cached);
      return;
    }
    measureImageSize(url).then((s) => {
      if (alive) setSize(s);
    });
    return () => {
      alive = false;
    };
  }, [url]);
  return size;
}

export interface SheetFrameViewProps {
  url: string;
  rect: SheetFrameRect;
  /** "contain" (default, macam object-fit: contain) atau "fill" (stretch). */
  mode?: "contain" | "fill";
  className?: string;
  style?: React.CSSProperties;
}

export function SheetFrameView({ url, rect, mode = "contain", className = "", style }: SheetFrameViewProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const update = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const ready = box.w > 0 && box.h > 0 && rect.w > 0 && rect.h > 0 && !!url;

  return (
    <div ref={boxRef} className={`relative overflow-hidden ${className}`} style={style}>
      {ready ? <div style={sheetFrameInnerStyle(rect, box.w, box.h, mode, url)} /> : null}
    </div>
  );
}
