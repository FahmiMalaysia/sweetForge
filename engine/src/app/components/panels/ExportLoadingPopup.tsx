"use client";

/**
 * ExportLoadingPopup — minimal loading indicator for export operations.
 *
 * DESIGN PRINCIPLES:
 *   - Minimal UI: just a spinner + one line of English text
 *   - No extra chrome: no border, no shadow ring, no title bar
 *   - Doesn't close the app — overlays on top, blocks interaction
 *   - Dismissed by parent via `open` prop
 *
 * USAGE:
 *   <ExportLoadingPopup open={exporting} text="Building web export..." />
 *
 * The popup is intentionally NOT cancelable — exports are quick (< 5s) and
 * canceling mid-zip-generation could leave a corrupted file. The user just
 * waits.
 */

import { Loader2 } from "lucide-react";

interface ExportLoadingPopupProps {
  open: boolean;
  text?: string;
}

export function ExportLoadingPopup({ open, text = "Exporting..." }: ExportLoadingPopupProps) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/40 backdrop-blur-[2px]"
      style={{ pointerEvents: "auto" }}
    >
      <div
        className="bg-[#1a1a1a] px-5 py-4 flex items-center gap-3"
        style={{ borderRadius: 6 }}
      >
        <Loader2 className="h-4 w-4 animate-spin text-[#4a90e2]" />
        <span className="text-xs text-zinc-200 font-medium tracking-wide">
          {text}
        </span>
      </div>
    </div>
  );
}
