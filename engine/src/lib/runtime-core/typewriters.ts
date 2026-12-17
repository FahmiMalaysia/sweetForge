/**
 * Shared per-frame typewriter step (v2.0.0 — Godot RichTextLabel / TMPro style).
 *
 * SINGLE SOURCE for both shells (editor RunPreview + standalone export/APK).
 *
 * Zero-jump pre-layout:
 *   Instead of slicing `textComp.text` (which makes centered text creep from
 *   the middle and words jump down a line mid-word), `textComp.text` keeps
 *   the FULL text and this runner drives `textComp.visibleChars` (plus
 *   `_twVisibleStart`, `_twEffect`, `_twCursor`, `_twCursorVisible`).
 *
 * Supported `type` / `effect` values:
 *   - "char"      : classic letter-by-letter (zero layout jump)
 *   - "fade_char" : each character smoothly fades in as revealed
 *   - "pop"       : each character pops in (scale bounce) as revealed
 *   - "word"      : word-by-word reveal (zero layout jump)
 *   - "line"      : line-by-line reveal
 *   - "scramble"  : hacker decode — unrevealed glyphs cycle then lock in
 *   - "glitch"    : 1–2 flickering glitch chars ahead of cursor
 *   - "reverse"   : reveals right-to-left (end to start)
 *   - "fade"      : smooth opacity fade 0 → targetOpacity
 *   - "erase"     : backspaces from full text down to 0 visible chars
 *
 * Also supports:
 *   - BBCode `[pause=0.5]` & `[speed=2.0]` inline tags
 *   - `cps` (characters per second) OR `duration` (seconds)
 *   - `sound="blip"` (+ `soundEvery`) typing audio blip
 *   - `pausePunct`, `loop`, `loopDelayMs`, `onComplete`
 */
import { byId } from "./helpers";
import { parseRichText, type ParsedRichText } from "../richText";
import type { RuntimeState } from "./types";

export type TypewriterType =
  | "char"
  | "fade_char"
  | "pop"
  | "word"
  | "line"
  | "scramble"
  | "glitch"
  | "reverse"
  | "fade"
  | "erase";

const SCRAMBLE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#@$%&*!?";

function glyphAt(seed: number): string {
  const idx = ((seed % SCRAMBLE_CHARS.length) + SCRAMBLE_CHARS.length) % SCRAMBLE_CHARS.length;
  return SCRAMBLE_CHARS[idx]!;
}

/** Compute cumulative character counts for word or line steps. */
function computeStepEndpoints(plainText: string, type: TypewriterType): number[] {
  const chars = Array.from(plainText);
  if (type === "word") {
    const ends: number[] = [];
    const tokens = plainText.match(/\S+\s*|\s+/g) || [];
    let acc = 0;
    for (const tok of tokens) {
      acc += Array.from(tok).length;
      ends.push(acc);
    }
    return ends.length > 0 ? ends : [0];
  }
  if (type === "line") {
    const ends: number[] = [];
    const parts = plainText.split("\n");
    let acc = 0;
    for (let i = 0; i < parts.length; i++) {
      acc += Array.from(parts[i]!).length + (i < parts.length - 1 ? 1 : 0);
      ends.push(acc);
    }
    return ends.length > 0 ? ends : [0];
  }
  return chars.map((_, i) => i + 1);
}

function punctExtraMs(ch: string, interval: number): number {
  if (ch === "." || ch === "!" || ch === "?") return Math.min(450, interval * 5);
  if (ch === "," || ch === ";" || ch === ":") return Math.min(240, interval * 2.5);
  return 0;
}

