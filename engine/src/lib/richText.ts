/**
 * richText.ts (v2.0.0) — Enjin Rich Text + BBCode & pra-susun Typewriter
 * (gaya Godot RichTextLabel + Unity TextMeshPro maxVisibleCharacters).
 *
 * KENAPA TEKS TAK LAGI "MUNCUL DARI TENGAH" ATAU MELOMPAT BARIS:
 *   Sebelum ini, typewriter memotong rentetan `text.slice(0, i)`. Bila teks
 *   berjajar tengah (center) atau hampir sampai hujung kotak, setiap huruf
 *   baharu mengubah lebar rentetan → teks berganjak ke kiri / perkataan
 *   melompat turun ke baris bawah.
 *   Kini keseluruhan teks disusun PENUH dari bingkai pertama, dan huruf di
 *   luar julat `visibleChars` disembunyikan (`visibility: hidden` / `opacity: 0`)
 *   sambil MENGEKALKAN ruangnya — sama macam `visible_characters` Godot &
 *   `maxVisibleCharacters` Unity TextMeshPro!
 *
 * BBCode yang disokong (bila `bbcode !== false`):
 *   Gaya      : [b]...[/b], [i]...[/i], [u]...[/u], [color=#hex]...[/color], [size=24]...[/size]
 *   Animasi   : [wave]...[/wave], [shake]...[/shake], [rainbow]...[/rainbow], [pulse]...[/pulse]
 *   Kawalan   : [pause=0.5] (berhenti 0.5s semasa taip), [speed=2.0] (ubah kelajuan taip)
 */

export type RichTextEffect = "wave" | "shake" | "rainbow" | "pulse";

export interface RichChar {
  char: string;
  index: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: string | null;
  size: number | null;
  effect: RichTextEffect | null;
  /** Jeda tambahan (saat) SELEPAS huruf ini didedahkan oleh typewriter. */
  pauseAfterSec: number;
  /** Pengganda kelajuan taip (1 = biasa, 2 = 2× laju, 0.5 = separuh laju). */
  speedMult: number;
}

export interface ParsedRichText {
  chars: RichChar[];
  plainText: string;
  hasRichFeatures: boolean;
}

const SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20})$/;

function sanitizeColor(raw: string): string | null {
  const s = raw.trim();
  return SAFE_COLOR_RE.test(s) ? s : null;
}

/**
 * Parse teks mentah (pilihan BBCode) menjadi senarai aksara rata.
 * Tag tak dikenali atau belum lengkap dibiarkan sebagai teks biasa (tak pernah crash).
 */
