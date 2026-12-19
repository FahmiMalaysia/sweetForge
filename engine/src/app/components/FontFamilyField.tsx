"use client";
/**
 * FontFamilyField — dropdown pilihan font untuk Properties panel.
 *
 * Senarai:
 *  - Font disediakan ENGINE (generic family + web-safe fonts biasa)
 *  - Font DI-INSTALL (font yang user import ke project — project.fonts)
 *  - Custom value lama (kalau value semasa tak ada dalam senarai, ia
 *    dipaparkan sebagai pilihan tambahan supaya data lama tak hilang)
 *
 * Dropdown asal (native <select>) digunakan supaya:
 *  - tak ter-clip oleh scroll panel editor,
 *  - pada mobile, ia buka picker OS yang selesa (bukan keyboard).
 */
import React from "react";
import type { FontAsset } from "./FontSelector";

export const ENGINE_FONT_FAMILIES: { value: string; label: string }[] = [
  { value: "sans-serif", label: "Sans Serif" },
  { value: "serif", label: "Serif" },
  { value: "monospace", label: "Monospace" },
  { value: "cursive", label: "Cursive" },
  { value: "fantasy", label: "Fantasy" },
  { value: "system-ui", label: "System UI" },
  { value: "Arial", label: "Arial" },
  { value: "Helvetica", label: "Helvetica" },
  { value: "Georgia", label: "Georgia" },
  { value: "Times New Roman", label: "Times New Roman" },
  { value: "Courier New", label: "Courier New" },
  { value: "Verdana", label: "Verdana" },
  { value: "Trebuchet MS", label: "Trebuchet MS" },
  { value: "Tahoma", label: "Tahoma" },
  { value: "Impact", label: "Impact" },
];

type Props = {
  value: string;
  onChange: (family: string) => void;
  fonts: FontAsset[];
  className?: string;
  /** Dipanggil bila user pilih "＋ Import font…" dari dropdown. */
  onImport?: () => void;
};

export default function FontFamilyField({ value, onChange, fonts, className = "", onImport }: Props) {
  const current = value || "sans-serif";
  const engineValues = new Set(ENGINE_FONT_FAMILIES.map((f) => f.value));
  const installedValues = new Set(fonts.map((f) => f.family));
  const isCustom = !engineValues.has(current) && !installedValues.has(current);

  return (
    <select
      value={current}
      onChange={(e) => {
        if (e.target.value === "__import__") {
          onImport?.();
          return;
        }
        onChange(e.target.value);
      }}
      className={`bg-[#1e1e1e] border border-[#3a3a3a] rounded px-2 py-1 text-xs text-[#e0e0e0] outline-none max-w-[58%] min-w-0 ${className}`}
      title="Font family — engine fonts + imported project fonts"
    >
      {isCustom && <option value={current}>{current} (custom)</option>}
      <optgroup label="── Engine ──">
        {ENGINE_FONT_FAMILIES.map((f) => (
          <option key={f.value} value={f.value}>{f.label}</option>
        ))}
      </optgroup>
      <optgroup label={`── Installed (${fonts.length}) ──`}>
        {fonts.length === 0 ? (
          <option value="__none" disabled>(none imported yet)</option>
        ) : (
          fonts.map((f) => (
            <option key={f.id} value={f.family}>{f.name}</option>
          ))
        )}
      </optgroup>
      {onImport && <option value="__import__">＋ Import font…</option>}
    </select>
  );
}
