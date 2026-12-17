"use client";
/**
 * MiniDropdown — small custom dropdown for selecting one option from a list.
 *
 * Used by the collision shape selector (Box / Circle / Polygon) and other
 * small enum-style pickers. Built custom (not shadcn Select) so we can match
 * the engine's compact dark theme and avoid the heavy Radix portal styling.
 *
 * Features:
 *   - Compact — fits in tight property panel rows.
 *   - Click outside / Escape closes.
 *   - Keyboard accessible (Enter to open, Arrow keys to navigate, Enter to select).
 *   - Custom rendering of each option (so we can show icons / colors).
 */
import React, { useRef, useState, useEffect, useCallback } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface MiniDropdownOption<T extends string> {
  value: T;
  label: string;
  /** Optional small description shown below the label in the option. */
  hint?: string;
  /** Optional color dot shown to the left of the label. */
  colorDot?: string;
}

interface MiniDropdownProps<T extends string> {
  value: T;
  options: MiniDropdownOption<T>[];
  onChange: (v: T) => void;
  /** Compact button width — defaults to auto-fit. */
  width?: number | string;
  /** Optional label prefix shown to the left of the trigger. */
  labelPrefix?: string;
  disabled?: boolean;
  title?: string;
}

export function MiniDropdown<T extends string>({
  value,
  options,
  onChange,
  width,
  labelPrefix,
  disabled,
  title,
}: MiniDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState<number>(() =>
    Math.max(0, options.findIndex((o) => o.value === value)),
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.value === value) || options[0];

  // Close on click outside.
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const openMenu = useCallback(() => {
    setHighlightIdx(Math.max(0, options.findIndex((option) => option.value === value)));
    setOpen(true);
  }, [options, value]);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (!open && (e.key === "Enter" || e.key === " " || e.key === "ArrowDown")) {
        e.preventDefault();
        openMenu();
        return;
      }
      if (!open) return;
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightIdx((i) => Math.min(options.length - 1, i + 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightIdx((i) => Math.max(0, i - 1));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const opt = options[highlightIdx];
        if (opt) {
          onChange(opt.value);
          setOpen(false);
        }
      }
    },
    [open, options, highlightIdx, onChange, openMenu],
  );

  return (
    <div
      ref={containerRef}
      className="relative inline-block"
      style={width ? { width } : undefined}
      title={title}
    >
      {labelPrefix && (
        <span className="text-[9px] text-[#888] uppercase tracking-wider mr-1">
          {labelPrefix}
        </span>
      )}
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (open) setOpen(false);
          else openMenu();
        }}
        onKeyDown={onKeyDown}
        className={cn(
          "flex items-center justify-between gap-1 w-full bg-[#111] border border-[#333] hover:border-[#4a90e2] text-[#ccc] text-[10px] rounded px-1.5 py-0.5 outline-none transition-colors",
          disabled && "opacity-50 cursor-not-allowed",
          open && "border-[#4a90e2]",
        )}
      >
        <span className="flex items-center gap-1 truncate">
          {current?.colorDot && (
            <span
              className="w-2 h-2 rounded-full inline-block"
              style={{ background: current.colorDot }}
            />
          )}
          <span className="truncate">{current?.label ?? "(none)"}</span>
        </span>
        <ChevronDown size={10} className={cn("transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div
          className="absolute top-full left-0 mt-0.5 bg-[#1a1a1a] border border-[#4a90e2] rounded shadow-xl z-50 min-w-full overflow-hidden"
          style={{ minWidth: "max-content" }}
        >
          {options.map((opt, idx) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
              onMouseEnter={() => setHighlightIdx(idx)}
              className={cn(
                "flex items-center gap-1.5 w-full text-left px-2 py-1 text-[10px] transition-colors whitespace-nowrap",
                opt.value === value
                  ? "bg-[#4a90e2]/20 text-[#4a90e2]"
                  : highlightIdx === idx
                    ? "bg-[#333] text-white"
                    : "text-[#aaa] hover:bg-[#222]",
              )}
            >
              {opt.colorDot && (
                <span
                  className="w-2 h-2 rounded-full inline-block shrink-0"
                  style={{ background: opt.colorDot }}
                />
              )}
              <span className="flex flex-col">
                <span className="font-bold uppercase">{opt.label}</span>
                {opt.hint && <span className="text-[8px] text-[#666] normal-case font-normal">{opt.hint}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
