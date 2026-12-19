// @ts-nocheck
/**
 * SettingsModal — Engine Settings dialog.
 *
 * Current layout (4 sections):
 *   - Editor: Background Grid
 *   - Game: Display Orientation (canvas), Display Mode (Cover/Fit)
 *   - Copy / Paste: Rename copied objects (on/off)
 *   - Debug: World Origin Axes, Camera Frame
 *
 * All controls are custom-styled to match the engine's dark theme. No native
 * <select> or browser-default toggle controls are used.
 *
 * i18n: the Game section labels use t() — "Orientasi Paparan" (ms) /
 * "Display Orientation" (en), per user request (support English + Melayu).
 *
 * Flat UI rules (user request):
 *   - No thin divider lines (border) on rows/cards — bg contrast only.
 *   - No explanation/hint paragraphs ("buang text explain") — labels only.
 */
import React from "react";
import { Settings, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { t, useLanguage } from "@/lib/i18n";
import { useModalClose } from "./useModalClose";
import type { GameDisplayMode } from "@/app/components/game-settings/types";

interface SettingsModalProps {
  showSettings: boolean;
  setShowSettings: (v: boolean) => void;
  editorGrid: boolean;
  setEditorGrid: (v: boolean) => void;
  resolutionMode: "landscape" | "portrait";
  setResolutionMode: (v: "landscape" | "portrait") => void;
  /** Game Display Mode (Cover/Fit) — moved here from Game Settings. */
  displayMode?: GameDisplayMode;
  setDisplayMode?: (v: GameDisplayMode) => void;
  onOpenResolutionGuide?: () => void;
  // FIX (DEBUG): new debug-visualisation toggles
  showWorldLines: boolean;
  setShowWorldLines: (v: boolean) => void;
  showCameraLines: boolean;
  setShowCameraLines: (v: boolean) => void;
  /** Debug Run: had tayar + teks sambungan "tayar → kereta". */
  showWheelDebug?: boolean;
  setShowWheelDebug?: (v: boolean) => void;
  // Copy/paste & duplicate naming toggle
  renameCopiedObjects: boolean;
  setRenameCopiedObjects: (v: boolean) => void;
  offsetDuplicatedObjects: boolean;
  setOffsetDuplicatedObjects: (v: boolean) => void;
}

/** Reusable custom toggle switch — same dark-theme styling as v0.2.1. */
function Toggle({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`toggle-pill w-8 h-4 rounded-full relative transition-colors ${on ? "bg-[#4a90e2]" : "bg-[#555]"}`}
    >
      <div
        className="toggle-thumb absolute top-0.5 w-3 h-3 bg-white rounded-full transition-transform"
        style={{ left: on ? "18px" : "2px" }}
      />
    </button>
  );
}