export function processTypewritersInState(state: RuntimeState, timeMs: number): void {
  const typewriters = state.typewriters;
  if (!typewriters || Object.keys(typewriters).length === 0) return;
  const playSoundFn = typeof (state as any)._playSound === "function" ? (state as any)._playSound : null;

  for (const objId of Object.keys(typewriters)) {
    const tw = typewriters[objId];
    if (!tw) continue;
    const type: TypewriterType = tw.type || "char";
    const targetObj = byId(state.objects, objId);
    const textComp = targetObj ? (targetObj.components || []).find((c: any) => c.type === "text") : null;

    // Start gating — wait for startDelay.
    if (timeMs < tw.startedAt + tw.startDelay) continue;

    // Fade mode: smoothly ramp textComp.opacity over durationMs.
    if (type === "fade") {
      const dur = Math.max(50, Number(tw.durationMs || 1000));
      const elapsed = Math.max(0, timeMs - (tw.startedAt + tw.startDelay));
      const progress = Math.min(1, elapsed / dur);
      const targetOp = typeof tw.targetOpacity === "number" ? tw.targetOpacity : 1;
      if (textComp) {
        textComp.text = tw.fullText;
        textComp.visibleChars = -1;
        textComp._twVisibleStart = 0;
        textComp._twEffect = null;
        textComp._twDisplayOverride = undefined;
        textComp._twCursor = "";
        textComp.opacity = Number((targetOp * progress).toFixed(3));
      }
      if (progress >= 1 && !tw.done) {
        tw.done = true;
        if (tw.onComplete && !tw.completeSignaled) {
          tw.completeSignaled = true;
          state.globals[String(tw.onComplete).replace(/^g\./, "")] = true;
        }
        if (tw.loop) tw.loopResetAt = timeMs + (tw.loopDelayMs ?? 1000);
      } else if (tw.done && tw.loop && !tw._paused && tw.loopResetAt && timeMs >= tw.loopResetAt) {
        tw.done = false;
        tw.startedAt = timeMs;
        tw.startDelay = 0;
        tw.loopResetAt = 0;
        tw.completeSignaled = false;
      }
      continue;
    }

    // Lazily parse rich text & step endpoints once.
    if (!tw._parsed) {
      const parsed: ParsedRichText = parseRichText(tw.fullText, textComp?.bbcode !== false);
      tw._parsed = parsed;
      tw._stepEnds = computeStepEndpoints(parsed.plainText, type);
      const totalSteps = Math.max(1, tw._stepEnds.length);
      if (tw.cps && tw.cps > 0) {
        tw.interval = 1000 / tw.cps;
      } else if (tw.durationMs) {
        tw.interval = tw.durationMs / totalSteps;
      }
    }
    const parsed: ParsedRichText = tw._parsed;
    const stepEnds: number[] = tw._stepEnds;
    const totalSteps = stepEnds.length;
    const totalChars = parsed.chars.length;

    if (!tw.done && !tw._paused) {
      let playedSoundThisTick = false;
      while (timeMs >= tw.nextRevealAt && tw.charIndex < totalSteps) {
        const endCharIdx = stepEnds[tw.charIndex] ?? totalChars;
        const lastCharObj = parsed.chars[Math.max(0, endCharIdx - 1)];
        tw.charIndex++;

        // Typing sound blip (rate-limited by soundEvery & max 1 per tick)
        if (tw.sound && playSoundFn && !playedSoundThisTick && lastCharObj && !/\s/.test(lastCharObj.char)) {
          tw._soundCounter = (tw._soundCounter || 0) + 1;
          const every = Math.max(1, Number(tw.soundEvery ?? 1));
          if (tw._soundCounter % every === 0) {
            try { playSoundFn(tw.sound); } catch { /* ignore */ }
            playedSoundThisTick = true;
          }
        }

        const speedMult = lastCharObj?.speedMult || 1;
        let stepMs = tw.interval / Math.max(0.05, speedMult);
        if (lastCharObj && lastCharObj.pauseAfterSec > 0) {
          stepMs += lastCharObj.pauseAfterSec * 1000;
        }
        if (tw.pausePunct && lastCharObj) {
          stepMs += punctExtraMs(lastCharObj.char, tw.interval);
        }
        tw.nextRevealAt += stepMs;
      }
      if (tw.charIndex >= totalSteps) {
        tw.done = true;
        if (tw.loop) tw.loopResetAt = timeMs + (tw.loopDelayMs ?? 1000);
      }
    } else if (tw.done && tw.loop && !tw._paused && tw.loopResetAt && timeMs >= tw.loopResetAt) {
      tw.done = false;
      tw.charIndex = 0;
      tw.startedAt = timeMs;
      tw.startDelay = 0;
      tw.nextRevealAt = timeMs + tw.interval;
      tw.loopResetAt = 0;
      tw.completeSignaled = false;
    }

    // Cursor blink.
    if (tw.done && tw.cursor && tw.blink > 0) {
      if (timeMs >= tw.nextBlinkToggle) {
        tw.cursorVisible = !tw.cursorVisible;
        tw.nextBlinkToggle = timeMs + tw.blink * 1000;
      }
    }

    // onComplete signal.
    if (tw.done && tw.onComplete && !tw.completeSignaled) {
      tw.completeSignaled = true;
      const varName = String(tw.onComplete).replace(/^g\./, "");
      state.globals[varName] = true;
    }

    if (!textComp) continue;
    const revealedCount = tw.charIndex <= 0
      ? 0
      : tw.charIndex >= totalSteps
        ? totalChars
        : (stepEnds[tw.charIndex - 1] ?? totalChars);

    textComp.text = tw.fullText;
    textComp._twCursor = type === "scramble" || type === "fade" ? "" : (tw.cursor || "");
    textComp._twCursorVisible = !tw.done || tw.blink === 0 || tw.cursorVisible;

    const tickBucket = Math.floor(timeMs / 45);
    if (type === "reverse") {
      textComp._twDisplayOverride = undefined;
      textComp._twEffect = null;
      textComp.visibleChars = totalChars;
      textComp._twVisibleStart = Math.max(0, totalChars - revealedCount);
    } else if (type === "erase") {
      textComp._twDisplayOverride = undefined;
      textComp._twEffect = null;
      textComp._twVisibleStart = 0;
      textComp.visibleChars = Math.max(0, totalChars - revealedCount);
    } else if (type === "scramble") {
      textComp._twEffect = null;
      textComp._twVisibleStart = 0;
      if (tw.done) {
        textComp._twDisplayOverride = undefined;
        textComp.visibleChars = -1;
      } else {
        let out = parsed.plainText.slice(0, revealedCount);
        for (let i = revealedCount; i < totalChars; i++) {
          const ch = parsed.chars[i]!.char;
          out += /\s/.test(ch) ? ch : glyphAt(tickBucket + i * 7);
        }
        textComp._twDisplayOverride = out;
        textComp.visibleChars = totalChars;
      }
    } else if (type === "glitch") {
      textComp._twEffect = null;
      textComp._twVisibleStart = 0;
      if (tw.done) {
        textComp._twDisplayOverride = undefined;
        textComp.visibleChars = -1;
      } else {
        let out = parsed.plainText.slice(0, revealedCount);
        const ahead = Math.min(2, totalChars - revealedCount);
        for (let k = 0; k < ahead; k++) {
          const ch = parsed.chars[revealedCount + k]!.char;
          out += /\s/.test(ch) ? ch : glyphAt(tickBucket * 3 + (revealedCount + k) * 13);
        }
        out += parsed.plainText.slice(revealedCount + ahead);
        textComp._twDisplayOverride = out;
        textComp.visibleChars = Math.min(totalChars, revealedCount + ahead);
      }
    } else {
      // char, word, line, fade_char, pop — FULL pre-layout, ZERO jump!
      textComp._twDisplayOverride = undefined;
      textComp._twVisibleStart = 0;
      textComp.visibleChars = tw.done ? -1 : revealedCount;
      textComp._twEffect = type === "fade_char" || type === "pop" ? type : null;
    }
  }
}
