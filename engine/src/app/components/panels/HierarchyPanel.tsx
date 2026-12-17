// @ts-nocheck
/**
 * HierarchyPanel v2 — Objects tab + None tab.
 *
 * UPGRADES from v1:
 * - Root objects: boleh select + delete (fix bug lama: root tak boleh padam)
 * - Auto-add Node: jika model kosong & user klik, auto-tambah node
 * - Hold/long-press root → popup: Duplicate, Copy, Cut, Paste, Hide/Show, Delete
 *   - Hide/Show = EDITOR-ONLY visibility (viewport editor sahaja, Run/export
 *     tak terjejas). Hide parent → seluruh subtree turut tersembunyi di editor.
 *   - Paste disabled (gray) jika tiada copied object
 *   - Paste masuk sebagai CHILD of target root
 * - Drag root: reorder (tukar baris atas/bawah)
 * - Drop root ke atas root lain → jadi child
 * - Child deletion guna FloatingToolbar delete dropdown (tiada trash icon inline)
 */
import React, { useState, useEffect, useRef, useCallback } from "react";
import { Image as ImageIcon, Trash2, ChevronRight, ChevronDown, Copy, CopyPlus, GripVertical, Scissors, MoveVertical, Eye, EyeOff, CircleDot, Grid3x3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { NodeIcon } from "@/app/components/Icons";
import { ScriptIcon, ClipIcon, CubeIcon, LocalStorageIcon, GridIcon, ParallaxIcon, SceneIcon, PasteIcon, BlocksIcon, FontIcon } from "@/app/components/Icons";
import { isScriptOnlyObject } from "@/lib/objectFactories";
import type { RenderObject } from "@/lib/types";
import { PluginTab } from "./PluginTab";

interface HierarchyPanelProps {
  objects: RenderObject[];
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  handleAddObjectClick: () => void;
  selectedObj: RenderObject | null;
  selectedChildId: string | null;
  onSelectChild: (childId: string | null) => void;
  onRemoveChild: (parentId: string, childId: string) => void;
  activeTab: "objects" | "children";
  setActiveTab: (v: "objects" | "children") => void;
  /** Callback untuk tambah node — dipanggil bila model kosong & user klik */
  onAddNode?: () => void;
  /** Callback untuk delete root object */
  onRemoveRoot?: (id: string) => void;
  /** Callback untuk duplicate root object */
  onDuplicateRoot?: (id: string) => void;
  /** Callback untuk duplicate child object (nested support). parentId + childId */
  onDuplicateChild?: (parentId: string, childId: string) => void;
  /** Shared clipboard keeps toolbar and long-press actions in sync. */
  clipboard: { payload: RenderObject; mode: "copy" | "cut" } | null;
  onCopyObject?: (objectId: string) => void;
  onCutObject?: (objectId: string) => void;
  onRequestDelete?: (objectId: string) => void;
  /** Callback untuk paste as child — terima parentId + cloned object */
  onPasteAsChild?: (parentId: string, childObj: RenderObject, mode?: "copy" | "cut") => void;
  /** Callback untuk reorder roots — swap index */
  onReorderRoots?: (fromIdx: number, toIdx: number) => void;
  /** Callback untuk drop root ke root lain → jadi child */
  onDropRootToRoot?: (dragId: string, targetId: string) => void;
  /** Tree expand/collapse state — LIFTED UP from local state so it survives
      run/stop (the panel unmounts while editor panel is hidden during run). */
  expandedParents: Set<string>;
  setExpandedParents: (updater: Set<string> | ((prev: Set<string>) => Set<string>)) => void;
  /** EDITOR-ONLY hidden ids (effective — termasuk descendants yang tersorok
      sebab parent di-hide). Guna untuk dim/indikator row. */
  editorHiddenIds?: Set<string>;
  /** EDITOR-ONLY hidden ids yang DISETELKAN terus pada object itu (tanpa
      cascade) — menentukan label Hide/Show dalam popup hold. */
  editorHiddenExplicitIds?: Set<string>;
  /** Toggle editor-only visibility untuk satu object. */
  onToggleEditorHidden?: (objectId: string) => void;
  /** SCENE COMPOSITION: virtualChildId → anchorId. Children that come from a
      live scene instance are READ-ONLY — selecting one redirects to the
      anchor, and their context menu / drag is disabled. */
  virtualChildAnchors?: Map<string, string>;
  /** SCENE COMPOSITION (Fasa 2): bila diberi, klik pada content instance
      MEMILIH content tu (properties panel papar nilai + edits jadi
      per-instance override). Tanpa callback ni, klik redirect ke anchor
      (perangai lama read-only). */
  onSelectVirtualChild?: (virtualId: string) => void;
}

const LONG_PRESS_MS = 450;
// Movement threshold (px) — finger drift under this won't cancel long-press.
// Without this, ANY tiny pointer movement cancels the timer, which is why the
// hold popup never appeared on touch devices.
const LONG_PRESS_MOVE_TOLERANCE = 10;

export function HierarchyPanel(props: HierarchyPanelProps) {
  const {
    objects, selectedId, setSelectedId, handleAddObjectClick,
    selectedObj, selectedChildId, onSelectChild, onRemoveChild,
    activeTab, setActiveTab,
    onAddNode, onRemoveRoot, onDuplicateRoot, onDuplicateChild,
    clipboard, onCopyObject, onCutObject, onRequestDelete, onPasteAsChild,
    onReorderRoots, onDropRootToRoot,
    expandedParents, setExpandedParents,
    virtualChildAnchors,
    onSelectVirtualChild,
    editorHiddenIds, editorHiddenExplicitIds, onToggleEditorHidden,
  } = props;

  // Context menu state (hold/long-press pada root ATAU child).
  // parentId null = root, otherwise = child of that parent.
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; objId: string; parentId: string | null } | null>(null);

  // Drag state untuk reorder root — pointer-event based (bukan HTML5 drag).
  // HTML5 `draggable` on touch devices swallows pointerdown, which breaks
  // long-press AND click. So we use pointer events for everything.
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [dragOverMode, setDragOverMode] = useState<"before" | "after" | "child">("child");

  // Pointer-drag state ref — tracks the active drag pointer.
  const dragPointerRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    fromIdx: number;
    active: boolean;
  } | null>(null);
  const DRAG_START_THRESHOLD = 5; // px — must move this far before drag activates

  // Long press timer + start position (for movement tolerance)
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressStart = useRef<{ x: number; y: number } | null>(null);

  // Auto-expand parents bila selectedChildId berubah
  useEffect(() => {
    if (!selectedChildId) return;
    const findAncestors = (objs: any[], target: string, path: string[]): string[] | null => {
      for (const o of objs) {
        if (o.id === target) return path;
        if (o.children && o.children.length > 0) {
          const found = findAncestors(o.children, target, [...path, o.id]);
          if (found) return found;
        }
      }
      return null;
    };
    const ancestors = findAncestors(objects, selectedChildId, []);
    if (ancestors && ancestors.length > 0) {
      setExpandedParents(prev => {
        const next = new Set(prev);
        let changed = false;
        for (const id of ancestors) {
          if (!next.has(id)) { next.add(id); changed = true; }
        }
        return changed ? next : prev;
      });
    }
  }, [selectedChildId, objects, setExpandedParents]);

  // Close context menu bila klik luar
  useEffect(() => {
    if (!contextMenu) return;
    const handler = () => setContextMenu(null);
    window.addEventListener("pointerdown", handler);
    return () => window.removeEventListener("pointerdown", handler);
  }, [contextMenu]);

  const toggleParent = (parentId: string) => {
    setExpandedParents(prev => {
      const next = new Set(prev);
      if (next.has(parentId)) next.delete(parentId);
      else next.add(parentId);
      return next;
    });
  };

  // --- Long press handlers ---
  // Movement-tolerant: only cancel if pointer moves more than LONG_PRESS_MOVE_TOLERANCE px.
  // This is what makes the hold popup actually work on touch devices.
  // UPGRADE: now supports BOTH root AND child objects. Sebelum ni, long-press hanya
  // untuk root (`if (!isRoot) return;`) — child tak pernah dapat context menu.
  // Sekarang: find parentId (null = root) supaya context menu tahu callback mana nak call.
  const startLongPress = (e: React.PointerEvent, objId: string, parentId: string | null) => {
    longPressStart.current = { x: e.clientX, y: e.clientY };
    longPressTimer.current = setTimeout(() => {
      // Clear any selection Chrome started during the hold before showing our UI.
      try { window.getSelection()?.removeAllRanges(); } catch {}
      const menuW = 108;
      const menuH = 170;
      setContextMenu({
        x: Math.max(4, Math.min(e.clientX, window.innerWidth - menuW - 4)),
        y: Math.max(4, Math.min(e.clientY, window.innerHeight - menuH - 4)),
        objId,
        parentId,
      });
      longPressStart.current = null;
    }, LONG_PRESS_MS);
  };
  const cancelLongPress = (e?: React.PointerEvent) => {
    // If we have a move event + a start position, only cancel if movement exceeded tolerance.
    if (e && longPressStart.current) {
      const dx = e.clientX - longPressStart.current.x;
      const dy = e.clientY - longPressStart.current.y;
      if (Math.hypot(dx, dy) < LONG_PRESS_MOVE_TOLERANCE) {
        return; // small drift — keep waiting
      }
    }
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    longPressStart.current = null;
  };

  // --- Context menu actions ---
  // UPGRADE: support BOTH root AND child objects.
  // - Root: guna onDuplicateRoot / onRemoveRoot (existing)
  // - Child: guna onDuplicateChild / onRemoveChild (nested support)
  const handleDuplicate = () => {
    if (!contextMenu) return;
    const { objId, parentId } = contextMenu;
    if (parentId) {
      // Child — duplicate as sibling dalam same parent
      onDuplicateChild?.(parentId, objId);
    } else {
      // Root
      onDuplicateRoot?.(objId);
    }
    setContextMenu(null);
  };
  const handleCopy = () => {
    if (!contextMenu) return;
    onCopyObject?.(contextMenu.objId);
    setContextMenu(null);
  };
  const handleCut = () => {
    if (!contextMenu) return;
    onCutObject?.(contextMenu.objId);
    setContextMenu(null);
  };
  const handlePaste = () => {
    if (!contextMenu || !clipboard || !onPasteAsChild) return;
    onPasteAsChild(
      contextMenu.objId,
      JSON.parse(JSON.stringify(clipboard.payload)),
      clipboard.mode,
    );
    setExpandedParents(prev => { const next = new Set(prev); next.add(contextMenu.objId); return next; });
    setContextMenu(null);
  };
  // EDITOR-ONLY show/hide (bukan Transform.visible!). Toggle flag pada
  // object tu sahaja — cascade subtree dikira oleh effective set di parent
  // (GameEngineApp). Game result tak pernah terjejas.
  const handleToggleEditorHidden = () => {
    if (!contextMenu) return;
    onToggleEditorHidden?.(contextMenu.objId);
    setContextMenu(null);
  };
  const handleDelete = () => {
    if (!contextMenu) return;
    const { objId, parentId } = contextMenu;
    if (onRequestDelete) {
      // Use the same confirmation flow as the floating toolbar, but first
      // target the object that was long-pressed.
      onRequestDelete(objId);
    } else if (parentId) {
      onRemoveChild(parentId, objId);
    } else {
      onRemoveRoot?.(objId);
    }
    setContextMenu(null);
  };

  // --- Pointer-event based drag (replaces HTML5 draggable) ---
  // Why: HTML5 `draggable` attribute on touch devices causes the browser to
  // intercept `touchstart` events for drag detection, which prevents
  // `pointerdown` from firing on the parent row. This breaks both long-press
  // (popup never appears) and click (selection doesn't register).
  //
  // This pointer-event approach works on BOTH touch and mouse:
  // 1. pointerdown on grip → record start position, capture pointer
  // 2. pointermove → if moved > threshold, enter drag mode
  // 3. While dragging → use elementFromPoint to find which row we're over
  // 4. pointerup → execute drop if in drag mode, otherwise treat as click

  const onGripPointerDown = (e: React.PointerEvent, idx: number) => {
    // Do NOT call e.preventDefault() — that would prevent the subsequent
    // `click` event from firing on the row, breaking tap-to-select.
    // Do NOT call e.stopPropagation() — we WANT the row's onPointerDown to
    // fire too, so the long-press timer starts. If the user actually drags
    // (moves > threshold), we cancel the long-press in onGripPointerMove.
    dragPointerRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      fromIdx: idx,
      active: false,
    };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
  };

  const onGripPointerMove = (e: React.PointerEvent) => {
    const dp = dragPointerRef.current;
    if (!dp || e.pointerId !== dp.pointerId) return;

    const dx = e.clientX - dp.startX;
    const dy = e.clientY - dp.startY;
    const dist = Math.hypot(dx, dy);

    if (!dp.active && dist > DRAG_START_THRESHOLD) {
      // Activate drag mode
      dp.active = true;
      setDragIdx(dp.fromIdx);
      // Cancel any pending long-press since we're now dragging
      if (longPressTimer.current) {
        clearTimeout(longPressTimer.current);
        longPressTimer.current = null;
      }
      longPressStart.current = null;
    }

    if (dp.active) {
      // Find which row we're hovering over using elementFromPoint
      const elem = document.elementFromPoint(e.clientX, e.clientY);
      const row = (elem as HTMLElement)?.closest('[data-row-idx]') as HTMLElement | null;
      if (row) {
        const overIdx = parseInt(row.dataset.rowIdx!, 10);
        if (!isNaN(overIdx) && overIdx !== dp.fromIdx) {
          const rect = row.getBoundingClientRect();
          const relY = (e.clientY - rect.top) / rect.height;
          setDragOverIdx(overIdx);
          if (relY < 0.12) setDragOverMode("before");
          else if (relY > 0.88) setDragOverMode("after");
          else setDragOverMode("child");
        } else {
          setDragOverIdx(null);
          setDragOverMode("child");
        }
      }
    }
  };

  const onGripPointerUp = (e: React.PointerEvent) => {
    const dp = dragPointerRef.current;
    if (!dp || e.pointerId !== dp.pointerId) return;

    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}

    if (dp.active && dragOverIdx !== null && dragOverIdx !== dp.fromIdx) {
      // Execute drop
      const fromIdx = dp.fromIdx;
      const toIdx = dragOverIdx;
      const mode = dragOverMode;

      if (mode === "child" && onDropRootToRoot) {
        const dragId = objects[fromIdx]?.id;
        const targetId = objects[toIdx]?.id;
        if (dragId && targetId && dragId !== targetId) {
          onDropRootToRoot(dragId, targetId);
          setExpandedParents(prev => { const next = new Set(prev); next.add(targetId); return next; });
        }
      } else if (onReorderRoots && (mode === "before" || mode === "after")) {
        let targetIdx: number;
        if (mode === "before") {
          targetIdx = fromIdx < toIdx ? toIdx - 1 : toIdx;
        } else {
          targetIdx = fromIdx > toIdx ? toIdx + 1 : toIdx;
        }
        onReorderRoots(fromIdx, targetIdx);
      }
    }

    setDragIdx(null);
    setDragOverIdx(null);
    setDragOverMode("child");
    dragPointerRef.current = null;
  };

  const onGripPointerCancel = (e: React.PointerEvent) => {
    if (dragPointerRef.current && e.pointerId === dragPointerRef.current.pointerId) {
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {}
    }
    setDragIdx(null);
    setDragOverIdx(null);
    setDragOverMode("child");
    dragPointerRef.current = null;
  };

  // Recursive tree item untuk tab Hierarchy
  const renderObjectTreeItem = (
    obj: RenderObject,
    idx: number,
    depth: number,
    parentId?: string
  ): React.ReactNode => {
    const isParent = !parentId; // root object
    const hasChildren = (obj.children || []).length > 0;
    const isExpanded = expandedParents.has(obj.id);
    const isSelected = isParent
      ? (selectedId === obj.id && !selectedChildId)
      : (selectedChildId === obj.id);
    // SCENE COMPOSITION: this row is content of a live scene instance →
    // read-only: selecting it selects the anchor instead; no context menu.
    const isVirtualChild = !isParent && !!virtualChildAnchors?.has(obj.id);
    const isSceneAnchorRow = (obj as any).type === "scene";
    // EDITOR-ONLY visibility: row tersorok di editor view (explicit hide
    // ATAU cascade — parent dia di-hide). Icon eye-off hanya pada object
    // yang DISETELKAN terus; descendants cukup dgn dim.
    const isEditorHidden = editorHiddenIds?.has(obj.id) ?? false;
    const isExplicitlyEditorHidden = editorHiddenExplicitIds?.has(obj.id) ?? false;

    const isDragOverThis = isParent && dragOverIdx === idx;
    const isDraggingThis = isParent && dragIdx === idx;

    return (
      <React.Fragment key={`${obj.id}-${idx}`}>
        <div
          data-row-idx={idx}
          onClick={() => {
            cancelLongPress();
            if (isVirtualChild) {
              // Fasa 2: content instance BOLEH dipilih — properties panel
              // papar nilainya, edits jadi per-instance override pada anchor.
              // Tanpa onSelectVirtualChild (fallback lama): redirect ke anchor.
              if (onSelectVirtualChild) {
                onSelectVirtualChild(obj.id);
              } else {
                setSelectedId(virtualChildAnchors!.get(obj.id) || parentId || null);
                onSelectChild(null);
              }
              return;
            }
            if (isParent) {
              setSelectedId(obj.id);
              onSelectChild(null);
            } else {
              if (parentId) setSelectedId(parentId);
              onSelectChild(obj.id === selectedChildId ? null : obj.id);
            }
          }}
          onPointerDown={(e) => { if (!isVirtualChild) startLongPress(e, obj.id, parentId || null); }}
          onPointerUp={() => cancelLongPress()}
          onPointerMove={(e) => cancelLongPress(e)}
          onPointerCancel={() => cancelLongPress()}
          onContextMenu={(e) => e.preventDefault()}
          // UPGRADE: Tree-style hierarchy — NO boxes, NO borders per item.
          // Sebelum ni: bg-[#2a2a2a] border border-[#1a1a1a] → nampak macam
          // setiap item ada kotak sendiri, tak nampak macam tree/hierarchy.
          // Sekarang: flat rows dengan left indent + subtle hover/selected state.
          // Tree connectors (vertical lines) dilukis sebagai background pseudo
          // menggunakan border-left pada padding container.
          className={cn(
            "flex items-center gap-1 py-1 pr-1 rounded-sm cursor-pointer transition-colors w-full relative group select-none", 
            isSelected
              ? "bg-[#4a90e2]/25 text-white"
              : "text-[#aaa] hover:bg-white/5",
            isDraggingThis && "opacity-40",
            isEditorHidden && "opacity-40",
            // Drop target indicators — flat colour, NO ring/glow.
            isDragOverThis && dragOverMode === "before" && "border-t-2 border-t-[#4a90e2] rounded-none",
            isDragOverThis && dragOverMode === "after"  && "border-b-2 border-b-[#4a90e2] rounded-none",
            isDragOverThis && dragOverMode === "child"  && "bg-[#4a90e2]/20",
          )}
          style={{
            // Stop Chrome/Android native text selection and touch-callout while
            // our own hold timer opens the object menu. Vertical pan remains
            // available because we do not globally prevent pointer movement.
            paddingLeft: 4 + depth * 14,
            userSelect: "none",
            WebkitUserSelect: "none",
            WebkitTouchCallout: "none",
          } as React.CSSProperties}
        >
          {/* TREE CONNECTOR LINES — real elements (not gradients), standard
              tree style: full-height vertical line per upper ancestor, a
              half-height line for the DIRECT parent (stops at the elbow), and
              a horizontal elbow into the icon. */}
          {depth > 0 &&
            Array.from({ length: depth }, (_, i) => {
              const isDirectParent = i === depth - 1;
              return (
                <span
                  key={`vline-${i}`}
                  className={`absolute w-px bg-[#4a4a4a] pointer-events-none ${isDirectParent ? "top-0 h-1/2" : "top-0 bottom-0"}`}
                  style={{ left: 4 + i * 14 + 7 }}
                />
              );
            })}
          {depth > 0 && (
            <span
              className="absolute top-1/2 h-px bg-[#4a4a4a] pointer-events-none"
              style={{ left: 4 + (depth - 1) * 14 + 7, width: 7 }}
            />
          )}
          {/* Grip handle — pointer-event based drag.
              NO `draggable` attribute (that's what was breaking touch). */}
          {isParent && (
            <span
              onPointerDown={(e) => onGripPointerDown(e, idx)}
              onPointerMove={onGripPointerMove}
              onPointerUp={onGripPointerUp}
              onPointerCancel={onGripPointerCancel}
              className="shrink-0 cursor-grab active:cursor-grabbing touch-none opacity-0 group-hover:opacity-100 transition-opacity"
              title="Drag to reorder or reparent"
              style={{ pointerEvents: "auto" }}
            >
              <GripVertical size={9} className="text-[#555]" />
            </span>
          )}
          {/* Expand/collapse arrow — only show if has children */}
          {hasChildren ? (
            <button
              onClick={(e) => { e.stopPropagation(); toggleParent(obj.id); }}
              className={cn(
                "shrink-0 w-3.5 h-3.5 flex items-center justify-center rounded-sm hover:bg-white/10 transition-colors",
                isExpanded ? "text-[#4a90e2]" : "text-[#666]"
              )}
            >
              {isExpanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
            </button>
          ) : (
            <span className="w-3.5 shrink-0" />
          )}
          {/* WHEEL indicator (v1.5.7): objek dengan komponen wheel —
              tayar kereta yang disambung dengan suspensi ke chassis. */}
          {(obj.components || []).some((c: any) => c.type === "wheel") && (
            <CircleDot size={9} className="shrink-0 text-amber-400/80" />
          )}
          {/* Icon — same icons as Add Object. Objects WITH a sprite component
              show the sprite image (or the default color square when there is
              no image). Everything else uses its type icon. */}
          {(() => {
            const spriteComp = (obj.components || []).find((c: any) => c.type === "sprite");
            if (spriteComp) {
              if (spriteComp.assetUrl) {
                return (
                  <img
                    src={spriteComp.assetUrl}
                    alt=""
                    draggable={false}
                    className="w-4 h-4 rounded-sm flex-shrink-0 object-cover border border-white/10"
                    style={{ backgroundColor: obj.color || "transparent" }}
                  />
                );
              }
              // Sprite component without an image → default color square.
              return (
                <div
                  className="w-4 h-4 rounded-sm flex-shrink-0 flex items-center justify-center border border-white/10"
                  style={{ backgroundColor: obj.color }}
                >
                  <ImageIcon size={8} className="text-white/50" />
                </div>
              );
            }
            const type = (obj as any).type;
            // TYPE ICONS — SATU warna neutral. Interaksi/selection dilambangkan
            // oleh state row (bold white / blue), bukan warna ikon.
            if (type === "scene") return <SceneIcon size={11} className="text-[#8a8a8a] shrink-0" />;
            if (type === "node") return <NodeIcon size={11} className="text-[#8a8a8a] shrink-0" />;
            if (type === "localStorage") return <LocalStorageIcon size={11} className="text-[#8a8a8a] shrink-0" />;
            if (type === "clip") return <ClipIcon size={11} className="text-[#8a8a8a] shrink-0" />;
            if (type === "scroll") return <MoveVertical size={11} className="text-[#8a8a8a] shrink-0" />;
            if (type === "grid") return <GridIcon size={11} className="text-[#8a8a8a] shrink-0" />;
            if (type === "parallax") return <ParallaxIcon size={11} className="text-[#8a8a8a] shrink-0" />;
            if (type === "tilemap") return <Grid3x3 size={11} className="text-[#8a8a8a] shrink-0" />;
            if (type === "text") return <FontIcon size={11} className="text-[#8a8a8a] shrink-0" />;
            // Ikon ikut MOD skrip (v1.5.3): skrip visual (blok) → puzzle
            // BlocksIcon; skrip code → ikon skrol+bulu ScriptIcon seperti asal.
            if (isScriptOnlyObject(obj)) {
              const scriptComp = (obj.components || []).find((c: any) => c.type === "script") as { editorMode?: string } | undefined;
              return scriptComp?.editorMode === "visual"
                ? <BlocksIcon size={11} className="text-[#8a8a8a] shrink-0" />
                : <ScriptIcon size={11} className="text-[#8a8a8a] shrink-0" />;
            }
            return <CubeIcon size={11} className="text-[#8a8a8a] shrink-0" />;
          })()}
          {/* Name — selected = bold white, default = light gray.
              Virtual instance content is tinted teal → it belongs to the
              source scene (read-only here). */}
          <span className={cn(
            "text-[10px] flex-1 truncate",
            isSelected ? "text-white font-semibold" : isVirtualChild ? "text-[#9aa8b8] group-hover:text-white" : "text-[#bbb] group-hover:text-white"
          )}>{obj.name}</span>
          {isExplicitlyEditorHidden && (
            <EyeOff
              size={9}
              className="shrink-0 text-[#e07070]"
              title="Hidden in editor only — Run & exported game unaffected"
            />
          )}
          {(obj as any).type === "localStorage" && (
            <span className="rounded bg-white/5 px-1 text-[7px] font-medium uppercase tracking-wide text-[#999]" title="Inactive storage: this entire subtree is excluded from Run">
              inactive
            </span>
          )}
          {isSceneAnchorRow && (
            <span className="rounded bg-white/5 px-1 text-[7px] font-medium uppercase tracking-wide text-[#999]" title="Live scene instance — content comes from the source scene">
              scene
            </span>
          )}
          {/* Component count — subtle, only show on hover */}
          <span className="text-[8px] text-[#555] opacity-0 group-hover:opacity-100 transition-opacity">
            {obj.components?.length || 0}c
          </span>
        </div>
        {/* Drop indicator line for "before" mode (insert above this row) */}
        {isDragOverThis && dragOverMode === "before" && idx !== dragIdx && (
          <div className="flex items-center gap-1 mx-1" style={{ marginLeft: depth * 14 }}>
            <div className="h-0.5 flex-1 bg-[#4a90e2] rounded-full" />
            <span className="text-[7px] text-[#4a90e2] font-bold uppercase tracking-wider">↑ Reorder before</span>
          </div>
        )}
        {/* Drop indicator line for "after" mode (insert below this row) */}
        {isDragOverThis && dragOverMode === "after" && idx !== dragIdx && (
          <div className="flex items-center gap-1 mx-1 mt-0.5" style={{ marginLeft: depth * 14 }}>
            <div className="h-0.5 flex-1 bg-[#4a90e2] rounded-full" />
            <span className="text-[7px] text-[#4a90e2] font-bold uppercase tracking-wider">↓ Reorder after</span>
          </div>
        )}
        {/* Inline label for "child" mode (no line, just a label after the row) */}
        {isDragOverThis && dragOverMode === "child" && idx !== dragIdx && (
          <div className="mx-1 mb-0.5" style={{ marginLeft: depth * 14 + 16 }}>
            <span className="text-[7px] text-[#999999] font-bold uppercase tracking-wider bg-[#999999]/10 px-1 py-0.5 rounded">→ Drop as child of {obj.name}</span>
          </div>
        )}
        {/* Render children jika expanded */}
        {hasChildren && isExpanded && (obj.children || []).map((child, ci) =>
          renderObjectTreeItem(child, ci, depth + 1, isParent ? obj.id : parentId)
        )}
      </React.Fragment>
    );
  };

  // NOTE: The old `renderTreeItem` function (legacy "children" tab) has been
  // REMOVED. It was dead code — the "children" tab now shows "Nothing here yet"
  // and never called renderTreeItem. But it still contained a <Trash2> icon,
  // which caused confusion when searching for trash-on-root bugs.

  return (
    <>
      {/* Tab header — renamed "Objects" to "Hierarchy".
          COMPACT (user request): "Expand All" moved up here, beside the
          Hierarchy title, and the old sub-header row ("Scene · N" + Expand
          All) was removed entirely — the tree list gets that vertical space
          back. */}
      <div className="flex border-b border-[#1a1a1a] bg-[#222] shrink-0">
        <div
          onClick={() => setActiveTab("objects")}
          className={cn(
            "flex-1 py-1.5 pl-3 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-colors",
            activeTab === "objects"
              ? "text-white border-b-2 border-[#4a90e2] bg-[#282828]"
              : "text-[#666] hover:text-[#aaa] hover:bg-[#2a2a2a]"
          )}
        >
          <span>Hierarchy</span>
        </div>
        {activeTab === "objects" && objects.length > 0 && (
          <button
            onClick={() => {
              const allParentIds = new Set(objects.filter(o => (o.children || []).length > 0).map(o => o.id));
              setExpandedParents(allParentIds);
            }}
            className="px-2.5 text-[8px] text-[#4a90e2] hover:text-[#5b9cf2] uppercase tracking-wide transition-colors shrink-0"
          >
            Expand All
          </button>
        )}
      </div>

      {activeTab === "objects" && (
        <div className="flex flex-col max-h-[40%] min-h-0 shrink">
          {/* Sub-header REMOVED (user request): the "Scene · N" label and the
              old Expand All button are gone — one full row of vertical space
              is freed for the tree list below. */}
          {/* Tree list — flat, no per-item boxes. Background subtle supaya
              tree connector lines nampak. */}
          <div data-tutorial="hierarchy"
            className="flex-1 overflow-y-auto p-1 scrollbar-thin scrollbar-thumb-[#3a3a3a] min-h-0"
            onClick={() => {
              // Auto-add Node jika model kosong & user klik area
              if (objects.length === 0 && onAddNode) {
                onAddNode();
              }
            }}
          >
            {objects.length === 0 ? (
              <div className="w-full py-4 text-center text-[#666] flex flex-col items-center justify-center cursor-pointer hover:text-[#888] transition-colors">
                <NodeIcon size={18} className="mb-1 opacity-30" />
                <p className="text-[9px]">Empty scene</p>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onAddNode) onAddNode();
                    else handleAddObjectClick();
                  }}
                  className="mt-1 text-[#999999] text-[9px] underline font-bold"
                >Add Node</button>
              </div>
            ) : (
              <div className="space-y-0">
                {objects.map((obj, idx) => renderObjectTreeItem(obj, idx, 0))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "children" && (
        <PluginTab />
      )}

      {/* Context Menu Popup (hold root) */}
      {contextMenu && (
        <div
          className="fixed z-[300] w-[108px] bg-[#2a2a2a] border border-[#444] rounded-md shadow-xl py-1 select-none"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            onClick={handleDuplicate}
            className="w-full px-2 py-1 text-[9px] text-[#ccc] hover:bg-[#3a3a3a] flex items-center gap-1.5 text-left"
          >
            <CopyPlus size={10} /> Duplicate
          </button>
          <button
            onClick={handleCopy}
            className="w-full px-2 py-1 text-[9px] text-[#ccc] hover:bg-[#3a3a3a] flex items-center gap-1.5 text-left"
          >
            <Copy size={10} /> Copy
          </button>
          <button
            onClick={handleCut}
            className="w-full px-2 py-1 text-[9px] text-[#ccc] hover:bg-[#3a3a3a] flex items-center gap-1.5 text-left"
          >
            <Scissors size={10} /> Cut
          </button>
          <button
            onClick={handlePaste}
            disabled={!clipboard}
            className={cn(
              "w-full px-2 py-1 text-[9px] flex items-center gap-1.5 text-left",
              clipboard ? "text-[#ccc] hover:bg-[#3a3a3a]" : "text-[#555] cursor-not-allowed opacity-40"
            )}
          >
            <PasteIcon size={10} /> Paste
          </button>
          {/* EDITOR-ONLY show/hide — viewport editor sahaja. Label ikut flag
              explicit object ni (bukan cascade) supaya toggle sentiasa
              predictable: Hide → tambah flag, Show → buang flag. */}
          <button
            onClick={handleToggleEditorHidden}
            disabled={!onToggleEditorHidden}
            className={cn(
              "w-full px-2 py-1 text-[9px] flex items-center gap-1.5 text-left",
              onToggleEditorHidden ? "text-[#ccc] hover:bg-[#3a3a3a]" : "text-[#555] cursor-not-allowed opacity-40"
            )}
            title="Editor only — hides this object and its children in the editor. Run & exported game unaffected."
          >
            {(editorHiddenExplicitIds?.has(contextMenu.objId) ?? false) ? <Eye size={10} /> : <EyeOff size={10} />}
            {(editorHiddenExplicitIds?.has(contextMenu.objId) ?? false) ? "Show" : "Hide"}
          </button>
          <div className="border-t border-[#444] my-1" />
          <button
            onClick={handleDelete}
            className="w-full px-2 py-1 text-[9px] text-red-400 hover:bg-red-900/30 flex items-center gap-1.5 text-left"
          >
            <Trash2 size={10} /> Delete
          </button>
        </div>
      )}
    </>
  );
}