/** Reusable row wrapper — label + control on the right. Flat: no border. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="bg-[#1e1e1e] p-2 rounded flex items-center justify-between">
      <span className="text-[#ccc] text-xs font-semibold">{label}</span>
      {children}
    </div>
  );
}

export function SettingsModal({
  showSettings,
  setShowSettings,
  editorGrid,
  setEditorGrid,
  resolutionMode,
  setResolutionMode,
  displayMode,
  setDisplayMode,
  onOpenResolutionGuide,
  showWorldLines,
  setShowWorldLines,
  showCameraLines,
  setShowCameraLines,
  showWheelDebug,
  setShowWheelDebug,
  renameCopiedObjects,
  setRenameCopiedObjects,
  offsetDuplicatedObjects,
  setOffsetDuplicatedObjects,
}: SettingsModalProps) {
  // Subscribe to language changes so the i18n labels update live.
  useLanguage();
  const close = () => setShowSettings(false);
  const { backdropClose, stopProp } = useModalClose(showSettings, close);

  if (!showSettings) return null;

  return (
    <div
      className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
      onClick={backdropClose}
    >
      <div
        className="bg-[#282828] border border-[#1a1a1a] shadow-2xl p-4 w-full max-w-sm rounded-xl flex flex-col max-h-[80vh]"
        onClick={stopProp}
      >
        <div className="flex justify-between items-center mb-4 text-white shrink-0">
          <span className="text-sm font-bold uppercase tracking-widest flex items-center">
            <Settings size={14} className="mr-2" /> Engine Settings
          </span>
          <button
            onClick={() => setShowSettings(false)}
            className="hover:text-red-400 p-1.5 -m-1.5 rounded-full active:bg-white/10"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto pr-2 custom-scrollbar flex-1">

          {/* === Editor === */}
          <section>
            <div className="text-[#aaa] text-[10px] font-bold uppercase tracking-wider mb-2">Editor</div>
            <div className="space-y-2">
              <Row label="Background Grid">
                <Toggle on={editorGrid} onClick={() => setEditorGrid(!editorGrid)} />
              </Row>
              {/* Grid Snap MOVED to the editor toolbar (beside the fullscreen
                  icon) for quick access. */}
            </div>
          </section>

          {/* === Game === */}
          <section>
            <div className="text-[#aaa] text-[10px] font-bold uppercase tracking-wider mb-2">Game</div>
            <div className="space-y-2">
              {/* Display Orientation (renamed from "Resolution Mode") —
                  custom segmented control, i18n ms/en. No hint text (user
                  request: buang text explain). */}
              <div className="bg-[#1e1e1e] p-2 rounded">
                <span className="text-[#ccc] text-xs font-semibold">{t("engine_settings.display_orientation")}</span>
                <div className="flex gap-1 mt-1">
                  <button
                    onClick={() => setResolutionMode("landscape")}
                    className={cn(
                      "flex-1 py-1 text-[10px] rounded transition-colors",
                      resolutionMode === "landscape"
                        ? "bg-[#4a90e2]/20 text-[#4a90e2]"
                        : "bg-[#333] hover:bg-[#444] text-[#888]",
                    )}
                  >
                    Landscape · 1280×720
                  </button>
                  <button
                    onClick={() => setResolutionMode("portrait")}
                    className={cn(
                      "flex-1 py-1 text-[10px] rounded transition-colors",
                      resolutionMode === "portrait"
                        ? "bg-[#4a90e2]/20 text-[#4a90e2]"
                        : "bg-[#333] hover:bg-[#444] text-[#888]",
                    )}
                  >
                    Portrait · 720×1280
                  </button>
                </div>
                {onOpenResolutionGuide && (
                  <button
                    onClick={onOpenResolutionGuide}
                    className="mt-2 w-full py-1.5 rounded bg-[#ffd166]/10 text-[#ffd166] hover:bg-[#ffd166]/20 text-[10px] font-semibold"
                  >
                    View resolution script syntax
                  </button>
                )}
              </div>

              {/* Display Mode (Cover/Fit) — MOVED BACK here from Game Settings
                  (user request). Same gameSettings.displayMode value that Run,
                  the web export and the APK all use. No hint text. */}
              {setDisplayMode && (
                <div className="bg-[#1e1e1e] p-2 rounded">
                  <span className="text-[#ccc] text-xs font-semibold">{t("engine_settings.display_mode")}</span>
                  <div className="flex gap-1 mt-1">
                    {(["cover", "fit"] as GameDisplayMode[]).map(m => (
                      <button
                        key={m}
                        onClick={() => setDisplayMode(m)}
                        className={cn(
                          "flex-1 py-1 text-[10px] rounded transition-colors",
                          displayMode === m
                            ? "bg-[#4a90e2]/20 text-[#4a90e2]"
                            : "bg-[#333] hover:bg-[#444] text-[#888]",
                        )}
                      >
                        {t(m === "cover" ? "engine_settings.display_mode_cover" : "engine_settings.display_mode_fit")}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* === Copy / Paste === */}
          <section>
            <div className="text-[#aaa] text-[10px] font-bold uppercase tracking-wider mb-2">
              Copy / Paste
            </div>
            <div className="space-y-2">
              <Row label="Rename copied objects">
                <Toggle on={renameCopiedObjects} onClick={() => setRenameCopiedObjects(!renameCopiedObjects)} />
              </Row>
              <Row label="Offset duplicates by 20 px">
                <Toggle on={offsetDuplicatedObjects} onClick={() => setOffsetDuplicatedObjects(!offsetDuplicatedObjects)} />
              </Row>
            </div>
          </section>

          {/* === Debug === */}
          <section>
            <div className="text-[#aaa] text-[10px] font-bold uppercase tracking-wider mb-2">
              Debug Visualisation
            </div>
            <div className="space-y-2">
              {/* World Origin Lines — red X axis + green Y axis at world (0,0).
                  Camera Frame — yellow rectangle of the camera's viewport.
                  Both show in Debug Run only; a regular Run is always clean. */}
              <Row label="World Origin Axes">
                <Toggle on={showWorldLines} onClick={() => setShowWorldLines(!showWorldLines)} />
              </Row>
              <Row label="Camera Frame">
                <Toggle on={showCameraLines} onClick={() => setShowCameraLines(!showCameraLines)} />
              </Row>
              {/* Wheel Limits & Links (v1.5.13) — Debug Run sahaja: julat Move
                  X/Y setiap tayar (hijau/biru/jingga), titik kedudukan semasa
                  dan teks sambungan "tayar → kereta". */}
              {setShowWheelDebug && (
                <Row label="Wheel Limits & Links (tire → car)">
                  <Toggle on={!!showWheelDebug} onClick={() => setShowWheelDebug(!showWheelDebug)} />
                </Row>
              )}
            </div>
          </section>

        </div>

        <div className="mt-6 flex justify-end">
          <button
            onClick={() => setShowSettings(false)}
            className="px-4 py-2 bg-[#4a90e2] hover:bg-[#5b9cf2] text-white rounded text-xs font-bold w-full"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
