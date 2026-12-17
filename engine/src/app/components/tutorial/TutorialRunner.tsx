"use client";

/**
 * TutorialRunner v6 — minimal UI, no mascot, no long explanations.
 *
 * Perubahan dari v5:
 *   - BUANG RoboMascot (user tak suka)
 *   - BUANG body text section (user tak suka banyak terangan)
 *   - Card cuma ada: step counter + HINT (instruction) + buttons
 *   - Untuk "watch" steps (autoAdvanceMs set): auto-advance without a thin bar
 *   - For action steps, position the compact card away from its spotlight target
 *   - For code step: still show code block (essential)
 *   - Target highlight uses a pulsing glow and smooth movement
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { X, SkipForward, ChevronRight } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { getTutorial } from "@/lib/tutorials/registry";
import { markTutorialCompleted } from "@/lib/tutorials/progress";
import { pickLang, type TutorialMemory, type TutorialSnapshot } from "@/lib/tutorials/types";

interface TutorialRunnerProps {
  tutorialId: string;
  snapshot: TutorialSnapshot;
  onExit: () => void;
}

type Rect = { x: number; y: number; w: number; h: number };
type CardPosition = { left: number; top: number };

/** Put the instruction card in the safest viewport corner, away from target. */
export function getTutorialCardPosition(
  viewportWidth: number,
  viewportHeight: number,
  cardWidth: number,
  cardHeight: number,
  target: Rect | null,
): CardPosition {
  const gap = 12;
  const maxLeft = Math.max(gap, viewportWidth - cardWidth - gap);
  const maxTop = Math.max(gap, viewportHeight - cardHeight - gap);
  const clampLeft = (left: number) => Math.min(maxLeft, Math.max(gap, left));
  const clampTop = (top: number) => Math.min(maxTop, Math.max(gap, top));
  const candidates: CardPosition[] = [
    { left: maxLeft, top: maxTop },
    { left: gap, top: maxTop },
    { left: maxLeft, top: gap },
    { left: gap, top: gap },
    { left: clampLeft((viewportWidth - cardWidth) / 2), top: gap },
    { left: clampLeft((viewportWidth - cardWidth) / 2), top: maxTop },
    { left: gap, top: clampTop((viewportHeight - cardHeight) / 2) },
    { left: maxLeft, top: clampTop((viewportHeight - cardHeight) / 2) },
  ];
  const defaultPosition = candidates[0] ?? { left: gap, top: gap };

  if (!target || target.w <= 0 || target.h <= 0) return defaultPosition;

  const targetLeft = target.x - gap;
  const targetTop = target.y - gap;
  const targetRight = target.x + target.w + gap;
  const targetBottom = target.y + target.h + gap;
  const targetCenterX = target.x + target.w / 2;
  const targetCenterY = target.y + target.h / 2;

  return candidates
    .map((candidate) => {
      const overlapWidth = Math.max(0, Math.min(candidate.left + cardWidth, targetRight) - Math.max(candidate.left, targetLeft));
      const overlapHeight = Math.max(0, Math.min(candidate.top + cardHeight, targetBottom) - Math.max(candidate.top, targetTop));
      const overlapArea = overlapWidth * overlapHeight;
      const distance = Math.hypot(
        candidate.left + cardWidth / 2 - targetCenterX,
        candidate.top + cardHeight / 2 - targetCenterY,
      );
      return { candidate, score: overlapArea * 100_000 - distance };
    })
    .sort((a, b) => a.score - b.score)[0]?.candidate ?? defaultPosition;
}

const KEYFRAMES = `
@keyframes tutFadeIn { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }
@keyframes tutPop { 0% { transform: scale(.9); opacity: 0; } 60% { transform: scale(1.02); opacity: 1; } 100% { transform: scale(1); } }
@keyframes tutConfettiBurst { 0% { transform: translate(0,0) rotate(0); opacity: 1; } 100% { transform: translate(var(--cx), var(--cy)) rotate(var(--cr)); opacity: 0; } }
`;

/* Confetti — one-shot celebration bila step change. Flat editor palette. */
function ConfettiBurst() {
  const colors = ["#4a90e2", "#5ba0f2", "#2da04a", "#60a5fa", "#e0e0e0"];
  const pieces = Array.from({ length: 14 }, (_, i) => {
    const angle = (i / 14) * Math.PI * 2;
    const dist = 60 + Math.random() * 40;
    const cx = Math.cos(angle) * dist;
    const cy = Math.sin(angle) * dist;
    const cr = (Math.random() * 720 - 360) + "deg";
    const color = colors[i % colors.length];
    const size = 5 + Math.random() * 4;
    return (
      <div
        key={i}
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: size,
          height: size * 0.6,
          background: color,
          borderRadius: 2,
          "--cx": `${cx}px`,
          "--cy": `${cy}px`,
          "--cr": cr,
          animation: `tutConfettiBurst ${0.8 + Math.random() * 0.3}s ease-out forwards`,
        } as React.CSSProperties}
      />
    );
  });
  return <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>{pieces}</div>;
}

