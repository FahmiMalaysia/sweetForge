"use client";

/**
 * TutorialMenuModal — senarai tutorial (Project menu → Tutorial).
 * Klik "Mula" → confirm "nak main?" → Mula/Batal. Senarai diambil terus dari
 * registry, jadi tutorial baru muncul automatik bila didaftarkan.
 * Tutorial boleh dimainkan berulang kali.
 */

import React, { useState } from "react";
import { X, BookOpen, Play } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { TUTORIALS } from "@/lib/tutorials/registry";
import { getTutorialProgress } from "@/lib/tutorials/progress";
import { pickLang, type Localized } from "@/lib/tutorials/types";
import { useModalClose } from "@/app/components/panels/useModalClose";

const UI: Record<string, Localized> = {
  title: { en: "Tutorial", ms: "Tutorial", id: "Tutorial", es: "Tutorial" },
  subtitle: {
    en: "Pick a tutorial. You can replay any tutorial as many times as you like.",
    ms: "Pilih tutorial. Anda boleh main semula bila-bila masa, berapa kali pun.",
    id: "Pilih tutorial. Kamu bisa mengulang tutorial kapan saja.",
    es: "Elige un tutorial. Puedes repetirlo las veces que quieras.",
  },
  confirm: {
    en: "Want to play this tutorial?",
    ms: "Nak main tutorial ini?",
    id: "Mau main tutorial ini?",
    es: "¿Quieres jugar este tutorial?",
  },
  start: { en: "Start", ms: "Mula", id: "Mulai", es: "Empezar" },
  cancel: { en: "Cancel", ms: "Batal", id: "Batal", es: "Cancelar" },
  play: { en: "Play", ms: "Main", id: "Main", es: "Jugar" },
  done: { en: "Completed {n}x", ms: "Siap {n}x", id: "Selesai {n}x", es: "Completado {n}x" },
};

interface TutorialMenuModalProps {
  open: boolean;
  onClose: () => void;
  onStart: (tutorialId: string) => void;
}

export function TutorialMenuModal({ open, onClose, onStart }: TutorialMenuModalProps) {
  const lang = useLanguage();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  useModalClose(open, () => {
    if (confirmId) setConfirmId(null);
    else onClose();
  });

  if (!open) return null;
  const u = (k: string) => pickLang(UI[k], lang);
  const confirmEntry = TUTORIALS.find((t) => t.definition.id === confirmId);

  return (
    <>
      <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
        <div
          className="bg-[#1e1e1e] border border-[#333] shadow-2xl rounded-lg w-full max-w-[420px] flex flex-col max-h-[80vh] overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#2a2a2a]">
            <div className="flex items-center gap-2 text-white font-bold text-sm">
              <BookOpen size={16} className="text-[#4a90e2]" />
              {u("title")}
            </div>
            <button onClick={onClose} className="text-[#888] hover:text-white p-1" aria-label="Close">
              <X size={16} />
            </button>
          </div>
          <p className="px-4 pt-3 text-[11px] text-[#999]">{u("subtitle")}</p>
          <div className="p-3 space-y-2 overflow-y-auto">
            {TUTORIALS.map((t) => {
              const progress = getTutorialProgress(t.definition.id);
              return (
                <button
                  key={t.definition.id}
                  onClick={() => setConfirmId(t.definition.id)}
                  className="w-full text-left p-3 rounded border border-[#333] bg-[#252525] hover:bg-[#2c2c2c] hover:border-[#4a90e2]/60 transition-colors flex items-start gap-3"
                >
                  <Play size={14} className="mt-0.5 text-[#4a90e2] shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[12px] font-bold text-[#e0e0e0]">{pickLang(t.meta, lang)}</span>
                    <span className="block text-[10px] text-[#888] mt-0.5">{pickLang(t.description, lang)}</span>
                    {progress.completedCount > 0 && (
                      <span className="block text-[9px] text-[#5ba32b] mt-1 font-semibold">
                        {pickLang(UI.done, lang).replace("{n}", String(progress.completedCount))}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {confirmEntry && (
        <div className="fixed inset-0 z-[70] bg-black/70 flex items-center justify-center p-4" onClick={() => setConfirmId(null)}>
          <div
            className="bg-[#1e1e1e] border border-[#333] rounded-lg shadow-2xl w-full max-w-[320px] p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-[12px] font-bold text-white mb-1">{u("confirm")}</p>
            <p className="text-[11px] text-[#999] mb-4">{pickLang(confirmEntry.meta, lang)}</p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmId(null)}
                className="px-3 py-1.5 rounded text-[11px] font-bold text-[#aaa] hover:text-white hover:bg-[#333]"
              >
                {u("cancel")}
              </button>
              <button
                onClick={() => {
                  const id = confirmEntry.definition.id;
                  setConfirmId(null);
                  onClose();
                  onStart(id);
                }}
                className="px-3 py-1.5 rounded text-[11px] font-bold bg-[#4a90e2] hover:bg-[#5b9cf2] text-white"
              >
                {u("start")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
