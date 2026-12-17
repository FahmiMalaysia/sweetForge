"use client";

/**
 * Teamwork UI — Simple loading bar.
 *
 * Used during client-mode connection attempts. Deliberately minimal:
 *   - A thin orange progress bar that animates left→right indefinitely
 *   - "Loading" text below
 *   - Sharp corners (rounded-none), no border, no shadow
 *
 * Mounted full-screen so the homepage is hidden behind it while the
 * client waits for the host to appear.
 */

import { useEffect, useState } from "react";

interface LoadingBarProps {
  /** Optional label below "Loading". */
  hint?: string;
  /** Optional cancel callback — if provided, shows a Cancel button. */
  onCancel?: () => void;
}

export function LoadingBar({ hint, onCancel }: LoadingBarProps) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let raf = 0;
    let start = 0;
    const cycle = 1400; // ms for one full sweep
    const animate = (t: number) => {
      if (!start) start = t;
      const elapsed = (t - start) % cycle;
      const pct = (elapsed / cycle) * 100;
      setProgress(pct);
      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0a0a0a]">
      <div className="w-72 max-w-[80vw] px-1">
        {/* Bar track — no border, no rounding */}
        <div className="h-1 w-full bg-[#1f1f1f] overflow-hidden">
          {/* Bar fill — sharp corners, indeterminate sweep */}
          <div
            className="h-full bg-[#4a90e2]"
            style={{
              width: "40%",
              transform: `translateX(${progress - 40}%)`,
              transition: "none",
            }}
          />
        </div>
        {/* Label */}
        <div className="mt-3 flex items-center justify-between">
          <span className="text-[11px] text-[#888] uppercase tracking-wider">
            Loading
          </span>
          {hint && (
            <span className="text-[10px] text-[#555] truncate ml-3">
              {hint}
            </span>
          )}
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="mt-4 w-full py-1.5 bg-[#1f1f1f] hover:bg-[#2a2a2a] text-[#888] hover:text-[#ccc] text-[10px] uppercase tracking-wider transition-colors"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