export function TutorialRunner({ tutorialId, snapshot, onExit }: TutorialRunnerProps) {
  const lang = useLanguage();
  const entry = getTutorial(tutorialId);
  const steps = entry?.definition.steps ?? [];

  const [stepIndex, setStepIndex] = useState(0);
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [confettiKey, setConfettiKey] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [spotlightTarget, setSpotlightTarget] = useState<{ selector: string; rect: Rect } | null>(null);
  const [cardPosition, setCardPosition] = useState<CardPosition | null>(null);

  const cardRef = useRef<HTMLDivElement>(null);
  const memRef = useRef<TutorialMemory>({});
  const baseRef = useRef<TutorialSnapshot>(snapshot);
  const startedRef = useRef(-1);
  const prevStepRef = useRef(-1);
  const advancedStepRef = useRef(-1);
  const advanceFromStep = useCallback((expectedIndex: number) => {
    // A check, timer and click can resolve in the same frame. Advance at most
    // once per step so a fast click cannot skip the step after an auto-timer.
    if (advancedStepRef.current === expectedIndex) return;
    advancedStepRef.current = expectedIndex;
    setStepIndex((current) => current === expectedIndex ? current + 1 : current);
  }, []);

  const finished = stepIndex >= steps.length;
  const step = finished ? undefined : steps[stepIndex];
  const copy = step && entry ? entry.steps[step.id] : undefined;
  const hintText = copy?.hint ? pickLang(copy.hint, lang) : "";
  const label = (k: string) => (entry?.labels[k] ? pickLang(entry.labels[k], lang) : "");

  const isActionStep = step?.advance !== "next";
  const isAutoAdvance = !!step?.autoAdvanceMs;
  const isCodeStep = step?.id === "write-code" || snapshot.editingScript !== null;
  const total = steps.length;

  // ---- auto-advance: semak syarat step "check" setiap kali snapshot berubah ----
  useEffect(() => {
    if (!entry || !step) return;
    if (startedRef.current !== stepIndex) {
      startedRef.current = stepIndex;
      baseRef.current = snapshot;
    }
    if (step.advance === "next") return;
    if (step.advance(snapshot, memRef.current, baseRef.current)) {
      advanceFromStep(stepIndex);
    }
  });

  // ---- auto-advance untuk "watch" steps (autoAdvanceMs set) ----
  useEffect(() => {
    if (!step?.autoAdvanceMs) return;
    const t = window.setTimeout(() => {
      advanceFromStep(stepIndex);
    }, step.autoAdvanceMs);
    return () => window.clearTimeout(t);
  }, [stepIndex, step?.autoAdvanceMs, advanceFromStep]);

  // ---- confetti on step change ----
  useEffect(() => {
    if (prevStepRef.current === -1) {
      prevStepRef.current = stepIndex;
      return;
    }
    if (stepIndex !== prevStepRef.current && !finished) {
      setShowConfetti(true);
      setConfettiKey((k) => k + 1);
      const t = setTimeout(() => setShowConfetti(false), 1000);
      prevStepRef.current = stepIndex;
      return () => clearTimeout(t);
    }
    prevStepRef.current = stepIndex;
  }, [stepIndex, finished]);

  // ---- spotlight ----
  const targetSel = step?.target ?? null;
  const rect = targetSel && spotlightTarget?.selector === targetSel ? spotlightTarget.rect : null;
  useEffect(() => {
    if (!targetSel) return undefined;
    const selector = targetSel;
    let scrolled = false;
    const read = () => {
      const el = document.querySelector(`[data-tutorial="${selector}"]`) as HTMLElement | null;
      if (!el) {
        setSpotlightTarget((prev) => prev?.selector === selector ? null : prev);
        return;
      }
      if (!scrolled) {
        scrolled = true;
        try { el.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch {}
      }
      const r = el.getBoundingClientRect();
      const next = { x: r.left, y: r.top, w: r.width, h: r.height };
      setSpotlightTarget((prev) =>
        prev?.selector === selector &&
        prev.rect.x === next.x && prev.rect.y === next.y && prev.rect.w === next.w && prev.rect.h === next.h
          ? prev
          : { selector, rect: next },
      );
    };
    read();
    const iv = window.setInterval(read, 250);
    window.addEventListener("resize", read);
    return () => {
      window.clearInterval(iv);
      window.removeEventListener("resize", read);
    };
  }, [targetSel, stepIndex]);

  // Reposition the smaller instruction card away from the highlighted target.
  // requestAnimationFrame keeps layout measurement out of the synchronous
  // effect body; top/left transitions make changes feel smooth.
  useEffect(() => {
    if (finished || (targetSel && !rect)) return undefined;
    let frame = 0;
    const schedulePosition = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const card = cardRef.current;
        if (!card) return;
        const bounds = card.getBoundingClientRect();
        const next = getTutorialCardPosition(
          window.innerWidth,
          window.innerHeight,
          bounds.width,
          bounds.height,
          rect,
        );
        setCardPosition((prev) =>
          prev?.left === next.left && prev?.top === next.top ? prev : next,
        );
      });
    };
    schedulePosition();
    window.addEventListener("resize", schedulePosition);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedulePosition);
    };
  }, [stepIndex, isCodeStep, finished, targetSel, hintText, rect?.x, rect?.y, rect?.w, rect?.h]);

  if (!entry) return null;

  const onNext = () => {
    if (step?.advance === "next") advanceFromStep(stepIndex);
  };

  const onSkipStep = () => {
    advanceFromStep(stepIndex);
  };

  const completeAndExit = () => {
    markTutorialCompleted(tutorialId);
    onExit();
  };

  // Spotlight — dim the rest of the editor and softly pulse around the target.
  const spotlight = !finished && rect && (
    <div
      style={{
        position: "fixed",
        left: rect.x - 6,
        top: rect.y - 6,
        width: rect.w + 12,
        height: rect.h + 12,
        borderRadius: 10,
        boxShadow: "0 0 0 9999px rgba(15,10,35,0.72)",
        pointerEvents: "none",
        zIndex: 80,
        willChange: "left, top, width, height",
        transition: "left .36s cubic-bezier(.22,1,.36,1), top .36s cubic-bezier(.22,1,.36,1), width .36s cubic-bezier(.22,1,.36,1), height .36s cubic-bezier(.22,1,.36,1)",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          borderRadius: 10,
          border: "2px solid #4a90e2",
          pointerEvents: "none",
        }}
      />
    </div>
  );

  // Dark overlay bila tiada target / target tak jumpa
  const darkOverlay = !finished && !rect && (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", pointerEvents: "none", zIndex: 80 }} />
  );

  const floatingCardStyle: React.CSSProperties = {
    position: "fixed",
    zIndex: 81,
    ...(cardPosition
      ? { left: cardPosition.left, top: cardPosition.top, right: "auto", bottom: "auto" }
      : { right: 12, bottom: 12 }),
    width: "min(84vw, 300px)",
    maxHeight: "calc(100dvh - 24px)",
    overflowY: "auto",
    transition: "left .34s cubic-bezier(.22,1,.36,1), top .34s cubic-bezier(.22,1,.36,1)",
  };

  return (
    <>
      <style>{KEYFRAMES}</style>

      {spotlight}
      {darkOverlay}

      {showConfetti && !finished && (
        <div style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 90 }}>
          <div style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -50%)" }}>
            <ConfettiBurst key={confettiKey} />
          </div>
        </div>
      )}

      {finished ? (
        /* ============== CELEBRATION MODAL — minimal (flat editor scheme) ============== */
        <div
          className="fixed inset-0 flex items-center justify-center p-4"
          style={{ zIndex: 81, background: "rgba(0,0,0,0.6)" }}
        >
          <div
            className="w-[min(92vw,360px)] rounded-2xl shadow-2xl p-6 text-center text-white"
            style={{
              background: "#1e1e1e",
              border: "1px solid #3a3a3a",
              animation: "tutPop .4s ease-out both",
            }}
          >
            <h2 className="text-lg font-bold mb-1" style={{ color: "#ffffff" }}>
              {label("congratsTitle")}
            </h2>
            <p className="text-xs text-[#a0a0a0] mb-5">{label("congratsBody")}</p>
            <button
              onClick={completeAndExit}
              className="w-full py-2.5 rounded-xl font-bold text-sm uppercase tracking-wider transition-colors hover:bg-[#5ba0f2]"
              style={{ background: "#4a90e2", color: "#ffffff" }}
            >
              {label("finish")} →
            </button>
          </div>
        </div>
      ) : isCodeStep ? (
        /* ============== COMPACT CARD for code step ============== */
        <div
          ref={cardRef}
          className="fixed select-text"
          style={{
            ...floatingCardStyle,
            animation: "tutFadeIn .25s ease-out",
          }}
        >
          <div
            className="rounded-xl shadow-2xl overflow-hidden"
            style={{
              background: "#1e1e1e",
              border: "1px solid #3a3a3a",
              opacity: 0.98,
            }}
          >
            <div className="flex items-center justify-between px-2.5 py-1.5">
              <span className="text-[9px] font-bold uppercase tracking-wider text-[#7ab4ff]">
                {stepIndex + 1} / {total}
              </span>
              <button
                onClick={onExit}
                className="text-[#888] hover:text-white p-1 rounded transition-colors"
                title={label("exit")}
                aria-label={label("exit")}
              >
                <X size={12} />
              </button>
            </div>
            <div className="p-2.5">
              {hintText && (
                <p className="text-[11.5px] leading-relaxed text-[#e0e0e0] mb-2">{hintText}</p>
              )}
              {step?.codeSample && (
                <pre
                  className="p-2 rounded text-[10px] font-mono overflow-x-auto whitespace-pre"
                  style={{
                    background: "#141414",
                    border: "1px solid #333333",
                    color: "#86efac",
                  }}
                >
                  {step.codeSample}
                </pre>
              )}
              <div className="mt-2 flex items-center justify-between gap-2">
                <button
                  onClick={onSkipStep}
                  className="text-[9px] text-[#888] hover:text-white underline underline-offset-2 flex items-center gap-1 transition-colors"
                  title={label("skipStep")}
                >
                  <SkipForward size={9} />
                  {label("skipStep")}
                </button>
                <button
                  onClick={() => setConfirmSkip(true)}
                  className="text-[9px] text-[#777] hover:text-[#aaa] underline underline-offset-2 transition-colors"
                >
                  {label("skip")}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ============== REGULAR MINIMAL CARD ============== */
        <div
          ref={cardRef}
          className="fixed select-text"
          style={{
            ...floatingCardStyle,
            animation: "tutFadeIn .25s ease-out",
          }}
        >
          <div
            className="rounded-xl shadow-2xl overflow-hidden"
            style={{
              background: "#1e1e1e",
              border: "1px solid #3a3a3a",
            }}
          >
            <div className="p-2.5">
              {/* Header: step counter + close */}
              <div className="flex items-center justify-between mb-2">
                <span className="text-[9px] font-bold uppercase tracking-wider text-[#7ab4ff]">
                  {stepIndex + 1} / {total}
                </span>
                <button
                  onClick={onExit}
                  className="text-[#888] hover:text-white p-1 rounded transition-colors"
                  title={label("exit")}
                  aria-label={label("exit")}
                >
                  <X size={12} />
                </button>
              </div>

              {/* HINT — the main instruction (no body text) */}
              {hintText && (
                <p className="text-[11.5px] leading-relaxed text-[#e0e0e0]">
                  {hintText}
                </p>
              )}

              {/* Code sample (only for code step — but we handle that in compact card above) */}

              {/* Action buttons */}
              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {isActionStep && !isAutoAdvance && (
                    <button
                      onClick={onSkipStep}
                      className="text-[9.5px] text-[#888] hover:text-white underline underline-offset-2 flex items-center gap-1 transition-colors"
                      title={label("skipStep")}
                    >
                      <SkipForward size={10} />
                      {label("skipStep")}
                    </button>
                  )}
                  <button
                    onClick={() => setConfirmSkip(true)}
                    className="text-[9.5px] text-[#777] hover:text-[#aaa] underline underline-offset-2 transition-colors"
                  >
                    {label("skip")}
                  </button>
                </div>

                {step?.advance === "next" && (
                  <button
                    onClick={onNext}
                    className="px-3.5 py-1.5 rounded-lg font-bold text-[11px] uppercase tracking-wider flex items-center gap-1 transition-colors hover:bg-[#5ba0f2]"
                    style={{
                      background: "#4a90e2",
                      color: "#ffffff",
                    }}
                  >
                    {label("next")}
                    <ChevronRight size={12} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Skip confirm modal */}
      {confirmSkip && (
        <div
          className="fixed inset-0 flex items-center justify-center p-4"
          style={{ zIndex: 82, background: "rgba(0,0,0,0.55)" }}
        >
          <div
            className="w-[min(92vw,340px)] rounded-2xl shadow-2xl p-5 text-[#e0e0e0]"
            style={{
              background: "#1e1e1e",
              border: "1px solid #3a3a3a",
              animation: "tutPop .25s ease-out both",
            }}
          >
            <p className="text-[13px] font-bold text-white mb-2">{label("skipConfirmTitle")}</p>
            <p className="text-[11px] text-[#a0a0a0] mb-4 leading-relaxed">{label("skipConfirmBody")}</p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmSkip(false)}
                className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-[#ccc] hover:text-white hover:bg-white/10 transition-colors"
              >
                {label("skipNo")}
              </button>
              <button
                onClick={onExit}
                className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-white transition-colors hover:bg-[#5ba0f2]"
                style={{ background: "#4a90e2" }}
              >
                {label("skipYes")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
