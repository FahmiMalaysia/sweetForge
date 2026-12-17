"use client";
/**
 * FontSelector — popup untuk import dan pilih font files.
 *
 * Features:
 * - Upload .ttf, .otf, .woff, .woff2 (reject lain)
 * - Font di-register ke document guna FontFace API → boleh guna terus
 * - Preview setiap font dengan text "The quick brown fox"
 * - Click untuk select font → set ke text component
 *
 * Storage: fonts disimpan sebagai base64 data URL dalam project.assets
 * (type: "font"). Persist ke IndexedDB.
 */
import React, { useRef, useState } from "react";
import { X, Upload, Type, Trash2 } from "lucide-react";

export type FontAsset = {
  id: string;
  name: string;       // display name (e.g. "PixelFont")
  family: string;     // CSS font-family name (e.g. "PixelFont")
  url: string;        // base64 data URL
  format: string;     // "truetype", "opentype", "woff", "woff2"
};

type Props = {
  fonts: FontAsset[];
  onAddFonts: (newFonts: FontAsset[]) => void;
  onDeleteFont: (id: string) => void;
  onSelect: (family: string) => void;
  onClose: () => void;
};

const FONT_EXTENSIONS = [".ttf", ".otf", ".woff", ".woff2"];
const FONT_MIME_TYPES = [
  "font/ttf", "font/otf", "application/font-ttf", "application/font-otf",
  "application/x-font-ttf", "application/x-font-otf",
  "font/woff", "font/woff2", "application/font-woff", "application/font-woff2",
];

function getFontFormat(filename: string): string {
  const ext = filename.toLowerCase().split(".").pop() || "";
  switch (ext) {
    case "ttf": return "truetype";
    case "otf": return "opentype";
    case "woff": return "woff";
    case "woff2": return "woff2";
    default: return "truetype";
  }
}

function isFontFile(file: File): boolean {
  const name = file.name.toLowerCase();
  if (FONT_EXTENSIONS.some(ext => name.endsWith(ext))) return true;
  if (file.type && FONT_MIME_TYPES.includes(file.type)) return true;
  return false;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function getFontName(filename: string): string {
  // "PixelFont.ttf" → "PixelFont"
  const name = filename.replace(/\.[^/.]+$/, "");
  // Remove spaces, special chars — CSS font-family mesti valid identifier
  return name.replace(/[^a-zA-Z0-9_-]/g, "");
}

export default function FontSelector({
  fonts,
  onAddFonts,
  onDeleteFont,
  onSelect,
  onClose,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    setError("");
    const newFonts: FontAsset[] = [];
    const rejected: string[] = [];

    for (const file of Array.from(e.target.files)) {
      if (!isFontFile(file)) {
        rejected.push(file.name);
        continue;
      }
      try {
        const url = await fileToBase64(file);
        const family = getFontName(file.name);
        const format = getFontFormat(file.name);
        // Register font ke document supaya boleh guna terus
        try {
          const fontFace = new FontFace(family, `url(${url})`, {
            style: "normal",
            weight: "normal",
          } as any);
          await fontFace.load();
          document.fonts.add(fontFace);
        } catch (err) {
          console.warn(`Failed to load font ${family}:`, err);
        }
        newFonts.push({
          id: `font_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          family,
          url,
          format,
        });
      } catch (err) {
        rejected.push(file.name);
      }
    }

    if (newFonts.length > 0) {
      onAddFonts(newFonts);
    }
    if (rejected.length > 0) {
      setError(`Rejected (bukan font): ${rejected.join(", ")}`);
    }
    // Reset input supaya boleh upload file sama lagi
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-[#1e1e1e] border border-[#333] shadow-2xl p-4 w-full max-w-lg rounded-xl flex flex-col h-[70vh]">
        <div className="flex justify-between items-center mb-4">
          <span className="text-xs font-bold uppercase tracking-widest text-white">
            Font Manager
          </span>
          <button onClick={onClose} className="text-[#888] hover:text-white">
            <X size={16} />
          </button>
        </div>

        <div className="flex justify-between items-center mb-3">
          <p className="text-xs text-[#aaa]">
            Upload .ttf, .otf, .woff, .woff2 — click to select.
          </p>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 bg-[#4a90e2]/20 hover:bg-[#4a90e2]/40 border border-[#4a90e2]/50 text-[#4a90e2] rounded flex items-center text-xs font-bold uppercase"
          >
            <Upload size={14} className="mr-1" /> Upload Font
          </button>
          <input
            type="file"
            multiple
            accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
            style={{ display: "none" }}
            ref={fileInputRef}
            onChange={handleFileChange}
          />
        </div>

        {error && (
          <div className="mb-3 p-2 bg-red-900/30 border border-red-700/50 rounded text-[10px] text-red-300">
            {error}
          </div>
        )}

        <div className="flex-1 overflow-y-auto bg-[#111] border border-[#222] rounded p-2">
          {fonts.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-[#666]">
              <Type size={32} className="mb-2 opacity-20" />
              <p className="text-xs">No fonts imported yet.</p>
              <p className="text-[10px] text-[#444] mt-1">Upload .ttf / .otf / .woff / .woff2</p>
            </div>
          ) : (
            <div className="space-y-1">
              {fonts.map((f) => (
                <div
                  key={f.id}
                  className="bg-[#2a2a2a] border border-[#3a3a3a] hover:border-[#4a90e2] rounded p-2 flex items-center gap-2 group transition-colors"
                >
                  <button
                    onClick={() => onSelect(f.family)}
                    className="flex-1 text-left"
                  >
                    <div
                      className="text-lg text-[#e0e0e0] truncate"
                      style={{ fontFamily: f.family }}
                    >
                      {f.name} — The quick brown fox
                    </div>
                    <div className="text-[9px] text-[#666] font-mono">
                      family: "{f.family}" · format: {f.format}
                    </div>
                  </button>
                  <button
                    onClick={() => onDeleteFont(f.id)}
                    className="text-[#666] hover:text-red-400 p-1 rounded opacity-0 group-hover:opacity-100 transition-opacity"
                    title="Delete font"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-3 pt-2 border-t border-[#333] text-[10px] text-[#666]">
          Built-in: sans-serif · serif · monospace · cursive · fantasy
        </div>
      </div>
    </div>
  );
}
