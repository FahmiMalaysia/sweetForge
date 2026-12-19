"use client";
/**
 * FontFamilyField — dropdown pilihan font untuk Properties panel.
 *
 * Senarai:
 *  - Font disediakan ENGINE (generic family + web-safe fonts biasa)
 *  - Font DI-INSTALL (font yang user import ke project + font yang sudah
 *    dimuatkan dalam browser/document.fonts)
 *  - Custom value lama (kalau value semasa tak ada dalam senarai, ia
 *    dipaparkan sebagai pilihan tambahan supaya data lama tak hilang)
 *
 * Dropdown asal (native <select>) digunakan supaya:
 *  - tak ter-clip oleh scroll panel editor,
 *  - pada mobile, ia buka picker OS yang selesa (bukan keyboard).
 */
import React, { useMemo } from "react";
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

function stripQuotes(name: string): string {
  return name.trim().replace(/^["']+|["']+$/g, "");
}

/** Collect any non-internal loaded FontFace names not already listed. */
function readExtraLoadedFonts(known: Set<string>): string[] {
  if (typeof document === "undefined" || !("fonts" in document)) return [];
  const out = new Set<string>();
  try {
    document.fonts.forEach((face) => {
      if (!face || (face.status && face.status !== "loaded")) return;
      const clean = stripQuotes(face.family || "");
      if (!clean) return;
      // Skip hashed internal Next.js font identifiers like __Montserrat_abc123
      if (clean.startsWith("__") || /^Montserrat Fallback$/i.test(clean)) return;
      if (known.has(clean.toLowerCase())) return;
      out.add(clean);
    });
  } catch {
    // Some embedded WebViews throw when iterating document.fonts
  }
  return Array.from(out).sort((a, b) => a.localeCompare(b));
}

type Props = {
  value: string;
  onChange: (family: string) => void;
  fonts: FontAsset[];
  className?: string;
  /** Dipanggil bila user pilih "＋ Import font…" dari dropdown. */
  onImport?: () => void;
};

export default function FontFamilyField({ value, onChange, fonts, className = "", onImport }: Props) {
  const current = stripQuotes(value || "sans-serif") || "sans-serif";

  const { installedList, isCustom } = useMemo(() => {
    const engineLower = new Set(ENGINE_FONT_FAMILIES.map((f) => f.value.toLowerCase()));
    const seen = new Set<string>(engineLower);
    const items: { key: string; value: string; label: string }[] = [];

    for (const f of fonts || []) {
      const fam = stripQuotes(f.family || "");
      if (!fam) continue;
      if (seen.has(fam.toLowerCase())) continue;
      seen.add(fam.toLowerCase());
      items.push({ key: `proj-${f.id}`, value: fam, label: f.name || fam });
    }

    for (const fam of readExtraLoadedFonts(seen)) {
      seen.add(fam.toLowerCase());
      items.push({ key: `loaded-${fam}`, value: fam, label: fam });
    }

    const custom = !seen.has(current.toLowerCase());
    return { installedList: items, isCustom: custom };
  }, [fonts, current]);

  return (
    <select
      aria-label="Font family"
      value={current}
      onChange={(e) => {
        if (e.target.value === "__import__") {
          onImport?.();
          return;
        }
        onChange(e.target.value);
      }}
      className={`min-w-0 flex-1 bg-[#1e1e1e] border border-[#3a3a3a] rounded px-2 py-1 text-xs text-[#e0e0e0] outline-none ${className}`}
      title="Font family — engine fonts + installed project fonts"
    >
      {isCustom && <option value={current}>{current} (custom)</option>}
      <optgroup label="── Engine ──">
        {ENGINE_FONT_FAMILIES.map((f) => (
          <option key={f.value} value={f.value}>{f.label}</option>
        ))}
      </optgroup>
      <optgroup label={`── Installed (${installedList.length}) ──`}>
        {installedList.length === 0 ? (
          <option value="__none" disabled>(none imported yet)</option>
        ) : (
          installedList.map((f) => (
            <option key={f.key} value={f.value}>{f.label}</option>
          ))
        )}
      </optgroup>
      {onImport && <option value="__import__">＋ Import font…</option>}
    </select>
  );
}
