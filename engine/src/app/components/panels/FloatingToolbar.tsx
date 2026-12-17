// @ts-nocheck
/**
 * FloatingToolbar — Extract dari GameEngineUI.tsx
 *
 * Toolbar floating yang muncul atas canvas editor (top-left). Termasuk:
 *   - Transform mode buttons (Free / Pos / Scale / Rotate / Collision)
 *   - Gizmo toggle (visual arrows vs corner handles)
 *   - Contextual DraggableNumber inputs (X/Y, W/H, Rot/Opa)
 *   - Action buttons (Duplicate / Reset Size / Delete)
 *
 * Self-contained — cuma perlu props, tak sentuh parent state directly.
 */
import React, { MutableRefObject } from "react";
import {
  RotateCcw,
  BoxSelect,
  Copy,
  CopyPlus,
  Scissors,
  Trash2,
  Eye,
  EyeOff,
} from "lucide-react";
import { PasteIcon } from "../Icons";
import { IconFree, IconPos, IconScale, IconRotate } from "./ToolIcons";
import { cn } from "@/lib/utils";
import { DraggableNumber } from "../DraggableNumber";
import type { RenderObject, Transform } from "@/lib/types";

type TransformMode = "free" | "pos" | "scale" | "rotate" | "collision";

interface FloatingToolbarProps {
  transformMode: TransformMode;
  setTransformMode: (m: TransformMode) => void;
  selectedId: string | null;
  selectedObj: RenderObject | undefined;
  objects: RenderObject[];
  updateTransform: (t: Partial<Transform>) => void;
  duplicateSelected: () => void;
  copySelected: () => void;
  cutSelected: () => void;
  pasteSelected: () => void;
  canPaste: boolean;
  deleteSelected: () => void;
  resetObjectSize: () => void;
  setShowDeleteConfirm: (v: boolean) => void;
  objTFrameIdRef: MutableRefObject<number | null>;
  /** Toggles visibility of the device aspect ratio + display mode strip at the
   *  top centre of the editor canvas. */
  deviceStripVisible: boolean;
  onToggleDeviceStrip: () => void;
}

