"use client";

/**
 * OnboardingPrompt v4 — minimal, no mascot, flat editor scheme.
 * User tak suka banyak UI dan robot. Simple flat card (panel #1e1e1e +
 * border #3a3a3a, aksen biru #4a90e2) — sama bahasa visual dengan editor.
 */

import React from "react";
import { useLanguage } from "@/lib/i18n";
import { pickLang, type Localized } from "@/lib/tutorials/types";
import { markOnboardingSeen } from "@/lib/tutorials/progress";

const TEXT: Record<string, Localized> = {
  title: {
    en: "Welcome!",
    ms: "Selamat datang!",
    id: "Selamat datang!",
    es: "¡Bienvenido!",
  },
  body: {
    en: "Want a short 3-minute tutorial? You'll build your first joystick player step by step.",
    ms: "Mahu tutorial ringkas 3 minit? Anda akan bina pemain joystick pertama langkah demi langkah.",
    id: "Mau tutorial singkat 3 menit? Kamu akan membuat pemain joystick pertama langkah demi langkah.",
    es: "¿Quieres un tutorial corto de 3 minutos? Crearás tu primer jugador con joystick paso a paso.",
  },
  start: {
    en: "Start",
    ms: "Mula",
    id: "Mulai",
    es: "Empezar",
  },
  cancel: {
    en: "Skip",
    ms: "Langkau",
    id: "Lewati",
    es: "Saltar",
  },
};

interface OnboardingPromptProps {
  onStart: () => void;
  onDismiss: () => void;
}

export function OnboardingPrompt({ onStart, onDismiss }: OnboardingPromptProps) {
  const lang = useLanguage();
  const u = (k: string) => pickLang(TEXT[k], lang);

  const start = () => {
    markOnboardingSeen();
    onStart();
  };
  const cancel = () => {
    markOnboardingSeen();
    onDismiss();
  };

  return (
    <>
      <style>{`
        @keyframes tutPop { 0% { transform: scale(.95); opacity: 0; } 60% { transform: scale(1.02); opacity: 1; } 100% { transform: scale(1); } }
      `}</style>
      <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.6)", backdropFilter: "blur(2px)" }}>
        <div
          className="w-[min(92vw,360px)] rounded-2xl shadow-2xl p-5 text-[#e0e0e0]"
          style={{
            background: "#1e1e1e",
            border: "1px solid #3a3a3a",
            animation: "tutPop .4s ease-out both",
          }}
        >
          <h2 className="text-base font-bold mb-2" style={{ color: "#ffffff" }}>{u("title")}</h2>
          <p className="text-xs leading-relaxed mb-5 text-[#a0a0a0]">{u("body")}</p>
          <div className="flex items-center justify-end gap-3">
            <button
              onClick={cancel}
              className="px-4 py-2 text-xs font-semibold text-[#999] hover:text-white hover:bg-white/5 rounded-xl transition-colors"
            >
              {u("cancel")}
            </button>
            <button
              onClick={start}
              className="px-5 py-2 text-xs font-bold rounded-xl transition-colors hover:bg-[#5ba0f2]"
              style={{
                background: "#4a90e2",
                color: "#ffffff",
              }}
            >
              {u("start")} →
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
