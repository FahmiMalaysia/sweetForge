"use client";
/**
 * RichTextView (v2.0.0) — Pemapar teks bersama untuk Editor Canvas & RunPreview.
 * Pariti 100% dengan `renderRichTextDom` dalam Export Runtime (entry.ts):
 *  - Susun keseluruhan teks penuh terlebih dahulu, sorok huruf >= visibleChars
 *    → teks TIDAK LAGI muncul dari tengah / melompat baris semasa taip!
 *  - Sokong BBCode ([b], [i], [u], [color], [size], [wave], [shake], [rainbow], [pulse]).
 *  - Sokong penjajaran X (left/center/right/justify) & Y (top/middle/bottom),
 *    word wrap / clip, lineHeight, letterSpacing, dan kesan taip fade_char / pop.
 */
import React, { useEffect, useMemo } from "react";
import { ensureRichTextStyles, parseRichText, resolveTextContainerCss } from "@/lib/richText";

export function RichTextView({
  textComp,
  displayText,
  flipX = false,
  flipY = false,
}: {
  textComp: any;
  displayText: string;
  flipX?: boolean;
  flipY?: boolean;
}) {
  useEffect(() => { ensureRichTextStyles(); }, []);

  const override = typeof textComp?._twDisplayOverride === "string" ? textComp._twDisplayOverride : null;
  const bbcodeOn = textComp?.bbcode !== false && override === null;
  const source = override !== null ? override : displayText;

  const parsed = useMemo(() => parseRichText(source, bbcodeOn), [source, bbcodeOn]);
  const layout = resolveTextContainerCss(textComp);

  const total = parsed.chars.length;
  const visCount = typeof textComp?.visibleChars === "number" && textComp.visibleChars >= 0
    ? Math.min(total, Math.floor(textComp.visibleChars))
    : total;
  const visStart = typeof textComp?._twVisibleStart === "number" && textComp._twVisibleStart > 0
    ? Math.min(total, Math.floor(textComp._twVisibleStart))
    : 0;
  const twEffect: "fade_char" | "pop" | null =
    textComp?._twEffect === "fade_char" || textComp?._twEffect === "pop" ? textComp._twEffect : null;
  const cursor = typeof textComp?._twCursor === "string" ? textComp._twCursor : "";
  const cursorVisible = !!cursor && textComp?._twCursorVisible !== false;
  const cursorAfterIdx = cursorVisible ? visCount - 1 : -2;

  const needsPerChar = parsed.hasRichFeatures || visCount < total || visStart > 0 || !!twEffect || cursorVisible;

  return (
    <div
      data-rich-text
      className="absolute inset-0 flex pointer-events-none"
      style={{
        color: textComp.color,
        fontSize: textComp.fontSize,
        fontFamily: textComp.fontFamily || "sans-serif",
        textShadow: textComp.shadow ? "2px 2px 4px rgba(0,0,0,0.8)" : "none",
        WebkitTextStroke: textComp.outlineWidth ? `${textComp.outlineWidth}px ${textComp.outlineColor || "#000"}` : undefined,
        alignItems: layout.alignItems,
        justifyContent: layout.justifyContent,
        textAlign: layout.textAlign,
        whiteSpace: layout.whiteSpace as any,
        overflow: layout.overflow,
        lineHeight: layout.lineHeight,
        letterSpacing: layout.letterSpacing,
        padding: "0 4px",
        wordBreak: "break-word",
        transform: flipX || flipY ? `scale(${flipX ? -1 : 1}, ${flipY ? -1 : 1})` : undefined,
        opacity: typeof textComp.opacity === "number" ? textComp.opacity : 1,
      }}
    >
      {!needsPerChar ? (
        <span className="w-full">{parsed.plainText}</span>
      ) : (
        <span className="w-full">
          {cursorVisible && visCount === 0 && <span className="sf-rt-cursor">{cursor}</span>}
          {parsed.chars.map((rc, i) => {
            if (rc.char === "\n") {
              return (
                <React.Fragment key={`br-${i}`}>
                  <br />
                  {i === cursorAfterIdx && <span className="sf-rt-cursor">{cursor}</span>}
                </React.Fragment>
              );
            }
            const visible = i >= visStart && i < visCount;
            const cls = [
              "sf-rt-ch",
              rc.effect ? `sf-rt-${rc.effect}` : "",
              visible && twEffect ? (twEffect === "pop" ? "sf-rt-pop" : "sf-rt-fadechar") : "",
            ].filter(Boolean).join(" ");
            const style: React.CSSProperties = {};
            if (!visible) style.visibility = "hidden";
            if (rc.bold) style.fontWeight = 700;
            if (rc.italic) style.fontStyle = "italic";
            if (rc.underline) style.textDecoration = "underline";
            if (rc.color) style.color = rc.color;
            if (rc.size) style.fontSize = `${rc.size}px`;
            if (rc.effect === "wave" || rc.effect === "rainbow" || rc.effect === "pulse") {
              style.animationDelay = `${-((i * 0.08) % 2.4).toFixed(2)}s`;
            } else if (rc.effect === "shake") {
              style.animationDelay = `${-((i * 0.03) % 0.14).toFixed(2)}s`;
            }
            return (
              <React.Fragment key={i}>
                <span className={cls} style={style}>{rc.char}</span>
                {i === cursorAfterIdx && <span className="sf-rt-cursor">{cursor}</span>}
              </React.Fragment>
            );
          })}
        </span>
      )}
    </div>
  );
}

export default RichTextView;