export function parseRichText(raw: string, bbcode = true): ParsedRichText {
  const src = String(raw ?? "");
  if (!bbcode || !src.includes("[")) {
    const arr = Array.from(src);
    const chars: RichChar[] = arr.map((ch, i) => ({
      char: ch,
      index: i,
      bold: false,
      italic: false,
      underline: false,
      color: null,
      size: null,
      effect: null,
      pauseAfterSec: 0,
      speedMult: 1,
    }));
    return { chars, plainText: src, hasRichFeatures: false };
  }

  let boldDepth = 0;
  let italicDepth = 0;
  let underlineDepth = 0;
  const colorStack: string[] = [];
  const sizeStack: number[] = [];
  const effectStack: RichTextEffect[] = [];
  let speedMult = 1;
  let pendingPauseBeforeFirst = 0;
  let hasRichFeatures = false;

  const chars: RichChar[] = [];
  let plain = "";
  let i = 0;
  const len = src.length;

  while (i < len) {
    if (src[i] === "[") {
      const close = src.indexOf("]", i + 1);
      if (close > i + 1 && close - i <= 48) {
        const inner = src.slice(i + 1, close).trim();
        const lower = inner.toLowerCase();
        let consumed = false;

        if (lower === "b") { boldDepth++; consumed = true; hasRichFeatures = true; }
        else if (lower === "/b") { boldDepth = Math.max(0, boldDepth - 1); consumed = true; }
        else if (lower === "i") { italicDepth++; consumed = true; hasRichFeatures = true; }
        else if (lower === "/i") { italicDepth = Math.max(0, italicDepth - 1); consumed = true; }
        else if (lower === "u") { underlineDepth++; consumed = true; hasRichFeatures = true; }
        else if (lower === "/u") { underlineDepth = Math.max(0, underlineDepth - 1); consumed = true; }
        else if (lower.startsWith("color=")) {
          const c = sanitizeColor(inner.slice(6));
          if (c) { colorStack.push(c); consumed = true; hasRichFeatures = true; }
        } else if (lower === "/color") {
          colorStack.pop(); consumed = true;
        } else if (lower.startsWith("size=")) {
          const n = Number(inner.slice(5));
          if (Number.isFinite(n) && n >= 6 && n <= 200) { sizeStack.push(n); consumed = true; hasRichFeatures = true; }
        } else if (lower === "/size") {
          sizeStack.pop(); consumed = true;
        } else if (lower === "wave" || lower.startsWith("wave ")) {
          effectStack.push("wave"); consumed = true; hasRichFeatures = true;
        } else if (lower === "/wave") {
          if (effectStack[effectStack.length - 1] === "wave") effectStack.pop();
          consumed = true;
        } else if (lower === "shake" || lower.startsWith("shake ")) {
          effectStack.push("shake"); consumed = true; hasRichFeatures = true;
        } else if (lower === "/shake") {
          if (effectStack[effectStack.length - 1] === "shake") effectStack.pop();
          consumed = true;
        } else if (lower === "rainbow") {
          effectStack.push("rainbow"); consumed = true; hasRichFeatures = true;
        } else if (lower === "/rainbow") {
          if (effectStack[effectStack.length - 1] === "rainbow") effectStack.pop();
          consumed = true;
        } else if (lower === "pulse") {
          effectStack.push("pulse"); consumed = true; hasRichFeatures = true;
        } else if (lower === "/pulse") {
          if (effectStack[effectStack.length - 1] === "pulse") effectStack.pop();
          consumed = true;
        } else if (lower.startsWith("pause=")) {
          const sec = Number(inner.slice(6));
          if (Number.isFinite(sec) && sec >= 0 && sec <= 30) {
            if (chars.length > 0) chars[chars.length - 1]!.pauseAfterSec += sec;
            else pendingPauseBeforeFirst += sec;
            consumed = true;
            hasRichFeatures = true;
          }
        } else if (lower.startsWith("speed=")) {
          const mult = Number(inner.slice(6));
          if (Number.isFinite(mult) && mult > 0.05 && mult <= 20) {
            speedMult = mult;
            consumed = true;
            hasRichFeatures = true;
          }
        } else if (lower === "/speed") {
          speedMult = 1;
          consumed = true;
        }

        if (consumed) {
          i = close + 1;
          continue;
        }
      }
    }

    // Ambil 1 Unicode code point penuh (sokong emoji)
    const cp = src.codePointAt(i)!;
    const ch = String.fromCodePoint(cp);
    i += ch.length;
    chars.push({
      char: ch,
      index: chars.length,
      bold: boldDepth > 0,
      italic: italicDepth > 0,
      underline: underlineDepth > 0,
      color: colorStack.length > 0 ? colorStack[colorStack.length - 1]! : null,
      size: sizeStack.length > 0 ? sizeStack[sizeStack.length - 1]! : null,
      effect: effectStack.length > 0 ? effectStack[effectStack.length - 1]! : null,
      pauseAfterSec: chars.length === 0 ? pendingPauseBeforeFirst : 0,
      speedMult,
    });
    if (chars.length === 1) pendingPauseBeforeFirst = 0;
    plain += ch;
  }

  return { chars, plainText: plain, hasRichFeatures };
}

/** CSS animasi BBCode & typewriter per-huruf — disuntik sekali ke <head>. */
export const RICH_TEXT_CSS = `
@keyframes sfRtWave { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-4px)} }
@keyframes sfRtShake { 0%{transform:translate(0,0)} 25%{transform:translate(1.5px,-1px)} 50%{transform:translate(-1.5px,1px)} 75%{transform:translate(1px,1.5px)} 100%{transform:translate(0,0)} }
@keyframes sfRtRainbow { 0%{color:#ff6b6b} 20%{color:#feca57} 40%{color:#48dbfb} 60%{color:#1dd1a1} 80%{color:#a29bfe} 100%{color:#ff6b6b} }
@keyframes sfRtPulse { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:.55;transform:scale(0.92)} }
@keyframes sfRtFadeChar { from{opacity:0} to{opacity:1} }
@keyframes sfRtPop { 0%{opacity:0;transform:scale(0.2)} 70%{opacity:1;transform:scale(1.22)} 100%{opacity:1;transform:scale(1)} }
.sf-rt-ch{display:inline-block;white-space:pre}
.sf-rt-wave{animation:sfRtWave 0.9s ease-in-out infinite}
.sf-rt-shake{animation:sfRtShake 0.14s linear infinite}
.sf-rt-rainbow{animation:sfRtRainbow 2.4s linear infinite}
.sf-rt-pulse{animation:sfRtPulse 1.2s ease-in-out infinite}
.sf-rt-fadechar{animation:sfRtFadeChar 0.18s ease-out both}
.sf-rt-pop{animation:sfRtPop 0.22s cubic-bezier(0.2,1.4,0.4,1) both}
.sf-rt-cursor{display:inline-block;width:0;overflow:visible;vertical-align:baseline;pointer-events:none}
`;

