"use client";
/**
 * ToolsMenu — senarai alat bantu (butang TOOL di sebelah + ADD).
 *
 * v1.5.14: dipermudah atas permintaan user — versi pertama terlalu "hias"
 * (kepala ambar, kad berlangkah, lencana Start). Kini senarai ringkas:
 * satu baris setiap alat (ikon, nama, satu ayat), warna neutral editor.
 * Alat tidak mengubah game — hanya membantu dev membaca nilai.
 */
import React from "react";
import { Wrench, Crosshair, ChevronRight } from "lucide-react";
import { useModalClose } from "./useModalClose";

type ToolDef = {
  id: string;
  name: string;
  summary: string;
  icon: React.ReactNode;
  start: () => void;
};

export function ToolsMenu({ open, onClose, onStartCameraOffset }: {
  open: boolean;
  onClose: () => void;
  onStartCameraOffset: () => void;
}) {
  useModalClose(open, onClose);
  if (!open) return null;
  const tools: ToolDef[] = [
    {
      id: "camera-offset",
      name: "Get Offset Camera",
      summary: "Find offset_x / offset_y for camera_follow()",
      icon: <Crosshair size={14} />,
      start: onStartCameraOffset,
    },
  ];
  return (
    <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="w-full max-w-[300px] bg-[#1e1e1e] border border-[#333] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        data-tools-menu
      >
        <div className="flex items-center justify-between px-3 py-2 border-b border-[#2a2a2a]">
          <div className="text-[11px] font-semibold text-[#ddd]">Tools</div>
          <button onClick={onClose} className="text-[#888] hover:text-white text-xs" aria-label="Close">✕</button>
        </div>
        <div className="p-1.5">
          {tools.map((tool) => (
            <button
              key={tool.id}
              type="button"
              data-tool={tool.id}
              onClick={() => { onClose(); tool.start(); }}
              className="w-full flex items-center gap-2.5 px-2 py-2 text-left hover:bg-[#2a2a2a]"
            >
              <span className="shrink-0 text-[#aaa]">{tool.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] text-[#e6e6e6] leading-tight">{tool.name}</span>
                <span className="block text-[9px] text-[#777] leading-tight mt-0.5 truncate">{tool.summary}</span>
              </span>
              <ChevronRight size={12} className="shrink-0 text-[#555]" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Butang TOOL untuk TopToolbar (di sebelah + ADD). */
export function ToolsButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      data-tools-button
      onClick={onOpen}
      className="p-1 px-2 bg-[#3a3a3a]/60 hover:bg-[#4a4a4a] text-[#ccc] rounded text-[10px] uppercase font-bold tracking-wider active:scale-95 transition-transform flex items-center"
      title="Tools"
    >
      <Wrench size={11} className="inline" />
      <span className="hidden sm:inline ml-0.5">Tool</span>
    </button>
  );
}
