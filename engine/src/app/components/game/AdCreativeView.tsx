"use client";

import React from "react";
import type { AdCreative } from "@/lib/adCreative";

/**
 * AdCreativeView — the ad exactly as viewers see it, and as the Ads tool previews it.
 *
 * Design: one "Ad" marker, a large left-aligned title, one short description,
 * an optional line of features, one call-to-action, and a hairline progress
 * bar. No icons, no decorative tiles, no repeated labels.
 *
 * Drawn with CSS only: no video, no images, no HTML from the server. It costs
 * almost no bandwidth and works offline.
 *
 * Timeline (durationSec = 10 by default):
 *   0.0s  background fades in, soft accent glow drifts
 *   0.3s  "Ad" marker
 *   0.5s  hairline accent rule draws in
 *   0.7s+ title letters rise one by one
 *   1.9s  description
 *   2.5s+ feature line (only when the developer gave features)
 *   5.0s  call-to-action fades in
 *   durationSec  progress hairline completes; the parent then closes the ad
 */

interface Props {
  creative: AdCreative;
  gameTitle: string;
  durationSec: number;
  /** Compact bottom-bar variant (banner mode). */
  compact?: boolean;
  /** Call-to-action rendered from 5s onward. */
  footer?: React.ReactNode;
}

const EASE = "cubic-bezier(.16,1,.3,1)";

const CSS = `
@keyframes sfad-in     { from { opacity: 0 } to { opacity: 1 } }
@keyframes sfad-rise   { from { opacity: 0; transform: translateY(12px) } to { opacity: 1; transform: none } }
@keyframes sfad-letter { from { opacity: 0; transform: translateY(0.45em) } to { opacity: 1; transform: none } }
@keyframes sfad-draw   { from { transform: scaleX(0) } to { transform: scaleX(1) } }
@keyframes sfad-glow   { 0%,100% { opacity: .22 } 50% { opacity: .38 } }
@keyframes sfad-bar    { from { width: 0% } to { width: 100% } }
@keyframes sfad-zoom   { from { transform: scale(1) } to { transform: scale(1.08) } }
`;

/** Darken a #rrggbb colour towards black. amount 0 = same, 1 = black. */
function darken(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 255) * (1 - amount));
  return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
}

export function AdCreativeView({ creative, durationSec, compact, footer }: Props) {
  const accent = creative.accent;
  const deep = darken(accent, 0.9);
  const features = creative.features.slice(0, 3);
  const letters = Array.from(creative.title);

  if (compact) {
    return (
      <div className="fixed bottom-0 left-0 right-0 z-[200] bg-[#07090d] border-t border-white/10" style={{ animation: `sfad-in .4s ${EASE}` }}>
        <style>{CSS}</style>
        <div className="flex items-center gap-3 px-4 py-2.5">
          <span className="text-[10px] tracking-wide text-white/60 border border-white/20 rounded px-1.5 py-px">Ad</span>
          <span className="text-[12px] text-white truncate flex-1">{creative.title}</span>
          {footer}
        </div>
        <div className="h-[2px] bg-white/10">
          <div className="h-full" style={{ background: accent, animation: `sfad-bar ${durationSec}s linear forwards` }} />
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[200] overflow-hidden bg-[#07090d]" style={{ animation: `sfad-in .6s ${EASE}` }}>
      <style>{CSS}</style>

      {/* Game image: slow zoom over the whole ad. Hidden if it fails to load. */}
      {creative.imageUrl && (
        <img
          src={creative.imageUrl}
          alt=""
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          style={{ opacity: 0, animation: `sfad-in 1s ${EASE} forwards, sfad-zoom ${durationSec}s linear forwards` }}
          onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
        />
      )}
      {/* Dark scrim so the text stays readable on any image. */}
      {creative.imageUrl && (
        <div className="absolute inset-0 pointer-events-none" style={{ background: "linear-gradient(90deg, #07090dee 0%, #07090d99 55%, #07090d55 100%)" }} />
      )}

      {/* Soft accent glow, top-right. No hard shapes. */}
      <div
        className="absolute -top-1/4 -right-1/4 w-[80%] h-[80%] rounded-full pointer-events-none"
        style={{ background: `radial-gradient(closest-side, ${accent}2e, transparent)`, animation: `sfad-glow 10s ease-in-out infinite` }}
      />
      <div className="absolute inset-0 pointer-events-none" style={{ background: `linear-gradient(180deg, transparent 40%, ${deep}aa 100%)` }} />

      {/* Single ad marker */}
      <div className="absolute top-6 left-6 sm:top-8 sm:left-10" style={{ opacity: 0, animation: `sfad-in .5s ${EASE} .3s forwards` }}>
        <span className="text-[11px] tracking-wide text-white/70 border border-white/25 rounded px-2 py-0.5">Ad</span>
      </div>

      {/* Content block: left-aligned, vertically centred */}
      <div className="relative h-full flex flex-col justify-center px-6 sm:px-12 max-w-[640px]">
        <div className="h-[2px] w-10 mb-6" style={{ background: accent, transformOrigin: "left", transform: "scaleX(0)", animation: `sfad-draw .7s ${EASE} .5s forwards` }} />

        <h1 className="text-[40px] sm:text-[52px] font-medium text-white leading-[1.05] tracking-[-0.02em] break-words">
          {letters.map((ch, i) => (
            <span
              key={i}
              style={{ display: "inline-block", whiteSpace: "pre", opacity: 0, animation: `sfad-letter .8s ${EASE} ${0.7 + i * 0.035}s forwards` }}
            >
              {ch}
            </span>
          ))}
        </h1>

        <p className="mt-5 text-[16px] sm:text-[18px] leading-relaxed text-white/70 max-w-[480px]" style={{ opacity: 0, animation: `sfad-rise .9s ${EASE} 1.9s forwards` }}>
          {creative.tagline}
        </p>

        {features.length > 0 && (
          <p className="mt-4 text-[13px] text-white/50 tracking-wide" style={{ opacity: 0, animation: `sfad-in .8s ${EASE} 2.5s forwards` }}>
            {features.join("   /   ")}
          </p>
        )}

        {footer && (
          <div className="mt-9" style={{ opacity: 0, animation: `sfad-rise .8s ${EASE} 5s forwards` }}>
            {footer}
          </div>
        )}
      </div>

      {/* Hairline progress over the full duration */}
      <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-white/10">
        <div className="h-full" style={{ background: accent, animation: `sfad-bar ${durationSec}s linear forwards` }} />
      </div>
    </div>
  );
}
