"use client";
/**
 * AddObjectMenu — "Create Object" dialog, gaya Godot "Create Node".
 *
 * Godot pakai: search box atas + senarai node (bukan grid), setiap row ada
 * ikon + nama + description, dikumpul ikut kategori. Kita adaptasi gaya itu
 * untuk enjin kita (6 jenis objek) — bukan grid 2×3 lagi.
 *
 * Kategori:
 *   Visual    → Cube (bentuk warna), Sprite (imej)
 *   Logic     → Script (objek logik)
 *   Layout    → Node (container/folder), Clip (clipping bounds)
 *   (Font dah pindah ke panel Resources.)
 */
import { useMemo, useState, useEffect } from "react";
import { Plus, Search, Grid3x3, ToggleLeft, Type, List, PanelsTopLeft, MessageSquare } from "lucide-react";
import { ScriptIcon, NodeIcon, ClipIcon, BarIcon, HpBarIcon, CubeIcon, SpriteIcon, LocalStorageIcon, GridIcon, ParallaxIcon, SceneIcon, JoystickIcon, BlocksIcon, FontIcon } from "@/app/components/Icons";
import { useModalClose } from "./useModalClose";
import type { UIControlKind } from "@/lib/types";

export type AddDestination = "root" | "child";

type Props = {
  open: boolean;
  onClose: () => void;
  onAddCube: () => void;
  onAddSprite: () => void;
  onAddText?: () => void;
  onAddUIControl?: (kind: UIControlKind) => void;
  onAddScript: () => void;
  /** SCRIPT BLOCKS: skrip yang dibuka dalam editor blok gaya Scratch. */
  onAddScriptBlocks?: () => void;
  onAddNode?: () => void;
  onAddLocalStorage?: () => void;
  onAddClip?: () => void;
  onAddScroll?: () => void;
  onAddGrid?: () => void;
  onAddParallax?: () => void;
  /** TILEMAP (v1.6.0): lapisan grid petak yang dilukis daripada tileset. */
  onAddTilemap?: () => void;
  onAddJoystick?: () => void;
  onAddBar?: () => void;
  onAddHpBar?: () => void;
  /** SCENE COMPOSITION: embed another scene as a live instance. */
  onAddSceneInstance?: (sceneId: string) => void;
  /** Scenes available for embedding (self + cycles flagged disabled). */
  sceneInstanceScenes?: { id: string; name: string; disabled?: boolean; reason?: string }[];
  /** Explicit destination avoids silently turning an "Add Object" action into a child. */
  destination?: AddDestination;
  onDestinationChange?: (destination: AddDestination) => void;
  /** The selected object that can receive a child. Undefined means child mode is disabled. */
  childTargetLabel?: string;
  /** Only one inactive localStorage container is allowed in a scene. */
  localStorageExists?: boolean;
};

type Item = {
  id: string;
  label: string;
  description: string;
  category: "Visual" | "UI" | "Logic" | "Layout";
  icon: React.ReactNode;
  accent: string;
  action: () => void;
  disabled?: boolean;
  /** Two-step items (Scene Instance) keep the modal open for the next step. */
  keepOpen?: boolean;
};

