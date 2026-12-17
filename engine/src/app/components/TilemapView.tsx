"use client";
/**
 * TilemapView (v1.6.1) — pembalut React untuk TilemapDomRenderer.
 * Dipakai oleh kanvas editor dan Debug Run; export runtime guna pelukis yang
 * sama secara terus.
 *  - Menerima `viewport` (koordinat lokal tilemap) untuk viewport culling +
 *    LRU kanvas (jimat memori GPU di telefon pada peta besar).
 *  - Menghidupkan gelung rAF animasi HANYA jika tilemap ada petak beranimasi.
 */
import React, { useEffect, useRef } from "react";
import { TilemapDomRenderer, tilemapHasAnimations, type TilemapViewport } from "@/lib/tilemapRender";
import { normalizeTilemapData, type TilemapData } from "@/lib/tilemap";

export function TilemapView({
  data,
  opacity = 1,
  viewport = null,
}: {
  data: TilemapData | null | undefined;
  opacity?: number;
  viewport?: TilemapViewport | null;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<TilemapDomRenderer | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const renderer = new TilemapDomRenderer(host.ownerDocument);
    rendererRef.current = renderer;
    host.appendChild(renderer.el);
    return () => { renderer.destroy(); rendererRef.current = null; };
  }, []);

  // data.rev: runtime mengubah chunk di tempat (objek data sama) — rev naik.
  const rev = data ? data.rev : -1;
  const vpMinX = viewport ? Math.round(viewport.minX / 64) : 0;
  const vpMinY = viewport ? Math.round(viewport.minY / 64) : 0;
  const vpMaxX = viewport ? Math.round(viewport.maxX / 64) : 0;
  const vpMaxY = viewport ? Math.round(viewport.maxY / 64) : 0;
  const hasVp = !!viewport;

  useEffect(() => {
    if (!rendererRef.current || !data) return;
    const norm = data.chunks && data.collision ? data : normalizeTilemapData(data);
    rendererRef.current.update(norm, viewport);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, rev, hasVp, vpMinX, vpMinY, vpMaxX, vpMaxY]);

  const hasAnim = tilemapHasAnimations(data);
  useEffect(() => {
    if (!hasAnim) return;
    let raf = 0;
    const loop = (t: number) => {
      rendererRef.current?.tick(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [hasAnim]);

  return (
    <div
      ref={hostRef}
      data-tilemap-view
      className="absolute inset-0 pointer-events-none"
      style={{ opacity, overflow: "visible" }}
    />
  );
}

export default TilemapView;
