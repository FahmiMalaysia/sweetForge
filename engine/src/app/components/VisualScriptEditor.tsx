"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Code2, GripVertical, Move, PanelLeft, Pencil, Plus, Puzzle, Search, Trash2, X,
} from "lucide-react";
import { parseScriptWithDiagnostics } from "@/lib/scriptEngine";
import {
  BLOCK_CATEGORY_META,
  BLOCK_CATEGORY_ORDER,
  FRIENDLY_CALLS,
  buildBlockPalette,
  classifyBlockShape,
  EVENT_NAMES,
} from "@/lib/scriptBlocks";
import type { BlockCategory, BlockPaletteEntry, BlockShape } from "@/lib/scriptBlocks";

export type VisualBlockKind = "event" | "control" | "variable" | "function" | "comment" | "raw" | "error" | "blank";
export type VisualLine = { number: number; raw: string; indent: number; text: string; kind: VisualBlockKind; error?: string };
export type VisualBlockNode = VisualLine & { index: number; children: VisualBlockNode[] };

function classifyLine(text: string): VisualBlockKind {
  const value = text.trim();
  if (!value) return "blank";
  if (value.startsWith("#")) return "comment";
  if (/^on\s+\S/.test(value)) return "event";
  if (/^(if|elif|else|for|while|def|return|break|continue|pass)\b/.test(value)) return "control";
  if (/^(g\.|l\.|self\.props\.|set_var\s*\()/.test(value) || /(^|[^=!<>])=(?!=)/.test(value)) return "variable";
  if (/^[A-Za-z_][\w.]*\s*\(/.test(value)) return "function";
  return "raw";
}

function obviousLineError(raw: string): string | undefined {
  const text = raw.trim();
  if (!text || text.startsWith("#")) return undefined;
  if (/^(on\s+.+|if\s+.+|elif\s+.+|else|for\s+.+|while\s+.+|def\s+.+)\s*$/.test(text) && !text.endsWith(":")) return "Expected ':' at the end of this block";
  if (/(^|[^=!<>])=(?!=)\s*$/.test(text)) return "Expected a value after '='";
  return undefined;
}

export function codeToVisualLines(code: string): VisualLine[] {
  if (code === "") return [];
  const diagnostics = parseScriptWithDiagnostics(code).errors;
  const byLine = new Map(diagnostics.map((error) => [Math.max(1, error.line), error.message]));
  return code.split("\n").map((raw, index) => {
    const leading = raw.match(/^\s*/)?.[0] || "";
    const error = byLine.get(index + 1) || obviousLineError(raw);
    return {
      number: index + 1,
      raw,
      indent: Math.floor(leading.replace(/\t/g, "    ").length / 4),
      text: raw.slice(leading.length),
      kind: error ? "error" : classifyLine(raw),
      error,
    };
  });
}

export function buildVisualBlockTree(code: string): VisualBlockNode[] {
  const roots: VisualBlockNode[] = [];
  const stack: VisualBlockNode[] = [];
  codeToVisualLines(code).forEach((line, index) => {
    const node: VisualBlockNode = { ...line, index, children: [] };
    while (stack.length && line.indent <= stack[stack.length - 1]!.indent) stack.pop();
    if (stack.length) stack[stack.length - 1]!.children.push(node); else roots.push(node);
    stack.push(node);
  });
  return roots;
}

export function visualStackEnd(lines: VisualLine[], index: number): number {
  const line = lines[index];
  if (!line || line.kind === "blank") return index + 1;
  const endOfBlock = (i: number) => {
    const base = lines[i]!.indent;
    let end = i + 1;
    while (end < lines.length && lines[end]!.indent > base) end++;
    return end;
  };
  const end = endOfBlock(index);
  if (line.kind === "event") return end;
  const base = line.indent;
  let cursor = end;
  while (cursor < lines.length) {
    const next = lines[cursor]!;
    if (next.kind === "blank") break;
    if (next.indent < base) break;
    if (classifyBlockShape(lines[cursor - 1]!.kind, lines[cursor - 1]!.text) === "cap") break;
    cursor = endOfBlock(cursor);
  }
  return cursor;
}

const PALETTE = buildBlockPalette();

const EVENT_CHOICES: { name: string; label: string; code: string }[] = (() => {
  const seen = new Map<string, { name: string; label: string; code: string }>();
  PALETTE.filter((entry) => entry.category === "events").forEach((entry) => {
    const first = entry.code.split("\n")[0]!;
    const name = first.match(/^on\s+([\w_]+)/)?.[1];
    if (name && !seen.has(name)) seen.set(name, { name, label: entry.label, code: first });
  });
  return [...seen.values()];
})();

const PALETTE_BY_PREFIX: { prefix: string; entry: BlockPaletteEntry }[] = PALETTE.map((entry) => ({
  prefix: entry.code.split("\n")[0]!.split("(")[0]!.trim().toLowerCase(),
  entry,
})).filter((item) => item.prefix.length > 0);

const FALLBACK_CATEGORY: Record<VisualBlockKind, BlockCategory> = {
  event: "events",
  control: "control",
  variable: "variables",
  function: "motion",
  comment: "advanced",
  raw: "advanced",
  error: "advanced",
  blank: "advanced",
};

function matchPaletteEntry(text: string): BlockPaletteEntry | undefined {
  const value = text.trim().toLowerCase();
  if (!value) return undefined;
  const exact = PALETTE_BY_PREFIX.find((item) => value === item.prefix);
  if (exact) return exact.entry;
  const starts = PALETTE_BY_PREFIX.filter((item) => value.startsWith(item.prefix))
    .sort((a, b) => b.prefix.length - a.prefix.length);
  return starts[0]?.entry;
}

/**
 * Pengesanan blok REPORTER (blok nilai seperti `get_*`, `is_*`, `key_*`,
 * `load_*`, `find_*`, `obj_*`, `collide_with`, `delta`, `time`, fungsi matematik).
 * Blok ini berbentuk pil bujur Scratch dan boleh DISERET TERUS MASUK ke dalam
 * mana-mana slot nilai (`Set variable = [ ... ]`, `if [ ... ]`, `Wait [ ... ]`, dsb.)!
 */
const REPORTER_FN_RE = /^(get|get_\w+|is_\w+|has_\w+|key_\w+|find_\w+|obj_\w+|collide_with|load_storage|load_ram|tr|available_locales|abs|min|max|int|float|str|len|round|floor|ceil|sqrt|sin|cos|tan|atan2|pow|clamp|lerp|random|random_int|distance|angle_between)\s*\(/;
const REPORTER_GLOBAL_SET = new Set([
  "delta", "time", "fps", "touch_x", "touch_y", "touch_down", "touch_count",
  "screen_w", "screen_h", "camera_x", "camera_y", "True", "False", "None",
]);

export function isReporterExpression(code: string): boolean {
  const s = code.trim();
  if (!s || s.includes("\n")) return false;
  if (REPORTER_GLOBAL_SET.has(s)) return true;
  return REPORTER_FN_RE.test(s);
}

export function isReporterPaletteEntry(entry: BlockPaletteEntry): boolean {
  if (entry.shape === "hat" || entry.shape === "c" || entry.shape === "cap") return false;
  if (entry.category === "sensing" && entry.shape === "raw") return true;
  return isReporterExpression(entry.code);
}

function reporterMetaFor(expr: string): { color: string; border: string; label: string; fnName?: string; args?: string } | null {
  const s = expr.trim();
  if (!isReporterExpression(s)) return null;
  const call = s.match(/^([A-Za-z_]\w*)\((.*)\)$/);
  if (call) {
    const fnName = call[1]!;
    const matched = matchPaletteEntry(fnName);
    const cat: BlockCategory = matched ? matched.category : (fnName.startsWith("get") ? "sensing" : "sensing");
    const meta = BLOCK_CATEGORY_META[cat];
    return {
      color: meta.color,
      border: meta.border,
      label: FRIENDLY_CALLS[fnName] || fnName.replace(/_/g, " "),
      fnName,
      args: call[2] || "",
    };
  }
  const meta = BLOCK_CATEGORY_META.sensing;
  return { color: meta.color, border: meta.border, label: s };
}

function blockCategory(node: VisualBlockNode): BlockCategory {
  const matched = matchPaletteEntry(node.text);
  if (matched) return matched.category;
  const effectiveKind = node.kind === "error" ? classifyLine(node.text) : node.kind;
  if (effectiveKind === "variable") return "variables";
  if (effectiveKind === "function") return "motion";
  return FALLBACK_CATEGORY[effectiveKind] || "advanced";
}

function blockShape(node: VisualBlockNode): BlockShape {
  const effectiveKind = node.kind === "error" ? classifyLine(node.text) : node.kind;
  return classifyBlockShape(effectiveKind, node.text);
}

function changedFromSnapshot(line: VisualLine, snapshot?: string): boolean {
  if (snapshot === undefined) return line.raw.trim().length > 0;
  const old = snapshot.split("\n")[line.number - 1];
  return old !== line.raw;
}

function splitTopLevelArgs(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  const out: string[] = [];
  let cur = "";
  let quote: string | null = null;
  let depth = 0;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]!;
    if (quote) {
      cur += ch;
      if (ch === "\\" && i + 1 < trimmed.length) { cur += trimmed[++i]!; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === "(" || ch === "[" || ch === "{") { depth++; cur += ch; continue; }
    if (ch === ")" || ch === "]" || ch === "}") { depth = Math.max(0, depth - 1); cur += ch; continue; }
    if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; continue; }
    cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function parseEventArgs(text: string): { name: string; args: string[]; hasParens: boolean } | null {
  const m = text.match(/^on\s+([\w_]+)\s*(?:\((.*)\))?\s*:?\s*$/);
  if (!m) return null;
  const hasParens = m[2] !== undefined;
  return { name: m[1]!, args: hasParens ? splitTopLevelArgs(m[2]!) : [], hasParens };
}

function splitCondition(condition: string): string[] {
  return condition.split(/(\|\||&&|\band\b|\bor\b|==|!=|>=|<=|>|<|\+|-|\*|\/|\(|\))/g).map((part) => part.trim()).filter(Boolean);
}

// ============================================================================
// REAL SCRATCH 3 / BLOCKLY SVG PUZZLE GEOMETRY
// ============================================================================
const NOTCH_X1 = 12;
const NOTCH_X2 = 16;
const NOTCH_X3 = 32;
const NOTCH_X4 = 36;
const NOTCH_D = 5;
const HAT_ARCH = 14;
const C_SPINE = 16;

type ScratchSvgVariant = "hat" | "stack" | "cap" | "c-top" | "c-end";

function buildScratchPath(variant: ScratchSvgVariant, w: number, h: number): string {
  const W = Math.max(64, Math.round(w));
  const H = Math.max(28, Math.round(h));
  const s = 0.75;
  const r = 4;

  if (variant === "hat") {
    const top = HAT_ARCH + s;
    const bot = HAT_ARCH + H - s;
    const archEnd = Math.min(86, W - 12);
    return [
      `M ${s},${top}`,
      `C ${archEnd * 0.22},${-3} ${archEnd * 0.78},${-3} ${archEnd},${top}`,
      `L ${W - r},${top} Q ${W - s},${top} ${W - s},${top + r}`,
      `L ${W - s},${bot - r} Q ${W - s},${bot} ${W - r},${bot}`,
      `L ${NOTCH_X4},${bot} L ${NOTCH_X3},${bot + NOTCH_D} L ${NOTCH_X2},${bot + NOTCH_D} L ${NOTCH_X1},${bot}`,
      `L ${r},${bot} Q ${s},${bot} ${s},${bot - r} Z`,
    ].join(" ");
  }

  if (variant === "c-top") {
    const bot = H - s;
    const in1 = C_SPINE + NOTCH_X1;
    const in2 = C_SPINE + NOTCH_X2;
    const in3 = C_SPINE + NOTCH_X3;
    const in4 = C_SPINE + NOTCH_X4;
    return [
      `M ${s},${r} Q ${s},${s} ${r},${s}`,
      `L ${NOTCH_X1},${s} L ${NOTCH_X2},${s + NOTCH_D} L ${NOTCH_X3},${s + NOTCH_D} L ${NOTCH_X4},${s}`,
      `L ${W - r},${s} Q ${W - s},${s} ${W - s},${r}`,
      `L ${W - s},${bot - r} Q ${W - s},${bot} ${W - r},${bot}`,
      `L ${in4},${bot} L ${in3},${bot + NOTCH_D} L ${in2},${bot + NOTCH_D} L ${in1},${bot}`,
      `L ${C_SPINE + r},${bot} Q ${C_SPINE + s},${bot} ${C_SPINE + s},${bot + r}`,
      `L ${C_SPINE + s},${H} L ${s},${H} Z`,
    ].join(" ");
  }

  if (variant === "c-end") {
    const bot = H - s;
    const in1 = C_SPINE + NOTCH_X1;
    const in2 = C_SPINE + NOTCH_X2;
    const in3 = C_SPINE + NOTCH_X3;
    const in4 = C_SPINE + NOTCH_X4;
    return [
      `M ${s},0 L ${C_SPINE + s},0`,
      `Q ${C_SPINE + s},${s} ${C_SPINE + r},${s}`,
      `L ${in1},${s} L ${in2},${s + NOTCH_D} L ${in3},${s + NOTCH_D} L ${in4},${s}`,
      `L ${W - r},${s} Q ${W - s},${s} ${W - s},${r}`,
      `L ${W - s},${bot - r} Q ${W - s},${bot} ${W - r},${bot}`,
      `L ${NOTCH_X4},${bot} L ${NOTCH_X3},${bot + NOTCH_D} L ${NOTCH_X2},${bot + NOTCH_D} L ${NOTCH_X1},${bot}`,
      `L ${r},${bot} Q ${s},${bot} ${s},${bot - r} Z`,
    ].join(" ");
  }

  const bot = H - s;
  const topPart = [
    `M ${s},${r} Q ${s},${s} ${r},${s}`,
    `L ${NOTCH_X1},${s} L ${NOTCH_X2},${s + NOTCH_D} L ${NOTCH_X3},${s + NOTCH_D} L ${NOTCH_X4},${s}`,
    `L ${W - r},${s} Q ${W - s},${s} ${W - s},${r}`,
    `L ${W - s},${bot - r} Q ${W - s},${bot} ${W - r},${bot}`,
  ];
  if (variant === "cap") {
    return [...topPart, `L ${r},${bot} Q ${s},${bot} ${s},${bot - r} Z`].join(" ");
  }
  return [
    ...topPart,
    `L ${NOTCH_X4},${bot} L ${NOTCH_X3},${bot + NOTCH_D} L ${NOTCH_X2},${bot + NOTCH_D} L ${NOTCH_X1},${bot}`,
    `L ${r},${bot} Q ${s},${bot} ${s},${bot - r} Z`,
  ].join(" ");
}

function ScratchBlockShell({
  variant,
  fill,
  stroke,
  children,
  className = "",
  minWidth = 96,
  minHeight = 38,
  onPointerDown,
}: {
  variant: ScratchSvgVariant;
  fill: string;
  stroke: string;
  children: React.ReactNode;
  className?: string;
  minWidth?: number;
  minHeight?: number;
  onPointerDown?: (e: React.PointerEvent) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: minWidth, h: minHeight });

  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => {
      const w = Math.max(minWidth, Math.ceil(el.offsetWidth));
      const rawH = Math.ceil(el.offsetHeight);
      const h = variant === "hat" ? Math.max(minHeight, rawH - HAT_ARCH) : Math.max(minHeight, rawH);
      setDims((old) => (old.w === w && old.h === h ? old : { w, h }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [minWidth, minHeight, variant]);

  const svgH = (variant === "hat" ? HAT_ARCH + dims.h : dims.h) + NOTCH_D + 2;
  const path = buildScratchPath(variant, dims.w, dims.h);

  return (
    <div
      ref={boxRef}
      data-scratch-block={variant}
      onPointerDown={onPointerDown}
      className={`relative inline-flex items-center w-fit select-none ${className}`}
      style={{
        minWidth,
        minHeight: variant === "hat" ? minHeight + HAT_ARCH : minHeight,
        paddingTop: variant === "hat" ? HAT_ARCH + 4 : 6,
        paddingBottom: 5,
        paddingLeft: 10,
        paddingRight: 10,
      }}
    >
      <svg
        aria-hidden
        width={dims.w}
        height={svgH}
        viewBox={`0 0 ${dims.w} ${svgH}`}
        className="absolute top-0 left-0 pointer-events-none overflow-visible"
      >
        <path d={path} fill={fill} stroke={stroke} strokeWidth={1.5} strokeLinejoin="round" />
      </svg>
      <div className="relative z-10 inline-flex items-center gap-1.5 text-white text-[12px] font-medium leading-none">
        {children}
      </div>
    </div>
  );
}

function ScratchEndCap({
  fill,
  stroke,
  label = "End",
  nodeIndex,
  indent,
  endIndex,
  dropAfter,
}: {
  fill: string;
  stroke: string;
  label?: string;
  nodeIndex: number;
  indent: number;
  endIndex: number;
  dropAfter: boolean;
}) {
  const W = 82;
  const H = 28;
  const path = buildScratchPath("c-end", W, H);
  return (
    <div
      data-block-end-cap={nodeIndex}
      data-block-indent={indent}
      data-block-end={endIndex}
      className="relative inline-flex items-center select-none"
      style={{ width: W, height: H }}
    >
      <svg aria-hidden width={W} height={H + NOTCH_D + 2} viewBox={`0 0 ${W} ${H + NOTCH_D + 2}`} className="absolute top-0 left-0 pointer-events-none overflow-visible">
        <path d={path} fill={fill} stroke={stroke} strokeWidth={1.5} strokeLinejoin="round" />
      </svg>
      <span className="relative z-10 pl-3 text-[11.5px] font-medium text-white">{label}</span>
      {dropAfter && (
        <span aria-hidden className="absolute -bottom-[3px] left-0 w-44 h-[4px] rounded-full bg-[#2563EB] shadow z-30 pointer-events-none" />
      )}
    </div>
  );
}

/** Preview blok dalam palet — reporter berbentuk pil bujur, aksi berbentuk puzzle SVG. */
function PaletteBlockPreview({ entry }: { entry: BlockPaletteEntry }) {
  const meta = BLOCK_CATEGORY_META[entry.category];
  const firstLine = entry.code.split("\n")[0]!.trim();
  const callMatch = firstLine.match(/^([A-Za-z_][\w.]*)\((.*)\)$/);
  const args = callMatch && callMatch[2] ? splitTopLevelArgs(callMatch[2]).slice(0, 3) : [];

  if (isReporterPaletteEntry(entry)) {
    return (
      <div
        data-reporter-block
        className="inline-flex items-center gap-1.5 min-h-[28px] px-3 py-1 rounded-full text-white text-[11.5px] font-medium"
        style={{ background: meta.color, border: `1.5px solid ${meta.border}` }}
      >
        <span className="whitespace-nowrap">{entry.label}</span>
        {args.map((arg, i) => {
          const clean = arg.includes("=") ? arg.split("=")[1]!.trim() : arg;
          const shown = clean.replace(/^["']|["']$/g, "");
          return (
            <span
              key={i}
              className="inline-flex items-center justify-center min-w-[20px] h-[18px] px-1.5 rounded-full bg-white text-[#222] text-[10px] font-semibold"
              style={{ border: `1px solid ${meta.border}` }}
            >
              {shown.length > 9 ? shown.slice(0, 9) + "…" : shown}
            </span>
          );
        })}
      </div>
    );
  }

  const variant: ScratchSvgVariant =
    entry.shape === "hat" ? "hat" : entry.shape === "cap" ? "cap" : "stack";

  return (
    <ScratchBlockShell
      variant={variant}
      fill={meta.color}
      stroke={meta.border}
      minWidth={90}
      minHeight={34}
    >
      <span className="whitespace-nowrap text-[11.5px]">{entry.label}</span>
      {args.map((arg, i) => {
        const clean = arg.includes("=") ? arg.split("=")[1]!.trim() : arg;
        const shown = clean.replace(/^["']|["']$/g, "");
        return (
          <span
            key={i}
            className="inline-flex items-center justify-center min-w-[22px] h-5 px-2 rounded-full bg-white text-[#222] text-[10.5px] font-semibold"
            style={{ border: `1px solid ${meta.border}` }}
          >
            {shown.length > 10 ? shown.slice(0, 10) + "…" : shown}
          </span>
        );
      })}
    </ScratchBlockShell>
  );
}

type DragPayload =
  | { kind: "palette"; code: string; color: string; border: string; label: string; isHat: boolean; isReporter: boolean; shape: BlockShape }
  | { kind: "line"; index: number; color: string; border: string; label: string; isReporter: boolean; shape: BlockShape };

type DropTarget =
  | { kind: "slot"; slotId: string }
  | { kind: "line"; targetIndex: number; placement: "before" | "after" | "inside" | "append"; insertIndex: number; indent: number };

function sameDrop(a: DropTarget | null, b: DropTarget | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.kind === "slot" && b.kind === "slot") return a.slotId === b.slotId;
  if (a.kind === "line" && b.kind === "line") {
    return a.targetIndex === b.targetIndex && a.placement === b.placement && a.insertIndex === b.insertIndex && a.indent === b.indent;
  }
  return false;
}

export type PaletteGroup = { category: BlockCategory; entries: BlockPaletteEntry[] };

export function filterPaletteGroups(groups: PaletteGroup[], activeTab: BlockCategory | "all", query: string): PaletteGroup[] {
  const q = query.trim().toLowerCase();
  if (q) return groups.filter((group) => group.entries.length > 0);
  return activeTab === "all" ? groups : groups.filter((group) => group.category === activeTab);
}

/**
 * VisualScriptEditor (v2.0.0):
 *  - Drag & place lancar: seret MANA-MANA bahagian blok (tetikus) atau grip ⋮⋮
 *    / tahan 220ms (skrin sentuh); penunjuk sisipan tepat ikut indent + End cap
 *    berasingan supaya jelas sama ada masuk DALAM atau letak DI BAWAH C-block.
 *  - Blok reporter (`get_*`, `is_*`, `key_*`, `load_*`, `delta`, dsb.): berbentuk
 *    pil bujur yang boleh DISERET TERUS ke dalam slot nilai (`Set variable = [ ]`,
 *    `if [ ]`, `Wait [ ]`, argumen fungsi) dan dipaparkan sebagai pil berwarna
 *    bersarang di dalam blok!
 */
export function VisualScriptEditor({ value, snapshot, onChange }: { value: string; snapshot?: string; onChange: (code: string) => void }) {
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<BlockCategory | "all">("events");
  const [drag, setDrag] = useState<DragPayload | null>(null);
  const [activeDrop, setActiveDrop] = useState<DropTarget | null>(null);
  const [overPalette, setOverPalette] = useState(false);
  const [expandedRaw, setExpandedRaw] = useState<Set<number>>(new Set());
  const [focusedLine, setFocusedLine] = useState<number | null>(null);
  const [focusedSlot, setFocusedSlot] = useState<string | null>(null);
  const [condEditing, setCondEditing] = useState<number | null>(null);
  const [selectedLine, setSelectedLine] = useState<number | null>(null);

  const tree = useMemo(() => buildVisualBlockTree(value), [value]);
  const lines = useMemo(() => codeToVisualLines(value), [value]);
  const groupedPalette = useMemo(() => {
    const q = query.trim().toLowerCase();
    return BLOCK_CATEGORY_ORDER.map((category) => ({
      category,
      entries: PALETTE.filter((block) => block.category === category
        && (!q || `${block.label} ${block.code} ${block.detail || ""}`.toLowerCase().includes(q))),
    })).filter((group) => group.entries.length > 0);
  }, [query]);
  const visiblePalette = useMemo(
    () => filterPaletteGroups(groupedPalette, activeTab, query),
    [groupedPalette, activeTab, query],
  );

  // Peta setter untuk setiap slot nilai [data-value-slot] supaya reporter boleh dilepas terus ke dalamnya!
  const slotSettersRef = useRef(new Map<string, (expr: string) => void>());
  slotSettersRef.current.clear();

  const sourceLines = () => (value === "" ? [] : value.split("\n"));
  const commit = (next: string[]) => onChange(next.join("\n"));

  const insertAt = (code: string, index = lines.length, indent = 0) => {
    const next = sourceLines();
    const pad = "    ".repeat(Math.max(0, indent));
    const inserted = code.split("\n").map((line) => (line ? pad + line : line));
    next.splice(Math.max(0, Math.min(next.length, index)), 0, ...inserted);
    commit(next);
  };

  const quickInsert = (block: BlockPaletteEntry) => {
    // Jika blok ialah reporter (`get_*` dsb.) DAN satu slot nilai sedang fokus →
    // masukkan TERUS ke dalam slot nilai itu!
    if (isReporterPaletteEntry(block) && focusedSlot) {
      const setter = slotSettersRef.current.get(focusedSlot);
      if (setter) {
        setter(block.code.trim());
        return;
      }
    }
    if (block.shape === "hat" || lines.length === 0) {
      const prefix = lines.length > 0 && lines[lines.length - 1]!.kind !== "blank" ? "\n" : "";
      insertAt(prefix + block.code, lines.length, 0);
      return;
    }
    if (selectedLine !== null && lines[selectedLine]) {
      const sel = lines[selectedLine]!;
      const selShape = classifyBlockShape(sel.kind === "error" ? classifyLine(sel.text) : sel.kind, sel.text);
      if (selShape === "hat" || selShape === "c") {
        const nextLine = lines[selectedLine + 1];
        if (nextLine && nextLine.indent === sel.indent + 1 && nextLine.text.trim() === "pass") {
          const next = sourceLines();
          const pad = "    ".repeat(sel.indent + 1);
          next.splice(selectedLine + 1, 1, ...block.code.split("\n").map((l) => (l ? pad + l : l)));
          commit(next);
          return;
        }
        insertAt(block.code, selectedLine + 1, sel.indent + 1);
        return;
      }
      insertAt(block.code, subtreeEnd(selectedLine), sel.indent);
      return;
    }
    for (let i = lines.length - 1; i >= 0; i--) {
      if (lines[i]!.kind === "event") {
        const nextLine = lines[i + 1];
        if (nextLine && nextLine.indent === 1 && nextLine.text.trim() === "pass") {
          const next = sourceLines();
          const pad = "    ";
          next.splice(i + 1, 1, ...block.code.split("\n").map((l) => (l ? pad + l : l)));
          commit(next);
          return;
        }
        insertAt(block.code, lines.length, 1);
        return;
      }
    }
    insertAt(block.code, lines.length, 0);
  };

  const updateLine = (index: number, raw: string) => {
    const next = sourceLines();
    next[index] = raw;
    commit(next);
  };
  const subtreeEnd = (index: number) => {
    const base = lines[index]?.indent ?? 0;
    let end = index + 1;
    while (end < lines.length && (lines[end]?.indent ?? 0) > base) end++;
    return end;
  };
  const stackEnd = (index: number) => visualStackEnd(lines, index);
  const deleteBlock = (index: number) => {
    const next = sourceLines();
    next.splice(index, subtreeEnd(index) - index);
    commit(next);
    if (selectedLine === index) setSelectedLine(null);
  };
  const moveBlock = (from: number, to: number, targetIndent: number) => {
    const next = sourceLines();
    const end = stackEnd(from);
    const chunk = next.splice(from, end - from);
    const oldIndent = lines[from]?.indent ?? 0;
    const adjusted = chunk.map((raw) => {
      const curIndent = Math.floor((raw.match(/^\s*/)?.[0].replace(/\t/g, "    ").length || 0) / 4);
      return "    ".repeat(Math.max(0, curIndent - oldIndent + targetIndent)) + raw.trimStart();
    });
    const destination = to > from ? to - chunk.length : to;
    next.splice(Math.max(0, destination), 0, ...adjusted);
    commit(next);
  };

  // --- Drag lancar: seret mana-mana bahagian blok (mouse 5px / touch grip segera / hold 220ms) ---
  const pendingDragRef = useRef<{ x: number; y: number; payload: DragPayload; isTouch: boolean; timer: number | null } | null>(null);
  const dragRef = useRef<DragPayload | null>(null);
  const activeDropRef = useRef<DropTarget | null>(null);
  const overPaletteRef = useRef(false);
  const justDraggedUntilRef = useRef(0);
  const ghostRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  activeDropRef.current = activeDrop;
  overPaletteRef.current = overPalette;
  const latestRef = useRef({ lines, subtreeEnd, stackEnd, moveBlock, insertAt, deleteBlock });
  latestRef.current = { lines, subtreeEnd, stackEnd, moveBlock, insertAt, deleteBlock };

  const clearPendingDrag = () => {
    if (pendingDragRef.current?.timer != null) clearTimeout(pendingDragRef.current.timer);
    pendingDragRef.current = null;
  };

  const activateDrag = (payload: DragPayload, x: number, y: number) => {
    clearPendingDrag();
    lastPointerRef.current = { x, y };
    dragRef.current = payload;
    justDraggedUntilRef.current = Date.now() + 350;
    setDrag(payload);
  };

  const computeDropTarget = (clientX: number, clientY: number, payload: DragPayload): DropTarget | null => {
    const ws = workspaceRef.current;
    if (!ws) return null;
    const wsRect = ws.getBoundingClientRect();
    if (clientX < wsRect.left || clientX > wsRect.right || clientY < wsRect.top || clientY > wsRect.bottom) {
      return null;
    }

    const el = document.elementFromPoint(clientX, clientY) as HTMLElement | null;

    // 1. Jika menyeret blok REPORTER → semak dahulu sama ada menuding tepat atas [data-value-slot]!
    if (payload.isReporter) {
      const slotEl = el?.closest("[data-value-slot]") as HTMLElement | null;
      if (slotEl && slotEl.dataset.valueSlot) {
        return { kind: "slot", slotId: slotEl.dataset.valueSlot };
      }
    }

    const { lines: curLines } = latestRef.current;
    if (curLines.length === 0) {
      return { kind: "line", targetIndex: -1, placement: "append", insertIndex: 0, indent: 0 };
    }

    // 2. Hujung C-block ("End" cap) → sentiasa letak DI BAWAH C-block pada indent yang SAMA!
    const endCap = el?.closest("[data-block-end-cap]") as HTMLElement | null;
    if (endCap) {
      const idx = Number(endCap.dataset.blockEndCap);
      const ind = Number(endCap.dataset.blockIndent || 0);
      const end = Number(endCap.dataset.blockEnd || idx + 1);
      const isHatDrag = payload.kind === "palette" && payload.isHat;
      return { kind: "line", targetIndex: idx, placement: "after", insertIndex: end, indent: isHatDrag ? 0 : ind };
    }

    // 3. Mulut kosong di dalam C-block → sentiasa masuk DALAM C-block!
    const mouth = el?.closest("[data-block-mouth]") as HTMLElement | null;
    if (mouth) {
      const idx = Number(mouth.dataset.blockMouth);
      const ind = Number(mouth.dataset.blockIndent || 0);
      if (!(payload.kind === "palette" && payload.isHat)) {
        return { kind: "line", targetIndex: idx, placement: "inside", insertIndex: idx + 1, indent: ind + 1 };
      }
    }

    // 4. Baris blok biasa / header C-block / Event hat
    const row = el?.closest("[data-block-index]") as HTMLElement | null;
    if (row) {
      const idx = Number(row.dataset.blockIndex);
      const ind = Number(row.dataset.blockIndent || 0);
      const end = Number(row.dataset.blockEnd || idx + 1);
      const isContainer = row.dataset.blockContainer === "1";
      const rect = row.getBoundingClientRect();
      const relY = (clientY - rect.top) / Math.max(1, rect.height);
      const isHatDrag = payload.kind === "palette" && payload.isHat;
      if (isHatDrag) {
        return relY < 0.5
          ? { kind: "line", targetIndex: idx, placement: "before", insertIndex: idx, indent: 0 }
          : { kind: "line", targetIndex: idx, placement: "after", insertIndex: end, indent: 0 };
      }
      if (isContainer && relY >= 0.35) {
        return { kind: "line", targetIndex: idx, placement: "inside", insertIndex: idx + 1, indent: ind + 1 };
      }
      if (relY < 0.5) {
        return { kind: "line", targetIndex: idx, placement: "before", insertIndex: idx, indent: ind };
      }
      return { kind: "line", targetIndex: idx, placement: "after", insertIndex: end, indent: ind };
    }

    // 5. Ruang kosong di bawah blok terakhir → tambah di hujung (atau dalam event terakhir kalau dekat)
    return { kind: "line", targetIndex: -1, placement: "append", insertIndex: curLines.length, indent: 0 };
  };

  /** Mula drag segera daripada grip (⋮⋮) — untuk mouse & touch. */
  const beginGripDrag = (e: React.PointerEvent, payload: DragPayload) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.stopPropagation();
    e.preventDefault();
    activateDrag(payload, e.clientX, e.clientY);
  };

  /** Mula calon drag daripada mana-mana badan blok (mouse: 5px gerak; touch: tahan 220ms tanpa skrol). */
  const beginBodyDragCandidate = (e: React.PointerEvent, payload: DragPayload) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const t = e.target as HTMLElement;
    if (t.closest("input, textarea, select, button, [data-no-drag]")) return;
    e.stopPropagation();
    clearPendingDrag();
    const isTouch = e.pointerType === "touch";
    const startX = e.clientX, startY = e.clientY;
    const timer = isTouch
      ? window.setTimeout(() => {
          if (pendingDragRef.current) activateDrag(payload, startX, startY);
        }, 220)
      : null;
    pendingDragRef.current = { x: startX, y: startY, payload, isTouch, timer };
  };

  // Listener global ringan untuk pengesanan ambang 5px + seretan aktif
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const pend = pendingDragRef.current;
      if (pend && !dragRef.current) {
        const dist = Math.hypot(e.clientX - pend.x, e.clientY - pend.y);
        if (pend.isTouch) {
          // Skrin sentuh: jika jari bergerak sebelum 220ms → pengguna mahu SKROL asli!
          if (dist > 8) clearPendingDrag();
          return;
        }
        if (dist >= 5) {
          activateDrag(pend.payload, e.clientX, e.clientY);
        } else {
          return;
        }
      }
      const d = dragRef.current;
      if (!d) return;
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      if (ghostRef.current) {
        ghostRef.current.style.transform = `translate(${e.clientX + 10}px, ${e.clientY + 10}px)`;
      }
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const overPal = d.kind === "line" && !!el?.closest("[data-palette]");
      setOverPalette((old) => (old === overPal ? old : overPal));
      const nextDrop = overPal ? null : computeDropTarget(e.clientX, e.clientY, d);
      setActiveDrop((old) => (sameDrop(old, nextDrop) ? old : nextDrop));
      const ws = workspaceRef.current;
      if (ws) {
        const r = ws.getBoundingClientRect();
        if (e.clientY < r.top + 40) ws.scrollTop -= 14;
        else if (e.clientY > r.bottom - 40) ws.scrollTop += 14;
      }
    };
    const onUp = () => {
      clearPendingDrag();
      const d = dragRef.current;
      const drop = activeDropRef.current;
      if (d) {
        justDraggedUntilRef.current = Date.now() + 300;
        const { stackEnd: stackEnd_, moveBlock: move_, insertAt: insert_, deleteBlock: del_, lines: curLines } = latestRef.current;
        if (drop?.kind === "slot") {
          const setter = slotSettersRef.current.get(drop.slotId);
          if (setter) {
            if (d.kind === "palette") {
              setter(d.code.trim());
            } else {
              const expr = curLines[d.index]?.text.trim() || "";
              if (expr) {
                setter(expr);
                del_(d.index);
              }
            }
          }
        } else if (d.kind === "line") {
          if (overPaletteRef.current) {
            del_(d.index);
          } else if (drop && drop.kind === "line") {
            const chunkEnd = stackEnd_(d.index);
            if (!(drop.insertIndex >= d.index && drop.insertIndex <= chunkEnd)) {
              move_(d.index, drop.insertIndex, drop.indent);
            }
          }
        } else if (d.kind === "palette" && drop && drop.kind === "line") {
          insert_(d.code, drop.insertIndex, drop.indent);
        }
      }
      dragRef.current = null;
      setDrag(null);
      setActiveDrop(null);
      setOverPalette(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      clearPendingDrag();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (drag && ghostRef.current) {
      ghostRef.current.style.transform = `translate(${lastPointerRef.current.x + 10}px, ${lastPointerRef.current.y + 10}px)`;
    }
  }, [drag]);

  // Gaya pil bujur Scratch 3
  const whitePill = "h-6 rounded-full bg-white text-[#1f2937] text-[11.5px] font-semibold px-2.5 text-center outline-none focus:ring-2 focus:ring-white/80";
  const tintedSelect = "h-6 rounded-full bg-black/15 text-white text-[11.5px] font-medium px-2.5 outline-none cursor-pointer focus:ring-2 focus:ring-white/60";

  /**
   * Slot nilai pintar: menerima input teks/nombor biasa ATAU blok reporter
   * (`get_*`, `is_*`, `key_*`, `delta` dsb.) yang diseret masuk ke dalamnya!
   * Bila nilainya ialah reporter, ia dipaparkan sebagai pil bujur berwarna
   * bersarang (gaya Scratch 3) dengan argumen boleh edit & butang `×` kecil.
   */
  const renderValueSlot = (opts: {
    slotId: string;
    lineIndex: number;
    value: string;
    placeholder?: string;
    strokeColor: string;
    onValueChange: (val: string) => void;
    minSize?: number;
    maxSize?: number;
  }) => {
    slotSettersRef.current.set(opts.slotId, opts.onValueChange);
    const isDropHere = activeDrop?.kind === "slot" && activeDrop.slotId === opts.slotId;
    const isAcceptingReporter = !!drag?.isReporter;
    const rep = focusedSlot === opts.slotId ? null : reporterMetaFor(opts.value);

    if (rep) {
      return (
        <span
          data-value-slot={opts.slotId}
          data-nested-reporter
          className={`inline-flex items-center gap-1 h-[26px] pl-2.5 pr-1.5 rounded-full text-white text-[11px] font-medium transition-transform ${
            isDropHere ? "ring-2 ring-[#2563EB] scale-105" : isAcceptingReporter ? "ring-2 ring-white/75" : ""
          }`}
          style={{ background: rep.color, border: `1.5px solid ${rep.border}` }}
        >
          <span className="whitespace-nowrap">{rep.label}</span>
          {rep.fnName && rep.args !== undefined && rep.args.trim() !== "" && (
            <input
              value={rep.args}
              size={Math.max(4, Math.min(20, rep.args.length + 1))}
              spellCheck={false}
              onFocus={() => { setFocusedLine(opts.lineIndex); setSelectedLine(opts.lineIndex); }}
              onBlur={() => setFocusedLine((cur) => (cur === opts.lineIndex ? null : cur))}
              onChange={(e) => opts.onValueChange(`${rep.fnName}(${e.target.value})`)}
              className="h-[18px] rounded-full bg-white text-[#1f2937] text-[10px] font-semibold px-2 text-center outline-none"
              style={{ border: `1px solid ${rep.border}` }}
            />
          )}
          <button
            type="button"
            data-clear-reporter
            title="Remove reporter block"
            onClick={(e) => { e.stopPropagation(); opts.onValueChange(""); setFocusedSlot(opts.slotId); }}
            className="w-4 h-4 rounded-full bg-black/20 hover:bg-black/35 flex items-center justify-center text-white"
          >
            <X size={9} />
          </button>
        </span>
      );
    }

    return (
      <input
        data-value-slot={opts.slotId}
        value={opts.value}
        size={Math.max(opts.minSize ?? 4, Math.min(opts.maxSize ?? 30, opts.value.length + 1))}
        placeholder={opts.placeholder || "value"}
        spellCheck={false}
        onFocus={() => { setFocusedLine(opts.lineIndex); setFocusedSlot(opts.slotId); setSelectedLine(opts.lineIndex); }}
        onBlur={() => {
          setFocusedLine((cur) => (cur === opts.lineIndex ? null : cur));
          setFocusedSlot((cur) => (cur === opts.slotId ? null : cur));
        }}
        onChange={(e) => opts.onValueChange(e.target.value)}
        className={`${whitePill} transition-all ${
          isDropHere
            ? "ring-2 ring-[#2563EB] bg-[#DBEAFE] scale-105"
            : isAcceptingReporter
              ? "ring-2 ring-white/80"
              : ""
        }`}
        style={{ border: `1.2px solid ${isDropHere ? "#2563EB" : opts.strokeColor}` }}
      />
    );
  };

  const renderHeaderContent = (node: VisualBlockNode, strokeColor: string): React.ReactNode => {
    const text = node.text.trim();
    const pad = "    ".repeat(node.indent);
    const focusHandlers = {
      onFocus: () => { setFocusedLine(node.index); setSelectedLine(node.index); },
      onBlur: () => setFocusedLine((cur) => (cur === node.index ? null : cur)),
    };
    const pillStyle = { border: `1.2px solid ${strokeColor}` };

    if (expandedRaw.has(node.index)) {
      return (
        <input
          value={node.text}
          size={Math.max(16, Math.min(48, node.text.length + 2))}
          {...focusHandlers}
          spellCheck={false}
          aria-label="Raw code line"
          onChange={(e) => updateLine(node.index, `${pad}${e.target.value}`)}
          className={`${whitePill} text-left font-mono`}
          style={pillStyle}
        />
      );
    }

    const structKind = node.kind === "error" ? classifyLine(text) : node.kind;

    if (structKind === "event") {
      const parsed = parseEventArgs(text);
      if (parsed) {
        const known = EVENT_CHOICES.some((choice) => choice.name === parsed.name);
        return <>
          <select
            value={parsed.name}
            title="Block type — pilih event lain"
            {...focusHandlers}
            onChange={(e) => {
              const choice = EVENT_CHOICES.find((c) => c.name === e.target.value);
              updateLine(node.index, `${pad}${choice ? choice.code : `on ${e.target.value}(${parsed.args.join(", ")}):`}`);
            }}
            className={tintedSelect}
            style={pillStyle}
          >
            {EVENT_CHOICES.map((choice) => <option key={choice.name} value={choice.name} className="text-[#1f2937] bg-white">{choice.label}</option>)}
            {!known && <option value={parsed.name} className="text-[#1f2937] bg-white">{EVENT_NAMES[parsed.name] || parsed.name}</option>}
          </select>
          {parsed.args.map((arg, i) => (
            <input
              key={i}
              value={arg}
              size={Math.max(5, Math.min(22, arg.length + 1))}
              title="event argument"
              {...focusHandlers}
              spellCheck={false}
              onChange={(e) => {
                const args = [...parsed.args];
                args[i] = e.target.value;
                updateLine(node.index, `${pad}on ${parsed.name}(${args.join(", ")}):`);
              }}
              className="h-6 rounded-full bg-black/10 text-white text-[11.5px] font-medium px-2.5 text-center outline-none focus:bg-white focus:text-[#1f2937]"
              style={pillStyle}
            />
          ))}
        </>;
      }
    }

    if (structKind === "control") {
      const ifMatch = text.match(/^(if|elif|while)\b\s*(.*?):?\s*$/);
      if (ifMatch) {
        const keyword = ifMatch[1] === "elif" ? "else if" : ifMatch[1] === "while" ? "while" : "if";
        const cond = ifMatch[2] || "";
        const slotId = `${node.index}:cond`;
        slotSettersRef.current.set(slotId, (expr) => updateLine(node.index, `${pad}${ifMatch[1]} ${expr}:`));
        const isDropHere = activeDrop?.kind === "slot" && activeDrop.slotId === slotId;
        const editing = condEditing === node.index || focusedLine === node.index || cond.trim() === "";
        return <>
          <span className="font-medium">{keyword}</span>
          {editing ? (
            <input
              data-value-slot={slotId}
              autoFocus={condEditing === node.index}
              value={cond}
              size={Math.max(10, Math.min(40, cond.length + 2))}
              placeholder="condition"
              spellCheck={false}
              onFocus={() => { setFocusedLine(node.index); setFocusedSlot(slotId); setCondEditing(node.index); setSelectedLine(node.index); }}
              onChange={(e) => updateLine(node.index, `${pad}${ifMatch[1]} ${e.target.value}:`)}
              onBlur={() => {
                setCondEditing(null);
                setFocusedLine((cur) => (cur === node.index ? null : cur));
                setFocusedSlot((cur) => (cur === slotId ? null : cur));
              }}
              onKeyDown={(e) => { if (e.key === "Enter") { setCondEditing(null); (e.target as HTMLInputElement).blur(); } }}
              className={`${whitePill} text-left font-mono ${isDropHere ? "ring-2 ring-[#2563EB] bg-[#DBEAFE]" : ""}`}
              style={pillStyle}
            />
          ) : (
            <span
              data-value-slot={slotId}
              onClick={(e) => { e.stopPropagation(); setCondEditing(node.index); }}
              title="Tap to edit condition or drop a sensing block here"
              className={`inline-flex items-center gap-1 h-7 px-2 rounded-full bg-[#59C059] border border-[#389438] text-white text-[11px] font-medium cursor-text ${
                isDropHere ? "ring-2 ring-[#2563EB] scale-105" : drag?.isReporter ? "ring-2 ring-white/80" : ""
              }`}
            >
              {splitCondition(cond).map((tok, i) => {
                const isOp = ["and", "or", "&&", "||", "==", "!=", ">=", "<=", ">", "<", "+", "-", "*", "/", "(", ")"].includes(tok);
                if (isOp) {
                  return <span key={`${tok}-${i}`} className="px-0.5 font-bold">{tok === "==" ? "=" : tok}</span>;
                }
                return (
                  <span key={`${tok}-${i}`} className="inline-flex items-center h-5 px-2 rounded-full bg-white text-[#1f2937] text-[10.5px] font-semibold border border-[#389438]">
                    {tok}
                  </span>
                );
              })}
            </span>
          )}
          {ifMatch[1] !== "while" && <span className="font-medium">then</span>}
        </>;
      }
      const repeatMatch = text.match(/^for\s+i\s+in\s+range\((.*)\):?\s*$/);
      if (repeatMatch) {
        return <>
          <span>Repeat</span>
          {renderValueSlot({
            slotId: `${node.index}:repeat`,
            lineIndex: node.index,
            value: repeatMatch[1] || "",
            placeholder: "10",
            strokeColor,
            minSize: 3,
            maxSize: 16,
            onValueChange: (val) => updateLine(node.index, `${pad}for i in range(${val}):`),
          })}
          <span>times</span>
        </>;
      }
      const forMatch = text.match(/^for\b\s*(.*?):?\s*$/);
      if (forMatch) {
        return <>
          <span>For</span>
          <input
            value={forMatch[1] || ""}
            size={Math.max(10, Math.min(32, (forMatch[1] || "").length + 1))}
            placeholder="item in list"
            spellCheck={false}
            {...focusHandlers}
            onChange={(e) => updateLine(node.index, `${pad}for ${e.target.value}:`)}
            className={`${whitePill} text-left font-mono`}
            style={pillStyle}
          />
        </>;
      }
      const defMatch = text.match(/^def\b\s*(.*?):?\s*$/);
      if (defMatch) {
        return <>
          <span>Define</span>
          <input
            value={defMatch[1] || ""}
            size={Math.max(10, Math.min(32, (defMatch[1] || "").length + 1))}
            placeholder="my_function()"
            spellCheck={false}
            {...focusHandlers}
            onChange={(e) => updateLine(node.index, `${pad}def ${e.target.value}:`)}
            className={`${whitePill} text-left font-mono`}
            style={pillStyle}
          />
        </>;
      }
      const retMatch = text.match(/^return(?:\s+(.*))?$/);
      if (retMatch) {
        return <>
          <span>Return</span>
          {renderValueSlot({
            slotId: `${node.index}:return`,
            lineIndex: node.index,
            value: retMatch[1] || "",
            placeholder: "value",
            strokeColor,
            minSize: 5,
            maxSize: 28,
            onValueChange: (val) => updateLine(node.index, val ? `${pad}return ${val}` : `${pad}return`),
          })}
        </>;
      }
      if (/^else\b/.test(text)) return <span>else</span>;
      return <span>{text}</span>;
    }

    // Variable assignment — menyokong seret blok `get_*` / reporter terus ke slot nilai!
    const assignment = node.raw.match(/^(\s*)(g\.|l\.|self\.props\.)?([A-Za-z_][\w.\[\]"']*?)?\s*(\+=|-=|\*=|\/=|%=|\/\/=|=(?!=))\s*(.*)$/);
    if (assignment) {
      const scope = assignment[2] === "g." ? "Global" : assignment[2] === "l." ? "Local" : assignment[2] === "self.props." ? "Property" : "Variable";
      const op = assignment[4]!;
      const ops = ["=", "+=", "-=", "*=", "/="];
      return <>
        <span>Set</span>
        <select
          value={scope}
          title="Variable scope"
          {...focusHandlers}
          onChange={(e) => {
            const prefix = e.target.value === "Global" ? "g." : e.target.value === "Local" ? "l." : e.target.value === "Property" ? "self.props." : "";
            updateLine(node.index, `${assignment[1]}${prefix}${assignment[3] || ""} ${op} ${assignment[5]}`);
          }}
          className={tintedSelect}
          style={pillStyle}
        >
          <option value="Variable" className="text-[#1f2937] bg-white">Var</option>
          <option value="Global" className="text-[#1f2937] bg-white">Global</option>
          <option value="Local" className="text-[#1f2937] bg-white">Local</option>
          <option value="Property" className="text-[#1f2937] bg-white">Prop</option>
        </select>
        <input
          value={assignment[3] || ""}
          size={Math.max(5, Math.min(20, (assignment[3] || "").length + 1))}
          placeholder="name"
          spellCheck={false}
          {...focusHandlers}
          onChange={(e) => updateLine(node.index, `${assignment[1]}${assignment[2] || ""}${e.target.value} ${op} ${assignment[5]}`)}
          className="h-6 rounded-full bg-black/15 text-white text-[11.5px] font-medium px-2.5 text-center outline-none focus:bg-white focus:text-[#1f2937]"
          style={pillStyle}
        />
        <select
          value={op}
          title="Operator"
          {...focusHandlers}
          onChange={(e) => updateLine(node.index, `${assignment[1]}${assignment[2] || ""}${assignment[3] || ""} ${e.target.value} ${assignment[5]}`)}
          className={tintedSelect}
          style={pillStyle}
        >
          {ops.map((o) => <option key={o} value={o} className="text-[#1f2937] bg-white">{o}</option>)}
          {!ops.includes(op) && <option value={op} className="text-[#1f2937] bg-white">{op}</option>}
        </select>
        {renderValueSlot({
          slotId: `${node.index}:assign`,
          lineIndex: node.index,
          value: assignment[5],
          placeholder: "value",
          strokeColor,
          minSize: 4,
          maxSize: 32,
          onValueChange: (val) => updateLine(node.index, `${assignment[1]}${assignment[2] || ""}${assignment[3] || ""} ${op} ${val}`),
        })}
      </>;
    }

    // Function / method call — argumen juga menyokong drop reporter!
    const call = text.match(/^([A-Za-z_][\w.]*)\s*\((.*)\)\s*$/) || text.match(/^([A-Za-z_][\w.]*)\s*\((.*)$/);
    if (call) {
      const fnName = call[1] || "";
      const fnArgs = call[2] ?? "";
      const friendly = FRIENDLY_CALLS[fnName];
      const unclosed = !text.endsWith(")");
      const showFnInput = !friendly || !!node.error || unclosed || selectedLine === node.index || focusedLine === node.index;
      const showArgsSlot = fnArgs !== "" || !!node.error || unclosed || selectedLine === node.index || focusedLine === node.index;
      return <>
        {friendly && <span className="whitespace-nowrap">{friendly}</span>}
        {showFnInput && (
          <input
            value={fnName}
            size={Math.max(6, Math.min(22, fnName.length + 1))}
            title="Block type — edit function name"
            spellCheck={false}
            {...focusHandlers}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/[^\w.]/g, "");
              updateLine(node.index, `${pad}${cleaned}(${fnArgs})`);
            }}
            className={friendly
              ? "h-5 rounded-full bg-black/15 text-white/95 text-[10px] font-mono px-2 text-center outline-none focus:bg-white focus:text-[#1f2937]"
              : "h-6 rounded-full bg-black/15 text-white text-[11.5px] font-mono px-2.5 text-center outline-none focus:bg-white focus:text-[#1f2937]"}
            style={pillStyle}
          />
        )}
        {showArgsSlot && renderValueSlot({
          slotId: `${node.index}:args`,
          lineIndex: node.index,
          value: fnArgs,
          placeholder: "args",
          strokeColor,
          minSize: 3,
          maxSize: 34,
          onValueChange: (val) => updateLine(node.index, `${pad}${fnName}(${val})`),
        })}
      </>;
    }

    if (structKind === "comment") {
      const body = text.replace(/^#\s?/, "");
      return <>
        <span className="opacity-80 font-mono">#</span>
        <input
          value={body}
          size={Math.max(12, Math.min(36, body.length + 2))}
          placeholder="note"
          {...focusHandlers}
          onChange={(e) => updateLine(node.index, `${pad}# ${e.target.value}`)}
          className={`${whitePill} text-left`}
          style={pillStyle}
        />
      </>;
    }

    return (
      <input
        value={node.text}
        size={Math.max(10, Math.min(36, node.text.length + 2))}
        placeholder="code…"
        spellCheck={false}
        {...focusHandlers}
        onChange={(e) => updateLine(node.index, `${pad}${e.target.value}`)}
        className={`${whitePill} text-left font-mono`}
        style={pillStyle}
      />
    );
  };

  const renderNode = (node: VisualBlockNode, siblingIdx: number): React.ReactNode => {
    if (node.kind === "blank") {
      return <div key={`blank-${node.index}`} className="h-4" />;
    }
    const edited = changedFromSnapshot(node, snapshot);
    const meta = BLOCK_CATEGORY_META[blockCategory(node)];
    const shape = blockShape(node);
    const isC = shape === "c";
    const isHat = shape === "hat";
    const isContainer = isC || isHat;
    const end = subtreeEnd(node.index);
    const showErr = !!(node.error && focusedLine !== node.index);
    const fill = showErr ? "#E04F4F" : meta.color;
    const stroke = showErr ? "#A62828" : meta.border;
    const isRawExpanded = expandedRaw.has(node.index);
    const needsColon = showErr && /Expected ':'/.test(node.error || "");
    const isSelected = selectedLine === node.index;
    const lineDrop = activeDrop?.kind === "line" && activeDrop.targetIndex === node.index ? activeDrop : null;
    const isDropBefore = lineDrop?.placement === "before";
    const isDropAfter = lineDrop?.placement === "after";
    const isDropInside = lineDrop?.placement === "inside";
    const isBeingDragged = drag?.kind === "line" && node.index >= drag.index && node.index < stackEnd(drag.index);
    const dragPayload: DragPayload = {
      kind: "line",
      index: node.index,
      color: fill,
      border: stroke,
      label: node.text.trim().slice(0, 44) || "block",
      isReporter: isReporterExpression(node.text),
      shape,
    };

    const svgVariant: ScratchSvgVariant =
      isHat ? "hat" : isC ? "c-top" : shape === "cap" ? "cap" : "stack";
    const zIndex = Math.max(1, 500 - node.index);

    const actionIcons = (
      <span data-no-drag className={`inline-flex items-center gap-0.5 ml-1 transition-opacity ${isSelected ? "opacity-100" : "opacity-60 group-hover:opacity-100"}`}>
        {edited && <span title="Edited in Code" className="p-0.5"><Pencil size={10} /></span>}
        <button
          type="button"
          data-block-raw-toggle
          onClick={(e) => {
            e.stopPropagation();
            setExpandedRaw((old) => {
              const next = new Set(old);
              if (next.has(node.index)) next.delete(node.index);
              else next.add(node.index);
              return next;
            });
          }}
          title={isRawExpanded ? "Back to block view" : "Edit raw code for this line"}
          className={`p-0.5 rounded hover:bg-black/20 ${isRawExpanded ? "bg-black/25" : ""}`}
        >
          <Code2 size={11} />
        </button>
        <button
          type="button"
          data-block-delete
          onClick={(e) => { e.stopPropagation(); deleteBlock(node.index); }}
          title="Delete block"
          className="p-0.5 rounded hover:bg-black/20"
        >
          <Trash2 size={11} />
        </button>
      </span>
    );

    const headerEl = (
      <div
        data-block-index={node.index}
        data-block-indent={node.indent}
        data-block-end={end}
        data-block-container={isContainer ? "1" : "0"}
        onClick={(e) => {
          if (Date.now() < justDraggedUntilRef.current) return;
          e.stopPropagation();
          setSelectedLine(node.index);
        }}
        className="group relative w-fit cursor-grab active:cursor-grabbing"
        style={{ zIndex }}
      >
        {isDropBefore && <span aria-hidden className="absolute -top-[3px] left-0 right-0 h-[4px] rounded-full bg-[#2563EB] shadow z-30 pointer-events-none" />}
        {isDropAfter && !isC && <span aria-hidden className="absolute -bottom-[3px] left-0 right-0 h-[4px] rounded-full bg-[#2563EB] shadow z-30 pointer-events-none" />}

        <ScratchBlockShell
          variant={svgVariant}
          fill={fill}
          stroke={isDropInside ? "#2563EB" : stroke}
          minWidth={isHat ? 180 : 104}
          minHeight={isHat ? 38 : 36}
          onPointerDown={(e) => beginBodyDragCandidate(e, dragPayload)}
        >
          <span
            data-drag-source
            onPointerDown={(e) => beginGripDrag(e, dragPayload)}
            className="shrink-0 -ml-1 pr-0.5 text-white/75 hover:text-white cursor-grab active:cursor-grabbing touch-none select-none"
            title="Drag to move (or drop on left panel to delete)"
          >
            <GripVertical size={13} />
          </span>
          {renderHeaderContent(node, stroke)}
          {isDropInside && (
            <span className="px-1.5 py-0.5 rounded-full bg-[#2563EB] text-white text-[9px] font-bold">Inside</span>
          )}
          {actionIcons}
        </ScratchBlockShell>

        {showErr && (
          <div
            data-block-error
            className="mt-1 ml-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#FEE2E2] border border-[#DC2626] text-[#991B1B] text-[10.5px] font-mono shadow-sm"
          >
            <span>⚠ {node.error}</span>
            {needsColon && (
              <button
                type="button"
                data-block-fix-colon
                onClick={(e) => { e.stopPropagation(); updateLine(node.index, `${"    ".repeat(node.indent)}${node.text.trimEnd()}:`); }}
                className="px-1.5 py-0.5 rounded bg-[#DC2626] text-white font-bold text-[9.5px]"
              >
                + :
              </button>
            )}
          </div>
        )}
      </div>
    );

    if (isHat) {
      return (
        <div
          key={`visual-line-${node.index}`}
          className={`flex flex-col items-start ${siblingIdx > 0 ? "mt-5" : ""} ${isBeingDragged ? "opacity-35" : ""}`}
        >
          {headerEl}
          {node.children.length > 0 && (
            <div className="flex flex-col items-start" style={{ marginTop: -1 }}>
              {node.children.map((child, ci) => renderNode(child, ci))}
            </div>
          )}
        </div>
      );
    }

    if (isC) {
      return (
        <div
          key={`visual-line-${node.index}`}
          className={`flex flex-col items-start ${isBeingDragged ? "opacity-35" : ""}`}
          style={{ marginTop: siblingIdx > 0 || node.indent > 0 ? -1 : 0 }}
        >
          {headerEl}
          <div
            data-block-mouth={node.index}
            data-block-indent={node.indent}
            className="relative flex flex-col items-start"
            style={{ paddingLeft: C_SPINE, minHeight: 26, marginTop: -1 }}
          >
            <span
              aria-hidden
              className="absolute left-0 top-0 bottom-0 pointer-events-none"
              style={{
                width: C_SPINE + 1,
                background: fill,
                borderLeft: `1.5px solid ${stroke}`,
                borderRight: `1.5px solid ${stroke}`,
              }}
            />
            {isDropInside && (
              <span aria-hidden className="absolute top-[2px] left-4 w-40 h-[4px] rounded-full bg-[#2563EB] z-30 pointer-events-none" />
            )}
            {node.children.length > 0
              ? node.children.map((child, ci) => renderNode(child, ci))
              : <div className="h-6 w-28" />}
          </div>
          <div style={{ marginTop: -1, zIndex: Math.max(1, zIndex - 1) }}>
            <ScratchEndCap
              fill={fill}
              stroke={stroke}
              nodeIndex={node.index}
              indent={node.indent}
              endIndex={end}
              dropAfter={isDropAfter}
            />
          </div>
        </div>
      );
    }

    return (
      <div
        key={`visual-line-${node.index}`}
        className={`flex flex-col items-start ${isBeingDragged ? "opacity-35" : ""}`}
        style={{ marginTop: siblingIdx > 0 || node.indent > 0 ? -1 : 0 }}
      >
        {headerEl}
        {node.children.length > 0 && (
          <div className="flex flex-col items-start pl-4" style={{ marginTop: -1 }}>
            {node.children.map((child, ci) => renderNode(child, ci))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div data-visual-script-editor className={`blockscript-ui h-full min-w-0 flex flex-col bg-[#F9FAFB] text-[#1F2937] ${drag ? "select-none" : ""}`}>
      {/* Sub-bar nipis cerah */}
      <div className="h-8 shrink-0 px-2 bg-[#F3F4F6] border-b border-[#E5E7EB] flex items-center gap-2">
        <button
          type="button"
          data-palette-toggle
          onClick={() => setPaletteOpen((o) => !o)}
          className="h-6 px-2 rounded bg-white hover:bg-[#F9FAFB] border border-[#D1D5DB] text-[#374151] text-[10.5px] font-semibold inline-flex items-center gap-1"
          title={paletteOpen ? "Hide block palette" : "Show block palette"}
        >
          <PanelLeft size={12} />
          <span>{paletteOpen ? "Hide Blocks" : "Blocks"}</span>
        </button>
        <span className="text-[10.5px] text-[#6B7280] truncate">
          Drag blocks onto the workspace · drop oval get/sensing blocks into value slots
        </span>
        <span className="ml-auto text-[9.5px] font-mono text-[#9CA3AF]">v2.0.0</span>
      </div>

      <div className="flex-1 min-h-0 flex min-w-0">
        {paletteOpen && (
          <div
            data-palette
            className={`shrink-0 flex border-r border-[#E5E7EB] bg-white ${
              overPalette && drag?.kind === "line" ? "ring-2 ring-inset ring-[#DC2626]" : ""
            }`}
          >
            {/* Jalur kategori Scratch 3 */}
            <div
              data-palette-categories
              className="w-[62px] shrink-0 bg-white border-r border-[#E5E7EB] overflow-y-auto py-1.5 flex flex-col items-center gap-0.5"
              style={{ WebkitOverflowScrolling: "touch" }}
            >
              {(["all", ...BLOCK_CATEGORY_ORDER] as (BlockCategory | "all")[]).map((category) => {
                const info = category === "all" ? null : BLOCK_CATEGORY_META[category];
                const active = activeTab === category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setActiveTab(category)}
                    className={`w-full py-1.5 px-1 flex flex-col items-center gap-1 transition-colors ${
                      active ? "bg-[#EEF2FF] text-[#111827] font-semibold" : "text-[#4B5563] hover:bg-[#F3F4F6]"
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-full shrink-0"
                      style={info
                        ? { background: info.color, border: `1.5px solid ${info.border}` }
                        : { background: "#4c97ff", border: "1.5px solid #3373cc" }}
                    />
                    <span className="text-[9.5px] leading-tight truncate max-w-full">
                      {info ? info.label : "All"}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Laci blok Scratch 3 */}
            <div className="w-[244px] sm:w-[272px] shrink-0 flex flex-col bg-[#F9F9F9]">
              <div className="p-2 border-b border-[#E5E7EB] bg-white shrink-0">
                <div className="relative">
                  <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search blocks…"
                    className="w-full h-7 pl-7 pr-2.5 rounded-full text-[11px] bg-[#F3F4F6] text-[#1F2937] placeholder-[#9CA3AF] border border-[#E5E7EB] outline-none focus:bg-white focus:border-[#4C97FF]"
                  />
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-auto px-2.5 py-2 space-y-4" style={{ WebkitOverflowScrolling: "touch" }}>
                {visiblePalette.map((group) => (
                  <div key={group.category}>
                    <div className="text-[12.5px] font-bold text-[#374151] mb-2">
                      {BLOCK_CATEGORY_META[group.category].label}
                    </div>
                    <div className="flex flex-col items-start gap-2.5">
                      {group.entries.map((block, index) => {
                        const info = BLOCK_CATEGORY_META[block.category];
                        const isReporter = isReporterPaletteEntry(block);
                        const palPayload: DragPayload = {
                          kind: "palette",
                          code: block.code,
                          color: info.color,
                          border: info.border,
                          label: block.label,
                          isHat: block.shape === "hat",
                          isReporter,
                          shape: block.shape,
                        };
                        return (
                          <div key={`${block.category}-${block.label}-${index}`} className="flex items-center gap-1 max-w-full">
                            <span
                              data-drag-source
                              onPointerDown={(e) => beginGripDrag(e, palPayload)}
                              className="shrink-0 p-1 text-[#9CA3AF] hover:text-[#374151] cursor-grab active:cursor-grabbing touch-none select-none"
                              title={isReporter ? "Drag into a value slot" : "Drag onto workspace"}
                            >
                              <GripVertical size={12} />
                            </span>
                            <div
                              role="button"
                              tabIndex={0}
                              onPointerDown={(e) => beginBodyDragCandidate(e, palPayload)}
                              onClick={() => {
                                if (Date.now() < justDraggedUntilRef.current) return;
                                quickInsert(block);
                              }}
                              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); quickInsert(block); } }}
                              title={`${block.label}\n${block.code}${isReporter ? "\nDrag into any value slot (e.g. Set variable)" : ""}${block.detail ? `\n${block.detail}` : ""}`}
                              className="text-left cursor-grab active:cursor-grabbing hover:brightness-[1.03] active:scale-[0.99] transition-transform"
                            >
                              <PaletteBlockPreview entry={block} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
                {visiblePalette.length === 0 && (
                  <div className="p-4 text-center text-[11px] text-[#9CA3AF]">No blocks match “{query}”.</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Workspace putih cerah */}
        <div
          ref={workspaceRef}
          data-block-workspace
          onClick={() => setSelectedLine(null)}
          className="flex-1 min-w-0 min-h-0 overflow-auto"
          style={{
            backgroundColor: "#FAFAFA",
            backgroundImage: "radial-gradient(#D8DCE3 1px, transparent 1px)",
            backgroundSize: "24px 24px",
            WebkitOverflowScrolling: "touch",
          }}
        >
          {tree.length === 0 ? (
            <div className="h-full min-h-[240px] flex items-center justify-center p-6">
              <div className="text-center border border-dashed border-[#D1D5DB] rounded-lg bg-white/90 px-6 py-5 text-[#6B7280] max-w-xs">
                <Puzzle size={24} className="mx-auto mb-2 text-[#9CA3AF]" />
                <div className="text-[12.5px] font-semibold text-[#374151]">Start with an Event block</div>
                <div className="text-[11px] mt-1">Drag “When Game Starts” from the left — or tap it.</div>
              </div>
            </div>
          ) : (
            <div className="p-6 sm:p-8 min-w-max">
              <div className="flex flex-col items-start">
                {tree.map((node, i) => renderNode(node, i))}
              </div>
              {activeDrop?.kind === "line" && activeDrop.placement === "append" && (
                <div className="h-[4px] w-48 rounded-full bg-[#2563EB] shadow mt-2" />
              )}
              <div className="h-28" />
            </div>
          )}
        </div>
      </div>

      {/* Hantu drag */}
      {drag && (
        <div ref={ghostRef} className="fixed left-0 top-0 z-[80] pointer-events-none" style={{ transform: "translate(-9999px, -9999px)" }}>
          <div
            className={`inline-flex items-center gap-1.5 h-8 px-3 text-white text-[11.5px] font-semibold shadow-lg ${
              drag.isReporter ? "rounded-full" : "rounded-md"
            }`}
            style={{
              background: drag.kind === "line" && overPalette ? "#DC2626" : drag.color,
              border: `1.5px solid ${drag.kind === "line" && overPalette ? "#991B1B" : drag.border}`,
            }}
          >
            {drag.kind === "line"
              ? (overPalette ? <X size={12} /> : <Move size={12} />)
              : <Plus size={12} />}
            <span className="max-w-[200px] truncate">{drag.kind === "line" && overPalette ? "Drop to delete" : drag.label}</span>
          </div>
        </div>
      )}
    </div>
  );
}