export function AddObjectMenu({
  open,
  onClose,
  onAddCube,
  onAddSprite,
  onAddText,
  onAddUIControl,
  onAddScript,
  onAddScriptBlocks,
  onAddNode,
  onAddLocalStorage,
  onAddClip,
  onAddScroll,
  onAddGrid,
  onAddParallax,
  onAddTilemap,
  onAddJoystick,
  onAddBar,
  onAddHpBar,
  onAddSceneInstance,
  sceneInstanceScenes,
  destination = "child",
  onDestinationChange,
  childTargetLabel,
  localStorageExists = false,
}: Props) {
  const [query, setQuery] = useState("");
  // Two-step flow for Scene Instance: step 2 picks the source scene.
  const [pickingScene, setPickingScene] = useState(false);
  // ESC + blur native select — supaya modal mudah tutup pada Chrome/Android juga.
  useModalClose(open, onClose);
  // Fresh state every time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setPickingScene(false);
    setQuery("");
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const list: Item[] = [
      {
        id: "cube",
        label: "Cube",
        description: "Colored shape (sprite with color)",
        category: "Visual",
        icon: <CubeIcon size={14} style={{ color: "#8a8a8a" }} />,
        accent: "#4a90e2",
        action: onAddCube,
      },
      {
        id: "sprite",
        label: "Sprite",
        description: "Image from the asset library",
        category: "Visual",
        icon: <SpriteIcon size={14} style={{ color: "#8a8a8a" }} />,
        accent: "#8a8a8a",
        action: onAddSprite,
      },
      {
        id: "text",
        label: "Text",
        description: "Rich text & typewriter label (BBCode, align, wrap)",
        category: "Visual",
        icon: <FontIcon size={14} style={{ color: "#8a8a8a" }} />,
        accent: "#8a8a8a",
        action: onAddText ?? (() => {}),
        disabled: !onAddText,
      },
      ...([
        ["toggle", "Toggle", "Switch value on/off", ToggleLeft],
        ["text_input", "Text Input", "Editable text field", Type],
        ["dropdown", "Dropdown", "Choose from authored options", List],
        ["tab", "Tab", "Select a tab page", PanelsTopLeft],
        ["tooltip", "Tooltip", "Show help text on hover", MessageSquare],
      ] as const).map(([kind, label, description, Icon]) => ({
        id: `ui-${kind}`, label, description, category: "UI" as const,
        icon: <Icon size={14} style={{ color: "#aaa" }} />, accent: "#aaa",
        action: () => onAddUIControl?.(kind), disabled: !onAddUIControl,
      })),
      {
        id: "script",
        label: "Script",
        description: "Logic object (custom code)",
        category: "Logic",
        icon: <ScriptIcon size={14} style={{ color: "#8a8a8a" }} />,
        accent: "#999999",
        action: onAddScript,
      },
      {
        id: "script-blocks",
        label: "Script Blocks",
        description: onAddScriptBlocks
          ? "Scratch-style block coding (opens the block editor)"
          : "Scratch-style block coding",
        category: "Logic",
        icon: <BlocksIcon size={14} style={{ color: "#d19b26" }} />,
        accent: "#d19b26",
        action: onAddScriptBlocks ?? onAddScript,
      },
      {
        id: "local-storage",
        label: "localStorage",
        description: localStorageExists
          ? "Already added — only one is allowed"
          : "Inactive container — children do not run or render",
        category: "Logic",
        icon: <LocalStorageIcon size={14} style={{ color: localStorageExists ? "#555" : "#7dd3fc" }} />,
        accent: "#8a8a8a",
        action: onAddLocalStorage ?? (() => {}),
        disabled: !onAddLocalStorage || localStorageExists,
      },
      {
        id: "node",
        label: "Node",
        description: "Empty container (folder) for children",
        category: "Layout",
        icon: <NodeIcon size={14} style={{ color: "#8a8a8a" }} />,
        accent: "#999999",
        action: onAddNode ?? (() => {}),
        disabled: !onAddNode,
      },
      {
        id: "clip",
        label: "Clip",
        description: "Clipping bounds (hide children outside)",
        category: "Layout",
        icon: <ClipIcon size={14} style={{ color: "#8a8a8a" }} />,
        accent: "#4a90e2",
        action: onAddClip ?? (() => {}),
        disabled: !onAddClip,
      },
      {
        id: "grid",
        label: "Grid",
        description: "Auto-layout children in a grid",
        category: "Layout",
        icon: <GridIcon size={14} style={{ color: "#8a8a8a" }} />,
        accent: "#4a90e2",
        action: onAddGrid ?? (() => {}),
        disabled: !onAddGrid,
      },
      {
        id: "parallax",
        label: "Parallax",
        description: "Moves slower/faster with the camera",
        category: "Layout",
        icon: <ParallaxIcon size={14} style={{ color: "#8a8a8a" }} />,
        accent: "#999999",
        action: onAddParallax ?? (() => {}),
        disabled: !onAddParallax,
      },
      {
        id: "tilemap",
        label: "Tilemap",
        description: "Paint a level from a tileset image",
        category: "Layout",
        icon: <Grid3x3 size={14} style={{ color: "#8a8a8a" }} />,
        accent: "#999999",
        action: onAddTilemap ?? (() => {}),
        disabled: !onAddTilemap,
      },
      {
        id: "scene-instance",
        label: "Scene Instance",
        description: "Embed another scene (live reference)",
        category: "Layout",
        icon: <SceneIcon size={14} style={{ color: "#8a8a8a" }} />,
        accent: "#4a90e2",
        action: onAddSceneInstance ? () => setPickingScene(true) : (() => {}),
        disabled: !onAddSceneInstance,
        keepOpen: true,
      },
    ];
    return list;
  }, [onAddTilemap, onAddCube, onAddSprite, onAddText, onAddUIControl, onAddScript, onAddScriptBlocks, onAddNode, onAddLocalStorage, onAddClip, onAddScroll, onAddGrid, onAddParallax, onAddSceneInstance, sceneInstanceScenes, localStorageExists]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q),
    );
  }, [items, query]);

  if (!open) return null;

  const choose = (action: () => void) => {
    action();
    // Keep the modal reliable even if a future callback forgets to close it.
    onClose();
  };

  // Group filtered items by category, preserving category order.
  const categoryOrder = ["Visual", "UI", "Logic", "Layout"] as const;
  const groups = categoryOrder
    .map((category) => ({
      category,
      items: filtered.filter((item) => item.category === category),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <>
      {/* Backdrop — tap mana-mana luar untuk tutup */}
      <div
        className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4"
        onClick={onClose}
      >
        {/* Centered modal — two panes: object list (left) + widgets (right) */}
        <div
          className="bg-[#1e1e1e] border border-[#333] shadow-2xl rounded-lg w-full max-w-[480px] flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex justify-between items-center px-3 py-2 border-b border-[#2a2a2a]">
            <div className="text-[10px] uppercase tracking-widest text-white font-bold">
              Create Object
            </div>
            <button onClick={onClose} className="text-[#888] hover:text-white text-xs">
              ✕
            </button>
          </div>

          <div className="flex min-h-0">
          {/* LEFT — objects */}
          <div className="flex-1 min-w-0 flex flex-col">
          {/* Search — Godot-style filter */}
          <div className="px-3 pt-2 pb-1.5">
            <div className="relative">
              <Search size={11} className="absolute left-2 top-1/2 -translate-y-1/2 text-[#666]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search objects…"
                className="w-full bg-[#121212] border border-[#333] rounded pl-6 pr-2 py-1 text-[10px] text-white placeholder-[#666] outline-none focus:border-[#4a90e2]"
              />
            </div>
          </div>

          {/* Destination picker — root vs child */}
          {onDestinationChange && (
            <div className="px-3 pb-2">
              <div className="rounded border border-[#333] bg-[#171717] p-1">
                <div className="px-1 pb-0.5 text-[7px] uppercase tracking-widest text-[#777] font-bold">
                  Add to
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    data-tutorial="add-destination-root"
                    type="button"
                    onClick={() => onDestinationChange("root")}
                    className={`rounded px-1.5 py-1 text-left text-[9px] transition-colors ${destination === "root" ? "bg-[#4a90e2] text-white" : "bg-[#252525] text-[#aaa] hover:bg-[#333]"}`}
                  >
                    <span className="block font-bold">Scene root</span>
                    <span className="block text-[7px] opacity-70">Top-level</span>
                  </button>
                  <button
                    type="button"
                    disabled={!childTargetLabel}
                    onClick={() => childTargetLabel && onDestinationChange("child")}
                    title={childTargetLabel ? `Add below ${childTargetLabel}` : "Select an object first"}
                    className={`rounded px-1.5 py-1 text-left text-[9px] transition-colors ${!childTargetLabel ? "bg-[#202020] text-[#555] cursor-not-allowed" : destination === "child" ? "bg-[#999999] text-white" : "bg-[#252525] text-[#aaa] hover:bg-[#333]"}`}
                  >
                    <span className="block font-bold truncate">{childTargetLabel ? `Child of ${childTargetLabel}` : "Child of selected"}</span>
                    <span className="block text-[7px] opacity-70">{childTargetLabel ? "Nested" : "Select first"}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Object list — grouped by category, Godot-style rows (or the
              Scene Instance source-scene picker when pickingScene) */}
          {pickingScene ? (
            <div className="px-2 pb-2 max-h-[260px] overflow-y-auto">
              <button
                type="button"
                onClick={() => setPickingScene(false)}
                className="text-[8px] text-[#4a90e2] hover:text-[#5b9cf2] uppercase tracking-wide px-1 py-1"
              >
                ← Back to objects
              </button>
              <div className="px-1 pt-1 pb-0.5 text-[7px] uppercase tracking-widest text-[#666] font-bold">
                Choose source scene
              </div>
              <div className="space-y-0.5">
                {(sceneInstanceScenes || []).map((scene) => (
                  <button
                    key={scene.id}
                    type="button"
                    disabled={scene.disabled}
                    onClick={() => {
                      if (!onAddSceneInstance || scene.disabled) return;
                      setPickingScene(false);
                      choose(() => onAddSceneInstance(scene.id));
                    }}
                    title={scene.disabled ? `Blocked: ${scene.reason}` : "Live reference — edits to the source scene update every embedding"}
                    className={`w-full flex items-center gap-2 px-2 py-1.5 text-left rounded border transition-colors ${
                      scene.disabled
                        ? "bg-[#202020] border-transparent opacity-40 cursor-not-allowed"
                        : "bg-[#252525] border-transparent hover:bg-[#2f2f2f] hover:border-[#444]"
                    }`}
                  >
                    <SceneIcon size={14} style={{ color: scene.disabled ? "#555" : "#4a90e2" }} className="shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[10px] font-bold text-[#e0e0e0] leading-tight">{scene.name}</span>
                      <span className="block text-[8px] text-[#666] truncate leading-tight">
                        {scene.disabled ? `Blocked — ${scene.reason}` : "Live reference — edits to the source update this instance"}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
          <div className="px-2 pb-2 max-h-[260px] overflow-y-auto">
            {groups.length === 0 ? (
              <div className="text-center text-[#666] text-[10px] py-6">No matching objects</div>
            ) : (
              groups.map((group) => (
                <div key={group.category} className="mb-1">
                  <div className="px-1 pt-1.5 pb-0.5 text-[7px] uppercase tracking-widest text-[#666] font-bold">
                    {group.category}
                  </div>
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const disabled = item.disabled;
                      return (
                        <button data-tutorial={`add-item-${item.id}`}
                          key={item.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => (item.keepOpen ? item.action() : choose(item.action))}
                          className={`w-full flex items-center gap-2 px-2 py-1.5 text-left rounded border transition-colors ${
                            disabled
                              ? "bg-[#202020] border-transparent opacity-40 cursor-not-allowed"
                              : "bg-[#252525] border-transparent hover:bg-[#2f2f2f] hover:border-[#444]"
                          }`}
                        >
                          <span className="shrink-0 flex items-center justify-center w-5">
                            {item.icon}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[10px] font-bold text-[#e0e0e0] leading-tight">
                              {item.label}
                            </span>
                            <span className="block text-[8px] text-[#666] truncate leading-tight">
                              {item.description}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
          )}
          </div>
          {/* RIGHT — Widgets (engine wraps a ready-made object tree) */}
          <div className="w-40 shrink-0 border-l border-[#2a2a2a] flex flex-col">
            <div className="px-2 pt-2 pb-1 text-[8px] uppercase tracking-widest text-[#666] font-bold">
              Widgets
            </div>
            {onAddJoystick && (
              <div className="px-2 space-y-0.5">
                <button data-tutorial="add-item-joystick"
                  type="button"
                  onClick={() => choose(onAddJoystick)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 text-left rounded border border-transparent bg-[#252525] hover:bg-[#2f2f2f] hover:border-[#444] transition-colors"
                >
                  <JoystickIcon size={14} style={{ color: "#8a8a8a" }} className="shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-[10px] font-bold text-[#e0e0e0] leading-tight">Joystick</span>
                    <span className="block text-[8px] text-[#666] leading-tight">Drag-to-move</span>
                  </span>
                </button>
              </div>
            )}
            {onAddBar && (
              <div className="px-2 space-y-0.5">
                <button
                  type="button"
                  onClick={() => choose(onAddBar)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 text-left rounded border border-transparent bg-[#252525] hover:bg-[#2f2f2f] hover:border-[#444] transition-colors"
                >
                  <BarIcon size={14} className="shrink-0 text-[#8a8a8a]" />
                  <span className="min-w-0">
                    <span className="block text-[10px] font-bold text-[#e0e0e0] leading-tight">Bar</span>
                    <span className="block text-[8px] text-[#666] leading-tight">HP / progress</span>
                  </span>
                </button>
              </div>
            )}
            {onAddHpBar && (
              <div className="px-2 space-y-0.5">
                <button
                  type="button"
                  onClick={() => choose(onAddHpBar)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 text-left rounded border border-transparent bg-[#252525] hover:bg-[#2f2f2f] hover:border-[#444] transition-colors"
                >
                  <HpBarIcon size={14} className="shrink-0 text-[#8a8a8a]" />
                  <span className="min-w-0">
                    <span className="block text-[10px] font-bold text-[#e0e0e0] leading-tight">HP Bar</span>
                    <span className="block text-[8px] text-[#666] leading-tight">Per-object (child)</span>
                  </span>
                </button>
              </div>
            )}
            <div className="px-2 pb-2 mt-auto pt-2">
              <p className="text-[8px] text-[#555] leading-tight">
                Ready-made objects — the engine adds the parts for you. Edit them like any object.
              </p>
            </div>
          </div>
          </div>
        </div>
      </div>
    </>
  );
}

/** Button + popup container (button trigger + popup itself). */
export function AddObjectButton({
  onOpen,
  open,
  onClose,
  onAddCube,
  onAddSprite,
  onAddText,
  onAddUIControl,
  onAddScript,
  onAddScriptBlocks,
  onAddNode,
  onAddLocalStorage,
  onAddClip,
  onAddScroll,
  onAddGrid,
  onAddJoystick,
  onAddBar,
  onAddHpBar,
  onAddParallax,
  onAddTilemap,
  onAddSceneInstance,
  sceneInstanceScenes,
  destination,
  onDestinationChange,
  childTargetLabel,
  localStorageExists,
}: Props & { onOpen: () => void }) {
  return (
    <div className="relative">
      <button data-tutorial="add-button"
        onClick={onOpen}
        className="p-1 px-2 bg-[#4a90e2]/10 hover:bg-[#4a90e2]/20 text-[#4a90e2] rounded text-[10px] uppercase font-bold tracking-wider active:scale-95 transition-transform flex items-center"
        title="Add Object"
      >
        <Plus size={11} className="inline" />
        <span className="hidden sm:inline ml-0.5">Add</span>
      </button>
      <AddObjectMenu
        open={open}
        onClose={onClose}
        onAddCube={onAddCube}
        onAddSprite={onAddSprite}
        onAddText={onAddText}
        onAddUIControl={onAddUIControl}
        onAddScript={onAddScript}
        onAddScriptBlocks={onAddScriptBlocks}
        onAddNode={onAddNode}
        onAddLocalStorage={onAddLocalStorage}
        onAddClip={onAddClip}
        onAddScroll={onAddScroll}
        onAddGrid={onAddGrid}
        onAddParallax={onAddParallax}
        onAddTilemap={onAddTilemap}
        onAddJoystick={onAddJoystick}
        onAddBar={onAddBar}
        onAddHpBar={onAddHpBar}
        onAddSceneInstance={onAddSceneInstance}
        sceneInstanceScenes={sceneInstanceScenes}
        destination={destination}
        onDestinationChange={onDestinationChange}
        childTargetLabel={childTargetLabel}
        localStorageExists={localStorageExists}
      />
    </div>
  );
}