export function FloatingToolbar({
  transformMode,
  setTransformMode,
  selectedId,
  selectedObj,
  objects,
  updateTransform,
  duplicateSelected,
  copySelected,
  cutSelected,
  pasteSelected,
  canPaste,
  deleteSelected,
  resetObjectSize,
  setShowDeleteConfirm,
  objTFrameIdRef,
  deviceStripVisible,
  onToggleDeviceStrip,
}: FloatingToolbarProps) {
  // Canvas adjustment is meaningful for collision shapes and polygon clips.
  // Rectangular clips are configured by their Inset field, so don't expose a
  // no-op "Adjust" mode (the old rectangle handles only changed one shared inset).
  const isClip = selectedObj?.type === "clip" || (selectedObj as any)?.clipShape !== undefined;
  const isPolygonClip = isClip && ((selectedObj as any)?.clipShape || "rect") === "polygon";
  const hasCollision = !!selectedObj?.components?.some((c) => c.type === "collision");
  const canAdjustShape = hasCollision || isPolygonClip;

  return (
    <div
      className="absolute top-4 left-4 bg-[#282828]/95 backdrop-blur-sm border border-[#1a1a1a] p-1 rounded-md flex flex-col space-y-1 shadow-xl z-20 touch-none"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex flex-col space-y-1">
        <div className="flex space-x-0.5 justify-between bg-[#1e1e1e] rounded p-0.5">
          <button
            className={cn(
              "p-1.5 rounded",
              transformMode === "free"
                ? "bg-[#4a90e2]/20 text-[#4a90e2]"
                : "hover:bg-[#3a3a3a] text-[#888]",
            )}
            onClick={() => setTransformMode("free")}
            title="Free Select"
          >
            <IconFree size={14} />
          </button>
          <button
            className={cn(
              "p-1.5 rounded",
              transformMode === "pos"
                ? "bg-[#4a90e2]/20 text-[#4a90e2]"
                : !selectedId
                  ? "opacity-50 cursor-not-allowed text-[#555]"
                  : "hover:bg-[#3a3a3a] text-[#888]",
            )}
            onClick={() => selectedId && setTransformMode("pos")}
            title="Position"
          >
            <IconPos size={14} />
          </button>
          <button
            className={cn(
              "p-1.5 rounded",
              transformMode === "scale"
                ? "bg-[#4a90e2]/20 text-[#4a90e2]"
                : !selectedId
                  ? "opacity-50 cursor-not-allowed text-[#555]"
                  : "hover:bg-[#3a3a3a] text-[#888]",
            )}
            onClick={() => selectedId && setTransformMode("scale")}
            title="Scale"
          >
            <IconScale size={14} />
          </button>
          <button
            className={cn(
              "p-1.5 rounded",
              transformMode === "rotate"
                ? "bg-[#4a90e2]/20 text-[#4a90e2]"
                : !selectedId
                  ? "opacity-50 cursor-not-allowed text-[#555]"
                  : "hover:bg-[#3a3a3a] text-[#888]",
            )}
            onClick={() => selectedId && setTransformMode("rotate")}
            title="Rotate"
          >
            <IconRotate size={14} />
          </button>
          <button
            className={cn(
              "p-1.5 rounded",
              transformMode === "collision"
                ? "bg-[#4a90e2]/20 text-[#4a90e2]"
                : !selectedId || !canAdjustShape
                  ? "opacity-50 cursor-not-allowed text-[#555]"
                  : "hover:bg-[#3a3a3a] text-[#888]",
            )}
            disabled={!selectedId || !canAdjustShape}
            onClick={() =>
              selectedId &&
              canAdjustShape &&
              setTransformMode("collision")
            }
            title={isPolygonClip ? "Edit Clip Polygon" : "Adjust Collision"}
          >
            <BoxSelect size={14} />
          </button>
          {/* FIX (V1): Separator + Device Strip toggle button.
              Visually separated from the transform-mode group (Free/Pos/Scale/
              Rotate/Collision) by a vertical divider, but still inside the
              same toolbar popup.
              Click toggles visibility of the device aspect + display mode
              strip at the top centre of the editor canvas. Useful when the
              user wants a clean canvas view without the chrome. */}
          <div className="w-[1px] bg-[#333] my-1 mx-1"></div>
          <button
            className={cn(
              "p-1.5 rounded",
              deviceStripVisible
                ? "text-[#8ab8e8]"
                : "opacity-50 hover:opacity-80 text-[#888]",
            )}
            onClick={onToggleDeviceStrip}
            title={deviceStripVisible ? "Hide device preview strip" : "Show device preview strip"}
          >
            {deviceStripVisible ? <Eye size={14} /> : <EyeOff size={14} />}
          </button>
        </div>

        {selectedObj && (
          <div className="pt-0.5 px-0.5 flex flex-col gap-0.5 w-full border-b border-[#3a3a3a] pb-0.5">
            {transformMode === "pos" && (
              <>
                <DraggableNumber
                  label="X"
                  value={selectedObj.transform.x}
                  onChange={(v) => {
                    if (objTFrameIdRef.current)
                      cancelAnimationFrame(objTFrameIdRef.current);
                    objTFrameIdRef.current = requestAnimationFrame(() => {
                      updateTransform({ x: v });
                    });
                  }}
                  step={1}
                  bg="bg-[#1e1e1e]"
                  border="border-[#3a3a3a]"
                />
                <DraggableNumber
                  label="Y"
                  value={selectedObj.transform.y}
                  onChange={(v) => {
                    if (objTFrameIdRef.current)
                      cancelAnimationFrame(objTFrameIdRef.current);
                    objTFrameIdRef.current = requestAnimationFrame(() => {
                      updateTransform({ y: v });
                    });
                  }}
                  step={1}
                  bg="bg-[#1e1e1e]"
                  border="border-[#3a3a3a]"
                />
              </>
            )}
            {transformMode === "scale" && (
              <>
                <DraggableNumber
                  label="W"
                  value={selectedObj.transform.sX}
                  onChange={(v) => {
                    if (objTFrameIdRef.current)
                      cancelAnimationFrame(objTFrameIdRef.current);
                    objTFrameIdRef.current = requestAnimationFrame(() => {
                      updateTransform({ sX: v });
                    });
                  }}
                  step={1}
                  bg="bg-[#1e1e1e]"
                  border="border-[#3a3a3a]"
                />
                <DraggableNumber
                  label="H"
                  value={selectedObj.transform.sY}
                  onChange={(v) => {
                    if (objTFrameIdRef.current)
                      cancelAnimationFrame(objTFrameIdRef.current);
                    objTFrameIdRef.current = requestAnimationFrame(() => {
                      updateTransform({ sY: v });
                    });
                  }}
                  step={1}
                  bg="bg-[#1e1e1e]"
                  border="border-[#3a3a3a]"
                />
              </>
            )}
            {(transformMode === "rotate" ||
              transformMode === "rot" ||
              transformMode === "free") && (
              <>
                <DraggableNumber
                  label="Rot"
                  value={selectedObj.transform.rot}
                  onChange={(v) => {
                    if (objTFrameIdRef.current)
                      cancelAnimationFrame(objTFrameIdRef.current);
                    objTFrameIdRef.current = requestAnimationFrame(() => {
                      updateTransform({ rot: v });
                    });
                  }}
                  step={1}
                  bg="bg-[#1e1e1e]"
                  border="border-[#3a3a3a]"
                />
                <DraggableNumber
                  label="Opa"
                  value={selectedObj.transform.opacity ?? 1}
                  onChange={(v) => {
                    if (objTFrameIdRef.current)
                      cancelAnimationFrame(objTFrameIdRef.current);
                    objTFrameIdRef.current = requestAnimationFrame(() => {
                      updateTransform({
                        opacity: Math.max(0, Math.min(1, v)),
                      });
                    });
                  }}
                  step={0.1}
                  bg="bg-[#1e1e1e]"
                  border="border-[#3a3a3a]"
                />
              </>
            )}
          </div>
        )}
        {selectedObj && (
          <div className="grid w-full grid-cols-6 gap-0 px-0.5 py-0 mt-0">
            {/* Keep the hierarchy's hold-menu actions available here too. */}
            <button
              type="button"
              className="min-w-0 rounded py-1 hover:bg-[#3a3a3a] text-[#888] hover:text-[#e0e0e0] flex flex-col items-center gap-0.5"
              onClick={copySelected}
              title="Copy selected object tree"
              aria-label="Copy selected object"
            >
              <Copy size={14} /><span className="text-[8px] leading-none">Copy</span>
            </button>
            <button
              type="button"
              className="min-w-0 rounded py-1 hover:bg-[#3a3a3a] text-[#888] hover:text-[#e0e0e0] flex flex-col items-center gap-0.5"
              onClick={duplicateSelected}
              title="Duplicate"
              aria-label="Duplicate selected object"
            >
              <CopyPlus size={14} /><span className="text-[8px] leading-none">Dup</span>
            </button>
            <button
              type="button"
              className="min-w-0 rounded py-1 hover:bg-[#3a3a3a] text-[#888] hover:text-[#ccc] flex flex-col items-center gap-0.5"
              onClick={cutSelected}
              title="Cut selected object tree"
              aria-label="Cut selected object"
            >
              <Scissors size={14} /><span className="text-[8px] leading-none">Cut</span>
            </button>
            <button
              type="button"
              disabled={!canPaste}
              className={cn(
                "min-w-0 rounded py-1 flex flex-col items-center gap-0.5",
                canPaste
                  ? "hover:bg-[#3a3a3a] text-[#888] hover:text-[#ccc]"
                  : "text-[#444] cursor-not-allowed",
              )}
              onClick={pasteSelected}
              title={canPaste ? "Paste as child of selected object" : "Copy or cut an object first"}
              aria-label="Paste object"
            >
              <PasteIcon size={14} /><span className="text-[8px] leading-none">Paste</span>
            </button>
            <button
              type="button"
              className="min-w-0 rounded py-1 hover:bg-[#3a3a3a] text-[#888] hover:text-[#ccc] flex flex-col items-center gap-0.5"
              onClick={resetObjectSize}
              title="Reset Size to 50×50 (square)"
              aria-label="Reset selected object size"
            >
              <RotateCcw size={14} /><span className="text-[8px] leading-none">Reset</span>
            </button>
            <button
              type="button"
              className="min-w-0 rounded py-1 hover:bg-red-500/20 text-red-400 hover:text-red-300 flex flex-col items-center gap-0.5"
              onClick={() => setShowDeleteConfirm(true)}
              title="Delete"
              aria-label="Delete selected object"
            >
              <Trash2 size={14} /><span className="text-[8px] leading-none">Del</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