export function ensureRichTextStyles(doc?: Document | null): void {
  const d = doc || (typeof document !== "undefined" ? document : null);
  if (!d || !d.head || d.getElementById("sf-richtext-styles")) return;
  const style = d.createElement("style");
  style.id = "sf-richtext-styles";
  style.textContent = RICH_TEXT_CSS;
  d.head.appendChild(style);
}

/** Gaya bekas luar teks yang dikongsi oleh Editor, RunPreview & Export Runtime. */
export function resolveTextContainerCss(textComp: any): {
  alignItems: string;
  justifyContent: string;
  textAlign: "left" | "center" | "right" | "justify";
  whiteSpace: string;
  overflow: string;
  lineHeight: number;
  letterSpacing: string;
} {
  const align = textComp?.align || "center";
  const valign = textComp?.valign || "middle";
  const wrap = textComp?.wrap || "wrap";
  return {
    alignItems: valign === "top" ? "flex-start" : valign === "bottom" ? "flex-end" : "center",
    justifyContent: align === "left" ? "flex-start" : align === "right" ? "flex-end" : "center",
    textAlign: align === "left" || align === "right" || align === "justify" ? align : "center",
    whiteSpace: wrap === "nowrap" ? "pre" : "pre-wrap",
    overflow: wrap === "clip" ? "hidden" : "visible",
    lineHeight: Number.isFinite(Number(textComp?.lineHeight)) && Number(textComp.lineHeight) > 0 ? Number(textComp.lineHeight) : 1.25,
    letterSpacing: Number.isFinite(Number(textComp?.letterSpacing)) && Number(textComp.letterSpacing) !== 0 ? `${Number(textComp.letterSpacing)}px` : "normal",
  };
}

/**
 * Bina kandungan DOM Rich Text untuk Export Runtime (entry.ts) — pariti 100%
 * dengan komponen React `RichTextView`.
 */
export function renderRichTextDom(host: HTMLElement, textComp: any, rawText: string, doc: Document = document): void {
  ensureRichTextStyles(doc);
  host.replaceChildren();

  const override = typeof textComp?._twDisplayOverride === "string" ? textComp._twDisplayOverride : null;
  const bbcodeOn = textComp?.bbcode !== false && override === null;
  const parsed = parseRichText(override !== null ? override : rawText, bbcodeOn);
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

  // Laluan pantas bila tiada BBCode, semua aksara kelihatan, dan tiada kesan typewriter
  if (!parsed.hasRichFeatures && visCount >= total && visStart === 0 && !twEffect && !cursorVisible) {
    host.textContent = parsed.plainText;
    return;
  }

  const inner = doc.createElement("span");
  inner.style.display = "inline-block";
  inner.style.width = "100%";
  const frag = doc.createDocumentFragment();

  const cursorAfterIdx = cursorVisible ? visCount - 1 : -2;
  if (cursorVisible && visCount === 0) {
    const cSpan = doc.createElement("span");
    cSpan.className = "sf-rt-cursor";
    cSpan.textContent = cursor;
    frag.appendChild(cSpan);
  }

  for (let i = 0; i < total; i++) {
    const rc = parsed.chars[i]!;
    if (rc.char === "\n") {
      frag.appendChild(doc.createElement("br"));
      if (i === cursorAfterIdx) {
        const cSpan = doc.createElement("span");
        cSpan.className = "sf-rt-cursor";
        cSpan.textContent = cursor;
        frag.appendChild(cSpan);
      }
      continue;
    }
    const visible = i >= visStart && i < visCount;
    const span = doc.createElement("span");
    const classes = ["sf-rt-ch"];
    if (rc.effect) classes.push(`sf-rt-${rc.effect}`);
    if (visible && twEffect) classes.push(twEffect === "pop" ? "sf-rt-pop" : "sf-rt-fadechar");
    span.className = classes.join(" ");
    if (!visible) span.style.visibility = "hidden";
    if (rc.bold) span.style.fontWeight = "700";
    if (rc.italic) span.style.fontStyle = "italic";
    if (rc.underline) span.style.textDecoration = "underline";
    if (rc.color) span.style.color = rc.color;
    if (rc.size) span.style.fontSize = `${rc.size}px`;
    if (rc.effect === "wave" || rc.effect === "rainbow" || rc.effect === "pulse") {
      span.style.animationDelay = `${-((i * 0.08) % 2.4).toFixed(2)}s`;
    } else if (rc.effect === "shake") {
      span.style.animationDelay = `${-((i * 0.03) % 0.14).toFixed(2)}s`;
    }
    span.textContent = rc.char;
    frag.appendChild(span);

    if (i === cursorAfterIdx) {
      const cSpan = doc.createElement("span");
      cSpan.className = "sf-rt-cursor";
      cSpan.textContent = cursor;
      frag.appendChild(cSpan);
    }
  }

  inner.appendChild(frag);
  host.appendChild(inner);
}
