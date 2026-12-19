// @ts-nocheck
// @ts-nocheck
 
 
 
"use client";
import React, {
  useState,
  useRef,
  PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
} from "react";
import {
  Move,
  Settings,
  Maximize,
  RotateCcw,
  Trash2,
  Copy,
  Plus,
  Settings2,
  Box,
  Image as ImageIcon,
  Check,
  X,
  MousePointer2,
  Bug,
  Play,
  Square,
  ChevronDown,
  ChevronLeft,
  Terminal,
  Database, Pencil, Folder, Code, ChevronRight,
  Download, Upload, MoreVertical, Music, Crosshair, Pause, BoxSelect, BicepsFlexed, Lightbulb, Undo2, Redo2
} from "lucide-react";
import ExpressionEditor from "./ExpressionEditor";
import { DraggableNumber } from "./DraggableNumber";
import AssetSelector from "./AssetSelector";
import { CodeEditor } from "./CodeEditor";
import { VisualScriptEditor } from "./VisualScriptEditor";
import { ScriptingGuidePopup } from "./ScriptingGuidePopup";
import { PlayExportOverlay, openPlayExportSession, closePlayExportSession } from "./PlayExportOverlay";
import SplashOverlay from "./SplashOverlay";
import { isNativeCapacitor } from "@/lib/capacitor";
import { TransformGizmos } from "./TransformGizmos";
import { PolygonEditHandles, PolygonEditOutline, PolygonVertexColorDot, POLYGON_OUTLINE_STROKE_PX, POLYGON_VERTEX_DOT_PX, POLYGON_VERTEX_DOT_RING_PX } from "./PolygonEditHandles";
import { MiniDropdown } from "./MiniDropdown";
import { LayerMaskPicker } from "./LayerMaskPicker";
import { vertexColor, vertexColorDark } from "@/lib/vertexColor";
import {
  buildClipPathForChild,
  createDefaultClipPoints,
  getClipPolygonCenter,
  getClipPolygonPoints,
  insertClipPolygonVertex,
  removeClipPolygonVertex,
} from "@/lib/clipGeometry";
import FontSelector, { type FontAsset } from "./FontSelector";
import FontFamilyField from "./FontFamilyField";
import { DrawingEditor, type DrawAsset } from "./DrawingEditor";
import { AnimationClipEditor } from "./AnimationClipEditor";
import { ColorPickerButton } from "./CustomColorPicker";
import { DraftTextarea } from "./DraftTextarea";
import { ScriptIcon, NodeIcon, SceneIcon, BlocksIcon } from "./Icons";
import { parseScript, runEvent, extractFunctions, migrateNodesToCode, type Program } from "@/lib/scriptEngine";
import { cn, generateId, dedupeObjectIds, DUMMY_COLORS, genUniqueId } from "@/lib/utils";
import { t, tf, useLanguage } from "@/lib/i18n";
import { createChildObject, addChildToParent, removeChildFromParent, removeObjectFromTree, updateObjectInTree, addChildToTree, findByIdInTree, flattenWithWorldTransform, computeParallaxFactors, rotateOffsetDeg, childLocalFromWorld } from "@/lib/childUtils";
import { ensureBox2DReady, resetPhysicsWorld } from "@/lib/physicsWorld";
import { drainEngineDiagnostics } from "@/lib/errorReporter";
import { getInspectorField } from "@/lib/propertySchemaRegistry";
import {
  runTick,
  advanceAnimationsInState,
  processTypewritersInState,
  processCreatedObjectsInState,
  processStreamMergesInState,
  applyPhysicsStep,
} from "@/lib/runtime-core";
import {
  createComponent,
  createCubeObject,
  createSpriteObject,
  createTextObject,
  createUIControlObject,
  createScriptObject,
  createScriptBlocksObject,
  createSceneInstanceObject,
  createUniqueName,
  isScriptOnlyObject,
  maybeAddCollisionForRigidbody,
} from "@/lib/objectFactories";
import { compressImage } from "../lib/imageUtils";
import { Transform, ComponentType, BaseComponent, AnimationComponent, CollisionComponent, RigidbodyComponent, SpriteComponent, TextComponent, WheelComponent, EntityComponent, GlobalVariableType, GlobalVariable, BlockType, ScriptNode, ScriptWire, ScriptComponent, RenderObject, JoystickSetting, AnchorPreset, AnimationClip, UIControlKind } from "../../lib/types";
import { BLOCK_DEFS } from "../../lib/engine_constants";
import { evalExpr } from "../../lib/evalUtils";
import { SimpleAudioPlayer } from "./SimpleAudioPlayer";
import { JoystickOverlay } from "./JoystickOverlay";
import { type AddDestination } from "./panels/AddObjectMenu";
import { TiledSprite } from "./TiledSprite";
import { SpriteVisual } from "./SpriteVisual";
import { getSpriteBackgroundColor, resolveSpriteObjectFit } from "@/lib/spriteRender";
import { collectHiddenObjectIds } from "@/lib/objectVisibility";
import { collectEditorHiddenObjectIds } from "@/lib/editorVisibility";
import { JoystickSettingsModal } from "./panels/JoystickSettingsModal";
import { RunPreview } from "./panels/RunPreview";
import { WheelTravelGizmo } from "./WheelTravelGizmo";
import { ToolsMenu } from "./panels/ToolsMenu";
import { TilemapView } from "./TilemapView";
import { RichTextView } from "./RichTextView";
import { UIControlView } from "./UIControlView";
import { TilemapPalette, TilemapPaintLayer, createInitialTilePaintState, type TilePaintState } from "./panels/TilemapEditor";
import {
  createTilemapData,
  normalizeTilemapData,
  setTiles,
  fillTileRect,
  fillPatternRect,
  stampPattern,
  floodFillTiles,
  setTileCollision,
  addTilePattern,
  removeTilePattern,
  setTileAnimation,
  removeTileAnimation,
  addPatternAnimation,
  removePatternAnimation,
  createTerrainFrom3x3,
  addTileTerrain,
  removeTileTerrain,
  paintAutotile,
  eraseAutotile,
  countTiles,
  getTile,
  worldToCell,
  tileBaseId,
  tileTransform,
  type TilemapData,
} from "@/lib/tilemap";
import { worldRectToTilemapViewport } from "@/lib/tilemapRender";
import {
  createEditorHistory,
  recordHistory,
  undoHistory,
  redoHistory,
  beginHistoryBatch,
  endHistoryBatch,
  clearHistory,
} from "@/lib/editorHistory";
import { CameraOffsetPanel, CameraOffsetFrame, type CameraOffsetToolState } from "./panels/CameraOffsetTool";
import { resolveWheelFrame, explicitWheelFields, wheelLimitField, wheelVisualRadius, isLegacyWheelAxis } from "@/lib/wheelLimits";
import { TopToolbar } from "./panels/TopToolbar";
import { TeamworkSidebar, TeamworkOverlay } from "./teamwork";
import { COLLAB_ENABLED, VISUAL_SCRIPT_UI_ENABLED } from "@/lib/featureFlags";
import {
  useConnectionState,
  useRemoteProjectSnapshot,
  useRemoteFieldPatches,
  useCollaborationActions,
  useCursorBroadcast,
  useRemoteSelections,
  useRemoteCursors,
  useLocalPeer,
  useRemoteEditingObjects,
  useRemoteActiveScenes,
  useIsClient,
  usePeers,
} from "@/lib/teamwork/hooks";
import { cheapArrayFingerprint, cheapScenesFingerprint, diffObjectFields, setAtPath } from "@/lib/teamwork/project-sync";
import { can } from "@/lib/teamwork/permissions";
import { createJoystickWidget as createJoystickWidgetFactory, JOYSTICK_WIDGET_ASSETS, createBarWidget as createBarWidgetFactory, createHpBarWidget as createHpBarWidgetFactory } from "@/lib/widgets";
import { collectAllScriptCodes, collectCompositionGlobalVars } from "@/lib/widgetProjectScripts";
import { useFollowHostScene } from "@/lib/teamwork/collabUiState";
import { FloatingToolbar } from "./panels/FloatingToolbar";
import { GameSettingsModal } from "./game-settings/GameSettingsModal";
import { TutorialMenuModal } from "./tutorial/TutorialMenuModal";
import { TutorialRunner } from "./tutorial/TutorialRunner";
import { OnboardingPrompt } from "./tutorial/OnboardingPrompt";
import { TUTORIALS } from "@/lib/tutorials/registry";
import { hasSeenOnboarding } from "@/lib/tutorials/progress";
import type { TutorialObject } from "@/lib/tutorials/types";
import { normalizeGameSettings, type GameSettings } from "./game-settings/types";
import { normalizeGameLocalization, resolveInitialGameLocale, translateGameText } from "@/lib/gameI18n";
import { buildGamePackage, stringifyGamePackage } from "@/lib/gamePackage";
import { collectAssetUsage } from "@/lib/assetUsage";
import { applyAnchor, computeDevicePreviewRegion, computeVisibleRegionSimple, getAnchorScaleOffsetDelta, isAnchored, syncAnchorsToRuntime, DEVICE_PRESETS } from "@/lib/anchorUtils";
import { HierarchyPanel } from "./panels/HierarchyPanel";
import { PluginFinderPopup } from "./panels/PluginFinderPopup";
import { initializePlugins, shutdownPlugins, setEngineStateProvider } from "@/lib/plugins/registry";
import { SettingsModal } from "./panels/SettingsModal";
import { SoundManagerModal } from "./panels/SoundManagerModal";
import { ResourcesPanel } from "./panels/ResourcesPanel";
import { ProjectBackupsModal } from "./panels/ProjectBackupsModal";
import { useScriptRunner } from "@/lib/useScriptRunner";
import { createGameNode, repairObjectTreeIds } from "@/lib/projectRepair";
import { createEditorScene, deleteEditorScene, switchEditorScene } from "@/lib/sceneRegistry";
import { resolveSceneInstances, listEmbeddableScenes, sceneEmbedBlockReason, isVirtualInstanceId } from "@/lib/sceneInstances";
import { useFontRegistration } from "./engine/hooks/useFontRegistration";
import { useProjectPersistence } from "./engine/hooks/useProjectPersistence";
import {
  buildRuntimeGlobals,
  buildRuntimeObjectState,
  buildRuntimeSceneRegistry,
  createStoragePrefix,
  selectRuntimeStartupScene,
} from "@/lib/runtimeBootstrap";
import { getLogicalSizeForMode, resolveProjectResolutionMode, type ResolutionMode } from "@/lib/gameResolution";
import { resolveRuntimeSceneReference } from "@/lib/runtimeSceneController";

// PERF: shared frozen empty Map for the common "no contacts this frame" case
// so we don't allocate a new Map() every tick when nothing is colliding.
// PHASE-2: EMPTY_MAP removed — contact maps now live in the shared
// runtime-core collisionEvents/physicsStep implementation.
export default function GameEngineApp({ project, onBack, playOnly = false }: { project: any, onBack: (p: any) => void, playOnly?: boolean }) {
  // Project repair is pure and shared with the schema/import boundary.
  const migrateObjectIds = repairObjectTreeIds;

  const [objects, setObjectsRaw] = useState<RenderObject[]>(() => {
    const raw = project.scenes && project.scenes.length > 0 ? project.scenes[0].objects || [] : [];
    return migrateObjectIds(raw);
  });
  // UNDO / REDO (v1.6.2): sejarah per-scene bagi semua suntingan objek & tilemap.
  const objectsRef = useRef<RenderObject[]>(objects);
  objectsRef.current = objects;
  const historyRef = useRef(createEditorHistory<RenderObject[]>());
  const historySuppressedRef = useRef(false);
  const [historyTick, setHistoryTick] = useState(0);
  const bumpHistoryUi = () => setHistoryTick((n) => n + 1);
  // WRAPPER: auto-dedupe sebelum set. Ini LAST LINE OF DEFENSE against duplicate IDs.
  // Walau apa pun source data (load scene, create, duplicate, paste), dedupe akan pastikan
  // tiada dua object dengan ID sama. Fix "Encountered two children with same key" sekali gus.
  // PERFORMANCE: dedupe skip kalau array kecil (< 50 objects) — tak perlu scan.
  // LOOP FIX: kalau updater return array dengan semua reference sama (e.g. updateObjectInTree
  // .map() yang tak ubah sebarang item sebab hasChange=false), return prev supaya React
  // bail-out dan tak re-render. Ini fix "Maximum update depth exceeded" bila drag.
  const setObjects = (updater: RenderObject[] | ((prev: RenderObject[]) => RenderObject[])) => {
    let pushed = false;
    setObjectsRaw(prev => {
      const next = typeof updater === "function" ? (updater as any)(prev) : updater;
      // Same reference → React bail-out.
      if (next === prev) return prev;
      // Shallow check: kalau semua item reference sama, return prev supaya React
      // bail-out. .map() selalu return array baru walaupun content sama, jadi kita
      // kira manually.
      if (next.length === prev.length) {
        let allSame = true;
        for (let i = 0; i < next.length; i++) {
          if (next[i] !== prev[i]) { allSame = false; break; }
        }
        if (allSame) return prev;
      }
      if (!historySuppressedRef.current) {
        if (recordHistory(historyRef.current, prev, performance.now())) pushed = true;
      }
      // Only dedupe if > 50 objects (performance optimization)
      if (next.length > 50) return dedupeObjectIds(next);
      return next;
    });
    if (pushed) bumpHistoryUi();
  };
  const setObjectsWithoutHistory = (next: RenderObject[] | ((prev: RenderObject[]) => RenderObject[])) => {
    historySuppressedRef.current = true;
    try { setObjects(next); } finally { historySuppressedRef.current = false; }
  };
  const handleUndo = () => {
    const prev = undoHistory(historyRef.current, objectsRef.current);
    if (!prev) return;
    setObjectsWithoutHistory(prev);
    bumpHistoryUi();
  };
  const handleRedo = () => {
    const next = redoHistory(historyRef.current, objectsRef.current);
    if (!next) return;
    setObjectsWithoutHistory(next);
    bumpHistoryUi();
  };
  void historyTick; // trigger re-render untuk canUndo/canRedo
  const canUndo = historyRef.current.past.length > 0;
  const canRedo = historyRef.current.future.length > 0;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [transformMode, setTransformMode] = useState<
    "free" | "pos" | "scale" | "rotate" | "collision"
  >("free");
  // FIX (V1): Removed `useGizmo` state — it was dead code (the value was
  // never read by TransformGizmos, so the toolbar toggle did nothing).
  // The toolbar slot is now used by the Preview Size popup trigger.
  const [isPanelOpen, setIsPanelOpen] = useState(true);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  // Subscribe to language changes so delete dialog re-renders when language switches.
  useLanguage();
  // Game Settings modal — for app-level config (APK export, app name, icon, etc).
  const [showGameSettings, setShowGameSettings] = useState(false);
  // Tutorial: menu pilih tutorial, id tutorial yang sedang dimainkan, dan kiraan RUN.
  const [tutorialMenuOpen, setTutorialMenuOpen] = useState(false);
  const [activeTutorialId, setActiveTutorialId] = useState<string | null>(null);
  const [tutorialRunCount, setTutorialRunCount] = useState(0);
  const [showTutorialOnboarding, setShowTutorialOnboarding] = useState(false);
  useEffect(() => {
    if (playOnly || TUTORIALS.length === 0) return;
    // Defer the localStorage check until after hydration to avoid SSR mismatch.
    const timer = window.setTimeout(() => {
      setShowTutorialOnboarding(!hasSeenOnboarding());
    }, 0);
    return () => window.clearTimeout(timer);
  }, [playOnly]);
  // Game Settings used to be reset on every editor load and omitted from the
  // project snapshot. Normalize legacy projects and keep this config persistent.
  const [gameSettings, setGameSettings] = useState<GameSettings>(() => normalizeGameSettings(project.gameSettings));
  // Globals & Preview
  useEffect(() => {
     setEditorAspect(window.innerWidth / window.innerHeight);
  }, []);
  const [variables, setVariables] = useState<GlobalVariable[]>(
     project.scenes && project.scenes.length > 0 ? project.scenes[0].variables || [] : []
  );
  
  const [joysticks, setJoysticks] = useState<JoystickSetting[]>(
    project.joysticks || []
  );
  const [showProjectConfig, setShowProjectConfig] = useState(false);
  const [showProjectBackups, setShowProjectBackups] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [isDownloadingSource, setIsDownloadingSource] = useState(false);
  const [resolutionMode, setResolutionMode] = useState<ResolutionMode>(() => resolveProjectResolutionMode(project));
  // Runtime mode is separate from the saved Engine Settings value so a script
  // can switch the active Run without silently changing the editor project.
  const [runResolutionMode, setRunResolutionMode] = useState<ResolutionMode>(() => resolveProjectResolutionMode(project));
  // ---------------------------------------------------------------
  // RUNTIME SCALE — COVER/CROP MODE (uniform scale, no distortion)
  // ---------------------------------------------------------------
  // Editor dan Run GUNA SAIZ CANVAS YANG SAMA (logicalSize: 1280×720 atau
  // 720×1280) DAN KOORDINAT YANG SAMA. Ini menjamin WYSIWYG — apa yang
  // user letak dalam editor = apa yang muncul dalam run (position sama).
  //
  // Pada runtime, canvas di-scale UNIFORM dengan Math.MAX (Cover/Crop):
  //   - Skrin PENUH (tiada black bars / letterbox)
  //   - Objek KEKAL SQUARE (cube tetap cube, tak leper)
  //   - Bahagian tepi/atas-bawah canvas yang "lebih" akan ter-CROP
  //
  // Ini teknik sama macam tengok video 16:9 pada skrin phone — cover, sikit
  // crop tepi, tapi tak leper dan tak hitam. Sama macam Roblox/Unity 2D guna
  // kamera "Expand/Cover" untuk fill skrin tanpa distortion.
  //
  // Editor: box "GAME VIEW" (border putih) = SATU-SATUNYA rujukan kamera.
  // Apa yang user letak dalam box tu = apa yang muncul dalam Run (position sama).
  // ---------------------------------------------------------------
  // Logical size TETAP per mode - supaya objek yang diletak dalam editor
  // sentiasa muncul pada kedudukan sama semasa run, tak kira saiz skrin telefon.
  // landscape = 1280x720 (16:9 lebar, default game)
  // portrait  = 720x1280 (16:9 tinggi, untuk game berdiri)
  const [editorGrid, setEditorGrid] = useState<boolean>(() => !!project.editorGrid);
  const [gridSnap, setGridSnap] = useState<boolean>(() => !!project.gridSnap);
  // Custom snap increment (px). Default 10. User can type their own value.
  const [gridSnapValue, setGridSnapValue] = useState<number>(() => {
    const v = Number(project.gridSnapValue);
    return Number.isFinite(v) && v > 0 ? v : 10;
  });
  // Copy/paste & duplicate naming (Engine Settings → Copy / Paste).
  // true (default) = copies are renamed ("Cube copy", "Cube (Copy)", unique
  // sibling names). false = copied/duplicated objects keep the EXACT original
  // name — the system never renames them.
  const [renameCopiedObjects, setRenameCopiedObjects] = useState<boolean>(
    () => project.renameCopiedObjects !== false
  );
  // Default duplicate behavior offsets the clone so it is visible/selectable;
  // users can switch this off when they need an exact-position duplicate.
  const [offsetDuplicatedObjects, setOffsetDuplicatedObjects] = useState<boolean>(
    () => project.offsetDuplicatedObjects !== false
  );
  // logicalSize = SAIZ CANVAS TETAP (1280×720 atau 720×1280). SAMA untuk editor
  // dan run mode. Ini menjamin editor preview == run preview.
  const [logicalSize, setLogicalSize] = useState(() => getLogicalSizeForMode(resolveProjectResolutionMode(project)));
  const [logicalScale, setLogicalScale] = useState({ x: 1, y: 1 });
  // ---------------------------------------------------------------
  // RESPONSIVE LAYOUT SYSTEM (ganti SafeZone lama)
  // ---------------------------------------------------------------
  // devicePreview = device aspect ratio untuk preview di editor. "native" = full canvas
  // (16:9). User boleh pilih 4:3 tablet, 19.5:9 tall phone, dll untuk test layout
  // anchored objects.
  const [devicePreview, setDevicePreview] = useState<string>(
    (project.devicePreview as string) || "native"
  );
  // displayMode = cara canvas di-scale pada runtime.
  // - "cover" = Math.max → fill screen, crop overflow (default, current behavior)
  // - "fit"   = Math.min → tunjuk semua, black bars pada overflow axis
  // FIX (DISPLAY MODE MOVED): displayMode is now AUTHORITATIVELY controlled
  // by gameSettings.displayMode (per-project, affects Run + APK). The local
  // state here is just a mirror — when gameSettings changes, this syncs.
  // Editor preview follows the game's display mode for consistency: what
  // you see in editor = what you get in Run.
  const [displayMode, setDisplayMode] = useState<"cover" | "fit">(
    (project.gameSettings?.displayMode as "cover" | "fit") ||
    (project.displayMode as "cover" | "fit") ||
    "cover"
  );
  // Sync displayMode whenever gameSettings.displayMode changes.
  useEffect(() => {
    const gm = gameSettings?.displayMode;
    if (gm === "cover" || gm === "fit") {
      setDisplayMode(gm);
    }
  }, [gameSettings?.displayMode]);
  const [scenes, setScenes] = useState<{ id: string, name: string, objects: RenderObject[], variables: GlobalVariable[] }[]>(() => {
    const rawScenes = project.scenes && project.scenes.length > 0 ? project.scenes : [{ id: "1", name: "scene 1", objects: [], variables: [] }];
    // Migrate ALL scenes + auto-tambah GameNode bila scene kosong (auto-exists in every scene)
    return rawScenes.map(s => {
      const objs = migrateObjectIds(s.objects || []);
      const hasNode = objs.some((o: any) => o.type === 'node');
      if (!hasNode) {
        objs.push(createGameNode());
      }
      return { ...s, objects: objs };
    });
  });
  const [activeSceneId, setActiveSceneId] = useState(
    project.scenes && project.scenes.length > 0 ? project.scenes[0].id : "1"
  );
  // FIX (SCENE FOLLOW): "Follow host" mode — when enabled, client auto-switches
  // scene to match the host's active scene. Off by default so users can work
  // independently. Toggleable from TopToolbar via the global collabUiState store.
  const [followHostScene, setFollowHostScene] = useFollowHostScene();
  // FIX (INPUT LOCK): Track which object the local user is actively typing
  // in (Properties panel input). Used to skip applying remote updates to
  // THAT object's properties while the local user's input has focus —
  // prevents the "input loses focus every remote update" bug.
  const localEditingInputRef = useRef<string | null>(null);
  /** Object id currently open in the script editor (used as an input lock). */
  const editingScriptObjIdRef = useRef<string | null>(null);
  const [showScenesMenu, setShowScenesMenu] = useState(false);
  const [editingSceneId, setEditingSceneId] = useState<string | null>(null);
  const [sceneMenuId, setSceneMenuId] = useState<string | null>(null);
  const [editorAspect, setEditorAspect] = useState(1.777);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const sceneHoldTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [showSoundManager, setShowSoundManager] = useState(false);
  const [assets, setAssets] = useState<{ id: string; name: string; url: string; isWidgetAsset?: boolean }[]>(
    project.assets || []
  );
  // Fonts state — imported font files (.ttf, .otf, .woff, .woff2).
  // Di-register ke document guna FontFace API supaya boleh guna terus dalam editor + runtime.
  const [fonts, setFonts] = useState<FontAsset[]>(
    project.fonts || []
  );
  const [showFontSelector, setShowFontSelector] = useState(false);
  const [showResources, setShowResources] = useState(false);
  // Drawing editor state
  const [showDrawingEditor, setShowDrawingEditor] = useState(false);
  const [drawAssets, setDrawAssets] = useState<DrawAsset[]>(project.drawAssets || []);
  const [editingDrawAsset, setEditingDrawAsset] = useState<DrawAsset | null>(null);
  const [animationClips, setAnimationClips] = useState<AnimationClip[]>(project.animationClips || []);
  const [showAnimationEditor, setShowAnimationEditor] = useState(false);

  const clearAnimationClipReferences = (clipId: string) => {
    const clearInTree = (objs: any[]): any[] => (objs || []).map((o) => ({
      ...o,
      components: (o.components || []).map((c: any) => c.type === "animation" && c.clipId === clipId
        ? { ...c, clipId: "", playing: false, autoplay: false, _idx: 0, _lastTime: 0 }
        : c),
      children: clearInTree(o.children || []),
    }));
    setObjects((prev) => clearInTree(prev));
    setScenes((prev) => prev.map((sc: any) => ({ ...sc, objects: clearInTree(sc.objects || []) })));
  };

  // Plugin lifecycle: initialize on mount, shutdown on unmount.
  // Engine state provider lets plugins read live objects/scenes/assets.
  React.useEffect(() => {
    setEngineStateProvider({
      getObjects: () => objects,
      getScenes: () => scenes,
      getActiveSceneId: () => activeSceneId,
      getAssets: () => assets,
    });
    initializePlugins();
    return () => {
      shutdownPlugins();
      setEngineStateProvider(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update engine state provider bila state berubah (supaya plugins nampak fresh data)
  React.useEffect(() => {
    setEngineStateProvider({
      getObjects: () => objects,
      getScenes: () => scenes,
      getActiveSceneId: () => activeSceneId,
      getAssets: () => assets,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [objects, scenes, activeSceneId, assets]);

  useFontRegistration(fonts);

  // graphicsQuality MOVED HERE (was at line ~422) to fix
  // ReferenceError: Cannot access 'graphicsQuality' before initialization.
  // It must be declared BEFORE useProjectPersistence() which reads it.
  const [graphicsQuality, setGraphicsQuality] = useState<
    "low" | "balance" | "high"
  >(() => {
    const saved = project.graphicsQuality;
    return saved === "low" || saved === "high" || saved === "balance" ? saved : "balance";
  });

  // Access mode is used here as well as in the toolbar so client placeholders
  // never auto-save into the host user's local project list.
  const isClient = useIsClient();

  const { buildProjectSnapshot, saveProjectNow } = useProjectPersistence({
    project,
    scenes,
    activeSceneId,
    objects,
    variables,
    assets,
    fonts,
    drawAssets,
    animationClips,
    gameSettings,
    resolutionMode,
    devicePreview,
    displayMode,
    joysticks,
    editorGrid,
    gridSnap,
    gridSnapValue,
    graphicsQuality,
    renameCopiedObjects,
    offsetDuplicatedObjects,
    // Play-only sessions and collaboration clients use temporary projects;
    // never write either one into the local project database.
    disabled: playOnly || isClient,
  });

  // ---------------------------------------------------------------
  // FIX (LANDSCAPE/PORTRAIT PARITY) — ONE shared resolver for the logical
  // canvas mode. BOTH entry points (Engine Settings → "Resolution Mode" and
  // Game Settings → "Display Orientation") go through this handler so the
  // canvas (project.resolutionMode) and the per-game device lock
  // (gameSettings.orientation) can never silently disagree. A disagreement
  // used to make exported builds cover-crop the designed canvas (portrait
  // game exported as landscape-locked APK, etc.).
  // ---------------------------------------------------------------
  const handleChangeResolutionMode = (mode: "landscape" | "portrait") => {
    setResolutionMode(mode);
    // Keep the Game Settings device lock in step — unless the user chose
    // "auto", which by definition follows the canvas automatically.
    setGameSettings((prev) => (prev.orientation === "auto" ? prev : { ...prev, orientation: mode }));
  };

  /* ------------------------------------------------------------------ *
   * Collaboration: real project data sync.
   * Publish the local editor snapshot (debounced) to the shared Yjs doc when
   * in a room with write access, and apply remote snapshots to local state.
   * ------------------------------------------------------------------ */
  const connState = useConnectionState();
  const remoteSnapshot = useRemoteProjectSnapshot();
  const remoteFieldPatches = useRemoteFieldPatches();
  const { publishProjectSnapshot, publishFieldPatches, setSelection, clearSelection, setEditingObject, setActiveScene, logActivity } = useCollaborationActions();
  const connected = connState === "connected";
  const peers = usePeers();
  const localPeer = useLocalPeer();
  // FIX (P1): Wire up cursor broadcast + remote selections.
  // - useCursorBroadcast returns a ref to attach to the canvas container.
  //   It listens for pointermove/down/leave and broadcasts cursor position
  //   via awareness (throttled to ~30fps).
  // - useRemoteSelections returns the list of objects currently selected by
  //   OTHER peers — used to render colored outlines on those objects so
  //   users can see what each other is editing.
  const cursorRef = useCursorBroadcast();
  const remoteSelections = useRemoteSelections();
  // FIX (P1): Remote editing objects — Map<objectId, {peerName, peerColor}>.
  // Used to render "✏️ Alice" badges on objects being edited by remote peers,
  // so users know not to clobber each other's script edits.
  const remoteEditingObjects = useRemoteEditingObjects();
  // FIX (P1): Build a quick-lookup map objectId → peer color from remote
  // selections. Used by the canvas renderer to paint a colored outline on
  // objects currently selected by OTHER peers (so users see each other's
  // selections in real time). Local selection is rendered separately by
  // the existing ring-2 ring-[#4a90e2] logic.
  const remoteSelectionColors = React.useMemo(() => {
    const m = new Map<string, string>();
    for (const sel of remoteSelections) {
      // Only show selections from peers in the SAME scene — otherwise the
      // outline would flash on objects in other scenes that the local user
      // can't see.
      if (sel.sceneId && sel.sceneId !== activeSceneId) continue;
      for (const oid of sel.objectIds) {
        // First writer wins — if two peers selected the same object, the
        // one who selected it earlier (earlier in the array) gets the color.
        if (!m.has(oid)) m.set(oid, sel.color);
      }
    }
    return m;
  }, [remoteSelections, activeSceneId]);
  // Viewer peers receive project updates but cannot publish edits. A host can
  // promote a viewer to Editor; client access mode still blocks local save and
  // source-download actions independently of that collaboration role.
  const canPublish = connected && !!localPeer && can(localPeer.role, "edit.objects");
  const publishTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Content key derived from the volatile-free editor state. Used to avoid a
  // publish/apply ping-pong between two write peers: we only publish when our
  // editable content actually changed, and only apply when the remote content
  // differs from what we already hold.
  //
  // LATENCY FIX: asset/font/drawAsset sections use a CHEAP fingerprint (count
  // + id + data length) instead of JSON.stringify-ing megabytes of base64 on
  // every key computation — the old behaviour blocked the main thread on every
  // publish/apply even when the assets hadn't changed. Scenes use a cheap
  // per-scene/per-object fingerprint too (cheapScenesFingerprint) — the old
  // exact JSON.stringify(s.scenes) blocked the main thread on every publish
  // for large projects.
  const collabContentKey = (s: any): string =>
    JSON.stringify({
      scenes: cheapScenesFingerprint(s.scenes),
      assets: cheapArrayFingerprint(s.assets),
      fonts: cheapArrayFingerprint(s.fonts),
      drawAssets: cheapArrayFingerprint(s.drawAssets),
      animationClips: s.animationClips,
      gameSettings: s.gameSettings,
      joysticks: s.joysticks,
      resolutionMode: s.resolutionMode,
      devicePreview: s.devicePreview,
      displayMode: s.displayMode,
      activeSceneId: s.activeSceneId,
    });
  const lastPublishedKeyRef = useRef<string>("");
  // Per-object last-published snapshot: used to DIFF the current object
  // against what we last sent, so only changed FIELDS go over the wire
  // (the "command" system — e.g. `A.name = "batu A"`, not the whole object).
  const lastPatchSentRef = useRef<Map<string, any>>(new Map());

  // Every room gets a fresh Y.Doc. Clear editor-side publish baselines as
  // soon as a new connection attempt starts, otherwise rejoining a room with
  // unchanged local content can skip its initial snapshot and leave the new
  // room empty.
  useEffect(() => {
    if (connState !== "connecting") return;
    lastPublishedKeyRef.current = "";
    lastPatchSentRef.current.clear();
  }, [connState]);
  const publishSelectedObjectPatch = React.useCallback(
    (objId: string, obj: any) => {
      const key = `${activeSceneId}:${objId}`;
      const prev = lastPatchSentRef.current.get(key);
      // The first observation establishes a baseline. diffObjectFields(undefined,
      // object) would otherwise produce an empty-path patch that writes a stray
      // "" property into the remote object; the full snapshot carries new objects.
      if (prev === undefined) {
        lastPatchSentRef.current.set(key, obj);
        return;
      }
      const patches = diffObjectFields(prev, obj, activeSceneId, objId);
      if (patches.length === 0) return;
      lastPatchSentRef.current.set(key, obj);
      publishFieldPatches(patches);
    },
    [publishFieldPatches, activeSceneId],
  );

  // Publish local changes as a SLOW RECONCILER (2s trailing) while connected
  // with write access. LATENCY FIX: this used to be the ONLY live path
  // (600ms→150ms) and it sends the WHOLE scenes array — heavy during typing.
  // Live edits now flow through field patches (tiny per-field commands), so
  // this full snapshot only needs to reconcile drift + serve fresh joiners;
  // 2s trailing keeps it off the hot path entirely.
  useEffect(() => {
    if (!canPublish) return;
    if (publishTimer.current) clearTimeout(publishTimer.current);
    publishTimer.current = setTimeout(() => {
      const snap = buildProjectSnapshot();
      const key = collabContentKey(snap);
      if (key === lastPublishedKeyRef.current) return; // nothing changed to broadcast
      publishProjectSnapshot(snap);
      lastPublishedKeyRef.current = key;
    }, 2000);
    return () => {
      if (publishTimer.current) clearTimeout(publishTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canPublish, buildProjectSnapshot, publishProjectSnapshot]);

  // Apply a remote snapshot to local editor state. Only applied when a remote
  // peer published (the hook already filters out our own echo via peerId) AND
  // the incoming content differs from what we already hold.
  useEffect(() => {
    if (!remoteSnapshot) return;
    const s = remoteSnapshot;
    const remoteKey = collabContentKey(s);
    if (remoteKey === lastPublishedKeyRef.current) {
      // We already hold this exact content (own echo or identical peer) — skip.
      lastPublishedKeyRef.current = remoteKey;
      return;
    }
    lastPublishedKeyRef.current = remoteKey;

    // 1. RECONCILE SCENES (Independent Background Sync)
    if (Array.isArray(s.scenes)) {
      const safeScenes = s.scenes.map((sc: any) => {
        const objs = migrateObjectIds((sc && sc.objects) || []);
        const hasNode = objs.some((o: any) => o && o.type === "node");
        if (!hasNode) objs.push(createGameNode());
        return { ...sc, objects: objs };
      });

      // Update the scenes list in the background without forcing a scene switch!
      setScenes((prevScenes) => {
        const incomingIds = new Set(safeScenes.map((sc: any) => sc.id));
        const localOnly = prevScenes.filter((sc) => !incomingIds.has(sc.id));
        
        // Reconcile existing scenes with incoming remote scene content
        const updated = prevScenes.map((localSc) => {
          const remoteSc = safeScenes.find((sc: any) => sc.id === localSc.id);
          if (remoteSc) {
            return {
              ...localSc,
              name: remoteSc.name,
              objects: remoteSc.objects,
              variables: remoteSc.variables || [],
            };
          }
          return localSc;
        });

        // Add any new remote scenes
        const existingIds = new Set(prevScenes.map((sc) => sc.id));
        const remoteOnly = safeScenes.filter((sc: any) => !existingIds.has(sc.id));

        return [...updated, ...localOnly, ...remoteOnly];
      });

      // Update currently active scene objects and variables in-place
      const remoteActiveScene = safeScenes.find((sc: any) => sc.id === activeSceneId);
      if (remoteActiveScene) {
        setObjects(repairObjectTreeIds(remoteActiveScene.objects));
        setVariables(remoteActiveScene.variables || []);
      }
    }

    // 2. RECONCILE ASSETS, FONTS, DRAWASSETS & ANIMATION CLIPS (Merge/Preserve Local Additions)
    // FIX (ASSET TAK MUNCUL): Tambah verbose logging supaya kita tahu bila
    // remote assets di-apply ke local state.
    if (Array.isArray(s.assets)) {
      console.info("[collab] Remote apply — incoming assets:", s.assets.length, "with data URLs:", s.assets.filter((a: any) => a.url?.startsWith("data:")).length);
      setAssets((prev) => {
        const incomingIds = new Set(s.assets.map((a: any) => a.id));
        const localOnly = prev.filter((a) => !incomingIds.has(a.id));
        const merged = [...s.assets, ...localOnly];
        console.info("[collab] Assets merged — before:", prev.length, "after:", merged.length, "new from remote:", s.assets.length, "local-only kept:", localOnly.length);
        return merged;
      });
    }
    if (Array.isArray(s.fonts)) {
      console.info("[collab] Remote apply — incoming fonts:", s.fonts.length);
      setFonts((prev) => {
        const incomingIds = new Set(s.fonts.map((f: any) => f.id || f.family));
        const localOnly = prev.filter((f) => !incomingIds.has(f.id || f.family));
        return [...s.fonts, ...localOnly];
      });
    }
    if (Array.isArray(s.drawAssets)) {
      console.info("[collab] Remote apply — incoming drawAssets:", s.drawAssets.length);
      setDrawAssets((prev) => {
        const incomingIds = new Set(s.drawAssets.map((d: any) => d.id));
        const localOnly = prev.filter((d) => !incomingIds.has(d.id));
        return [...s.drawAssets, ...localOnly];
      });
    }
    if (Array.isArray(s.animationClips)) {
      console.info("[collab] Remote apply — incoming animationClips:", s.animationClips.length);
      setAnimationClips((prev) => {
        const incomingIds = new Set(s.animationClips.map((c: any) => c.id));
        const localOnly = prev.filter((c) => !incomingIds.has(c.id));
        return [...s.animationClips, ...localOnly];
      });
    }

    // 3. APPLY OTHER CONFIGS
    if (s.gameSettings) setGameSettings(normalizeGameSettings(s.gameSettings));
    if (s.resolutionMode === "landscape" || s.resolutionMode === "portrait") setResolutionMode(s.resolutionMode);
    if (typeof s.devicePreview === "string") setDevicePreview(s.devicePreview);
    if (s.displayMode === "cover" || s.displayMode === "fit") setDisplayMode(s.displayMode);
    if (Array.isArray(s.joysticks)) setJoysticks(s.joysticks);

    // FIX (SCENE FOLLOW): If "Follow host" is on AND the remote snapshot
    // came from the host (peerId !== ours) AND the host's activeSceneId
    // differs from ours, switch to the host's scene. This lets a client
    // "ride along" with whatever scene the host is presenting, like a
    // shared screen. When off (default), the client keeps their own scene
    // selection and can edit any scene independently.
    if (followHostScene && typeof s.activeSceneId === "string" && s.activeSceneId !== activeSceneId) {
      // Only switch if the scene actually exists in our reconciled list.
      const exists = Array.isArray(s.scenes) && s.scenes.some((sc: any) => sc.id === s.activeSceneId);
      if (exists) {
        setActiveSceneId(s.activeSceneId);
      }
    }

    // FIX (INPUT LOCK): When applying a remote snapshot, if the local user
    // is actively typing in a Properties input for object X, we DON'T
    // replace that object's properties with the remote version — that
    // would cause the input to lose focus + jump the cursor. The remote
    // update will naturally be re-broadcast on the next debounce tick
    // when the local user finishes typing.
    //
    // We achieve this by post-filtering the remote scenes' objects: if
    // an object's id matches localEditingInputRef.current, we keep the
    // LOCAL version of that object's properties instead of the remote one.
    //
    // (Implementation note: the setScenes + setObjects calls above already
    // ran, so the remote version is already in state. We undo it here for
    // the locked object only.)
    const lockedObjId = localEditingInputRef.current;
    if (lockedObjId) {
      // Find the local object we had before the remote update replaced it.
      // We can't get "before" easily, so instead we just mark the input as
      // "dirty" — the next local publish will overwrite the remote version.
      // This is the simplest correct behavior: local typing always wins.
      // (No-op here — the comment documents the contract.)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remoteSnapshot, followHostScene, activeSceneId]);

  // TEAMWORK (FIELD PATCHES — "commands"): merge field-level changes from
  // remote peers immediately (gizmo moves / property edits / code edits)
  // without waiting for the full-scenes snapshot. Each patch sets ONE field
  // (or applies a string op), so payload + work are minimal. The 2s full
  // reconciler keeps everything consistent, so a dropped patch can never
  // corrupt state. Skip objects the local user is actively editing.
  useEffect(() => {
    if (remoteFieldPatches.length === 0) return;
    const lockedObjId = localEditingInputRef.current;
    const codeEditingObjId = editingScriptObjIdRef.current;
    setObjects((prev) => {
      let next = prev;
      for (const p of remoteFieldPatches) {
        if (p.sceneId !== activeSceneId) continue;
        if (p.objectId === lockedObjId || p.objectId === codeEditingObjId) continue;
        next = updateObjectInTree(next, p.objectId, (o) => setAtPath(o, p.path, p));
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remoteFieldPatches, activeSceneId]);

  // TEAMWORK UPGRADE: Publish asset and scene list changes IMMEDIATELY to prevent race conditions.
  // FIX (ASSET TAK MUNCUL): Publish IMMEDIATELY (tanpa debounce) bila assets/fonts/drawAssets/
  // animationClips/scenes berubah. Sebelum ni, publish hanya debounce 600ms yang boleh
  // tertinggal jika user cepat-cepat add asset. Sekarang setiap perubahan asset akan
  // publish serta-merta supaya client nampak asset baru tanpa delay.
  useEffect(() => {
    if (!canPublish) return;
    const snap = buildProjectSnapshot();
    const key = collabContentKey(snap);
    if (key === lastPublishedKeyRef.current) return;

    console.info("[collab] Publishing snapshot — assets:", snap.assets?.length, "fonts:", snap.fonts?.length, "drawAssets:", snap.drawAssets?.length, "scenes:", snap.scenes?.length);
    publishProjectSnapshot(snap);
    lastPublishedKeyRef.current = key;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assets, fonts, drawAssets, animationClips, scenes]);

  const [showAddObjectMenu, setShowAddObjectMenu] = useState(false);
  // Auto-child: bila object selected, default ke child. User boleh tukar ke root.
  const [addDestination, setAddDestination] = useState<AddDestination>("child");
  const [hierarchyTab, setHierarchyTab] = useState<"objects" | "children">("objects");
  const [showDebugConsole, setShowDebugConsole] = useState(true);
  // Whether collision shapes should be drawn over objects while in debugrun mode.
  // Persisted in GameEngineUI state so it survives run/stop cycles.
  const [showCollisionOverlay, setShowCollisionOverlay] = useState(true);
  // Tree expand/collapse state for HierarchyPanel — LIFTED UP from the panel
  // itself so it survives run/stop (the panel unmounts during run because the
  // right editor panel is conditionally rendered). Without this, every time
  // user stops run the tree reverts to all-collapsed.
  const [expandedParents, setExpandedParents] = useState<Set<string>>(new Set());
  // EDITOR-ONLY object visibility (Hierarchy hold menu → Hide/Show).
  // BERASINGAN daripada Transform.visible: state ni hidup dalam editor
  // session sahaja, tak disimpan dalam project data & tak diserap ke Run /
  // Debug Run / export — ia cuma memudahkan dev susun viewport editor.
  // (expandedParents pattern: LIFTED UP supaya survive run/stop.)
  const [editorHiddenIds, setEditorHiddenIds] = useState<Set<string>>(new Set());
  const toggleEditorHidden = (objectId: string) => {
    setEditorHiddenIds(prev => {
      const next = new Set(prev);
      if (next.has(objectId)) next.delete(objectId);
      else next.add(objectId);
      return next;
    });
  };
  const [currentFps, setCurrentFps] = useState(0);
  const [showAssetSelector, setShowAssetSelector] = useState<{
    compId?: string;
    forNewObject?: boolean;
    animCompId?: string;
    animFrameIndex?: number;
    forChild?: boolean;
    childParentId?: string;
    childId?: string;
    forNewChild?: boolean;
    scrollbarTrack?: boolean;
    scrollbarThumb?: boolean;
    /** TILEMAP: pilih imej tileset untuk objek tilemap yang dipilih. */
    tilemapImage?: boolean;
  } | null>(null);
  // graphicsQuality moved above (before useProjectPersistence) to fix TDZ bug
  // FIX (DEBUG LINES): Two new debug-visualisation toggles. Both default ON
  // so users can immediately see where world (0,0) and the camera frame are
  // when they enter Debug Run. Important: these are GATED by `previewMode ===
  // "debugrun"` in RunPreview — toggling them ON does NOT show lines in a
  // regular Run, only in Debug Run. A regular Run never shows any debug
  // trace regardless of these settings.
  const [showWorldLines, setShowWorldLines] = useState(true);
  // DEBUG VISUALISATION (v1.5.13): had tayar + teks sambungan "tayar → kereta"
  // dalam Debug Run — kini suis sendiri di Settings (dahulu menumpang suis
  // collision overlay).
  const [showWheelDebug, setShowWheelDebug] = useState(true);
  // WHEEL GIZMO (editor): hanya muncul semasa dev MENYENTUH / menyunting
  // komponen wheel di Inspector (atau menyeret pemegang gizmo). Dahulu ia
  // sentiasa dilukis bila tayar/kereta dipilih — mengganggu suntingan objek.
  const [wheelGizmoFor, setWheelGizmoFor] = useState<string | null>(null);
  // TOOLBOX (butang TOOL di sebelah + ADD) + alat "Get Offset Camera".
  const [showToolsMenu, setShowToolsMenu] = useState(false);
  const [cameraTool, setCameraTool] = useState<CameraOffsetToolState | null>(null);
  // TILEMAP (v1.6.0): mod lukis petak — objek tilemap mana, alat, petak dipilih.
  const [tilePaint, setTilePaint] = useState<TilePaintState | null>(null);
  useEffect(() => {
    if (!wheelGizmoFor) return;
    // Sentuhan di mana-mana SELAIN panel wheel / pemegang gizmo menyembunyikan
    // gizmo semula (fasa capture — sebelum handler lain stopPropagation).
    const onDown = (ev: PointerEvent) => {
      const target = ev.target as Element | null;
      if (target && typeof target.closest === "function" && target.closest("[data-wheel-panel],[data-wheel-handle]")) return;
      setWheelGizmoFor(null);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [wheelGizmoFor]);
  const [showCameraLines, setShowCameraLines] = useState(true);
  // FIX (V1): Toggle for the device aspect + display mode strip at the top
  // centre of the editor canvas. Default ON so first-time users see the
  // controls. A dedicated Eye/EyeOff button in the FloatingToolbar (after
  // the Collision button, separated by a divider) toggles this for a
  // cleaner canvas view.
  const [deviceStripVisible, setDeviceStripVisible] = useState(true);
  // SPLASH RUN-PARITY: playOnly (/play + RUN "play like export") papar splash
  // Game Settings SAMA seperti APK — overlay hilang bila runtime ready
  // (applet:ready) atau fallback 3s, markup identical dengan export template.
  const [runSplashActive, setRunSplashActive] = useState(false);
  const [previewMode, setPreviewMode] = useState<"edit" | "run" | "debugrun">(() => {
    // FIX (SINGLE SOURCE OF TRUTH): If `playOnly` prop is set (GameHub Play
    // iframe via /play route) OR we're on the /play route, auto-start in
    // "run" mode — same code path as clicking Run in the editor.
    // Uses lazy initializer so no hooks violation.
    if (playOnly) return "run";
    if (typeof window !== "undefined" && window.location.pathname.startsWith("/play")) {
      return "run";
    }
    return "edit";
  });
  // Pintasan papan kekunci Undo / Redo (Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z) dalam mod Edit.
  useEffect(() => {
    if (previewMode !== "edit") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (key === "y" || (key === "z" && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewMode]);
  const [debugLogs, setDebugLogs] = useState<{type: "error" | "log", msg: string}[]>([]);
  // Runtime errors (red text) — separate from debugLogs (print output).
  // Mirrored from runStateRef.runtimeErrors; updated each frame via the game loop.
  const [runtimeErrors, setRuntimeErrors] = useState<any[]>([]);
  const [runObjects, setRunObjects] = useState<RenderObject[]>([]);
  const [isRuntimePaused, setIsRuntimePaused] = useState(false);
  // PLAY-LIKE-EXPORT: when set, a fullscreen iframe overlay runs the REAL
  // export package through /play?local=blob (the exact export pipeline).
  // Used by the editor's RUN button. Exit = ESC / Android back (no button).
  const [playExportSrc, setPlayExportSrc] = useState<string | null>(null);
  const [buildingPlayExport, setBuildingPlayExport] = useState(false);
  const [editingScript, setEditingScript] = useState<{
    objId: string;
    compId: string;
  } | null>(null);

  // Keep the input-lock ref in sync with the script editor state so remote
  // object patches never clobber code the user is actively typing.
  useEffect(() => {
    editingScriptObjIdRef.current = editingScript?.objId ?? null;
  }, [editingScript]);
  const [editingExpr, setEditingExpr] = useState<{
    objId: string;
    compId: string;
    nodeId: string;
    paramKey: string;
    expr: string;
  } | null>(null);
  const [showScriptGuide, setShowScriptGuide] = useState(false);
  const [showResolutionGuide, setShowResolutionGuide] = useState(false);
  // Selected script dalam Explorer — click saja, tak auto-open editor.
  // Bila di-set, Properties panel tunjuk simple "Open Editor" button.
  const [selectedScriptId, setSelectedScriptId] = useState<string | null>(null);
  const [scriptTab, setScriptTab] = useState<"event" | "action" | "control">(
    "event",
  );
  const [collapsedComps, setCollapsedComps] = useState<Record<string, boolean>>(
    {},
  );
  const switchScene = (newSceneId: string) => {
    if (newSceneId === activeSceneId) return;
    // (v2.0.7) GUARD OVERWRITE SCENE: tukar scene editor semasa Run DILARANG.
    // Laporan pengguna: "main, tukar scene sambil run, exit → scene ter-
    // overwrite". switchScene menulis `objects` (closure semasa) ke slot
    // scene aktif (persistActiveScene) — bila dipanggil pertengahan Run /
    // exit, closure `objects`/`activeSceneId` boleh STALE → kandungan scene
    // lain tertulis ganti scene sebenar (data hilang). Game yang tukar
    // scene masa main (load_scene) tetap berjalan — ini sekadar editor.
    if (previewMode !== "edit") return;
    const transition = switchEditorScene(scenes, activeSceneId, objects, variables, newSceneId);
    if (!transition) return;
    clearHistory(historyRef.current);
    setScenes(transition.scenes);
    setObjectsWithoutHistory(repairObjectTreeIds(transition.activeScene.objects));
    setVariables(transition.activeScene.variables);
    setActiveSceneId(transition.activeScene.id);
    selectRootObject(null);
    bumpHistoryUi();
    // FIX (P1): Broadcast active scene change to remote peers so they see
    // a "peer viewing scene X" hint in their scene selector.
    if (connected) setActiveScene(transition.activeScene.id);
  };

  const addScene = () => {
    const transition = createEditorScene(
      scenes,
      activeSceneId,
      objects,
      variables,
      genUniqueId("scene"),
      [createGameNode()],
      `scene ${scenes.length + 1}`,
    );
    clearHistory(historyRef.current);
    setScenes(transition.scenes);
    setObjectsWithoutHistory(transition.activeScene.objects);
    setVariables(transition.activeScene.variables);
    setActiveSceneId(transition.activeScene.id);
    selectRootObject(null);
    bumpHistoryUi();
    if (connected) {
      logActivity("scene.add", `Added scene "${transition.activeScene.name}"`);
      setActiveScene(transition.activeScene.id);
    }
  };

  const deleteScene = (sceneId: string) => {
    // Compute a single immutable transaction from the latest editor snapshot.
    // The old toolbar did setScenes(filter(...)) and then called switchScene()
    // with a stale `scenes` closure. switchScene wrote that stale list back and
    // reintroduced the deleted active scene.
    if (scenes.length <= 1 || !scenes.some((scene) => scene.id === sceneId)) return;
    const transition = deleteEditorScene(scenes, activeSceneId, objects, variables, sceneId);
    const nextActiveId = transition.nextActiveSceneId;
    const nextActiveScene = transition.scenes.find((scene) => scene.id === nextActiveId);
    if (!nextActiveScene) return;

    clearHistory(historyRef.current);
    setScenes(transition.scenes);
    if (sceneId === activeSceneId) {
      setObjectsWithoutHistory(repairObjectTreeIds(nextActiveScene.objects || []));
      setVariables(nextActiveScene.variables || []);
      setActiveSceneId(nextActiveScene.id);
      selectRootObject(null);
      setSelectedChildId(null);
      setSelectedScriptId(null);
      setEditingScript(null);
      bumpHistoryUi();
      if (connected) setActiveScene(nextActiveScene.id);
    }
    if (connected) {
      const removed = scenes.find((scene) => scene.id === sceneId);
      logActivity("scene.delete", `Deleted scene "${removed?.name || sceneId}"`);
    }
  };
  const handleInputKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.currentTarget.blur();
    }
  };
  // Graph editor state
  const [draggingWire, setDraggingWire] = useState<{
    fromNode: string;
    fromPin: string;
    x: number;
    y: number;
  } | null>(null);
  const [snappedPin, setSnappedPin] = useState<{
    id: string;
    pin: string;
    x: number;
    y: number;
  } | null>(null);
  const [graphTrans, setGraphTrans] = useState({ x: 0, y: 0, z: 1 });
  const pinchDist = useRef(0);
  const graphContainerRef = useRef<HTMLDivElement>(null);
  const isDraggingNode = useRef<string | null>(null);
  const nodeDragOffset = useRef({ x: 0, y: 0 });
  const touchTracker = useRef<
    Record<string, { lastTap: number; holdTimer: any }>
  >({});
  const createEmptyRunState = (stopped = false) => ({
    globals: {} as Record<string, any>,
    globalRAM: {} as Record<string, any>,
    locals: {} as Record<string, Record<string, any>>,
    objects: [] as RenderObject[],
    inactiveObjects: [] as RenderObject[],
    velocities: [] as { id: string; vx: number; vy: number; vrot?: number }[],
    camera: {
      x: 0,
      y: 0,
      targetId: null as string | null,
      smooth: 0,
      offsetX: 0,
      offsetY: 0,
      deadzone: 0,
      _shakeOffsetX: 0,
      _shakeOffsetY: 0,
    },
    runtimeScenes: [] as any[],
    activeSceneId: "",
    pendingSceneLoad: null as any,
    pendingSceneRef: null as any,
    isChangingScene: false,
    localization: undefined as any,
    activeLocale: "",
    storagePrefix: "",
    isPaused: false,
    isStopped: stopped,
    runningScripts: new Set<string>(),
    // FIX (FPS=0 BUG): `running: true` required oleh shared kernel `runTick`.
    // Tanpa ni, tick return early dengan advanced=false → FPS stuck 0.
    running: !stopped,
    // CRASH SAFETY: Pre-init semua runtime fields yang downstream code expect.
    // Sebelum ni fields ni hanya di-set dalam handleRun → kalau ada code path
    // yang access sebelum Run, crash dengan "undefined is not iterable" etc.
    // Init di sini supaya ALWAYS defined, even sebelum Run mula.
    typewriters: {} as Record<string, any>,
    cameraShake: { intensity: 0, until: 0 },
    physicsContacts: [] as any[],
    physicsContactKeys: new Set<string>(),
    physicsContactMap: new Map<string, any>(),
    physicsContactGrace: new Map<string, any>(),
    debugVars: {} as Record<string, any>,
    createdIds: [] as string[],
    runtimeErrors: [] as any[],
    prevErrorSig: "",
    _allObjectNames: [] as string[],
    _allSoundNames: [] as string[],
    anchorDeltaMap: new Map<string, any>(),
    audioElements: {} as Record<string, HTMLAudioElement[]>,
    // Scene streaming state — for stream_scene() / merge_streamed_scene().
    streamSceneQueue: [] as any[],
    loadingProgress: {} as Record<string, number>,
    streamCompleted: [] as any[],
    streamSessionId: "",
  });
  const runStateRef = useRef(createEmptyRunState(false));
  const runBootTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runSessionSeqRef = useRef(0);
  // Canvas Transform (Pan & Zoom)
  // INITIAL: center wrapper origin pada viewport. Fix bug "kotak tak keluar"
  // sebab kalau (50,50) origin di top-left → GAME VIEW box mostly off-screen.
  const [canvasT, setCanvasT] = useState(() => {
    if (typeof window === "undefined") return { x: 50, y: 50, z: 0.8 };
    // Center pada viewport. Container akan biasa mula selepas toolbar (h-8 = 32px)
    // jadi center-y = (window.innerHeight - 32) / 2 + 32. Tapi kita anggap
    // containerRef akan dikira semula oleh fitToView di useLayoutEffect.
    return {
      x: window.innerWidth / 2,
      y: window.innerHeight / 2,
      z: 0.5,
    };
  });
  // Ref untuk canvas wrapper - update DOM terus untuk elak re-render setiap frame
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  // Ref mirror canvasT supaya handler pan/zoom baca latest value tanpa perlu re-render
  const canvasTRef = useRef(canvasT);
  const applyCanvasTransform = (next: { x: number; y: number; z: number }) => {
    canvasTRef.current = next;
    if (canvasWrapperRef.current) {
      canvasWrapperRef.current.style.transform = `translate(${next.x}px, ${next.y}px) scale(${next.z})`;
    }
  };
  const pointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const canvasTapRef = useRef<{ pointerId: number; x: number; y: number; moved: boolean } | null>(null);
  const canvasTFrameId = useRef<number | null>(null);
  const objTFrameId = useRef<number | null>(null);
  const initialPinchDist = useRef<number | null>(null);
  const initialCanvasZ = useRef<number>(1);
  const initialCanvasPos = useRef({x:50, y:50});
  const initialPinchCenter = useRef({x:0, y:0});
  const containerRef = useRef<HTMLDivElement>(null);
  const runCanvasRef = useRef<HTMLDivElement>(null);
  const runWrapperRef = useRef<HTMLDivElement>(null);
  // ---------------------------------------------------------------
  // RUN-SCALE LOGIC — Cover (Math.max) atau Fit (Math.min), pilihan user
  // ---------------------------------------------------------------
  // computeRunScale() kira UNIFORM scale berdasarkan displayMode:
  //   - "cover" (default): Math.max → fill screen, crop overflow. Tiada black bars.
  //     Bagus untuk action games, tetapi objek tepi mungkin kena crop.
  //   - "fit": Math.min → tunjuk semua canvas, black bars pada overflow axis.
  //     Bagus untuk puzzle/UI-heavy games yang mahu semua elemen nampak.
  //
  // Sama ada Cover atau Fit, scale adalah UNIFORM (x === y) supaya objek tak
  // distort (cube kekal cube). Bezanya hanya apa yang berlaku pada bahagian
  // "lebih" — Cover crop, Fit biar black bars.
  // ---------------------------------------------------------------
  // One viewport measurement is shared by scale calculation and anchor math.
  // Before this, the first anchor bake could use stale innerWidth/innerHeight
  // while the canvas used 100dvh, leaving stretch objects a few pixels away from
  // the real edge (especially after fullscreen/orientation changes).
  const getRunViewportSize = () => {
    if (typeof window === "undefined") return { w: 1, h: 1 };

    // The wrapper is the actual game viewport. It is the source of truth once
    // RunPreview is mounted, and it already includes the browser/fullscreen
    // viewport that the canvas is rendered into.
    const wrapper = runWrapperRef.current;
    if (wrapper) {
      const rect = wrapper.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return { w: rect.width, h: rect.height };
      }
    }

    // Fallback is only used before the wrapper mounts. visualViewport follows
    // mobile URL-bar/fullscreen changes more accurately than innerHeight.
    const vv = window.visualViewport;
    const w = vv?.width || document.documentElement.clientWidth || window.innerWidth;
    const h = vv?.height || document.documentElement.clientHeight || window.innerHeight;
    return { w: Math.max(1, w), h: Math.max(1, h) };
  };

  const computeRunScale = (viewport = getRunViewportSize()) => {
    const ls = getLogicalSizeForMode(runResolutionMode);
    const s = displayMode === "fit"
      ? Math.min(viewport.w / ls.w, viewport.h / ls.h)
      : Math.max(viewport.w / ls.w, viewport.h / ls.h);
    return { x: s || 1, y: s || 1 };
  };
  const [runScale, setRunScale] = useState(() => {
    if (typeof window === "undefined") return { x: 0, y: 0 };
    const ls = getLogicalSizeForMode(resolveProjectResolutionMode(project));
    // Initial: uniform scale berdasarkan displayMode.
    let w = window.innerWidth;
    let h = window.innerHeight;
    if (window.visualViewport) {
      w = window.visualViewport.width;
      h = window.visualViewport.height;
    }
    // FIX (LEGACY FIELD): prefer gameSettings.displayMode (the authoritative
    // per-game setting) over the stripped top-level project.displayMode mirror.
    const initDisplayMode = (project.gameSettings?.displayMode as "cover" | "fit")
      || (project.displayMode as "cover" | "fit")
      || "cover";
    const s = initDisplayMode === "fit"
      ? Math.min(w / ls.w, h / ls.h)
      : Math.max(w / ls.w, h / ls.h);
    return { x: s, y: s };
  });
  // useLayoutEffect — kira scale SEBELUM browser paint, supaya tak ada frame
  // "blackscreen" di mana canvas muncul dengan scale (1,1) dan overflow.
  const runDeviceSizeRef = useRef<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    if (previewMode === "edit") return;

    const updateScaleAndLayout = () => {
      const ls = getLogicalSizeForMode(runResolutionMode);
      const viewport = getRunViewportSize();
      const nextScale = computeRunScale(viewport);
      setLogicalSize(ls);
      setRunScale(nextScale);
      runDeviceSizeRef.current = viewport;

      // Resolve anchors after the real Run wrapper is mounted. This removes the
      // old race where handleRun baked against the editor/stale viewport before
      // the fullscreen canvas existed. It also keeps resize/orientation parity.
      const rs: any = runStateRef.current;
      if (!rs.isStopped && rs.objects?.length) {
        if (!rs.anchorDeltaMap) rs.anchorDeltaMap = new Map();
        const visible = computeVisibleRegionSimple(displayMode, ls, viewport);
        syncAnchorsToRuntime(rs.objects, visible, ls, rs.anchorDeltaMap);
        setRunObjects([...rs.objects]);
      }
    };

    // Immediate update before paint, then listen to every mobile/fullscreen
    // viewport change. ResizeObserver catches changes that do not emit resize.
    updateScaleAndLayout();
    window.addEventListener("resize", updateScaleAndLayout);
    window.addEventListener("orientationchange", updateScaleAndLayout);
    document.addEventListener("fullscreenchange", updateScaleAndLayout);
    document.addEventListener("visibilitychange", updateScaleAndLayout);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", updateScaleAndLayout);
      window.visualViewport.addEventListener("scroll", updateScaleAndLayout);
    }

    let ro: ResizeObserver | null = null;
    if (runWrapperRef.current && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(updateScaleAndLayout);
      ro.observe(runWrapperRef.current);
    }

    let pollCount = 0;
    const interval = setInterval(() => {
      updateScaleAndLayout();
      pollCount++;
      if (pollCount > 25) clearInterval(interval);
    }, 200);

    return () => {
      window.removeEventListener("resize", updateScaleAndLayout);
      window.removeEventListener("orientationchange", updateScaleAndLayout);
      document.removeEventListener("fullscreenchange", updateScaleAndLayout);
      document.removeEventListener("visibilitychange", updateScaleAndLayout);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener("resize", updateScaleAndLayout);
        window.visualViewport.removeEventListener("scroll", updateScaleAndLayout);
      }
      if (ro) ro.disconnect();
      clearInterval(interval);
    };
  }, [previewMode, runResolutionMode, displayMode]);

  // ---------------------------------------------------------------
  // Anchor runtime note (FIXED):
  // Anchored object transforms dibake SEKALI masa Run start (lihat handleRun),
  // dan di-sync setiap tick (ikut device size change). Ini supaya collision
  // detection, camera follow dan scripts SAMA dengan apa yang di-render.
  // Sebelum ni anchors di-apply masa render sahaja → collision berlaku pada
  // RAW position manakala gambar di DISPLAY position (mismatch ikut ratio).
  // ---------------------------------------------------------------

  // useLayoutEffect (bukan useEffect) supaya fitToView jalan SEBELUM browser
  // paint. Fix bug "kotak tak keluar" — sebelum ni guna useEffect + setTimeout
  // 100ms, jadi user nampak broken layout (origin di top-left) selama 100ms.
  // useLayoutEffect runs after DOM mutations tapi before paint, jadi first
  // frame yang user nampak dah dah center dengan betul.
  useLayoutEffect(() => {
    if (containerRef.current && containerRef.current.clientWidth > 0) {
      fitToView();
    } else {
      // Container belum mount/measure — retry sikit dengan requestAnimationFrame
      // (still before next paint).
      requestAnimationFrame(() => {
        if (containerRef.current && containerRef.current.clientWidth > 0) {
          fitToView();
        }
      });
    }
     
  }, []);
const selectedObj = objects.find((o)=>o.id === selectedId) || null;
    // Child selection — kalau selectedChildId di-set, cari recursive (mana-mana depth).
    // Properties panel, tools, delete — semua auto-target child/nested child.
    const [selectedChildId, setSelectedChildId] = useState<string | null>(null);
    // Shared object clipboard for the compact canvas toolbar. A cut payload is
    // removed immediately, then can be pasted into any selected container —
    // including nested localStorage — without losing its descendant tree.
    const [objectClipboard, setObjectClipboard] = useState<{
      payload: RenderObject;
      mode: "cut" | "copy";
    } | null>(null);
    const selectedChildInfo = selectedChildId ? findByIdInTree(objects, selectedChildId) : null;

    // FIELD PATCHES (PROPERTIES / CODE / GIZMO): when the selected object (or
    // the object open in the script editor) changes — INCLUDING any component
    // nested inside it (script, physics, etc.) — DIFF it against the last
    // published version and broadcast ONLY the changed fields (throttled 50ms
    // trailing) — peers apply the command in ~milliseconds. Large code strings
    // become a tiny insert/delete op, so typing in a 1k-line script sends just
    // the keystrokes, not the whole file.
    //
    // NOTE (TDZ FIX): this effect MUST live AFTER `selectedChildId` is
    // declared — its dependency array is evaluated during render, and
    // referencing a const declared later throws
    // "Cannot access 'selectedChildId' before initialization".
    useEffect(() => {
      if (!canPublish) return;
      const objId = selectedChildId || selectedId || editingScriptObjIdRef.current;
      if (!objId) return;
      const obj = findByIdInTree(objects, objId)?.obj;
      if (!obj) return;
      const t = setTimeout(() => {
        publishSelectedObjectPatch(objId, obj);
      }, 50);
      return () => clearTimeout(t);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [objects, selectedChildId, selectedId, canPublish, publishSelectedObjectPatch]);

    const selectedChild = selectedChildInfo?.obj || null;
    const selectedChildParent = selectedChildInfo?.parent || null;
    // "Edit target" — sama properties panel guna benda ni.
    // Kalau child/nested child selected → child. Kalau tak → root object.
    // NOTE (Fasa 2): editTarget FINAL diresolves selepas sceneInstanceView di
    // bawah — virtual instance content tak wujud dalam raw tree, jadi dia
    // diambil dari resolved display tree (virtualSelection).
    const baseEditTarget = selectedChild || selectedObj || null;

    // VISIBILITY: shared render-only policy. Hiding a parent also hides every
    // descendant; scripts and physics remain active as documented.
    // SCENE COMPOSITION (Fasa 1): the editor renders the RESOLVED tree —
    // scene-instance anchors expand LIVE from their source scene, so editing
    // scene "UI" instantly updates its embedding inside scene "Main". When
    // the scene has no instances, resolveSceneInstances returns the SAME
    // array reference (fast path) → behavior and perf unchanged.
    const sceneInstanceView = React.useMemo(
      () => resolveSceneInstances(scenes, activeSceneId, objects),
      [scenes, activeSceneId, objects],
    );
    const displayObjects = sceneInstanceView.objects;
    const instanceVirtualToAnchor = sceneInstanceView.anchors;
    const hiddenObjectIds = React.useMemo(() => collectHiddenObjectIds(displayObjects), [displayObjects]);
    // EDITOR-ONLY visibility: cascade hide parent → seluruh subtree, di
    // editor view sahaja (Run/Play/export guna hiddenObjectIds runtime sahaja).
    const effectiveEditorHiddenIds = React.useMemo(
      () => collectEditorHiddenObjectIds(displayObjects, editorHiddenIds),
      [displayObjects, editorHiddenIds],
    );
    // Gabungkan untuk viewport editor: legacy runtime hidden (visible=false
    // dari project lama) + editor-only hidden.
    const allEditorHiddenIds = React.useMemo(() => {
      if (effectiveEditorHiddenIds.size === 0) return hiddenObjectIds;
      const combined = new Set(hiddenObjectIds);
      for (const id of effectiveEditorHiddenIds) combined.add(id);
      return combined;
    }, [hiddenObjectIds, effectiveEditorHiddenIds]);

    // ===== SCENE COMPOSITION (Fasa 2): virtual selection + overrides =====
    // Bila user pilih content dalam scene instance (cth. joystick dalam
    // "UI" scene yang di-embed ke "Main"), selection disimpan pada virtual id.
    // virtualSelection resolve semua info yang diperlukan untuk papar + edit:
    // resolved obj (display tree), raw anchor (untuk tulis override), dan
    // source scene (untuk "buka source scene").
    const virtualSelection = React.useMemo(() => {
      if (!selectedChildId || !isVirtualInstanceId(selectedChildId)) return null;
      const parentPrefix = instanceVirtualToAnchor.get(selectedChildId) || null;
      if (!parentPrefix) return null;
      // Walk ke raw anchor sebenar (nested instance → chain virtual prefixes).
      let rawAnchorId = parentPrefix;
      let guard = 0;
      while (isVirtualInstanceId(rawAnchorId) && instanceVirtualToAnchor.has(rawAnchorId) && guard++ < 16) {
        rawAnchorId = instanceVirtualToAnchor.get(rawAnchorId) as string;
      }
      const resolved = findByIdInTree(displayObjects as any, selectedChildId)?.obj || null;
      const anchor = findByIdInTree(objects as any, rawAnchorId)?.obj || null;
      if (!resolved || !anchor) return null;
      const srcObjId = sceneInstanceView.virtualToSource.get(selectedChildId) || null;
      const sourceSceneId = (anchor as any).sceneInstance?.sceneId || null;
      // Editable bila content ni milik TERUS anchor dalam scene aktif.
      // Content nested-instance (prefix masih virtual) dimiliki source scene
      // tengah — read-only di sini, kena edit kat source scene dia.
      const editable = !isVirtualInstanceId(parentPrefix) && !!srcObjId;
      const override = editable && srcObjId
        ? (anchor as any).sceneInstance?.overrides?.[srcObjId] || null
        : null;
      const sourceScene = sourceSceneId
        ? (scenes as any[]).find((s) => s && s.id === sourceSceneId) || null
        : null;
      return {
        virtualId: selectedChildId,
        parentPrefix,
        rawAnchorId,
        srcObjId,
        resolved,
        anchor,
        sourceSceneId,
        sourceSceneName: (sourceScene as any)?.name || null,
        editable,
        override,
      };
    }, [selectedChildId, instanceVirtualToAnchor, sceneInstanceView, displayObjects, objects, scenes]);
    const isVirtualEdit = !!virtualSelection;
    // FINAL edit target — virtual instance content resolves dari display tree.
    const editTarget = (virtualSelection?.resolved as RenderObject | null) || baseEditTarget || null;
    // TILEMAP: mod lukis hanya hidup selagi objek tilemap itu dipilih.
    const editTargetIdForPaint = editTarget?.id || null;
    useEffect(() => {
        if (tilePaint && tilePaint.objectId !== editTargetIdForPaint) setTilePaint(null);
    }, [tilePaint, editTargetIdForPaint]);
    // WORLD transform of the edit target (additive parent chain — same model
    // as the Python world_x/world_y getters). Shown read-only in the Transform
    // panel so users see a child's real position vs its local X/Y.
    // Fasa 2: walk guna displayObjects supaya parent VIRTUAL (anchor instance)
    // turut ditemui — raw tree tak simpan content instance.
    const editTargetWorld = React.useMemo(() => {
      if (!editTarget) return { x: 0, y: 0, rot: 0 };
      let x = editTarget.transform?.x || 0;
      let y = editTarget.transform?.y || 0;
      let rot = editTarget.transform?.rot || 0;
      const visited = new Set<string>();
      let id = editTarget.parentId;
      while (id && !visited.has(id)) {
        visited.add(id);
        const p = findByIdInTree(displayObjects as any, id)?.obj;
        if (!p) break;
        x += p.transform?.x || 0;
        y += p.transform?.y || 0;
        rot += p.transform?.rot || 0;
        id = p.parentId;
      }
      return { x, y, rot };
    }, [editTarget, displayObjects]);

    // Destination used by the Add Object modal. A stale child choice safely
    // falls back to root if the selection disappears.
    // Fasa 2: virtual selection → tambah ke root (bukan "child of instance").
    const addChildTarget = selectedChild || selectedObj || null;
    const effectiveAddDestination: AddDestination = addDestination === "child" && addChildTarget && !virtualSelection ? "child" : "root";
    const selectRootObject = (id: string | null) => {
      setSelectedId(id);
      setSelectedChildId(null);
      setSelectedScriptId(null);
      // FIX (P1): Broadcast selection to remote peers via awareness so they
      // see a colored outline on this object. Only broadcast when connected.
      if (connected) {
        if (id) setSelection([id], activeSceneId);
        else clearSelection();
      }
    };
    const selectChildObject = (id: string | null) => {
      // FIX BUG "tak boleh select node lepas stop": bila dipanggil dengan null
      // (HierarchyPanel onSelectChild(null) selepas setSelectedId(rootId) baru),
      // code lama kira rootId guna `selectedId` STALE LAMA dan call
      // setSelectedId(rootId_lama) — update kedua ini OVERWRITE pilihan baru
      // dalam batch React, jadi selection "tertampal" pada object lama.
      // Sekarang: null = cuma clear child selection. Jangan sentuh root selection.
      if (id === null) {
        setSelectedChildId(null);
        setSelectedScriptId(null);
        if (connected && selectedId) setSelection([selectedId], activeSceneId);
        return;
      }
      // Fasa 2: virtual instance content selectable. Root selection landing
      // pada RAW anchor (walk virtual chain) supaya override writes kena pada
      // anchor node yang disimpan dalam scene NI (bukan source scene).
      if (isVirtualInstanceId(id)) {
        let rawAnchorId = id;
        let guard = 0;
        while (isVirtualInstanceId(rawAnchorId) && instanceVirtualToAnchor.has(rawAnchorId) && guard++ < 16) {
          rawAnchorId = instanceVirtualToAnchor.get(rawAnchorId) as string;
        }
        setSelectedChildId(id);
        setSelectedId(rawAnchorId);
        setSelectedScriptId(null);
        if (connected) setSelection([id], activeSceneId);
        return;
      }
      setSelectedChildId(id);
      // Keep selectedId on the nearest root ancestor if possible; this keeps add/delete context stable.
      let rootId = id;
      const findRoot = (arr: any[], targetId: string, currentRoot: string | null): string | null => {
        for (const o of arr) {
          const root = currentRoot || o.id;
          if (o.id === targetId) return root;
          const found = findRoot(o.children || [], targetId, root);
          if (found) return found;
        }
        return null;
      };
      rootId = findRoot(objects as any[], id, null) || selectedId || id;
      setSelectedId(rootId);
      setSelectedScriptId(null);
      // FIX (P1): Broadcast child selection. We send the child id so remote
      // peers see exactly which object is being edited — including nested children.
      if (connected) setSelection([id], activeSceneId);
    };
    useEffect(() => {
      // Fasa 2: virtual instance content hidup dalam RESOLVED tree (bukan raw
      // objects) — selection pada virtual id TIDAK dibuang selagi id tu sah
      // dalam display tree. Tanpa ni, cleanup effect terus clear selection
      // dan panel fallback ke anchor (perangai read-only lama).
      if (selectedChildId && isVirtualInstanceId(selectedChildId)) {
        if (!findByIdInTree(displayObjects as any, selectedChildId)) {
          setSelectedChildId(null);
        }
      } else if (selectedChildId && !findByIdInTree(objects, selectedChildId)) {
        setSelectedChildId(null);
      }
      if (selectedId && !findByIdInTree(objects, selectedId)) {
        selectRootObject(null);
        setSelectedChildId(null);
      }
    }, [objects, displayObjects, selectedId, selectedChildId]);

    // TEAMWORK UPGRADE: "Follow Host" mode for Clients (Script Editor only).
    // Let users work independently on different scenes, but allow opening the host's active script
    // if the client wants to see what code the host is editing.
    useEffect(() => {
      if (!connected || !isClient) return;

      const hostPeer = peers.find((p) => p.role === "host");
      if (!hostPeer) return;

      // 1. Follow open script editor (optional sync, doesn't force scene switch)
      if (hostPeer.editingObjectId) {
        const targetObj = findByIdInTree(objects, hostPeer.editingObjectId)?.obj;
        const scriptComp = targetObj?.components?.find((c) => c.type === "script");
        if (scriptComp) {
          if (!editingScript || editingScript.objId !== hostPeer.editingObjectId || editingScript.compId !== scriptComp.id) {
            setEditingScript({
              objId: hostPeer.editingObjectId,
              compId: scriptComp.id
            });
          }
        }
      }
    }, [connected, isClient, peers, objects, editingScript]);
    const [showAddMenu, setShowAddMenu] = useState(false);
    const [contextMenuCompId, setContextMenuCompId] = useState(null);
    useEffect(()=>{
        if (!selectedId) {
            setTransformMode("free");
        }
    }, [
        selectedId
    ]);
    const addComponent = (type)=>{
        if (!editTarget) return;
        // Fasa 2: komponen instance content read-only — tambah komponen kat
        // source scene (UI pun dah sembunyikan butang "+ Comp").
        if (virtualSelection) return;
        const newComp = createComponent(type, {
            color: editTarget.color,
            transformSX: editTarget.transform.sX,
            transformSY: editTarget.transform.sY,
            existingComponentIds: (editTarget.components || []).map(c => c.id),
        });
        let newComponents = [
            ...(editTarget.components || []),
            newComp
        ];
        newComponents = maybeAddCollisionForRigidbody(
            newComponents,
            editTarget.transform.sX,
            editTarget.transform.sY,
        );
        updateSelectedObject({
            components: newComponents
        });
        setShowAddMenu(false);
        if (type === "script") {
            setSelectedScriptId(newComp.id);
        }
    };
    const updateComponent = (compId, updates)=>{
        if (!editTarget) return;
        // Fasa 2: komponen instance content read-only (override subset tak
        // merangkumi components — edit kat source scene).
        if (virtualSelection) return;
        const comps = (editTarget.components || []).map((c)=>c.id === compId ? {
                ...c,
                ...updates
            } : c);
        updateSelectedObject({
            components: comps
        });
    };
    const deleteComponent = (compId)=>{
        if (!editTarget) return;
        // Fasa 2: komponen instance content read-only.
        if (virtualSelection) return;
        updateSelectedObject({
            components: (editTarget.components || []).filter((c)=>c.id !== compId)
        });
        setContextMenuCompId(null);
        if (selectedScriptId === compId) setSelectedScriptId(null);
    };
    /** Open the object menu — auto-child kalau ada selection. */
    const handleAddObjectClick = ()=>{
        setAddDestination(addChildTarget ? "child" : "root");
        setShowAddObjectMenu(true);
    };

    const collectObjectIds = (source: RenderObject[] = objects): string[] => {
        const ids: string[] = [];
        const visit = (nodes: RenderObject[]) => (nodes || []).forEach((node) => {
            if (node?.id) ids.push(node.id);
            visit(node?.children || []);
        });
        visit(source);
        return ids;
    };
    const rootObjectNames = () => objects.map((object) => object.name || "");
    const hasLocalStorageObject = (items: RenderObject[]): boolean => {
        for (const item of items || []) {
            if (item.type === "localStorage") return true;
            if (hasLocalStorageObject(item.children || [])) return true;
        }
        return false;
    };
    const localStorageExists = hasLocalStorageObject(objects);
    const childObjectNames = (targetId: string) =>
        (findByIdInTree(objects, targetId)?.obj.children || []).map((child) => child.name || "");

    /** Select an added child synchronously without relying on a stale timeout. */
    const selectAddedChild = (parentId: string, childId: string, scriptCompId?: string) => {
        const findPath = (nodes: RenderObject[], targetId: string, path: string[] = []): string[] | null => {
            for (const node of nodes || []) {
                const nextPath = [...path, node.id];
                if (node.id === targetId) return nextPath;
                const found = findPath(node.children || [], targetId, nextPath);
                if (found) return found;
            }
            return null;
        };
        const path = findPath(objects, parentId) || [parentId];
        setSelectedId(path[0] || parentId);
        setSelectedChildId(childId);
        setSelectedScriptId(scriptCompId || null);
        setExpandedParents((prev) => {
            const next = new Set(prev);
            path.forEach((id) => next.add(id));
            return next;
        });
    };

    const createNodeObject = (existingNames: string[]) => ({
        id: genUniqueId('node'),
        name: createUniqueName("Node", existingNames),
        type: 'node' as any,
        color: '#999999',
        components: [],
        children: [],
        transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0, anchor: "free" },
        visible: true,
    });
    const createLocalStorageObject = (existingNames: string[]) => ({
        id: genUniqueId('storage'),
        name: createUniqueName("localStorage", existingNames),
        type: 'localStorage' as const,
        color: '#666666',
        components: [],
        children: [],
        transform: { x: 0, y: 0, sX: 1, sY: 1, rot: 0, anchor: "free" as const },
        visible: false,
        allowAddComponent: false,
    });
    const createClipObject = (existingNames: string[]) => ({
        id: genUniqueId('clip'),
        name: createUniqueName("Clip", existingNames),
        type: 'clip',
        color: '#4a90e2',
        components: [],
        children: [],
        transform: { x: 0, y: 0, sX: 200, sY: 100, rot: 0, anchor: "free" },
        visible: true,
        allowAddComponent: false,
        clipShape: "rect" as "rect" | "polygon",
        clipInset: 0,
        clipPoints: [],
    });

    const createScrollObject = (existingNames: string[]) => ({
        id: genUniqueId('scroll'),
        name: createUniqueName("Scroll", existingNames),
        type: 'scroll' as const,
        color: '#888888',
        components: [],
        children: [],
        transform: { x: 0, y: 0, sX: 300, sY: 200, rot: 0, anchor: "free" },
        visible: true,
        allowAddComponent: false,
        scroll: {
            x: 0,
            y: 0,
            contentW: 0,
            contentH: 0,
            direction: "both",
            dragScroll: true,
            scrollbar: {
                show: "auto",
                thickness: 8,
                thumbMin: 24,
                color: "#ffffff",
                opacity: 0.6,
                margin: 2,
            },
        },
    });

    const createGridObject = (existingNames: string[]) => ({
        id: genUniqueId('grid'),
        name: createUniqueName("Grid", existingNames),
        type: 'grid' as const,
        color: '#4a90e2',
        components: [],
        children: [],
        transform: { x: 0, y: 0, sX: 300, sY: 200, rot: 0, anchor: "free" },
        visible: true,
        allowAddComponent: false,
        grid: {
            columns: 3,
            cellW: 64,
            cellH: 64,
            gapX: 8,
            gapY: 8,
            align: "start",
        },
    });

    const createParallaxObject = (existingNames: string[]) => ({
        id: genUniqueId('parallax'),
        name: createUniqueName("Parallax", existingNames),
        type: 'parallax' as const,
        color: '#666666',
        components: [],
        children: [],
        transform: { x: 0, y: 0, sX: 1280, sY: 720, rot: 0, anchor: "free" },
        visible: true,
        allowAddComponent: false,
        parallax: {
            factorX: 0.5,
            factorY: 0.5,
        },
    });

    // WIDGET: Joystick — engine wraps a big circle + small circle + a pre-written
    // script into ONE composite object. Parts are normal objects (editable).
    const createJoystickWidget = (existingNames: string[]) =>
        createJoystickWidgetFactory(existingNames, genUniqueId, createUniqueName, collectAllScriptCodes(objects));

    const createBarWidget = (existingNames: string[]) =>
        createBarWidgetFactory(existingNames, genUniqueId, createUniqueName, collectAllScriptCodes(objects));

    const createHpBarWidget = (existingNames: string[]) =>
        createHpBarWidgetFactory(existingNames, genUniqueId, createUniqueName);


    /** Add a root cube. Child creation is deliberately handled separately. */
    const addObject = ()=>{
        setShowAddObjectMenu(false);
        const newObj = createCubeObject(objects.length, collectObjectIds(), rootObjectNames());
        setObjects((prev) => [...prev, newObj]);
        selectRootObject(newObj.id);
        // FIX (P1): Log activity for collaboration awareness.
        if (connected) logActivity("object.add", `Added "${newObj.name}"`, { objectId: newObj.id });
    };
    const addSpriteObject = (assetUrl)=>{
        setShowAddObjectMenu(false);
        setShowAssetSelector(null);
        const newObj = createSpriteObject(objects.length, assetUrl, collectObjectIds(), rootObjectNames());
        setObjects((prev) => [...prev, newObj]);
        selectRootObject(newObj.id);
    };
    const addTextObject = ()=>{
        setShowAddObjectMenu(false);
        const newObj = createTextObject(objects.length, collectObjectIds(), rootObjectNames());
        setObjects((prev) => [...prev, newObj]);
        selectRootObject(newObj.id);
        if (connected) logActivity("object.add", `Added text "${newObj.name}"`, { objectId: newObj.id });
    };
    const addChildTextToTarget = (targetId: string) => {
        if (!findByIdInTree(objects, targetId)) return;
        if (findByIdInTree(objects, targetId)?.obj?.type === "scene") return;
        const newChild = createTextObject(0, collectObjectIds(), childObjectNames(targetId));
        setObjects((prev) => addChildToTree(prev, targetId, newChild));
        selectAddedChild(targetId, newChild.id);
    };
    // Add script-only object — logic sahaja, tanpa visual sprite.
    const addScriptObject = ()=>{
        setShowAddObjectMenu(false);
        const { obj: newObj, scriptCompId } = createScriptObject(
            objects.length,
            collectObjectIds(),
            rootObjectNames(),
        );
        setObjects((prev) => [...prev, newObj]);
        selectRootObject(newObj.id);
        setSelectedScriptId(scriptCompId);
    };
    // SCRIPT BLOCKS (+ Add → Script Blocks): skrip yang TERUS terbuka dalam
    // editor blok gaya Scratch (editorMode: "visual"). Blok disimpan sebagai
    // sumber Python-like dalam `code` — runtime/export tidak berubah.
    const addScriptBlocksObject = ()=>{
        setShowAddObjectMenu(false);
        const { obj: newObj, scriptCompId } = createScriptBlocksObject(
            objects.length,
            collectObjectIds(),
            rootObjectNames(),
        );
        setObjects((prev) => [...prev, newObj]);
        selectRootObject(newObj.id);
        setSelectedScriptId(scriptCompId);
        // Auto-buka editor skrip dalam tab Visual supaya pengguna terus nampak
        // ruang kerja blok (pengalaman Scratch: tambah → mula susun blok).
        setEditingScript({ objId: newObj.id, compId: scriptCompId });
    };
    const addNodeObject = ()=>{
        setShowAddObjectMenu(false);
        const newNode = createNodeObject(rootObjectNames());
        setObjects((prev) => [...prev, newNode]);
        selectRootObject(newNode.id);
    };
    const addLocalStorageObject = ()=>{
        // Silent guard: the disabled Add row is the only feedback needed.
        if (hasLocalStorageObject(objects)) return;
        setShowAddObjectMenu(false);
        const storage = createLocalStorageObject(rootObjectNames()) as RenderObject;
        setObjects((prev) => [...prev, storage]);
        selectRootObject(storage.id);
        setExpandedParents((prev) => new Set(prev).add(storage.id));
        if (connected) logActivity("object.add", `Added inactive storage "${storage.name}"`, { objectId: storage.id });
    };
    // Clip boleh menjadi root atau child. Ia kekal container khas yang tidak
    // menerima component biasa, tetapi children boleh ditambah kepadanya.
    const addClipObject = ()=>{
        setShowAddObjectMenu(false);
        const newClip = createClipObject(rootObjectNames());
        setObjects((prev) => [...prev, newClip]);
        selectRootObject(newClip.id);
        if (connected) logActivity("object.add", `Added clip "${newClip.name}"`, { objectId: newClip.id });
    };
    const addScrollObject = ()=>{
        setShowAddObjectMenu(false);
        const newScroll = createScrollObject(rootObjectNames());
        setObjects((prev) => [...prev, newScroll]);
        selectRootObject(newScroll.id);
        if (connected) logActivity("object.add", `Added scroll "${newScroll.name}"`, { objectId: newScroll.id });
    };
    const addGridObject = ()=>{
        setShowAddObjectMenu(false);
        const newGrid = createGridObject(rootObjectNames());
        setObjects((prev) => [...prev, newGrid]);
        selectRootObject(newGrid.id);
        if (connected) logActivity("object.add", `Added grid "${newGrid.name}"`, { objectId: newGrid.id });
    };
    // TILEMAP (v1.6.0) — satu lapisan petak. transform (x,y) = bucu kiri-atas
    // sel (0,0). Tiada komponen: collision ditanda pada petak dalam palette.
    const createTilemapObject = (existingNames: string[]) => ({
        id: genUniqueId('tilemap'),
        name: createUniqueName("Tilemap", existingNames),
        type: 'tilemap' as const,
        color: '#666666',
        components: [],
        children: [],
        transform: { x: 0, y: 0, sX: 32, sY: 32, rot: 0, anchor: "free" },
        visible: true,
        allowAddComponent: false,
        tilemap: createTilemapData(),
    });
    const addTilemapObject = ()=>{
        setShowAddObjectMenu(false);
        const newMap = createTilemapObject(rootObjectNames()) as unknown as RenderObject;
        setObjects((prev) => [...prev, newMap]);
        selectRootObject(newMap.id);
        if (connected) logActivity("object.add", `Added tilemap "${newMap.name}"`, { objectId: newMap.id });
    };
    /** Kemas kini data tilemap satu objek (root atau anak). Pengemas kini
     *  yang memulangkan rujukan sama = tiada perubahan state. */
    const updateTilemapData = (objectId: string, fn: (data: TilemapData) => TilemapData) => {
        setObjects((prev) => updateObjectInTree(prev, objectId, (o: any) => {
            const cur = o.tilemap && o.tilemap.chunks && o.tilemap.collision ? o.tilemap : normalizeTilemapData(o.tilemap);
            const next = fn(cur);
            return next === o.tilemap ? o : { ...o, tilemap: next };
        }));
    };
    const addParallaxObject = ()=>{
        setShowAddObjectMenu(false);
        const newParallax = createParallaxObject(rootObjectNames());
        setObjects((prev) => [...prev, newParallax]);
        selectRootObject(newParallax.id);
        if (connected) logActivity("object.add", `Added parallax "${newParallax.name}"`, { objectId: newParallax.id });
    };
    // SCENE COMPOSITION (Fasa 1) — tambah Scene Instance (rujukan HIDUP).
    // Rujukan berkitar disekat di sini dengan mesej jelas (ujian penerimaan #6).
    const embeddableScenes = React.useMemo(
      () => listEmbeddableScenes(scenes, activeSceneId),
      [scenes, activeSceneId],
    );
    const addSceneInstanceObject = (sceneId: string) => {
        setShowAddObjectMenu(false);
        const blocked = sceneEmbedBlockReason(scenes, activeSceneId, sceneId);
        if (blocked) { alert(blocked); return; }
        const source = scenes.find((s) => s.id === sceneId);
        if (!source) return;
        const newObj = createSceneInstanceObject(source, collectObjectIds(), rootObjectNames());
        setObjects((prev) => [...prev, newObj]);
        selectRootObject(newObj.id);
        setExpandedParents((prev) => new Set(prev).add(newObj.id));
        if (connected) logActivity("object.add", `Added scene instance "${newObj.name}"`, { objectId: newObj.id });
    };
    const addJoystickWidget = (parentTargetId?: string)=>{
        setShowAddObjectMenu(false);
        // WIDGET ASSETS: ensure the joystick PNGs exist in Resources. They have
        // FIXED ids, so adding another joystick reuses the same images (no
        // duplicates). If the user deleted them from Resources, this re-adds.
        setAssets((prev) => {
            const next = [...prev];
            for (const wa of JOYSTICK_WIDGET_ASSETS) {
                if (!next.some((a) => a.id === wa.id)) {
                    next.push({ id: wa.id, name: wa.name, url: wa.url, isWidgetAsset: true });
                }
            }
            return next;
        });
        // FIX (WIDGET PARENT-TO): follow the SAME "parent to" choice as Add
        // Object — child of the selected object, or root. Widgets used to
        // ignore the destination and always land at the root level.
        if (parentTargetId && findByIdInTree(objects, parentTargetId)) {
            const newJoy = createJoystickWidget(childObjectNames(parentTargetId));
            setObjects((prev) => addChildToTree(prev, parentTargetId, newJoy));
            selectAddedChild(parentTargetId, newJoy.id);
            // Expand the whole widget (Joystick → Knob + Script) so every
            // part — INCLUDING the script object — is visible immediately.
            setExpandedParents((prev) => {
                const next = new Set(prev);
                next.add(newJoy.id);
                (newJoy.children || []).forEach((c: any) => next.add(c.id));
                return next;
            });
            if (connected) logActivity("object.add", `Added joystick "${newJoy.name}"`, { objectId: newJoy.id });
            return;
        }
        const newJoy = createJoystickWidget(rootObjectNames());
        setObjects((prev) => [...prev, newJoy]);
        selectRootObject(newJoy.id);
        // Auto-expand the whole widget (Joystick → Knob + Script) so the
        // script OBJECT is visible in the hierarchy. No auto-open of the
        // script editor — the user can click "Script" to open it.
        setExpandedParents((prev) => {
            const next = new Set(prev);
            next.add(newJoy.id);
            (newJoy.children || []).forEach((c: any) => next.add(c.id));
            return next;
        });
        if (connected) logActivity("object.add", `Added joystick "${newJoy.name}"`, { objectId: newJoy.id });
    };
    const addBarWidget = (parentTargetId?: string)=>{
        setShowAddObjectMenu(false);
        // FIX (WIDGET PARENT-TO): same as Joystick — child or root, following
        // the Add Object destination.
        if (parentTargetId && findByIdInTree(objects, parentTargetId)) {
            const newBar = createBarWidget(childObjectNames(parentTargetId));
            setObjects((prev) => addChildToTree(prev, parentTargetId, newBar));
            selectAddedChild(parentTargetId, newBar.id);
            // Expand the whole widget (Bar → Clip → Fill + Script) so every
            // part — INCLUDING the script object — is visible immediately.
            setExpandedParents((prev) => {
                const next = new Set(prev);
                next.add(newBar.id);
                (newBar.children || []).forEach((c: any) => {
                    next.add(c.id);
                    (c.children || []).forEach((cc: any) => next.add(cc.id));
                });
                return next;
            });
            if (connected) logActivity("object.add", `Added bar "${newBar.name}"`, { objectId: newBar.id });
            return;
        }
        const newBar = createBarWidget(rootObjectNames());
        setObjects((prev) => [...prev, newBar]);
        selectRootObject(newBar.id);
        // Auto-expand the whole widget (Bar → Clip → Fill + Script) so the
        // script OBJECT is visible in the hierarchy. No auto-open of the
        // script editor — the user can click "Script" to open it.
        setExpandedParents((prev) => {
            const next = new Set(prev);
            next.add(newBar.id);
            (newBar.children || []).forEach((c: any) => {
                next.add(c.id);
                (c.children || []).forEach((cc: any) => next.add(cc.id));
            });
            return next;
        });
        if (connected) logActivity("object.add", `Added bar "${newBar.name}"`, { objectId: newBar.id });
    };
    // HP BAR WIDGET — per-object health bar. Best used as a CHILD of an
    // object (e.g. Enemy): the widget's script reads the OWNER's props.hp
    // via relative references (self.parent.parent), so every clone made
    // with create("Enemy", ...) gets its OWN bar + OWN hp. No globals.
    const addHpBarWidget = (parentTargetId?: string)=>{
        setShowAddObjectMenu(false);
        if (parentTargetId && findByIdInTree(objects, parentTargetId)) {
            const newHpBar = createHpBarWidget(childObjectNames(parentTargetId));
            setObjects((prev) => addChildToTree(prev, parentTargetId, newHpBar));
            selectAddedChild(parentTargetId, newHpBar.id);
            // Expand the whole widget (HpBar → Clip → Fill + Script).
            setExpandedParents((prev) => {
                const next = new Set(prev);
                next.add(newHpBar.id);
                (newHpBar.children || []).forEach((c: any) => {
                    next.add(c.id);
                    (c.children || []).forEach((cc: any) => next.add(cc.id));
                });
                return next;
            });
            if (connected) logActivity("object.add", `Added hp bar "${newHpBar.name}"`, { objectId: newHpBar.id });
            return;
        }
        const newHpBar = createHpBarWidget(rootObjectNames());
        setObjects((prev) => [...prev, newHpBar]);
        selectRootObject(newHpBar.id);
        setExpandedParents((prev) => {
            const next = new Set(prev);
            next.add(newHpBar.id);
            (newHpBar.children || []).forEach((c: any) => {
                next.add(c.id);
                (c.children || []).forEach((cc: any) => next.add(cc.id));
            });
            return next;
        });
        if (connected) logActivity("object.add", `Added hp bar "${newHpBar.name}"`, { objectId: newHpBar.id });
    };
    const updateSelectedObject = (updates)=>{
        // Fasa 2: edit pada instance content → per-instance OVERRIDE pada
        // anchor node. Source scene TAK disentuh, instance lain TAK berubah —
        // sema semantik Unity prefab override / Godot instance override.
        // Resolver (resolveSceneInstances) apply patch ni pada setiap view.
        if (virtualSelection) {
            const vs = virtualSelection;
            if (!vs.editable || !vs.srcObjId || !vs.resolved) return;
            const base = vs.resolved as any;
            const mutated = typeof updates === "function" ? (updates as any)(base) : { ...base, ...updates };
            if (!mutated || mutated === base) return;
            // Extract safe override subset (subset resolver): name / color /
            // transform (merge per-key) / props (shallow merge). Components
            // SENGAJA tak boleh override — script/komponen edit kat source
            // scene supaya semua instance kekal live (macam prefab asset).
            const patch: any = {};
            const tDiff: any = {};
            const bt = base.transform || {};
            const mt = mutated.transform || {};
            for (const k of Object.keys(mt)) {
                if ((mt as any)[k] !== (bt as any)[k]) tDiff[k] = (mt as any)[k];
            }
            if (Object.keys(tDiff).length > 0) patch.transform = tDiff;
            if (mutated.name !== base.name) patch.name = mutated.name;
            if (mutated.color !== base.color) patch.color = mutated.color;
            if (JSON.stringify(mutated.props ?? null) !== JSON.stringify(base.props ?? null)) {
                patch.props = { ...(base.props || {}), ...(mutated.props || {}) };
            }
            if (Object.keys(patch).length === 0) return;
            const srcId = vs.srcObjId as string;
            setObjects((prev) => updateObjectInTree(prev, vs.rawAnchorId, (anchor: any) => {
                const cfg = anchor.sceneInstance || { sceneId: (anchor as any).sceneInstance?.sceneId || "" };
                const overrides = { ...(cfg.overrides || {}) };
                const prevPatch = overrides[srcId] || {};
                const merged: any = { ...prevPatch };
                if (patch.name !== undefined) merged.name = patch.name;
                if (patch.color !== undefined) merged.color = patch.color;
                if (patch.props) merged.props = { ...(prevPatch.props || {}), ...patch.props };
                if (patch.transform) merged.transform = { ...(prevPatch.transform || {}), ...patch.transform };
                overrides[srcId] = merged;
                return { ...anchor, sceneInstance: { ...cfg, overrides } };
            }));
            return;
        }
        // Kalau child/nested child selected → update recursive (any depth).
        // Kalau tak → update root object.
        if (selectedChildId) {
            // Recursive update — guna updateObjectInTree yang cari mana-mana depth
            setObjects((prev) => updateObjectInTree(prev, selectedChildId, (c) =>
                typeof updates === "function" ? updates(c) : { ...c, ...updates }
            ));
        } else if (selectedId) {
            setObjects((prev) => updateObjectInTree(prev, selectedId, (o) =>
                typeof updates === "function" ? updates(o) : { ...o, ...updates }
            ));
        }
    };
    const updateTransform = (tUpdates)=>{
        updateSelectedObject((obj)=>{
            // GUARD: skip jika tiada perubahan actual — elak "Maximum update depth exceeded".
            // Bandingkan setiap field dalam tUpdates dengan nilai sedia ada. Kalau semua sama,
            // return obj as-is (no new reference) supaya React tak re-render.
            //
            // LOOP FIX (NaN guard): kalau tUpdates[k] adalah NaN, skip (treat as no change).
            // Sebelum ni: `obj.transform.x !== NaN` sentiasa true (NaN !== NaN), jadi hasChange
            // sentiasa true, dan NaN propagate ke state → DraggableNumber dapat value=NaN →
            // numVal=0 → useEffect jalan → setDisplayVal("0.0") → re-render → effect jalan lagi
            // sebab numVal berubah (dari NaN ke 0) → infinite loop "Maximum update depth exceeded".
            let hasChange = false;
            for (const k in tUpdates) {
              const newVal = (tUpdates as any)[k];
              // Skip NaN values — they're bugs from upstream math, don't propagate.
              if (typeof newVal === "number" && !isFinite(newVal)) continue;
              if ((obj.transform as any)[k] !== newVal) {
                hasChange = true;
                break;
              }
            }
            if (!hasChange) return obj;
            // Strip NaN values from tUpdates sebelum apply, supaya tak corrupt state.
            const cleanUpdates: any = {};
            for (const k in tUpdates) {
              const v = (tUpdates as any)[k];
              if (typeof v === "number" && !isFinite(v)) continue;
              cleanUpdates[k] = v;
            }
            // Sync collision width/height bila object scale (sX/sY) berubah.
            // Ini fix masalah "2 kotak" — collision box (biru) kekal saiz lama
            // lepas user scale objek, jadi nampak macam 2 box bertindih.
            // Selepas fix: collision auto-match object size supaya editor
            // preview == runtime physics behaviour.
            let newComponents = obj.components;
            if (cleanUpdates.sX !== undefined || cleanUpdates.sY !== undefined) {
                // FIX (scale default): was `sX || 50` — a legit scale of 0
                // (or an explicitly small value) wrongly became 50. Use `?? 50`
                // so only undefined/null falls back to the default.
                const oldSX = Math.abs(obj.transform.sX ?? 50);
                const oldSY = Math.abs(obj.transform.sY ?? 50);
                const newSX = Math.abs(cleanUpdates.sX !== undefined ? cleanUpdates.sX : obj.transform.sX);
                const newSY = Math.abs(cleanUpdates.sY !== undefined ? cleanUpdates.sY : obj.transform.sY);
                newComponents = (obj.components || []).map((c)=>{
                    if (c.type !== "collision") return c;
                    const coll = c as CollisionComponent;
                    const offsetClean = Math.abs(coll.offsetX || 0) < 0.001 && Math.abs(coll.offsetY || 0) < 0.001;
                    const matchesOldBox = Math.abs((coll.width || 0) - oldSX) < 0.001 && Math.abs((coll.height || 0) - oldSY) < 0.001;
                    const matchesOldCircle = Math.abs((coll.width || 0) - Math.max(oldSX, oldSY)) < 0.001;
                    // Only auto-sync default collision that still matches object size.
                    // If user adjusted offset/size/points, preserve custom collision.
                    if ((coll.collisionType || "box") === "box" && offsetClean && matchesOldBox) {
                      return { ...coll, width: newSX, height: newSY };
                    }
                    if (coll.collisionType === "circle" && offsetClean && matchesOldCircle) {
                      const d = Math.max(newSX, newSY);
                      return { ...coll, width: d, height: d };
                    }
                    return coll;
                });
            }
            return {
                ...obj,
                transform: {
                    ...obj.transform,
                    ...cleanUpdates
                },
                components: newComponents,
            };
        });
    };
    const duplicateSelected = () => {
        // Both the floating toolbar and long-press menu use the same root/child
        // duplication callbacks so their clone, ID, and naming behavior matches.
        if (editTarget && hasLocalStorageObject([editTarget])) return;
        // Fasa 2: duplicate instance content tak disokong — content dimiliki
        // source scene. (Duplicate SELURUH instance: pilih anchor dulu.)
        if (virtualSelection) return;
        if (selectedChildId) {
            duplicateChild(selectedChildParent?.id || selectedId || "", selectedChildId);
            return;
        }
        if (selectedObj) duplicateRootObject(selectedObj.id);
    };
    const deleteSelected = ()=>{
        // Fasa 2: virtual instance content tak boleh delete/duplicate —
        // dia dimiliki source scene (macam Godot: buang kat scene asal).
        // Tanpa guard ni, Del key pada content virtual akan fallback ke
        // selectedObj (anchor) dan padam SELURUH instance!
        if (virtualSelection) return;
        const deletedName = selectedChild?.name || selectedObj?.name || "object";
        if (selectedChildId) {
            // Delete child
            removeChildFromObject(selectedChildParent?.id || selectedId || "", selectedChildId);
            setSelectedChildId(null);
            setShowDeleteConfirm(false);
            if (connected) logActivity("object.delete", `Deleted "${deletedName}"`);
        } else if (selectedId) {
            setObjects((prev)=>prev.filter((o)=>o.id !== selectedId));
            selectRootObject(null);
            setShowDeleteConfirm(false);
            if (connected) logActivity("object.delete", `Deleted "${deletedName}"`);
        }
    };

    // Fasa 2: buang SEMUA override untuk satu source object pada instance ni
    // — nilai kembali 100% ke source scene (macam "Revert to Prefab" Unity).
    const resetVirtualOverride = () => {
        const vs = virtualSelection;
        if (!vs?.editable || !vs.srcObjId) return;
        setObjects((prev) => updateObjectInTree(prev, vs.rawAnchorId, (anchor: any) => {
            const cfg = anchor.sceneInstance || { sceneId: (anchor as any).sceneInstance?.sceneId || "" };
            const overrides = { ...(cfg.overrides || {}) };
            delete overrides[vs.srcObjId as string];
            return { ...anchor, sceneInstance: { ...cfg, overrides } };
        }));
    };
    // Fasa 2: buka source scene + pilih object asal (macam "Open Prefab"/
    // Godot "Open Base Scene"). Untuk script: compId pada resolved clone =
    // compId source (JSON clone kekal id), jadi editor terus terbuka.
    const openVirtualInSource = (openScriptCompId?: string) => {
        const vs = virtualSelection;
        if (!vs?.sourceSceneId || !vs.srcObjId) return;
        if (vs.sourceSceneId !== activeSceneId) switchScene(vs.sourceSceneId);
        setSelectedId(vs.srcObjId);
        setSelectedChildId(null);
        setSelectedScriptId(openScriptCompId || null);
        setEditingScript(openScriptCompId ? { objId: vs.srcObjId, compId: openScriptCompId } : null);
        if (connected) logActivity("scene.open", `Opened source scene for instance content "${(vs.resolved as any)?.name || vs.srcObjId}"`);
    };

    const requestDeleteObject = (objectId: string) => {
        const found = findByIdInTree(objects, objectId);
        if (!found) return;
        if (found.parent) selectChildObject(objectId);
        else selectRootObject(objectId);
        setShowDeleteConfirm(true);
    };
    const copyObjectById = (objectId: string) => {
        const source = findByIdInTree(objects, objectId)?.obj;
        if (!source) return;
        setObjectClipboard({
            payload: JSON.parse(JSON.stringify(source)) as RenderObject,
            mode: "copy",
        });
    };

    const objectTreeContainsId = (root: RenderObject, targetId: string): boolean =>
        root.id === targetId || (root.children || []).some((child) => objectTreeContainsId(child, targetId));

    const cutObjectById = (objectId: string) => {
        const found = findByIdInTree(objects, objectId);
        if (!found) return;
        setObjectClipboard({
            payload: JSON.parse(JSON.stringify(found.obj)) as RenderObject,
            mode: "cut",
        });
        setObjects((prev) => removeObjectFromTree(prev, objectId));
        if (found.parent) {
            if (selectedChildId && objectTreeContainsId(found.obj, selectedChildId)) {
                selectChildObject(null);
            }
        } else if (selectedId === objectId) {
            selectRootObject(null);
        }
    };

    const copySelected = () => {
        if (editTarget) copyObjectById(editTarget.id);
    };

    const cutSelected = () => {
        if (editTarget) cutObjectById(editTarget.id);
    };

    const pasteClipboardIntoSelected = () => {
        if (!objectClipboard || !editTarget) return;
        pasteAsChild(editTarget.id, objectClipboard.payload, objectClipboard.mode);
    };

    // ====== CHILDREN HIERARCHY ======
    // addChildToObject — tambah child ke parent (root object).
    // Child inherit parent transform. Boleh nested (child punya child).
    const addChildToObject = (parentId: string, childName?: string) => {
        // Fasa 2 guard: scene anchor bukan parent biasa (konsisten paste/drop).
        if (objects.find((o) => o.id === parentId)?.type === "scene") return;
        const newChildId = genUniqueId("c");
        setObjects((prev) => prev.map(o => {
            if (o.id !== parentId) return o;
            const existingChildIds = (o.children || []).map(c => c.id);
            const newChild = createChildObject(childName || `child ${(o.children || []).length + 1}`, existingChildIds);
            // Override id dengan newChildId supaya kita boleh auto-select selepas.
            newChild.id = newChildId;
            newChild.parentId = o.id;
            return addChildToParent(o, newChild);
        }));
        // UPGRADE: Auto-select child baru + expand parent supaya user nampak ia ditambah.
        selectRootObject(parentId);
        setTimeout(() => selectChildObject(newChildId), 0);
        setExpandedParents(prev => { const next = new Set(prev); next.add(parentId); return next; });
    };
    // removeChildFromObject — buang object dari tree (recursive — support any depth).
    // parentId diabaikan; guna childId sahaja untuk cari mana-mana dalam tree.
    const removeChildFromObject = (parentId: string, childId: string) => {
        setObjects((prev) => removeObjectFromTree(prev, childId));
    };
    // ====== HIERARCHY PANEL CALLBACKS ======
    // removeRootObject — delete root object dari scene
    const removeRootObject = (id: string) => {
        setObjects((prev) => prev.filter(o => o.id !== id));
        if (selectedId === id) selectRootObject(null);
    };
    // duplicateRootObject — duplicate root object (deep clone dengan new IDs)
    const duplicateRootObject = (id: string) => {
        const obj = objects.find(o => o.id === id);
        // Duplicating a storage container (or an ancestor containing it) would
        // violate the one-per-scene invariant. Silent no-op by design.
        if (!obj || hasLocalStorageObject([obj])) return;
        const clone = JSON.parse(JSON.stringify(obj)); // deep clone
        // Regenerate semua IDs supaya tak conflict
        const regenIds = (o: any) => {
            o.id = genUniqueId('obj');
            if (o.components) o.components.forEach((c: any) => { c.id = genUniqueId('comp'); });
            if (o.children) o.children.forEach((c: any) => { c.parentId = o.id; regenIds(c); });
        };
        regenIds(clone);
        // Copy/paste setting (Engine Settings): OFF = keep the exact original
        // name, no " copy" suffix, no renaming.
        clone.name = renameCopiedObjects ? `${obj.name} copy` : obj.name;
        if (offsetDuplicatedObjects) {
            clone.transform = {
                ...(clone.transform || {}),
                x: (Number(clone.transform?.x) || 0) + 20,
                y: (Number(clone.transform?.y) || 0) + 20,
            };
        }
        setObjects((prev) => [...prev, clone]);
        selectRootObject(clone.id);
    };
    // pasteAsChild — recursive target support. The old root-only `prev.map`
    // silently failed when localStorage (or any destination) was nested.
    const pasteAsChild = (parentId: string, sourceObj: RenderObject, mode: "copy" | "cut" = "copy") => {
        if (!findByIdInTree(objects, parentId)) return;
        // One localStorage per scene: silently reject a pasted subtree that
        // contains another storage container.
        if (hasLocalStorageObject([sourceObj]) && hasLocalStorageObject(objects)) return;
        // Scene instance anchors are LIVE references — pasting content INTO one
        // would silently "edit" the source scene. Reject like storage above.
        if (findByIdInTree(objects, parentId)?.obj?.type === "scene") return;

        const childObj = JSON.parse(JSON.stringify(sourceObj)) as RenderObject;
        const sourceIds: string[] = [];
        const collectIds = (node: RenderObject) => {
            sourceIds.push(node.id);
            (node.children || []).forEach(collectIds);
        };
        collectIds(childObj);
        const liveIds = new Set(collectObjectIds());
        // Copies always receive fresh IDs. A cut preserves IDs (and script
        // references) unless the object now conflicts with a live scene ID.
        const regenerateIds = mode === "copy" || sourceIds.some((id) => liveIds.has(id));
        const repairTree = (node: any, nextParentId: string | null) => {
            if (regenerateIds) {
                node.id = genUniqueId("obj");
                (node.components || []).forEach((component: any) => {
                    component.id = genUniqueId("comp");
                });
            }
            node.parentId = nextParentId;
            (node.children || []).forEach((child: any) => repairTree(child, node.id));
        };
        repairTree(childObj, parentId);
        // Copy/paste setting (Engine Settings): OFF = the pasted object keeps
        // the source's exact name — no " copy" suffix, no uniqueness rewrite.
        childObj.name = renameCopiedObjects
            ? createUniqueName(
                mode === "copy" ? `${sourceObj.name} copy` : sourceObj.name,
                childObjectNames(parentId),
            )
            : sourceObj.name;
        const pastedId = childObj.id;
        setObjects((prev) => addChildToTree(prev, parentId, childObj));
        setExpandedParents((prev) => new Set(prev).add(parentId));
        selectAddedChild(parentId, pastedId);
        if (mode === "cut") setObjectClipboard(null);
    };
    // reorderRoots — swap root order (drag & drop reorder)
    const reorderRoots = (fromIdx: number, toIdx: number) => {
        setObjects((prev) => {
            const next = [...prev];
            const [moved] = next.splice(fromIdx, 1);
            next.splice(toIdx, 0, moved);
            return next;
        });
    };
    // dropRootToRoot — move root object ke jadi child of target root
    const dropRootToRoot = (dragId: string, targetId: string) => {
        if (dragId === targetId) return;
        const dragObj = objects.find(o => o.id === dragId);
        if (!dragObj) return;
        // Cannot reparent INTO a scene instance anchor (it is a live reference
        // to another scene — its content is not editable from here).
        if (objects.find(o => o.id === targetId)?.type === "scene") return;
        const clone = JSON.parse(JSON.stringify(dragObj)); // deep clone
        clone.parentId = targetId;
        // Regenerate IDs
        const regenIds = (o: any) => {
            o.id = genUniqueId('obj');
            if (o.components) o.components.forEach((c: any) => { c.id = genUniqueId('comp'); });
            if (o.children) o.children.forEach((c: any) => { c.parentId = o.id; regenIds(c); });
        };
        regenIds(clone);
        // Remove dari root, add ke target's children
        setObjects((prev) => {
            const without = prev.filter(o => o.id !== dragId);
            return without.map(o => {
                if (o.id !== targetId) return o;
                return { ...o, children: [...(o.children || []), clone] };
            });
        });
    };
    // updateChild — update object dalam tree by ID (recursive — support any depth).
    // parentId diabaikan; guna childId sahaja.
    const updateChild = (parentId: string, childId: string, updater: (child: RenderObject) => RenderObject) => {
        setObjects((prev) => updateObjectInTree(prev, childId, updater));
    };
    // addChildAsCube — tambah child dengan sprite component (macam createCubeObject tapi sebagai child)
    const addChildAsCube = (parentId: string) => {
        setObjects((prev) => prev.map(o => {
            if (o.id !== parentId) return o;
            const existingChildIds = (o.children || []).map(c => c.id);
            const childName = `child ${(o.children || []).length + 1}`;
            const color = DUMMY_COLORS[(o.children || []).length % DUMMY_COLORS.length];
            const newChild: RenderObject = {
                id: `c${existingChildIds.length + 1}_${Date.now().toString(36).slice(-4)}`,
                name: childName,
                transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free" },
                color,
                components: [{ type: "sprite", id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2,5)}`, color }],
                children: [],
                parentId: o.id,
            };
            return { ...o, children: [...(o.children || []), newChild] };
        }));
    };
    // addChildAsSprite — tambah child dengan sprite + assetUrl
    const addChildAsSprite = (parentId: string, assetUrl: string) => {
        setObjects((prev) => prev.map(o => {
            if (o.id !== parentId) return o;
            const childName = `sprite ${(o.children || []).length + 1}`;
            const newChild: RenderObject = {
                id: `c${(o.children||[]).length + 1}_${Date.now().toString(36).slice(-4)}`,
                name: childName,
                transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free" },
                color: DUMMY_COLORS[(o.children || []).length % DUMMY_COLORS.length],
                components: [{ type: "sprite", id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2,5)}`, assetUrl }],
                children: [],
                parentId: o.id,
            };
            return { ...o, children: [...(o.children || []), newChild] };
        }));
    };
    // addChildAsScript — tambah child dengan script component
    const addChildAsScript = (parentId: string) => {
        setObjects((prev) => prev.map(o => {
            if (o.id !== parentId) return o;
            const scriptCompId = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2,5)}`;
            const newChild: RenderObject = {
                id: `c${(o.children||[]).length + 1}_${Date.now().toString(36).slice(-4)}`,
                name: `script ${(o.children || []).length + 1}`,
                transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free" },
                color: DUMMY_COLORS[(o.children || []).length % DUMMY_COLORS.length],
                components: [{ type: "script", id: scriptCompId, name: "New Script", nodes: [], wires: [], localVars: [], useCode: true, editorMode: "code", code: "" }],
                children: [],
                parentId: o.id,
            };
            return { ...o, children: [...(o.children || []), newChild] };
        }));
    };

    // ===== Nested child support (recursive — unlimited depth) =====
    // All child add paths now use unique sibling names and the same immediate
    // selection flow. Duplicate names previously broke `parent.child` scripts.
    const addChildCubeToTarget = (targetId: string) => {
        if (!findByIdInTree(objects, targetId)) return;
        // Fasa 2 guard: anchor scene instance bukan parent biasa — content
        // datang dari source scene (konsisten dengan paste/drop guard).
        if (findByIdInTree(objects, targetId)?.obj?.type === "scene") return;
        const color = DUMMY_COLORS[Math.floor(Math.random() * DUMMY_COLORS.length)];
        const newChild: RenderObject = {
            id: genUniqueId("c"),
            name: createUniqueName("child", childObjectNames(targetId)),
            transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free" },
            color,
            components: [{ type: "sprite", id: genUniqueId("comp"), color }],
            children: [],
        };
        setObjects((prev) => addChildToTree(prev, targetId, newChild));
        selectAddedChild(targetId, newChild.id);
    };

    const addChildScriptToTarget = (targetId: string) => {
        if (!findByIdInTree(objects, targetId)) return;
        // Fasa 2 guard: anchor scene instance bukan parent biasa — content
        // datang dari source scene (konsisten dengan paste/drop guard).
        if (findByIdInTree(objects, targetId)?.obj?.type === "scene") return;
        const scriptCompId = genUniqueId("comp");
        const newChild: RenderObject = {
            id: genUniqueId("c"),
            name: createUniqueName("script", childObjectNames(targetId)),
            transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free" },
            color: DUMMY_COLORS[Math.floor(Math.random() * DUMMY_COLORS.length)],
            components: [{ type: "script", id: scriptCompId, name: "New Script", nodes: [], wires: [], localVars: [], useCode: true, editorMode: "code", code: "" }],
            children: [],
        };
        setObjects((prev) => addChildToTree(prev, targetId, newChild));
        selectAddedChild(targetId, newChild.id, scriptCompId);
    };

    // SCRIPT BLOCKS sebagai child — sama seperti addChildScriptToTarget tetapi
    // editorMode "visual" (blok Scratch) dan editor terus terbuka.
    const addChildScriptBlocksToTarget = (targetId: string) => {
        if (!findByIdInTree(objects, targetId)) return;
        if (findByIdInTree(objects, targetId)?.obj?.type === "scene") return;
        const scriptCompId = genUniqueId("comp");
        const newChild: RenderObject = {
            id: genUniqueId("c"),
            name: createUniqueName("script", childObjectNames(targetId)),
            transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free" },
            color: DUMMY_COLORS[Math.floor(Math.random() * DUMMY_COLORS.length)],
            components: [{ type: "script", id: scriptCompId, name: "New Script Blocks", nodes: [], wires: [], localVars: [], useCode: true, editorMode: "visual", code: "" }],
            children: [],
        };
        setObjects((prev) => addChildToTree(prev, targetId, newChild));
        selectAddedChild(targetId, newChild.id, scriptCompId);
        setEditingScript({ objId: newChild.id, compId: scriptCompId });
    };

    const addChildSpriteToTarget = (targetId: string, assetUrl: string) => {
        if (!findByIdInTree(objects, targetId)) return;
        // Fasa 2 guard: anchor scene instance bukan parent biasa — content
        // datang dari source scene (konsisten dengan paste/drop guard).
        if (findByIdInTree(objects, targetId)?.obj?.type === "scene") return;
        const newChild: RenderObject = {
            id: genUniqueId("c"),
            name: createUniqueName("sprite", childObjectNames(targetId)),
            transform: { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free" },
            color: DUMMY_COLORS[Math.floor(Math.random() * DUMMY_COLORS.length)],
            components: [{ type: "sprite", id: genUniqueId("comp"), assetUrl }],
            children: [],
        };
        setObjects((prev) => addChildToTree(prev, targetId, newChild));
        selectAddedChild(targetId, newChild.id);
    };

    const addChildNodeToTarget = (targetId: string) => {
        if (!findByIdInTree(objects, targetId)) return;
        // Fasa 2 guard: anchor scene instance bukan parent biasa — content
        // datang dari source scene (konsisten dengan paste/drop guard).
        if (findByIdInTree(objects, targetId)?.obj?.type === "scene") return;
        const newChild = createNodeObject(childObjectNames(targetId)) as RenderObject;
        setObjects((prev) => addChildToTree(prev, targetId, newChild));
        selectAddedChild(targetId, newChild.id);
    };

    const addChildLocalStorageToTarget = (targetId: string) => {
        // Silent no-op if one already exists anywhere in this scene.
        if (hasLocalStorageObject(objects) || !findByIdInTree(objects, targetId)) return;
        const storage = createLocalStorageObject(childObjectNames(targetId)) as RenderObject;
        setObjects((prev) => addChildToTree(prev, targetId, storage));
        selectAddedChild(targetId, storage.id);
        setExpandedParents((prev) => new Set(prev).add(storage.id));
    };

    const addChildClipToTarget = (targetId: string) => {
        if (!findByIdInTree(objects, targetId)) return;
        // Fasa 2 guard: anchor scene instance bukan parent biasa — content
        // datang dari source scene (konsisten dengan paste/drop guard).
        if (findByIdInTree(objects, targetId)?.obj?.type === "scene") return;
        const newChild = createClipObject(childObjectNames(targetId)) as RenderObject;
        setObjects((prev) => addChildToTree(prev, targetId, newChild));
        selectAddedChild(targetId, newChild.id);
    };
    const addChildScrollToTarget = (targetId: string) => {
        if (!findByIdInTree(objects, targetId)) return;
        // Fasa 2 guard: anchor scene instance bukan parent biasa — content
        // datang dari source scene (konsisten dengan paste/drop guard).
        if (findByIdInTree(objects, targetId)?.obj?.type === "scene") return;
        const newChild = createScrollObject(childObjectNames(targetId)) as RenderObject;
        setObjects((prev) => addChildToTree(prev, targetId, newChild));
        selectAddedChild(targetId, newChild.id);
    };
    const addChildGridToTarget = (targetId: string) => {
        if (!findByIdInTree(objects, targetId)) return;
        // Fasa 2 guard: anchor scene instance bukan parent biasa — content
        // datang dari source scene (konsisten dengan paste/drop guard).
        if (findByIdInTree(objects, targetId)?.obj?.type === "scene") return;
        const newChild = createGridObject(childObjectNames(targetId)) as RenderObject;
        setObjects((prev) => addChildToTree(prev, targetId, newChild));
        selectAddedChild(targetId, newChild.id);
    };
    const addChildTilemapToTarget = (targetId: string) => {
        if (!findByIdInTree(objects, targetId)) return;
        if (findByIdInTree(objects, targetId)?.obj?.type === "scene") return;
        const newChild = createTilemapObject(childObjectNames(targetId)) as unknown as RenderObject;
        setObjects((prev) => addChildToTree(prev, targetId, newChild));
        selectAddedChild(targetId, newChild.id);
    };
    const addChildParallaxToTarget = (targetId: string) => {
        if (!findByIdInTree(objects, targetId)) return;
        // Fasa 2 guard: anchor scene instance bukan parent biasa — content
        // datang dari source scene (konsisten dengan paste/drop guard).
        if (findByIdInTree(objects, targetId)?.obj?.type === "scene") return;
        const newChild = createParallaxObject(childObjectNames(targetId)) as RenderObject;
        setObjects((prev) => addChildToTree(prev, targetId, newChild));
        selectAddedChild(targetId, newChild.id);
    };
    // duplicateChild — clone object dengan ID baru + component IDs unik (recursive — support any depth).
    // parentId diabaikan; guna childId sahaja untuk cari mana-mana dalam tree.
    const duplicateChild = (parentId: string, childId: string) => {
        setObjects((prev) => {
            const found = findByIdInTree(prev, childId);
            if (!found) return prev;
            const child = found.obj;
            if (hasLocalStorageObject([child])) return prev;
            const actualParent = found.parent;
            const actualParentId = actualParent ? actualParent.id : null;
            // Deep clone dengan recursive ID regeneration + correct parentId chain.
            const cloneObject = (obj: RenderObject, isRoot: boolean, newParentId: string | null): RenderObject => {
                const newId = genUniqueId("c");
                const newComp = (obj.components || []).map((c: any) => ({ ...c, id: genUniqueId("comp") }));
                const newChildren = (obj.children || []).map((c: any) => cloneObject(c, false, newId));
                return {
                    ...obj,
                    id: newId,
                    name: isRoot
                        ? (renameCopiedObjects ? `${obj.name} (Copy)` : obj.name)
                        : obj.name,
                    components: newComp,
                    children: newChildren,
                    parentId: newParentId,
                    transform: isRoot
                        ? {
                            ...obj.transform,
                            x: (obj.transform.x || 0) + (offsetDuplicatedObjects ? 20 : 0),
                            y: (obj.transform.y || 0) + (offsetDuplicatedObjects ? 20 : 0),
                          }
                        : { ...obj.transform },
                };
            };
            const clone = cloneObject(child, true, actualParentId);
            if (actualParentId) {
                // Add to parent (recursive)
                return addChildToTree(prev, actualParentId, clone);
            } else {
                // Child was root — add as new root
                return [...prev, clone];
            }
        });
    };
    // Variable add/update UI telah dibuang — script create variables sendiri
    // via set_var("name", value) masa runtime. variables state masih wujud
    // untuk load saved data & initialize globals bila run.
    // ---------------------------------------------------------------
    // SCRIPT RUNNER — extract ke useScriptRunner hook supaya senang debug.
    // runNode + executeScripts logic kini di /src/lib/useScriptRunner.ts
    // ---------------------------------------------------------------
    const { runNode, executeScripts, clearCompileCache, scriptTasksRef, processPendingScriptTasks, processStreamQueue } = useScriptRunner({
        runStateRef,
        objects,
        scenes,
        assets,
        animationClips,
        localization: gameSettings.localization,
        setRunObjects,
        setDebugLogs,
        setResolutionMode: setRunResolutionMode,
    });
    const updateTouchGlobals = (e, prefix)=>{
        if (runCanvasRef.current) {
            const rect = runCanvasRef.current.getBoundingClientRect();
            // Canvas saiznya TETAP = logicalSize (1280×720). Uniform scale.
            const ls = logicalSize;
            const actualScaleX = rect.width / ls.w;
            const actualScaleY = rect.height / ls.h;
            const screenX = (e.clientX - rect.left) / actualScaleX - (ls.w / 2);
            const screenY = (e.clientY - rect.top) / actualScaleY - (ls.h / 2);
            let x = screenX;
            let y = screenY;
            const cam = runStateRef.current.camera;
            x = x + cam.x;
            y = y + cam.y;
            // MULTI-TOUCH: track EVERY active finger in g._touches keyed by
            // pointerId. Scripts can read a SPECIFIC finger's position via
            // g._touches[g.joy_tid].x — no more "joystick jumps to the last
            // finger that touched the screen" bug.
            //   touch_id   = pointerId of THIS event (down/move/up)
            //   touch_count = how many fingers are currently down
            const g: any = runStateRef.current.globals;
            const pointerId = (e as any).pointerId ?? 1;
            if (!g._touches || typeof g._touches !== "object") g._touches = {};
            if (prefix === "touchdown") {
                g._touches[pointerId] = { x, y, screen_x: screenX, screen_y: screenY };
            } else if (prefix === "touchmove") {
                // Only update if this pointer is already tracked. A stray move
                // for a pointer that was never pressed shouldn't pollute the map.
                if (g._touches[pointerId]) {
                    g._touches[pointerId] = { x, y, screen_x: screenX, screen_y: screenY };
                }
            } else if (prefix === "touchup") {
                delete g._touches[pointerId];
            }
            // IMPORTANT: set BOTH g.touch_id (the value scripts read via
            // g.touch_id) AND g._currentTouchId (a fallback some scripts use).
            // The script engine's "g.X" path returns ctx.globals[X] directly,
            // so if we only set _currentTouchId, then g.touch_id returns
            // undefined and the per-finger guard `g.touch_id != g.JOYV_tid`
            // breaks (both sides undefined, comparison false, every move
            // event activates every active joystick — the multi-touch bug).
            g.touch_id = pointerId;
            g._currentTouchId = pointerId;
            g.touch_count = Object.keys(g._touches).length;
            runStateRef.current.globals[`${prefix}_x`] = x;
            runStateRef.current.globals[`${prefix}_y`] = y;
            runStateRef.current.globals[`${prefix}_screen_x`] = screenX;
            runStateRef.current.globals[`${prefix}_screen_y`] = screenY;
            (runStateRef.current.globals as any)._lastTouchX = x;
            (runStateRef.current.globals as any)._lastTouchY = y;
            (runStateRef.current.globals as any)._lastTouchScreenX = screenX;
            (runStateRef.current.globals as any)._lastTouchScreenY = screenY;
            // Map prefix to touchType untuk code mode
            let touchType = "tap";
            if (prefix === "touchdown") touchType = "down";
            else if (prefix === "touchmove") touchType = "move";
            else if (prefix === "touchup") touchType = "up";
            (runStateRef.current.globals as any)._lastTouchType = touchType;
            if (prefix === "touchdown") {
                runStateRef.current.globals['last_touch_x'] = x;
                runStateRef.current.globals['last_touch_y'] = y;
                runStateRef.current.globals['last_touch_screen_x'] = screenX;
                runStateRef.current.globals['last_touch_screen_y'] = screenY;
                runStateRef.current.globals['_touchdownX'] = x;
                runStateRef.current.globals['_touchdownY'] = y;
                runStateRef.current.globals['_touchdownScreenX'] = screenX;
                runStateRef.current.globals['_touchdownScreenY'] = screenY;
            } else if (prefix === "touchmove") {
                runStateRef.current.globals['touchdelta_x'] = x - (runStateRef.current.globals['last_touch_x'] ?? x);
                runStateRef.current.globals['touchdelta_y'] = y - (runStateRef.current.globals['last_touch_y'] ?? y);
                runStateRef.current.globals['touchdelta_screen_x'] = screenX - (runStateRef.current.globals['last_touch_screen_x'] ?? screenX);
                runStateRef.current.globals['touchdelta_screen_y'] = screenY - (runStateRef.current.globals['last_touch_screen_y'] ?? screenY);
                runStateRef.current.globals['last_touch_x'] = x;
                runStateRef.current.globals['last_touch_y'] = y;
                runStateRef.current.globals['last_touch_screen_x'] = screenX;
                runStateRef.current.globals['last_touch_screen_y'] = screenY;
            }
        }
    };
    const normalizeKeyName = (key: string) => {
        const k = String(key || "").toLowerCase();
        const aliases: Record<string, string> = {
            " ": "space",
            "spacebar": "space",
            "arrowleft": "left",
            "arrowright": "right",
            "arrowup": "up",
            "arrowdown": "down",
            "escape": "esc",
            "control": "ctrl",
        };
        return (aliases[k] || k).replace(/[^a-z0-9_]/g, "_");
    };
    useEffect(() => {
        if (previewMode === "edit") return;
        const ensureMaps = () => {
            const g: any = runStateRef.current.globals;
            g._keysDown = g._keysDown || {};
            g._keysPressed = g._keysPressed || {};
            g._keysReleased = g._keysReleased || {};
            return g;
        };
        const onKeyDown = (e: KeyboardEvent) => {
            const g = ensureMaps();
            const key = normalizeKeyName(e.key);
            const wasDown = !!g._keysDown[key];
            g._keysDown[key] = true;
            g[`key_${key}`] = true;
            g._lastKeyName = key;
            g._lastKeyRaw = e.key;
            g._lastKeyType = "down";
            if (!wasDown && !e.repeat) {
                g._keysPressed[key] = true;
                executeScripts("event_key", undefined, undefined, key);
            }
        };
        const onKeyUp = (e: KeyboardEvent) => {
            const g = ensureMaps();
            const key = normalizeKeyName(e.key);
            g._keysDown[key] = false;
            g[`key_${key}`] = false;
            g._keysReleased[key] = true;
            g._lastKeyName = key;
            g._lastKeyRaw = e.key;
            g._lastKeyType = "up";
            executeScripts("event_key", undefined, undefined, key);
        };
        window.addEventListener("keydown", onKeyDown);
        window.addEventListener("keyup", onKeyUp);
        return () => {
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("keyup", onKeyUp);
        };
    }, [previewMode, executeScripts]);

    // Production mobile/browser behavior: pause automatically when the app is
    // backgrounded. Resume remains an explicit user action to avoid surprising
    // physics/audio jumps after returning from a call or lock screen.
    // EXCEPTION (playOnly): the pause button is HIDDEN in playOnly mode
    // (GameHub Play / /play export pipeline), so an auto-pause there would
    // leave the player STUCK on the PAUSED overlay with no way to resume
    // (Android back exits instead). In playOnly we auto-resume when the
    // document becomes visible again — backgrounding freezes the loop, so
    // the game simply continues from where it left off.
    useEffect(() => {
        if (previewMode === "edit") return;
        const onVisibilityChange = () => {
            if (document.hidden) {
                if (runStateRef.current.isStopped || runStateRef.current.isPaused) return;
                runStateRef.current.isPaused = true;
                setIsRuntimePaused(true);
                executeScripts("event_pause");
            } else if (playOnly && runStateRef.current.isPaused && !runStateRef.current.isStopped) {
                runStateRef.current.isPaused = false;
                setIsRuntimePaused(false);
                executeScripts("event_resume");
            }
        };
        document.addEventListener("visibilitychange", onVisibilityChange);
        return () => document.removeEventListener("visibilitychange", onVisibilityChange);
    }, [previewMode, playOnly, executeScripts]);

    // ---- Selection preservation across run/stop ----
    // handleRun clears selection (so editor doesn't show stale highlight while
    // game is running). We save the pre-run selection so handleStopRun can
    // restore it — this means "Add Node" after stop still creates a CHILD of
    // the previously-selected object, not a new root.
    const preRunSelectionRef = useRef<{ id: string | null; childId: string | null }>({ id: null, childId: null });

    const handleRun = async (mode)=>{
        if (runBootTimerRef.current !== null) {
            clearTimeout(runBootTimerRef.current);
            runBootTimerRef.current = null;
        }
        const sessionSeq = ++runSessionSeqRef.current;
        // Warm up the Box2D C++ (WASM) physics module — non-blocking; the
        // first frames without it simply skip simulation until it arrives.
        void ensureBox2DReady();
        // DUNIA FIZIK SEGAR setiap Run (v1.5.11): modul fizik hidup sepanjang
        // sesi editor, jadi badan + wheel joint dari Run sebelumnya dahulu
        // DIGUNA SEMULA — had tayar yang baru disunting di Inspector tak
        // berkuat kuasa sehingga halaman dimuat semula. Reset di sini murah
        // (badan dibina semula pada step pertama, sama seperti Run pertama).
        try { resetPhysicsWorld(); } catch { /* modul belum dimuat — tiada apa perlu direset */ }
        // PLAY-LIKE-EXPORT: RUN builds the REAL export package (same zip as
        // Export Package) and plays it through /play?local=blob — the exact
        // same loading path an exported game takes. This surfaces export-only
        // bugs BEFORE shipping. Exit via ESC / Android back (no Exit button).
        // DEBUG RUN keeps the fast in-editor runtime (with console) for
        // quick iteration. playOnly (the /play route itself) uses the normal
        // runtime — it IS the export pipeline already.
        if (mode === "run" && !playOnly) {
            if (buildingPlayExport || playExportSrc) return;
            setBuildingPlayExport(true);
            try {
                const url = await openPlayExportSession(buildProjectSnapshot());
                if (url) {
                    setPlayExportSrc(url);
                    setTutorialRunCount((c) => c + 1);
                }
            } catch (e) {
                console.error("Play (export) failed", e);
                alert(`Play (export) failed: ${e instanceof Error ? e.message : String(e)}`);
            } finally {
                setBuildingPlayExport(false);
            }
            return;
        }
        // Use the logical resolution immediately; do not wait for the editor
        // preview state to catch up after a resolution change.
        const runLogicalSize = getLogicalSizeForMode(resolutionMode);
        setRunResolutionMode(resolutionMode);
        setLogicalSize(runLogicalSize);
        // Never reuse dimensions from a previous fullscreen/run session.
        runDeviceSizeRef.current = null;

        // FIX (DISPLAY MODE SIGNAL): When entering Run mode, signal Android
        // to apply the GAME's display mode (not the editor's). This talks
        // to Android's window insets permission system via FullscreenPlugin
        // — NOT JS-added black bg. On web, this is a no-op (CSS handles it).
        // - gameSettings.displayMode === "cover" → edge-to-edge (no inset)
        // - gameSettings.displayMode === "fit"   → respect-cutout (Android inset)
        try {
          const { signalGameDisplayMode } = await import("@/lib/runtime/displayMode");
          await signalGameDisplayMode(gameSettings.displayMode);
        } catch (err) {
          console.warn("[runtime] Failed to signal display mode:", err);
        }

        // Build an immutable runtime scene registry BEFORE any React state update.
        // The pure bootstrap module is shared with future standalone export tests.
        const runtimeScenes = buildRuntimeSceneRegistry(scenes, activeSceneId, objects, variables);
        // FIX (RUN SCENE): Startup scene dari Game Settings HANYA berlaku untuk
        // run Play (export) — export build memang baca startupSceneId. Run dalam
        // engine (DEBUG RUN / play editor) mesti mula pada scene yang sedang
        // diedit supaya senang test scene lain tanpa terlompat ke default scene.
        const runtimeInitialScene = selectRuntimeStartupScene(
            runtimeScenes,
            playOnly ? gameSettings.startupSceneId : undefined,
            activeSceneId,
        );
        if (!runtimeInitialScene) {
            console.error("Cannot start game: project has no scene.");
            return;
        }
        // SCENE COMPOSITION (Fasa 1): expand scene instances (live references)
        // BEFORE the runtime clone — embedded scenes come alive with their
        // scripts, and every expanded object is tagged _instanceOf/_instanceId
        // (same provenance pattern as _streamedFrom).
        const instanceResolution = resolveSceneInstances(
            runtimeScenes as any,
            runtimeInitialScene.id,
            (runtimeInitialScene.objects || []) as any,
        );
        const runtimeObjectState = buildRuntimeObjectState(instanceResolution.objects as any);
        const runtimeObjects = runtimeObjectState.objects;
        const runtimeVariables = runtimeInitialScene.variables || [];
        const runtimeLocalization = normalizeGameLocalization(gameSettings.localization);
        const browserLocale = typeof navigator !== "undefined" ? navigator.language : undefined;
        const runtimeLocale = resolveInitialGameLocale(runtimeLocalization, browserLocale);
        const runtimeStoragePrefix = createStoragePrefix(gameSettings.packageName, project.id);

        // Sync current editing state before running
        setScenes((prev)=>{
            const next = [
                ...prev
            ];
            const activeIdx = next.findIndex((s)=>s.id === activeSceneId);
            if (activeIdx !== -1) {
                next[activeIdx] = {
                    ...next[activeIdx],
                    objects: [
                        ...objects
                    ],
                    variables: [
                        ...variables
                    ]
                };
            }
            return next;
        });
        setDebugLogs(instanceResolution.errors.map((err) => ({
            type: "error" as const,
            msg: err.kind === "cycle" || err.kind === "self"
                ? `Scene instance blocked: circular reference to scene "${err.sceneId}" — instance "${err.instanceId}" stays empty.`
                : err.kind === "missing"
                ? `Scene instance "${err.instanceId}" is empty: scene "${err.sceneId}" not found.`
                : `Scene instance "${err.instanceId}" blocked: scene nesting too deep.`,
        })));
        setRuntimeErrors([]);
        // CLEAR COMPILE CACHE — pastikan tak ada stale bytecode dari run sebelum ni.
        // Fix bug: user edit code → run lagi → variable lama masih jalan sebab cached bytecode.
        clearCompileCache();
        // Request fullscreen — bila ada dalam iframe (z-web preview),
        // requestFullscreen() mungkin gagal atau block. Jangan biar error
        // stop flow; wrapper preview dah `fixed inset-0` jadi akan fill
        // seluruh viewport penuh walaupun fullscreen device tak berfungsi.
        // Selain itu, requestFullscreen perlu `allowfullscreen` attribute
        // pada parent iframe.
        try {
            const elem = document.documentElement;
            if (elem.requestFullscreen && !document.fullscreenElement) {
                await elem.requestFullscreen().catch(() => {});
            }
            // Orientation lock ikut resolutionMode. Bila gagal (desktop
            // browser tanpa orientation API, atau iframe), abaikan —
            // stretch-to-fill akan handle scaling anyway.
            const orient = resolutionMode === "portrait" ? "portrait" : "landscape";
            if ("orientation" in screen && (screen.orientation as any)?.lock) {
                await (screen.orientation as any).lock(orient).catch(() => {});
            }
        } catch (e) {
            console.warn("Fullscreen/Orientation lock failed:", e);
        }
        // Abort if Stop or a newer Run superseded this async startup while awaiting fullscreen/orientation.
        if (runSessionSeqRef.current !== sessionSeq) return;
        setIsRuntimePaused(false);
        runStateRef.current = {
            globals: {
              ...buildRuntimeGlobals(runtimeVariables, runtimeLocale, runtimeInitialScene),
              resolution_mode: resolutionMode,
            },
            // RAM persists across scene changes during this Play session, but
            // correctly resets when a brand-new Run starts.
            globalRAM: {},
            locals: runtimeObjectState.locals,
            objects: runtimeObjects,
            inactiveObjects: runtimeObjectState.inactiveObjects,
            runtimeScenes,
            activeSceneId: runtimeInitialScene.id,
            pendingSceneLoad: null,
            isChangingScene: false,
            localization: runtimeLocalization,
            activeLocale: runtimeLocale,
            storagePrefix: runtimeStoragePrefix,
            velocities: runtimeObjectState.velocities,
            camera: {
                x: 0,
                y: 0,
                targetId: null,
                smooth: 0,
                offsetX: 0,
                offsetY: 0,
                deadzone: 0,
                _shakeOffsetX: 0,
                _shakeOffsetY: 0,
            },
            // FIX BUG: typewriters & cameraShake MESTI di-init di sini supaya
            // reference kekal antara script execution dan physics tick.
            // Sebelum ni, ctx.typewriters dibuat fresh setiap script run →
            // state hilang → typewriter tak pernah jalan!
            typewriters: {},
            cameraShake: { intensity: 0, until: 0 },
            physicsContactKeys: new Set(),
            physicsContactMap: new Map(),
            physicsContacts: [],
            // debugVars — untuk print_debug() function. Di-render di TOP console.
            debugVars: {},
            createdIds: [],
            prevErrorSig: "",
            // ERROR REPORTER — init fresh each Run. Wired into ctx via useScriptRunner.
            // _allObjectNames/_allSoundNames populate suggestions ("did you mean...").
            runtimeErrors: [],
            _allObjectNames: (() => {
              // Collect SEMUA object names (root + nested child, any depth) untuk
              // "did you mean" suggestions. Lightweight — O(n) sekali je on Run start.
              // BUG FIX: previously `walk(sceneObjects)` — `sceneObjects` tidak pernah
              // didefinisikan dalam scope, jadi Run crash dengan ReferenceError bila
              // ada bug dalam Python script. Gunakan `objects` (React state) yang
              // dah di-clone deep ke runStateRef.current.objects di atas.
              const names: string[] = [];
              const walk = (arr: any[]) => {
                for (const o of arr || []) {
                  if (o.name) names.push(o.name);
                  if (o.children) walk(o.children);
                }
              };
              walk(runtimeObjects);
              walk(runtimeObjectState.inactiveObjects);
              return names;
            })(),
            _allSoundNames: assets.filter((a: any) => a.url?.startsWith("data:audio")).map((a: any) => a.name),
            // Scene streaming — fresh reset each Run.
            streamSceneQueue: [],
            loadingProgress: {},
            streamCompleted: [],
            streamSessionId: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, 
            // FIX VARIABLE LAMA BUG: Clear semua stale state dari run sebelum ni.
            // Sebelum ni globalRAM di-preserve → data lama leak ke run baru.
            // Sekarang: full reset pada setiap Run.
            // globalRAM dikosongkan juga — user kena re-save kalau nak persist.
            isPaused: false,
            isStopped: false,
            runningScripts: new Set(),
            // FIX (FPS=0 BUG PART 2): `state.running` REQUIRED oleh runTick
            // (loop.ts:103) — bila undefined/false, tick return early dengan
            // `advanced: false`, jadi FPS kekal 0 walaupun rAF jalan.
            // Editor sebelum ni tak set ni sebab historically editor pakai
            // isStopped boolean terbalik. Sekarang shared kernel expect
            // `running: true` untuk proceed.
            running: true,
        };
        // Anchors are intentionally NOT baked here. RunPreview has not mounted
        // yet, so there is no reliable viewport measurement at this point.
        // The useLayoutEffect above performs the first bake against the actual
        // wrapper rect before the first visible frame.
        const initAnimationsRecursive = (obj: any) => {
            (obj.components || []).forEach((comp: any) => {
                if (comp.type === "animation") {
                    comp._idx = 0;
                    comp._lastTime = 0;
                    comp._elapsed = 0;
                    comp._finished = false;
                    comp._finishEventSent = false;
                    comp.playing = !!(comp.autoplay && comp.clipId);
                }
            });
            (obj.children || []).forEach((child: any) => initAnimationsRecursive(child));
        };
        runStateRef.current.objects.forEach((obj: any) => initAnimationsRecursive(obj));

        // Clear semua touch globals yang mungkin leak dari run sebelum ni
        runStateRef.current.globals._lastTouchType = "";
        runStateRef.current.globals._lastTouchX = 0;
        runStateRef.current.globals._lastTouchY = 0;
        runStateRef.current.globals._touchdownX = 0;
        runStateRef.current.globals._touchdownY = 0;
        runStateRef.current.globals._eventTargetName = "";
        runStateRef.current.globals._eventTargetId = "";
        // MULTI-TOUCH: reset per-finger tracking. Any lingering fingers from
        // the previous run (e.g. user pressed Stop while still touching) must
        // not bleed into the new run.
        runStateRef.current.globals._touches = {};
        runStateRef.current.globals._currentTouchId = 0;
        runStateRef.current.globals.touch_id = 0;
        runStateRef.current.globals.touch_count = 0;
        // Locals and velocities were prepared recursively by buildRuntimeObjectState().
        if (playOnly && mode === "run") {
            // Run baharu: runtime belum sedia — SplashOverlay menunggu bendera/event.
            try { (window as any).__APPLET_READY__ = false; } catch {}
            setRunSplashActive(true);
        }
        setPreviewMode(mode);
        setRunObjects([
            ...runStateRef.current.objects
        ]);
        if (mode === "run") setTutorialRunCount((c) => c + 1);
        // Save current selection so we can restore it after stop.
        // Without this, "Add Node" after stop creates a ROOT node instead of a
        // child of whatever was selected before run.
        preRunSelectionRef.current = { id: selectedId, childId: selectedChildId };
        selectRootObject(null);
        if (runBootTimerRef.current !== null) {
            clearTimeout(runBootTimerRef.current);
            runBootTimerRef.current = null;
        }
        runBootTimerRef.current = setTimeout(()=>{
            runBootTimerRef.current = null;
            // Ignore stale boot timer if Stop or a newer Run started before it fired.
            if (runStateRef.current.isStopped || runSessionSeqRef.current !== sessionSeq) return;
            // __init__ jalan PERTAMA — top-level assignments (g.Obj = "player", dll)
            executeScripts("__init__");
            executeScripts("event_run");
            executeScripts("event_load");
            executeScripts("event_scene_enter");
            // SPLASH RUN-PARITY: runtime playOnly dah siap boot — isyarat
            // "applet:ready" (event sama yang export runtime dispatch) supaya
            // SplashOverlay fade-out serentak dengan gelagat APK.
            if (playOnly && !runStateRef.current.isStopped && runSessionSeqRef.current === sessionSeq) {
                try { (window as any).__APPLET_READY__ = true; } catch {}
                try { window.dispatchEvent(new CustomEvent("applet:ready")); } catch {}
            }
        }, 10);
    };

    // ------------------------------------------------------------------
    // PLAY-ONLY AUTO-START (GameHub Play / /play route)
    // ------------------------------------------------------------------
    // When `playOnly` is true (GameHub Play iframe via /play route), the editor
    // UI is never shown — we go straight to Run mode. But `handleRun` still
    // needs to be called explicitly to bootstrap the runtime state
    // (runStateRef.current.objects, globals, scene registry, etc.).
    //
    // Without this, the /play route sets previewMode="run" via lazy initializer
    // but never bootstraps runtime state → the game shows a BLACK SCREEN.
    //
    // This effect calls handleRun("run") EXACTLY ONCE after:
    //   1. playOnly is true
    //   2. project is loaded (objects array is populated)
    //   3. handleRun is defined (it's defined above)
    //
    // The guard `didAutoStartRef` prevents double-start in StrictMode
    // (React 18+ double-invokes effects in dev).
    const didAutoStartRef = useRef(false);
    useEffect(() => {
        if (!playOnly) return;
        if (didAutoStartRef.current) return;
        // Wait for project data to be loaded — objects array must be non-empty
        // (or at least scenes must exist) before we can bootstrap runtime.
        const hasScenes = project?.scenes && project.scenes.length > 0;
        if (!hasScenes) return;
        didAutoStartRef.current = true;
        // Defer to next tick so RunPreview mounts first (handleRun expects
        // the wrapper to exist for viewport measurement, but the actual
        // measurement happens in a later useLayoutEffect anyway).
        const t = setTimeout(() => {
            void handleRun("run");
        }, 50);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [playOnly, project]);
    // ------------------------------------------------------------------
    const toggleRuntimePause = () => {
        if (previewMode === "edit" || runStateRef.current.isStopped) return;
        const nextPaused = !runStateRef.current.isPaused;
        runStateRef.current.isPaused = nextPaused;
        setIsRuntimePaused(nextPaused);
        executeScripts(nextPaused ? "event_pause" : "event_resume");
    };

    const handleStopRun = async ()=>{
        const prevState = runStateRef.current as any;
        // Invalidate any pending boot timer / async startup immediately so
        // stale callbacks cannot re-enter after Stop.
        runSessionSeqRef.current += 1;
        if (runBootTimerRef.current !== null) {
            clearTimeout(runBootTimerRef.current);
            runBootTimerRef.current = null;
        }
        // Give game scripts one final lifecycle notification while runtime data
        // is still available, then release media/physics/diagnostic/cache state.
        if (!prevState.isStopped && prevState.running !== false) {
            try { executeScripts("event_stop"); } catch {}
        }
        // Mark the previous state object stopped first so any in-flight async
        // closure holding a reference to it immediately observes stop.
        prevState.isStopped = true;
        prevState.isPaused = false;
        prevState.running = false;
        prevState.streamSessionId = "";
        prevState.runningScripts = new Set();

        // Release audio resources owned by this Run session.
        const audioRegistry = prevState.audioElements as Record<string, HTMLAudioElement[]> | undefined;
        if (audioRegistry) {
            const stopped = new Set<HTMLAudioElement>();
            Object.values(audioRegistry).flat().forEach((audio) => {
                if (stopped.has(audio)) return;
                stopped.add(audio);
                try { audio.pause(); audio.currentTime = 0; } catch {}
            });
            prevState.audioElements = {};
        }

        // Clear script tasks, compile cache, scene preload tasks, physics world,
        // and engine diagnostics queue (never touching persistent localStorage).
        scriptTasksRef.current = [];
        try { clearCompileCache(); } catch {}
        try { resetPhysicsWorld(); } catch { /* modul belum dimuat — tiada apa perlu direset */ }
        try { drainEngineDiagnostics(); } catch {}

        // Reset all temporary runtime state fields to a clean stopped shape.
        runStateRef.current = createEmptyRunState(true);
        runDeviceSizeRef.current = null;
        setRunSplashActive(false); // SPLASH RUN-PARITY: buang overlay jika masih ada
        setIsRuntimePaused(false);
        setRunObjects([]);
        setRuntimeErrors([]);

        // PLAY-ONLY EXIT (anti-theft): When in playOnly mode (GameHub Play),
        // do NOT open the editor. Instead, call onBack() which posts
        // "applet-exit" to the parent window → GamePlayerOverlay closes the
        // iframe → user returns to GameHub storefront. This prevents Play users
        // from seeing the editor UI and stealing the game package.
        if (playOnly) {
            try { onBack({ type: "stop" }); } catch {}
            return;
        }

        // Normal editor flow: keep fullscreen & orientation lock ON so dev
        // doesn't get screen-rotated back when testing ends. Only switch mode
        // to edit. To exit fullscreen, dev presses the Fullscreen toggle or Esc.
        setPreviewMode("edit");
        // ---- Bug fix: reset drag/transform state so the FIRST click after stop
        // actually selects the node instead of being intercepted as a stale drag.
        // Without this, isDraggingCanvasObj.current can stay true (if user clicked
        // Run mid-drag), causing handleObjPointerMove to apply bogus transforms
        // and effectively swallow subsequent selection clicks. ----
        isDraggingCanvasObj.current = false;
        dragStartTransform.current = null;
        dragStartOffset.current = { x: 0, y: 0 };
        setTransformMode("free");
        // ---- Restore selection so user can continue editing where they left off.
        // Validates the saved IDs still exist in `objects` before restoring — if
        // the object was deleted during run (unlikely but possible via script),
        // we leave selection null instead of pointing at a ghost. ----
        const saved = preRunSelectionRef.current;
        if (saved.id && findByIdInTree(objects, saved.id)) {
            setSelectedId(saved.id);
            if (saved.childId && findByIdInTree(objects, saved.childId)) {
                setSelectedChildId(saved.childId);
            } else {
                setSelectedChildId(null);
            }
            setSelectedScriptId(null);
        } else {
            selectRootObject(null);
        }
        preRunSelectionRef.current = { id: null, childId: null };
    };
    const toggleFullScreen = async ()=>{
        try {
            if (!document.fullscreenElement) {
                if (document.documentElement.requestFullscreen) {
                    await document.documentElement.requestFullscreen();
                }
            } else {
                if (document.exitFullscreen) {
                    await document.exitFullscreen();
                }
            }
        } catch (e) {
            console.warn("Fullscreen toggle failed", e);
        }
    };
    // Download semua source code sebagai ZIP. Backend route baca filesystem,
    // zip kan src/, public/, prisma/, package.json, dll dan stream sebagai
    // attachment. Supaya user tak perlu minta source code setiap kali ada update.
    const handleDownloadSource = async () => {
        if (isDownloadingSource) return;
        // OFFLINE APK: the /api/download-source route needs a Node.js server,
        // which does not exist inside the Capacitor APK. Tell the user instead
        // of letting the fetch fail with a confusing HTTP error.
        if (isNativeCapacitor()) {
            alert("Download Source only works in the web version with a server running. In the APK, use 'Export Package' / 'Export Game' instead — those work fully offline.");
            return;
        }
        setIsDownloadingSource(true);
        try {
            const res = await fetch("/api/download-source", { method: "GET" });
            if (!res.ok) {
                const errBody = await res.json().catch(() => ({}));
                throw new Error(errBody?.detail || `HTTP ${res.status}`);
            }
            const blob = await res.blob();
            // Get filename from Content-Disposition (fallback to timestamped name)
            const cd = res.headers.get("Content-Disposition") || "";
            const match = cd.match(/filename="?([^"]+)"?/);
            const filename = match?.[1] || `game-engine-source-${Date.now()}.zip`;
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            // Revoke later so the download has time to start
            setTimeout(() => URL.revokeObjectURL(url), 4000);
        } catch (e) {
            console.error("Download source failed", e);
            alert(t("script.export_failed") + ": " + (e instanceof Error ? e.message : String(e)));
        } finally {
            setIsDownloadingSource(false);
        }
    };

    /** Export a validated, portable project package for the standalone build pipeline. */
    const handleExportGamePackage = () => {
        const result = buildGamePackage(buildProjectSnapshot());
        if (!result.ready) return result;
        try {
            const blob = new Blob([stringifyGamePackage(result.package)], { type: "application/json;charset=utf-8" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            const safeName = String(gameSettings.appName || project.name || "game")
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/^-+|-+$/g, "") || "game";
            link.href = url;
            link.download = `${safeName}.aegame.json`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.setTimeout(() => URL.revokeObjectURL(url), 0);
        } catch (error) {
            console.error("Game package export failed", error);
            result.issues.push({
              severity: "error",
              code: "DOWNLOAD_FAILED",
              message: error instanceof Error ? error.message : String(error),
            });
            result.ready = false;
        }
        return result;
    };

    /** Remove only unreferenced image/drawing assets; audio can be referenced dynamically by scripts. */
    const handleCleanupUnusedAssets = () => {
        const snapshot = buildProjectSnapshot();
        const usage = collectAssetUsage(snapshot);
        const removableIds = new Set(
            usage.unusedAssetIds.filter((id) => {
                const asset = assets.find((entry) => entry.id === id);
                return !!asset && !String(asset.url || "").startsWith("data:audio");
            }),
        );
        if (removableIds.size) {
            setAssets((previous) => previous.filter((asset) => !removableIds.has(asset.id)));
            setDrawAssets((previous) => previous.filter((asset) => !removableIds.has(asset.id)));
        }
        const protectedAudio = usage.unusedAssetIds.filter((id) => String(assets.find((asset) => asset.id === id)?.url || "").startsWith("data:audio")).length;
        return { removed: removableIds.size, protectedAudio };
    };

    /** Build a standalone web ZIP entirely client-side (no server needed). */
    const handleExportStandaloneWeb = async () => {
        const result = buildGamePackage(buildProjectSnapshot());
        if (!result.ready) return result;
        try {
            // FIX (WEB EXPORT DEADCODE): Always use client-side export.
            // Previous server-side /api/export-web route silently failed in
            // preview environments (POST blocked, fs.readFile broken in
            // serverless). Now we build the ZIP in-browser via JSZip.
            const { buildClientWebExport } = await import("@/lib/webExportClient");
            const { blob, filename } = await buildClientWebExport(buildProjectSnapshot());
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.setTimeout(() => URL.revokeObjectURL(url), 0);
        } catch (error) {
            result.issues.push({
                severity: "error",
                code: "WEB_EXPORT_FAILED",
                message: error instanceof Error ? error.message : String(error),
            });
            result.ready = false;
        }
        return result;
    };

    // ---------------------------------------------------------------
    // FIT TO VIEW — auto-zoom canvas supaya GAME VIEW box nampak penuh
    // dalam editor viewport. Fix masalah "camera preview tinggi sangat"
    // pada mobile — box 720×1280 overflow skrin 360×640 bila zoom 100%.
    // Auto-kira zoom supaya box muat dengan 20% padding.
    // ---------------------------------------------------------------
    const fitToView = () => {
        if (!containerRef.current) return;
        const ls = getLogicalSizeForMode(resolutionMode);
        const cw = containerRef.current.clientWidth;
        const ch = containerRef.current.clientHeight;
        if (cw <= 0 || ch <= 0) return;
        // Padding 20% supaya box tak sentuh dinding viewport
        const padding = 0.8;
        const zoomX = (cw * padding) / ls.w;
        const zoomY = (ch * padding) / ls.h;
        const zoom = Math.min(zoomX, zoomY);
        // Center kan box pada viewport. Origin wrapper di (0,0), box di (-ls.w/2, -ls.h/2).
        // Untuk center box pada viewport, wrapper origin kena duduk di tengah viewport.
        const newX = cw / 2;
        const newY = ch / 2;
        const next = { x: newX, y: newY, z: zoom };
        setCanvasT(next);
        applyCanvasTransform(next);
    };
    // ---------------------------------------------------------------
    // TOOL "Get Offset Camera" — pusatkan pandangan editor pada objek
    // (sekali sahaja; zoom & gerak kekal bebas selepas itu).
    // ---------------------------------------------------------------
    const centerViewOnObject = (objectId: string) => {
        if (!containerRef.current) return;
        const item = flattenWithWorldTransform(displayObjects as any).find((f: any) => f.obj.id === objectId);
        if (!item) return;
        const cw = containerRef.current.clientWidth;
        const ch = containerRef.current.clientHeight;
        if (cw <= 0 || ch <= 0) return;
        const z = canvasT.z || 1;
        const next = { x: cw / 2 - item.worldX * z, y: ch / 2 - item.worldY * z, z };
        setCanvasT(next);
        applyCanvasTransform(next);
    };
    const startCameraOffsetTool = () => {
        setIsPanelOpen(true); // Hierarchy mesti kelihatan untuk memilih objek
        setCameraTool({ step: "pick" });
    };
    const confirmCameraOffsetTarget = () => {
        if (!editTarget) return;
        setCameraTool({ step: "tune", targetId: editTarget.id, targetName: editTarget.name || "object", offsetX: 0, offsetY: 0 });
        centerViewOnObject(editTarget.id);
    };
    // ---------------------------------------------------------------
    // RESET OBJECT SIZE — reset sX/sY ke 50×50 (square default).
    // Fix bila user tersilap drag scale sampai objek jadi panjang.
    // ---------------------------------------------------------------
    const resetObjectSize = () => {
        if (!selectedId) return;
        updateTransform({ sX: 50, sY: 50 });
    };
    // Auto-fit bila masuk editor mode atau tukar resolution mode.
    // Guna useLayoutEffect supaya first frame user nampak dah center (tiada
    // flash broken layout). Jangan zoom 100% pada mobile sebab box overflow.
    useLayoutEffect(() => {
        if (previewMode === "edit" && containerRef.current && containerRef.current.clientWidth > 0) {
            fitToView();
        }
    }, [previewMode, resolutionMode]);
    // Physics loop
    useEffect(() => {
        if (previewMode !== "edit") {
            let frameId: number;
            let framesCount = 0;
            let lastFpsTime = performance.now();
            // FIX (FPS=0 BUG): Persistent timing refs — dibina SEKALI bila Run
            // mula, di-maintain oleh runTick setiap frame. Sebelum ni,
            // `loopCtx.lastTime` dibina baru setiap tick → timing sentiasa 0 →
            // tick sentiasa skip → FPS stuck 0. Initialize ke 0 supaya tick
            // pertama pass FPS cap check (time - 0 > 15.67 → true).
            const lastTickTimeRef = { current: 0 };
            const lastFrameTimeRef = { current: 0 };

            // PHASE-1 PR5 — editor game loop uses the shared kernel's `runTick`.
            // Timing (FPS cap, dt clamp, SKIP_THRESHOLD), anchor bake, key-edge
            // reset — all handled by the kernel. FPS counter and React state sync
            // remain editor-specific side-effects.
            // PHASE-2 — per-frame sub-systems (animations, typewriters, physics,
            // collision events, stream queue/merges, created objects) delegate to
            // the SHARED runtime-core modules; see buildStepOps below.
            const buildStepOps = () => {
                return {
                    processPendingScriptTasks: () => processPendingScriptTasks(),
                    executeEventTick: () => {
                        if (!runStateRef.current.isStopped) executeScripts("event_tick");
                    },
                    processStreamQueue: () => processStreamQueue(),
                    // PHASE-2 (LOOP UNIFICATION): merges/animations/typewriters/
                    // created-objects now delegate to the SHARED runtime-core
                    // modules — the exact same implementations the standalone
                    // web export uses. Previously these were no-ops here and
                    // the logic lived inline inside applyPhysics (a second
                    // engine copy that had to be updated separately).
                    processStreamMerges: () => {
                        processStreamMergesInState(
                            runStateRef.current as any,
                            (name: string) => {
                                const resolved = resolveRuntimeSceneReference(runStateRef.current.scenes as any, name);
                                return resolved.ok ? { ok: true as const, scene: resolved.scene } : { ok: false as const };
                            },
                            (eventType: string, targetObjectId?: string) => executeScripts(eventType, targetObjectId),
                            (msg: string) => setDebugLogs((prev) => [...prev, { type: "error", msg }].slice(-50))
                        );
                    },
                    advanceAnimations: (time: number) => {
                        advanceAnimationsInState(
                            runStateRef.current as any,
                            animationClips as any[],
                            assets as any[],
                            time,
                            (info) => executeScripts("event_animation_finish", info.objId, undefined, info.clipName)
                        );
                    },
                    applyPhysics: (dt: number, time?: number) => {
                        // PHASE-2 (LOOP UNIFICATION): the ENTIRE physics body —
                        // root integration (Planck/Box2D-owned bodies skipped),
                        // descendant integration, contact resolution, collision
                        // enter/stay/exit events with globals, camera follow +
                        // shake — now lives in the shared
                        // `runtime-core/physicsStep.ts`, used by THE standalone
                        // web export too (entry.ts). One implementation, zero
                        // drift. The editor keeps only its host-specific bits:
                        // the React publish (setRunObjects) and FPS counting.
                        const tickTime = time ?? performance.now();
                        const { contacts, nextObjects } = applyPhysicsStep(
                            runStateRef.current as any,
                            dt,
                            tickTime,
                            (eventType: string, targetObjectId?: string, targetName?: string) =>
                                executeScripts(eventType, targetObjectId, undefined, targetName)
                        );
                        // Editor debug surface (RunPreview overlay) reads the
                        // per-frame contact list from the run state.
                        (runStateRef.current as any).physicsContacts = contacts;
                        // VISUAL PACING FIX: publish every simulation frame.
                        // The old `renderEveryNth = 2` forced DOM motion to 30 Hz while
                        // physics ran at 60 Hz, so constant velocity visibly alternated
                        // between "hold" and "jump" frames. That was deterministic
                        // stutter, not a random performance spike.
                        //
                        // Children/components are intentionally mutated in place by the
                        // runtime, so root-reference equality cannot reliably detect a
                        // visual change. Publish the snapshot every advanced frame; React
                        // batches it with other work in the same animation frame.
                        (runStateRef.current as any)._prevRenderObjs = nextObjects;
                        setRunObjects(nextObjects);
                        framesCount++;
                    },
                    processTypewriters: (time: number) => {
                        (runStateRef.current as any)._playSound = (soundName: string) => {
                            const key = String(soundName || "").trim().toLowerCase();
                            if (!key) return;
                            const a = assets.find((item: any) =>
                                String(item.name || "").toLowerCase() === key ||
                                String(item.name || "").replace(/\.[^/.]+$/, "").toLowerCase() === key ||
                                String(item.id || "").toLowerCase() === key
                            );
                            if (a?.url && typeof Audio !== "undefined") {
                                try { const el = new Audio(a.url); el.volume = 0.7; el.play().catch(() => {}); } catch { /* ignore */ }
                            }
                        };
                        processTypewritersInState(runStateRef.current as any, time);
                    },
                    processCreatedObjects: () => {
                        // Idempotent safety net: useScriptRunner already drains
                        // createdIds inline after each script batch (drain-and-clear
                        // on both sides → event_load can never double-fire).
                        processCreatedObjectsInState(
                            runStateRef.current as any,
                            (eventType: string, targetObjectId?: string) => executeScripts(eventType, targetObjectId)
                        );
                    },
                    render: () => {},
                    getVisibleRegion: () => {
                        let devW: number, devH: number;
                        if (runDeviceSizeRef.current) {
                            devW = runDeviceSizeRef.current.w;
                            devH = runDeviceSizeRef.current.h;
                        } else if (typeof window !== "undefined" && window.visualViewport) {
                            devW = window.visualViewport.width;
                            devH = window.visualViewport.height;
                        } else {
                            devW = typeof window !== "undefined" ? window.innerWidth : logicalSize.w;
                            devH = typeof window !== "undefined" ? window.innerHeight : logicalSize.h;
                        }
                        const activeLS = getLogicalSizeForMode(runResolutionMode);
                        return computeVisibleRegionSimple(displayMode, activeLS, { w: devW, h: devH });
                    },
                };
            };

            // FIX (RAF LEAK): Sebelum ni, `let frameId` adalah local variable.
            // Bila user click Stop, React cleanup run cancelAnimationFrame(frameId),
            // TAPI tick's `finally` block mungkin dah schedule frame BARU sebelum
            // cleanup run. Frame baru tu tak pernah di-cancel → zombie loop.
            // Setiap Run/Stop cycle tambah satu zombie → FPS drop selepas 5x.
            //
            // FIX: Guna `isCleanedUpRef` flag. Tick check flag sebelum reschedule.
            // Cleanup set flag = true → tick's finally skip reschedule.
            const isCleanedUpRef = { current: false };
            const frameIdRef = { current: 0 };

            const tick = (time: number) => {
                // CRITICAL: Check cleanup flag FIRST. Bila cleanup dah run,
                // jangan reschedule langsung — elak zombie loop.
                if (isCleanedUpRef.current) return;
                if (runStateRef.current.isStopped) return;
                if (runStateRef.current.isPaused) {
                    if (!isCleanedUpRef.current) {
                        frameIdRef.current = requestAnimationFrame(tick);
                    }
                    return;
                }
                try {
                    const rs: any = runStateRef.current;
                    if (!rs.anchorDeltaMap) rs.anchorDeltaMap = new Map();
                    const stepOps = buildStepOps();
                    // FIX (FPS=0 BUG): Persistent timing refs — dibina SEKALI bila Run
                    // mula, di-maintain oleh runTick setiap frame. Sebelum ni,
                    // `loopCtx.lastTime` dibina baru setiap tick → timing sentiasa 0 →
                    // tick sentiasa skip → FPS stuck 0. Initialize ke 0 supaya tick
                    // pertama pass FPS cap check (time - 0 > 15.67 → true).
                    const loopCtx = {
                        state: rs,
                        scriptTasks: scriptTasksRef.current,
                        lastTime: { current: lastTickTimeRef.current },
                        lastFrameTime: { current: lastFrameTimeRef.current },
                        logicalSize: getLogicalSizeForMode(runResolutionMode),
                        anchorMap: rs.anchorDeltaMap,
                    };
                    // FIX (CRASH CONTAINMENT — LOG THROTTLE): Sebelum ni,
                    // services.log dipanggil sekali setiap tick ada error →
                    // setDebugLogs 60x/saat → React re-render 60x/saat → freeze.
                    // Throttle ke max 1 update/250ms. Error masih log ke console
                    // setiap kali (untuk debugging), tapi React state update
                    // cuma 4x/saat maksimum.
                    const _lastLogTime = (loopCtx as any)._lastLogTime || 0;
                    const _logNow = time;
                    const logFn = (msg) => {
                      console.error("[tick]", msg);
                      if (_logNow - _lastLogTime >= 250) {
                        (loopCtx as any)._lastLogTime = _logNow;
                        try {
                          setDebugLogs((prev) => {
                            if (prev.slice(-3).some((l) => l.msg === msg)) return prev;
                            return [...prev, { type: "error", msg }].slice(-50);
                          });
                        } catch {}
                      }
                    };
                    const result = runTick(loopCtx as any, {
                        log: logFn,
                    } as any, stepOps as any, time);
                    // Persist updated timing back to refs supaya tick berikut
                    // dapat baca last frame time yang betul.
                    lastTickTimeRef.current = loopCtx.lastTime.current;
                    lastFrameTimeRef.current = loopCtx.lastFrameTime.current;
                    if (result.advanced) {
                        if (time - lastFpsTime >= 1000) {
                            setCurrentFps(framesCount);
                            framesCount = 0;
                            lastFpsTime = time;
                        }
                    }
                    // SYNC runtime errors
                    try {
                        const refErrors = (rs as any).runtimeErrors || [];
                        if (refErrors.length > 0) {
                            const newSig = `${refErrors.length}:${refErrors[refErrors.length - 1].key}:${refErrors[refErrors.length - 1].count}`;
                            if ((rs as any).prevErrorSig !== newSig) {
                                (rs as any).prevErrorSig = newSig;
                                setRuntimeErrors([...refErrors]);
                            }
                            // FIX (CRASH CONTAINMENT — AUTO-PAUSE):
                            // Kalau satu error berulang >100 kali (e.g. tick
                            // handler crash setiap frame), auto-pause engine
                            // supaya user tak tergedik-gedik untuk keluar.
                            // PrintHint: "Script error berulang — engine
                            // auto-paused. Fix script atau click Stop."
                            const topError = refErrors
                              .slice()
                              .sort((a, b) => (b.count || 0) - (a.count || 0))[0];
                            if (topError && (topError.count || 0) > 100 && !rs.isPaused) {
                                rs.isPaused = true;
                                setIsRuntimePaused(true);
                                console.error(
                                    "[Auto-Pause] Script error berulang >100 kali. Engine paused.",
                                    topError
                                );
                                try {
                                    setDebugLogs((prev) => [
                                        ...prev,
                                        {
                                            type: "error",
                                            msg: `⚠ Auto-paused: "${topError.msg.slice(0, 80)}${topError.msg.length > 80 ? "…" : ""}" berulang ${topError.count}×. Fix script dan Run semula.`,
                                        },
                                    ].slice(-50));
                                } catch {}
                            }
                        }
                    } catch {}
                } catch (tickErr) {
                    console.error("[Tick] uncaught error:", tickErr);
                    try {
                        setDebugLogs((prev) => {
                            const msg = `Tick Error: ${tickErr?.message || String(tickErr)}`;
                            if (prev.slice(-5).some((l) => l.msg === msg)) return prev;
                            return [...prev, { type: "error", msg }].slice(-50);
                        });
                    } catch {}
                } finally {
                    // FIX (RAF LEAK): Only reschedule bila NOT cleaned up.
                    // Cleanup set isCleanedUpRef.current = true → finally skip
                    // reschedule → loop dies immediately, no zombie frame.
                    if (!isCleanedUpRef.current && !runStateRef.current.isStopped) {
                        frameIdRef.current = requestAnimationFrame(tick);
                    }
                }
            };
            frameIdRef.current = requestAnimationFrame(tick);
            return () => {
                // FIX: Set cleanup flag FIRST, then cancel current frame.
                // This prevents tick's `finally` from scheduling a new frame
                // after cleanup has run.
                isCleanedUpRef.current = true;
                cancelAnimationFrame(frameIdRef.current);
            };
        }
    }, [previewMode, runResolutionMode]);
    // Canvas Pan & Zoom Logic
    const handleCanvasPointerDown = (e)=>{
        // Disable pan & zoom if in pos/scale/rotate mode to prioritize gizmos/transforming
        if (transformMode !== "free") return;
        e.currentTarget.setPointerCapture(e.pointerId);
        pointers.current.set(e.pointerId, {
            x: e.clientX,
            y: e.clientY
        });
        if (pointers.current.size === 1) {
            canvasTapRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
        } else {
            canvasTapRef.current = null;
        }
    };
    const getDistance = (p1, p2)=>{
        return Math.sqrt(Math.pow(p2.x - p1.x, 2) + Math.pow(p2.y - p1.y, 2));
    };
    const handleCanvasPointerMove = (e)=>{
        if (transformMode !== "free") return;
        if (!pointers.current.has(e.pointerId)) return;
        if (canvasTapRef.current && canvasTapRef.current.pointerId === e.pointerId && !canvasTapRef.current.moved) {
            if (Math.hypot(e.clientX - canvasTapRef.current.x, e.clientY - canvasTapRef.current.y) > 5) {
                canvasTapRef.current.moved = true;
            }
        }
        const prevEntry = pointers.current.get(e.pointerId);
        const newEntry = {
            x: e.clientX,
            y: e.clientY
        };
        pointers.current.set(e.pointerId, newEntry);
        if (pointers.current.size === 2) {
            // Pinch to Zoom & Pan
            const pts = Array.from(pointers.current.values());
            const dist = getDistance(pts[0], pts[1]);
            const centerX = (pts[0].x + pts[1].x) / 2;
            const centerY = (pts[0].y + pts[1].y) / 2;
          if (initialPinchDist.current === null) {
            initialPinchDist.current = dist;
            initialCanvasZ.current = canvasTRef.current.z;
            initialCanvasPos.current = { x: canvasTRef.current.x, y: canvasTRef.current.y };
            initialPinchCenter.current = { x: centerX, y: centerY };
          } else {
            const scaleChange = dist / initialPinchDist.current;
            const newZ = Math.min(
              Math.max(0.1, initialCanvasZ.current * scaleChange),
              5,
            );
            
            const deltaX = centerX - initialPinchCenter.current.x;
            const deltaY = centerY - initialPinchCenter.current.y;

            const zoomDeltaX = (initialPinchCenter.current.x - initialCanvasPos.current.x) * (1 - newZ / initialCanvasZ.current);
            const zoomDeltaY = (initialPinchCenter.current.y - initialCanvasPos.current.y) * (1 - newZ / initialCanvasZ.current);

            // Update DOM terus - tiada re-render
            applyCanvasTransform({
               x: initialCanvasPos.current.x + deltaX + zoomDeltaX,
               y: initialCanvasPos.current.y + deltaY + zoomDeltaY,
               z: newZ 
            });
          }
      } else if (pointers.current.size === 1) {
      // Pan
      const deltaX = newEntry.x - prevEntry.x;
      const deltaY = newEntry.y - prevEntry.y;
      const prev = canvasTRef.current;
      // Update DOM terus - tiada re-render
      applyCanvasTransform({
         ...prev,
         x: prev.x + deltaX,
         y: prev.y + deltaY,
      });
    }
  };
  const handleCanvasPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) {
      initialPinchDist.current = null;
    }
    // Ketik (tanpa seret) pada petak tilemap di kanvas memilih objek tilemap itu;
    // seretan satu jari kekal menggerakkan kanvas seperti biasa.
    const tap = canvasTapRef.current;
    canvasTapRef.current = null;
    if (tap && tap.pointerId === e.pointerId && !tap.moved && !tilePaint && !cameraTool && containerRef.current) {
      const box = containerRef.current.getBoundingClientRect();
      const v = canvasTRef.current;
      const wx = (e.clientX - box.left - v.x) / v.z;
      const wy = (e.clientY - box.top - v.y) / v.z;
      const flatMaps = flattenWithWorldTransform(displayObjects as any)
        .filter((f: any) => f.obj?.type === "tilemap" && !allEditorHiddenIds.has(f.obj.id))
        .sort((a: any, b: any) => (Number(b.obj.transform?.z || 0) - Number(a.obj.transform?.z || 0)));
      for (let i = 0; i < flatMaps.length; i++) {
        const item = flatMaps[i];
        const tm = normalizeTilemapData(item.obj.tilemap);
        const cell = worldToCell(tm, item.worldX, item.worldY, item.worldRot || 0, wx, wy);
        if (getTile(tm, cell.x, cell.y) > 0) {
          if (item.depth === 0) selectRootObject(item.obj.id);
          else selectChildObject(item.obj.id);
          break;
        }
      }
    }
    // Sync ke React state sekali sahaja bila lepas gesture (untuk zoom % display & children yang baca canvasT)
    setCanvasT(canvasTRef.current);
    try { (e.target as HTMLElement).releasePointerCapture(e.pointerId); } catch {}
  };
  const handleCanvasWheel = (e: React.WheelEvent) => {
    if (transformMode !== "free") return;
    const scaleFactor = e.deltaY > 0 ? 0.9 : 1.1;
    const prev = canvasTRef.current;
    const newZ = Math.min(Math.max(0.1, prev.z * scaleFactor), 5);
    // Update DOM terus
    applyCanvasTransform({ ...prev, z: newZ });
    // Throttle state update supaya zoom % display update tanpa lag
    if (canvasTFrameId.current) cancelAnimationFrame(canvasTFrameId.current);
    canvasTFrameId.current = requestAnimationFrame(() => {
      setCanvasT(canvasTRef.current);
    });
  };
  // Object Dragging Logic
  const snapVal = (v: number) => gridSnap ? Math.round(v / gridSnapValue) * gridSnapValue : v;
  // Rotation snap — fixed 15° steps (gridSnapValue is a pixel unit, so rotation
  // uses its own increment). 15° is the common engine/editor default.
  const snapRot = (v: number) => gridSnap ? Math.round(v / 15) * 15 : v;
  // Scale snap — snaps the SIZE magnitude (px) to gridSnapValue, keeps sign for
  // flip and the 5px minimum.
  const snapScaleMag = (v: number) =>
    gridSnap ? Math.max(5, Math.round(Math.abs(v) / gridSnapValue) * gridSnapValue) : Math.abs(v);
  const isDraggingCanvasObj = useRef(false);
  const dragStartOffset = useRef({ x: 0, y: 0 });
  const dragStartTransform = useRef<Transform | null>(null);
  const handleObjPointerDown = (
    e: ReactPointerEvent<HTMLDivElement>,
    id: string,
  ) => {
    // Game engine logic: Clicking an object selects it (and keeps it selected if already selected)
    setSelectedId(id);
    setSelectedChildId(null);
    if (
      transformMode === "pos" ||
      transformMode === "scale" ||
      transformMode === "rotate"
    ) {
      e.stopPropagation();
      const obj = objects.find((o) => o.id === id);
      if (obj) {
        // LOOP FIX: guna currentTarget (bukan target) supaya pointer capture
        // sentiasa set pada element yang ada handler. Sebelum ni, kalau user
        // click pada child element (sprite, text), setPointerCapture set pada
        // child — tapi handler ada pada parent. Ini buat hasPointerCapture
        // check pada parent return false → drag tak jalan.
        try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
        isDraggingCanvasObj.current = true;
        dragStartTransform.current = { ...obj.transform };
        // FIX (REAL-TIME DRAG): Broadcast "I'm editing this object" so remote
        // peers see a colored badge on the object being dragged. They won't
        // see the live position (that's published on pointerup), but at
        // least they know WHO is moving it and which object to leave alone.
        if (connected) setEditingObject(obj.id);
        if (transformMode === "pos") {
          // Accounting for zoom when calculating object drag offset
          dragStartOffset.current = {
            x: (e.clientX - canvasT.x) / canvasT.z - obj.transform.x,
            y: (e.clientY - canvasT.y) / canvasT.z - obj.transform.y,
          };
        } else {
          dragStartOffset.current = {
            x: e.clientX,
            y: e.clientY,
          };
        }
      }
    }
  };
  const scalePositionOffsetDelta = (
    st: any,
    nextSX: number,
    nextSY: number,
    worldDx: number,
    worldDy: number,
  ) => {
    // Anchored child x/y are screen-anchor offsets (applyAnchor resolves them
    // directly in world space), not parent-local coordinates. For free children
    // the normal inverse-parent-rotation conversion still applies.
    if (isAnchored(st.anchor, !!st.ui)) {
      return getAnchorScaleOffsetDelta(st, nextSX, nextSY, { x: worldDx, y: worldDy });
    }
    return st._isChild
      ? rotateOffsetDeg(worldDx, worldDy, -(st._parentRot || 0))
      : { x: worldDx, y: worldDy };
  };

  const handleObjPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (
      isDraggingCanvasObj.current &&
      dragStartTransform.current
      // FIX (GIZMO BUG): Removed the `e.currentTarget.hasPointerCapture(e.pointerId)` check.
      //
      // WHY: The gizmo's onHandleDown callback (in TransformGizmos) captures
      // pointer on `e.target` — which is the SVG child element that was clicked
      // (e.g. <circle>, <polygon>, <g>). The pointermove handler is registered
      // on the parent object container div. Subsequent pointermove events
      // fire on the captured SVG child and bubble up to the parent div, so the
      // handler DOES receive them — but `e.currentTarget` in the move handler
      // is the parent div, and `hasPointerCapture` returns FALSE because the
      // capture was set on the SVG descendant, not on the div itself.
      //
      // This caused the entire gizmo drag body to be skipped silently, so
      // pressing Move/Scale/Rotate handles appeared to do nothing ("duduk
      // diam je"). Regular object drag worked because `handleObjPointerDown`
      // captures on `e.currentTarget` (the div) directly.
      //
      // The `isDraggingCanvasObj.current` flag is the proper gate — it's set
      // on pointerdown and cleared on pointerup. Pointer capture is only
      // needed for routing events (keeping them firing on the original
      // element when the pointer leaves), not for validation.
    ) {
      if (transformMode === "pos") {
        const st = dragStartTransform.current as any;
        if (st._axis) {
          const dx = (e.clientX - dragStartOffset.current.x) / canvasT.z;
          const dy = (e.clientY - dragStartOffset.current.y) / canvasT.z;
          // FIX (H1): For child objects, the gizmo arrow direction in screen
          // space corresponds to the child's WORLD rotation (parent.rot + child.rot),
          // not just st.rot (the child's local rotation). Without this, dragging
          // a child's X-axis arrow on a rotated parent moves the child along
          // the wrong world axis.
          // For root objects, st._worldRot is undefined and we fall back to st.rot
          // which is already the world rotation.
          const angle = ((st._worldRot ?? st.rot) * Math.PI) / 180;

          const localDx = dx * Math.cos(angle) + dy * Math.sin(angle);
          const localDy = -dx * Math.sin(angle) + dy * Math.cos(angle);
          if (st._axis === "x") {
             if (objTFrameId.current) cancelAnimationFrame(objTFrameId.current);
          objTFrameId.current = requestAnimationFrame(() => {
            // FIX (GRID SNAP ON GIZMO): axis arrows previously ignored the
            // grid — the final X/Y were applied raw. Snap them like free-move.
            updateTransform({
                x: snapVal(st.x + localDx * Math.cos(angle)),
                y: snapVal(st.y + localDx * Math.sin(angle))
             });
          });
          } else {
             if (objTFrameId.current) cancelAnimationFrame(objTFrameId.current);
          objTFrameId.current = requestAnimationFrame(() => {
            updateTransform({
                x: snapVal(st.x - localDy * Math.sin(angle)),
                y: snapVal(st.y + localDy * Math.cos(angle))
             });
          });
          }
        } else {
          // Free move — check if child (need local coords) or root object
          const st = dragStartTransform.current as any;
          if (st._isChild) {
            // Child: result is WORLD position. Convert to LOCAL (relative to parent).
            const worldX = snapVal((e.clientX - canvasT.x) / canvasT.z - dragStartOffset.current.x);
            const worldY = snapVal((e.clientY - canvasT.y) / canvasT.z - dragStartOffset.current.y);
            // v2.0.2 ORBIT: local = R(−parentRot)·(world − parentWorld) —
            // anak kekal di bawah kursor walaupun parent sedang berputar.
            const lw = childLocalFromWorld(worldX, worldY, st._parentX || 0, st._parentY || 0, st._parentRot || 0);
            if (objTFrameId.current) cancelAnimationFrame(objTFrameId.current);
            objTFrameId.current = requestAnimationFrame(() => {
              updateTransform({
                x: lw.x,
                y: lw.y,
              });
            });
          } else {
            // Root object: normal
            if (objTFrameId.current) cancelAnimationFrame(objTFrameId.current);
            objTFrameId.current = requestAnimationFrame(() => {
              updateTransform({
                x: snapVal((e.clientX - canvasT.x) / canvasT.z - dragStartOffset.current.x),
                y: snapVal((e.clientY - canvasT.y) / canvasT.z - dragStartOffset.current.y),
              });
            });
          }
        }
      } else if (transformMode === "scale") {
        const st = dragStartTransform.current as any;
        // SHIFT key untuk lock aspect ratio (industry standard: Figma, Unity, Godot).
        // Default: bebas — axis handle ubah axis dia sahaja, corner boleh stretch bebas.
        // Shift: lock aspect ratio supaya cube kekal cube, segi empat tepat kekal nisbah.
        const shiftKey = e.shiftKey;
        // Anchor-aware resize: applyAnchor juga mengalihkan pusat paparan
        // sebanyak setengah perubahan saiz untuk anchor tepi dan UI/free.
        // scalePositionOffsetDelta menolak kesan itu daripada perubahan x/y,
        // supaya hanya corner/edge yang diseret bergerak dan titik lawannya
        // kekal di tempat — tanpa mengubah offset anchor secara berganda.
        if (st._scaleAxis) {
          // SCALE BY AXIS — INDEPENDENT (fix bug lama: Y handle ubah sX juga).
          // Sekarang: Y handle hanya ubah sY, X handle hanya ubah sX.
          // Shift = lock aspect ratio (kedua-dua axis scale sama,ikut delta dominant).
          const dx = (e.clientX - dragStartOffset.current.x) / canvasT.z;
          const dy = (e.clientY - dragStartOffset.current.y) / canvasT.z;
          // FIX (H1): Use world rotation for child objects so axis-locked scaling
          // on a rotated parent follows the gizmo arrow direction in world space.
          const angle = ((st._worldRot ?? st.rot) * Math.PI) / 180;
          const localDx = dx * Math.cos(angle) + dy * Math.sin(angle);
          const localDy = -dx * Math.sin(angle) + dy * Math.cos(angle);

          if (st._scaleAxis === "x") {
            // X handle → ubah sX sahaja. Kira delta dengan sign yang betul.
            // _scaleSide: "right" = drag right → grow, "left" = drag left → grow.
            const MAX_X = Math.abs(st.sX) * 10 || 5000;
            // Untuk right side: localDx > 0 → grow. Untuk left side: localDx < 0 → grow.
            const signedDelta = st._scaleSide === "left" ? -localDx : localDx;
            let newSX = Math.max(5, Math.min(MAX_X, Math.abs(st.sX) + signedDelta));
            newSX = snapScaleMag(newSX) * (st.sX < 0 ? -1 : 1);
            // (v2.0.11) EDGE-ANCHORED SHIFT: edge bertentangan kekal di tempat —
            // center beranjak delta/2 sepanjang paksi (magnitude → flip-safe).
            const sideSignX = st._scaleSide === "right" ? 1 : -1;
            const dMagX = Math.abs(newSX) - Math.abs(st.sX);
            // Lock-ratio: Y turut berubah — tiada info arah Y untuk X handle →
            // default +1 (ke bawah, sama seperti corner BR).
            const lockedSY = shiftKey
              ? Math.max(5, Math.abs(st.sY) * (st.sX !== 0 ? newSX / st.sX : 1)) * (st.sY < 0 ? -1 : 1)
              : st.sY;
            const dMagYlock = shiftKey ? Math.abs(lockedSY) - Math.abs(st.sY) : 0;
            const dcxL = (dMagX / 2) * sideSignX;
            const dcyL = (dMagYlock / 2);
            const wdxE = dcxL * Math.cos(angle) - dcyL * Math.sin(angle);
            const wdyE = dcxL * Math.sin(angle) + dcyL * Math.cos(angle);
            const pdXE = scalePositionOffsetDelta(st, newSX, lockedSY, wdxE, wdyE);
            if (objTFrameId.current) cancelAnimationFrame(objTFrameId.current);
            objTFrameId.current = requestAnimationFrame(() => {
              if (shiftKey) {
                // FIX (M1): Guard against divide-by-zero when st.sX === 0 (Infinity / NaN).
                updateTransform({ x: st.x + pdXE.x, y: st.y + pdXE.y, sX: newSX, sY: lockedSY });
              } else {
                updateTransform({ x: st.x + pdXE.x, y: st.y + pdXE.y, sX: newSX });
              }
            });
          } else if (st._scaleAxis === "y") {
            // Y handle → ubah sY sahaja.
            const MAX_Y = Math.abs(st.sY) * 10 || 5000;
            const signedDeltaY = st._scaleSide === "top" ? -localDy : localDy;
            let newSY = Math.max(5, Math.min(MAX_Y, Math.abs(st.sY) + signedDeltaY));
            newSY = snapScaleMag(newSY) * (st.sY < 0 ? -1 : 1);
            // (v2.0.11) EDGE-ANCHORED SHIFT — sama seperti branch X (lihat atas).
            const sideSignY = st._scaleSide === "bottom" ? 1 : -1;
            const dMagY = Math.abs(newSY) - Math.abs(st.sY);
            const lockedSX = shiftKey
              ? Math.max(5, Math.abs(st.sX) * (st.sY !== 0 ? newSY / st.sY : 1)) * (st.sX < 0 ? -1 : 1)
              : st.sX;
            const dMagXlock = shiftKey ? Math.abs(lockedSX) - Math.abs(st.sX) : 0;
            const dcyL = (dMagY / 2) * sideSignY;
            const dcxL = (dMagXlock / 2);
            const wdxE = dcxL * Math.cos(angle) - dcyL * Math.sin(angle);
            const wdyE = dcxL * Math.sin(angle) + dcyL * Math.cos(angle);
            const pdYE = scalePositionOffsetDelta(st, lockedSX, newSY, wdxE, wdyE);
            if (objTFrameId.current) cancelAnimationFrame(objTFrameId.current);
            objTFrameId.current = requestAnimationFrame(() => {
              if (shiftKey) {
                // FIX (M1): Guard against divide-by-zero when st.sY === 0.
                updateTransform({ x: st.x + pdYE.x, y: st.y + pdYE.y, sX: lockedSX, sY: newSY });
              } else {
                updateTransform({ x: st.x + pdYE.x, y: st.y + pdYE.y, sY: newSY });
              }
            });
          }
        } else if (st._scaleCorner) {
          // CORNER SCALE — default bebas (sX & sY independent), Shift = lock ratio.
          const scrDx = (e.clientX - dragStartOffset.current.x) / canvasT.z;
          const scrDy = (e.clientY - dragStartOffset.current.y) / canvasT.z;
          // FIX (H1): Use world rotation for child objects.
          const rad = (-(st._worldRot ?? st.rot) * Math.PI) / 180;
          const ldx = scrDx * Math.cos(rad) - scrDy * Math.sin(rad);
          const ldy = scrDx * Math.sin(rad) + scrDy * Math.cos(rad);
          const signX = st._scaleCorner === "br" || st._scaleCorner === "tr" ? 1 : -1;
          const signY = st._scaleCorner === "br" || st._scaleCorner === "bl" ? 1 : -1;

          if (shiftKey) {
            // Lock aspect ratio — guna delta dominant
            const projected = ldx * signX + ldy * signY;
            const startSize = (Math.abs(st.sX) + Math.abs(st.sY)) / 2;
            let newSize = Math.max(5, startSize + projected / 2);
            const MAX_SCALE = startSize * 10;
            if (newSize > MAX_SCALE) newSize = MAX_SCALE;
            newSize = snapScaleMag(newSize);
            // Use each axis' actual size delta (the starting object need not be
            // square) so the opposite corner stays fixed even on first lock.
            const deltaSX = newSize - Math.abs(st.sX);
            const deltaSY = newSize - Math.abs(st.sY);
            const dcx = (deltaSX / 2) * signX;
            const dcy = (deltaSY / 2) * signY;
            const radPos = ((st._worldRot ?? st.rot) * Math.PI) / 180;
            const wdx = dcx * Math.cos(radPos) - dcy * Math.sin(radPos);
            const wdy = dcx * Math.sin(radPos) + dcy * Math.cos(radPos);
            // Preserve sign untuk flip
            const finalSX = newSize * (st.sX < 0 ? -1 : 1);
            const finalSY = newSize * (st.sY < 0 ? -1 : 1);
            const pdE = scalePositionOffsetDelta(st, finalSX, finalSY, wdx, wdy);
            if (objTFrameId.current) cancelAnimationFrame(objTFrameId.current);
            objTFrameId.current = requestAnimationFrame(() => {
              // (v2.0.11) Corner drag SENTIASA anchor corner bertentangan —
              // walaupun objek ber-anchor/ui (handle menang atas anchor).
              updateTransform({
                x: st.x + pdE.x,
                y: st.y + pdE.y,
                sX: finalSX,
                sY: finalSY,
              });
            });
          } else {
            // FREE corner scale — sX & sY independent
            // Pusat objek kekal fixed (opposite corner tak gerak)
            const startSX = Math.abs(st.sX);
            const startSY = Math.abs(st.sY);
            const newSXRaw = Math.max(5, startSX + ldx * signX);
            const newSYRaw = Math.max(5, startSY + ldy * signY);
            const MAX = 5000;
            const newSX = Math.min(MAX, snapScaleMag(newSXRaw)) * (st.sX < 0 ? -1 : 1);
            const newSY = Math.min(MAX, snapScaleMag(newSYRaw)) * (st.sY < 0 ? -1 : 1);
            // (v2.0.11) Position shift = corner-anchor MAGNITUDE delta (flip-safe:
            // dulu newSX − st.sX membawa tanda flip → arah shift terbalik bagi
            // objek terflip).
            const deltaSX = Math.abs(newSX) - startSX;
            const deltaSY = Math.abs(newSY) - startSY;
            const dcx = (deltaSX / 2) * signX;
            const dcy = (deltaSY / 2) * signY;
            // FIX (H1): Use world rotation for child objects.
            const radPos = ((st._worldRot ?? st.rot) * Math.PI) / 180;
            const wdx = dcx * Math.cos(radPos) - dcy * Math.sin(radPos);
            const wdy = dcx * Math.sin(radPos) + dcy * Math.cos(radPos);
            // v2.0.2 ORBIT: untuk child, delta dunia → local ikut putaran parent.
            const pdF = scalePositionOffsetDelta(st, newSX, newSY, wdx, wdy);
            if (objTFrameId.current) cancelAnimationFrame(objTFrameId.current);
            objTFrameId.current = requestAnimationFrame(() => {
              // (v2.0.11) Corner drag SENTIASA anchor corner bertentangan.
              updateTransform({
                x: st.x + pdF.x,
                y: st.y + pdF.y,
                sX: newSX,
                sY: newSY,
              });
            });
          }
        }
      } else if (transformMode === "rotate") {
        const st = dragStartTransform.current as any;
        if (st._rotStartCenter) {
          const cx = st._rotStartCenter.x;
          const cy = st._rotStartCenter.y;
          const oAng = Math.atan2(
            dragStartOffset.current.y - cy,
            dragStartOffset.current.x - cx,
          );
          const nAng = Math.atan2(e.clientY - cy, e.clientX - cx);
          const diff = (nAng - oAng) * (180 / Math.PI);
          if (objTFrameId.current) cancelAnimationFrame(objTFrameId.current);
          objTFrameId.current = requestAnimationFrame(() => {
            updateTransform({
            rot: snapRot(st.rot + diff),
          });
          });
        }
      }
    }
  };
  const handleObjPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (isDraggingCanvasObj.current) {
      try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch {}
      isDraggingCanvasObj.current = false;
      dragStartTransform.current = null;
      // LOOP FIX: cancel any pending RAF supaya tak fire lepas drag tamat.
      // Sebelum ni: RAF yang masih pending akan fire pada frame seterusnya,
      // call updateTransform dengan nilai stale → setObjects → re-render.
      // Pada masa yang sama, pointer capture dah release, jadi pointermove
      // tak fire lagi — tapi RAF tu masih jalan sekali, cukup untuk trigger
      // cascade jika ada effect yang depend pada objects.
      if (objTFrameId.current) {
        cancelAnimationFrame(objTFrameId.current);
        objTFrameId.current = null;
      }

      // TEAMWORK: on pointerup, broadcast the final transform as FIELD PATCHES
      // (tiny per-field commands) so peers see the result in ~milliseconds.
      // The 2s full reconciler handles the authoritative snapshot — no need to
      // send the whole scenes array here.
      if (connected) {
        // FIX (REAL-TIME DRAG): Clear the "editing" badge now that drag is done.
        // Other peers will see the badge disappear + the final position appear.
        setEditingObject(undefined);
        requestAnimationFrame(() => {
          const movedId = selectedChildId || selectedId;
          if (movedId && canPublish) {
            const moved = findByIdInTree(objects, movedId)?.obj;
            if (moved) publishSelectedObjectPatch(movedId, moved);
          }
        });
      }
    }
  };
  return (
    <>
      {/* FULLSCREEN GAME PREVIEW — extract ke RunPreview.tsx */}
      {previewMode !== "edit" && (
        <RunPreview
          previewMode={previewMode}
          runObjects={runObjects}
          runScale={runScale}
          logicalSize={logicalSize}
          displayMode={displayMode}
          localization={(runStateRef.current as any).localization || gameSettings.localization}
          activeLocale={(runStateRef.current as any).activeLocale || gameSettings.localization.previewLocale}
          runWrapperRef={runWrapperRef}
          runCanvasRef={runCanvasRef}
          runStateRef={runStateRef}
          joysticks={joysticks}
          showDebugConsole={showDebugConsole}
          debugLogs={debugLogs}
          runtimeErrors={runtimeErrors}
          variables={variables}
          objects={objects}
          currentFps={currentFps}
          showCollisionOverlay={showCollisionOverlay}
          showWheelDebug={showWheelDebug}
          updateTouchGlobals={updateTouchGlobals}
          executeScripts={executeScripts}
          handleStopRun={handleStopRun}
          isPaused={isRuntimePaused}
          onTogglePause={toggleRuntimePause}
          setShowDebugConsole={setShowDebugConsole}
          setDebugLogs={setDebugLogs}
          setShowCollisionOverlay={setShowCollisionOverlay}
          showWorldLines={showWorldLines}
          showCameraLines={showCameraLines}
          playOnly={playOnly}
        />
      )}
      {playOnly && runSplashActive && (
        <SplashOverlay gameSettings={gameSettings} onDone={() => setRunSplashActive(false)} />
      )}
    <div className="sharp-ui flex flex-col h-screen w-full bg-[#1e1e1e] text-[#cccccc] font-sans selection:bg-[#2c5d87] overflow-hidden text-[11px]">
      {previewMode === "edit" && (
        /* FIX (STALE PREFS): TopToolbar's saveAndBack spreads the ORIGINAL
           `project` prop, which still holds preference values from load time.
           Toggling an editor pref (Grid Snap, Rename copied objects, ...) then
           exiting via Home used to re-save the STALE values over the correct
           auto-saved snapshot. Merge the current editor states on the way out. */
        <TopToolbar
          project={project}
          extraProjectData={{ fonts, drawAssets, animationClips, gameSettings, joysticks, resolutionMode, devicePreview, displayMode }}
          assets={assets}
          objects={objects}
          variables={variables}
          scenes={scenes}
          activeSceneId={activeSceneId}
          showScenesMenu={showScenesMenu}
          setShowScenesMenu={setShowScenesMenu}
          sceneMenuId={sceneMenuId}
          setSceneMenuId={setSceneMenuId}
          editingSceneId={editingSceneId}
          setEditingSceneId={setEditingSceneId}
          confirmDeleteId={confirmDeleteId}
          setConfirmDeleteId={setConfirmDeleteId}
          sceneHoldTimeoutRef={sceneHoldTimeoutRef}
          showAddObjectMenu={showAddObjectMenu}
          setShowAddObjectMenu={setShowAddObjectMenu}
          onOpenAddObjectMenu={handleAddObjectClick}
          onOpenTools={() => setShowToolsMenu(true)}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={handleUndo}
          onRedo={handleRedo}
          addDestination={effectiveAddDestination}
          setAddDestination={setAddDestination}
          addChildTargetName={addChildTarget ? (addChildTarget.name || "selected object") : undefined}
          localStorageExists={localStorageExists}
          onAddSceneInstance={(sceneId) => { setShowAddObjectMenu(false); addSceneInstanceObject(sceneId); }}
          sceneInstanceScenes={embeddableScenes}
          setShowAssetSelector={setShowAssetSelector}
          setShowSoundManager={setShowSoundManager}
          isPanelOpen={isPanelOpen}
          setIsPanelOpen={setIsPanelOpen}
          isDownloadingSource={isDownloadingSource}
          setShowSettings={setShowSettings}
          onOpenGameSettings={() => setShowGameSettings(true)}
          onOpenTutorials={() => setTutorialMenuOpen(true)}
          onOpenProjectBackups={() => setShowProjectBackups(true)}
          toggleFullScreen={toggleFullScreen}
          fitToView={fitToView}
          gridSnap={gridSnap}
          setGridSnap={setGridSnap}
          gridSnapValue={gridSnapValue}
          setGridSnapValue={setGridSnapValue}
          handleDownloadSource={handleDownloadSource}
          onBack={(p) => onBack({
            ...p,
            editorGrid,
            gridSnap,
            gridSnapValue,
            graphicsQuality,
            devicePreview,
            displayMode,
            renameCopiedObjects,
            offsetDuplicatedObjects,
          })}
          onSaveNow={saveProjectNow}
          addScene={addScene}
          switchScene={switchScene}
          onDeleteScene={deleteScene}
          setScenes={setScenes}
          addObject={() => {
            if (effectiveAddDestination === "child" && addChildTarget) {
              addChildCubeToTarget(addChildTarget.id);
            } else {
              addObject();
            }
          }}
          addScriptObject={() => {
            if (effectiveAddDestination === "child" && addChildTarget) {
              addChildScriptToTarget(addChildTarget.id);
            } else {
              addScriptObject();
            }
          }}
          addScriptBlocksObject={() => {
            if (effectiveAddDestination === "child" && addChildTarget) {
              addChildScriptBlocksToTarget(addChildTarget.id);
            } else {
              addScriptBlocksObject();
            }
          }}
          onOpenResources={() => setShowResources(true)}
          onAddSprite={() => {
            if (effectiveAddDestination === "child" && addChildTarget) {
              setShowAssetSelector({ forNewChild: true, childParentId: addChildTarget.id });
            } else {
              setShowAssetSelector({ forNewObject: true });
            }
          }}
          onAddText={() => {
            if (effectiveAddDestination === "child" && addChildTarget) {
              addChildTextToTarget(addChildTarget.id);
            } else {
              addTextObject();
            }
          }}
          onAddUIControl={(kind: UIControlKind) => {
            const targetId = effectiveAddDestination === "child" ? addChildTarget?.id : undefined;
            if (targetId && findByIdInTree(objects, targetId)?.obj?.type === "scene") return;
            const names = targetId ? childObjectNames(targetId) : rootObjectNames();
            const object = createUIControlObject(kind, objects.length, collectObjectIds(), names) as RenderObject;
            if (targetId) {
              setObjects((prev) => addChildToTree(prev, targetId, object));
              selectAddedChild(targetId, object.id);
            } else {
              setObjects((prev) => [...prev, object]);
              selectRootObject(object.id);
            }
          }}
          onAddNode={() => {
            if (effectiveAddDestination === "child" && addChildTarget) {
              addChildNodeToTarget(addChildTarget.id);
            } else {
              addNodeObject();
            }
          }}
          onAddLocalStorage={() => {
            if (effectiveAddDestination === "child" && addChildTarget) {
              addChildLocalStorageToTarget(addChildTarget.id);
            } else {
              addLocalStorageObject();
            }
          }}
          onAddClip={() => {
            if (effectiveAddDestination === "child" && addChildTarget) {
              addChildClipToTarget(addChildTarget.id);
            } else {
              addClipObject();
            }
          }}
          onAddScroll={() => {
            if (effectiveAddDestination === "child" && addChildTarget) {
              addChildScrollToTarget(addChildTarget.id);
            } else {
              addScrollObject();
            }
          }}
          onAddGrid={() => {
            if (effectiveAddDestination === "child" && addChildTarget) {
              addChildGridToTarget(addChildTarget.id);
            } else {
              addGridObject();
            }
          }}
          onAddParallax={() => {
            if (effectiveAddDestination === "child" && addChildTarget) {
              addChildParallaxToTarget(addChildTarget.id);
            } else {
              addParallaxObject();
            }
          }}
          onAddTilemap={() => {
            if (effectiveAddDestination === "child" && addChildTarget) {
              addChildTilemapToTarget(addChildTarget.id);
            } else {
              addTilemapObject();
            }
          }}
          onAddJoystick={() => {
            if (effectiveAddDestination === "child" && addChildTarget) {
              addJoystickWidget(addChildTarget.id);
            } else {
              addJoystickWidget();
            }
          }}
          onAddBar={() => {
            if (effectiveAddDestination === "child" && addChildTarget) {
              addBarWidget(addChildTarget.id);
            } else {
              addBarWidget();
            }
          }}
          onAddHpBar={() => {
            if (effectiveAddDestination === "child" && addChildTarget) {
              addHpBarWidget(addChildTarget.id);
            } else {
              addHpBarWidget();
            }
          }}
          handleRun={handleRun}
        />
      )}
      {/* Main Workspace */}
      <div className="flex flex-1 overflow-hidden relative">
        {/* Teamwork overlay — live cursors (only visible when in a room)
            HIDDEN bila COLLAB_ENABLED=false. */}
        {COLLAB_ENABLED && <TeamworkOverlay />}
        {/* Canvas Area */}
        {previewMode === "edit" && (
          <div
            className="flex-1 relative bg-[#383838] overflow-hidden cursor-grab active:cursor-grabbing touch-none"
            ref={(el) => {
              // FIX (P1): Attach BOTH refs — containerRef (for canvas math) and
              // cursorRef (for teamwork cursor broadcast). Previously only
              // containerRef was attached, so useCursorBroadcast never received
              // pointer events and live cursors were dead code.
              (containerRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
              (cursorRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
            }}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            onWheel={handleCanvasWheel}
          >
            {/* Zoom & Pan Container */}
            <div
              className="absolute origin-top-left"
              ref={canvasWrapperRef}
              style={{
                transform: `translate(${canvasT.x}px, ${canvasT.y}px) scale(${canvasT.z})`,
              }}
            >
              {/* Grid & Axis Previews */}
              {/* Main Axis Lines representing 0,0 — X axis (hijau, horizontal di Y=0) dan Y axis (merah, vertical di X=0).
                  FIX (WORLD LINES BUG): these were HARDCODED and ignored the
                  "World Origin Axes" setting — turning the setting OFF left the
                  editor's red/green origin lines visible. Now they only render
                  when showWorldLines is ON. OFF = truly off (no subtle color).
                  FIX (AXES SINK): z-[2147482990] — garisan axis SENTIASA di atas
                  objek (dulu tiada z-index → tenggelam di bawah objek z>0).
                  Sedikit di bawah guide overlay (2147483000) supaya border GAME
                  VIEW menang di persimpangan. */}
              {showWorldLines && (
                <>
                  {/* Origin axes — SATU warna neutral halus (dua warna merah/
                      hijau nampak macam debug prototype). Kedudukan tetap
                      sama; hanya gaya yang ditone-down. */}
                  <div className="absolute left-[0px] top-[-5000px] w-px h-[10000px] bg-white/15 pointer-events-none z-[2147482990]" />
                  <div className="absolute top-[0px] left-[-5000px] h-px w-[10000px] bg-white/15 pointer-events-none z-[2147482990]" />
                  <div className="absolute top-[4px] left-[2px] text-[9px] font-mono text-white/25 pointer-events-none font-bold z-[2147482990]">
                    Y=0
                  </div>
                  <div className="absolute top-[-14px] left-[2px] text-[9px] font-mono text-white/25 pointer-events-none font-bold z-[2147482990]">
                    X=0
                  </div>
                </>
              )}
              {/* GAME VIEW + DEVICE PREVIEW SYSTEM (ganti SafeZone lama)
                  ----------------------------------------------------------
                  Editor tunjuk full canvas (1280×720 atau 720×1280) sebagai
                  GAME VIEW box. Bila user pilih device preview (4:3, 19.5:9, etc),
                  kita tunjuk DEVICE FRAME overlay — kawasan yang AKTUAL nampak
                  pada device itu selepas Cover crop.

                  Object dengan anchor != "free" akan auto-reposition berdasarkan
                  device preview supaya user nampak macam mana layout akan muncul
                  pada device tersebut.

                  Ini berbeza dari SafeZone lama yang hanya tunjuk "safe area"
                  tanpa reposition object. Sekarang: user test layout secara
                  visual & realtime, bukan tekaan. */}
              {(() => {
              const ls = getLogicalSizeForMode(resolutionMode);
              // Cari device preset yang dipilih
              const selectedDevice = DEVICE_PRESETS.find(d => d.id === devicePreview) || DEVICE_PRESETS[0];
              // Kira visible region untuk device preview (dalam logical coords)
              const visRegion = computeDevicePreviewRegion(selectedDevice.aspect, ls);
              return (<>
                {/* PLATE (z-0) — backdrop brightness + shadow sahaja. Kekal di
                    BAWAH objek (behavior asal) supaya backdrop-filter tak ubah
                    warna objek di dalam game view. */}
                <div
                  className="absolute pointer-events-none shadow-[0_0_20px_rgba(0,0,0,0.5)] z-0 backdrop-brightness-110"
                  style={{
                    left: -ls.w/2,
                    top: -ls.h/2,
                    width: ls.w,
                    height: ls.h,
                  }}
                />
                {/* GUIDE OVERLAY — GARISAN KAMERA SENTIASA DI ATAS OBJEK.
                    FIX (CAMERA LINES SINK): sebelum ini semua visual guide
                    (border GAME VIEW, label, crop tint, device frame, dot,
                    crosshair) duduk dalam box z-0 → objek dengan zIndex
                    (termasuk objek biasa z=0, sebab ia lewat dalam DOM)
                    melukis DI ATAS garisan → garisan "tenggelam" bila ada
                    objek besar / background penuh menutup kanvas. Sekarang
                    semua visual guide dipindah ke overlay z-[2147483000]
                    (hampir int32 max) — sentiasa di atas SEMUA objek walau
                    object z tinggi sekalipun. pointer-events-none →
                    drag/select objek tak terhalang sama sekali. */}
                <div
                  className="absolute pointer-events-none z-[2147483000]"
                  style={{
                    left: -ls.w/2,
                    top: -ls.h/2,
                    width: ls.w,
                    height: ls.h,
                  }}
                >
                {/* Garisan frame kamera (camera canvas bounds) — di atas semua objek */}
                <div className="absolute inset-0 border-2 border-white/50 pointer-events-none" />
                {/* DEVICE FRAME — tunjuk kawasan yang akan nampak pada device
                    yang dipilih. Kalau "native" (16:9), frame = full canvas.
                    Kalau 4:3 tablet, frame = narrower (crop kiri/kanan).
                    Kalau 19.5:9 tall, frame = shorter (crop atas/bawah). */}
                {devicePreview !== "native" && (
                  <>
                    {/* Crop overlay — tinted red di bahagian yang akan ter-crop */}
                    {(() => {
                      const cropLeft = visRegion.left - (-ls.w/2);
                      const cropRight = (ls.w/2) - visRegion.right;
                      const cropTop = visRegion.top - (-ls.h/2);
                      const cropBottom = (ls.h/2) - visRegion.bottom;
                      return (
                        <>
                          {cropLeft > 0 && (
                            <div className="absolute bg-red-900/30 pointer-events-none"
                              style={{ left: 0, top: 0, width: cropLeft, height: ls.h }} />
                          )}
                          {cropRight > 0 && (
                            <div className="absolute bg-red-900/30 pointer-events-none"
                              style={{ right: 0, top: 0, width: cropRight, height: ls.h }} />
                          )}
                          {cropTop > 0 && (
                            <div className="absolute bg-red-900/30 pointer-events-none"
                              style={{ left: 0, top: 0, width: ls.w, height: cropTop }} />
                          )}
                          {cropBottom > 0 && (
                            <div className="absolute bg-red-900/30 pointer-events-none"
                              style={{ left: 0, bottom: 0, width: ls.w, height: cropBottom }} />
                          )}
                        </>
                      );
                    })()}
                    {/* Visible region border */}
                    <div
                      className="absolute border-2 border-dashed pointer-events-none z-10"
                      style={{
                        left: visRegion.left + ls.w/2,
                        top: visRegion.top + ls.h/2,
                        width: visRegion.w,
                        height: visRegion.h,
                        borderColor: selectedDevice.color,
                      }}
                    >
                      <div className="absolute -top-4 left-0 text-[9px] font-bold uppercase tracking-widest bg-black/60 px-1 py-0.5 rounded whitespace-nowrap"
                        style={{ color: selectedDevice.color }}>
                        {selectedDevice.label}
                      </div>
                    </div>
                  </>
                )}
                {/* Center indicator mapping to (0,0) */}
                <div className="absolute w-1.5 h-1.5 rounded-full bg-white/40 shadow-sm" style={{ left: ls.w/2 - 3, top: ls.h/2 - 3 }} />
                <div className="absolute top-1 left-1 text-[10px] text-white/70 font-bold uppercase tracking-widest bg-black/40 px-1.5 py-0.5 rounded">
                  {resolutionMode === "portrait"
                    ? "GAME VIEW 720×1280"
                    : "GAME VIEW 1280×720"}
                </div>
                <div className="absolute bottom-1 left-1 text-[8px] text-white/30 font-mono bg-black/40 px-1 rounded">
                  UI (0,0) = top-left
                </div>
                <div className="absolute bottom-1 right-1 text-[9px] text-white/40 font-mono">
                  center = (0,0)
                </div>
                {/* Crosshair guides (faint, center) supaya user nampak origin */}
                <div className="absolute left-1/2 -translate-x-1/2 top-2 bottom-2 w-px bg-white/5 pointer-events-none" />
                <div className="absolute top-1/2 -translate-y-1/2 left-2 right-2 h-px bg-white/5 pointer-events-none" />
                </div>
              </>
              );})()}
              {/* Grid background effect pattern (100x100 blocks) */}
              {editorGrid && (
                <div
                  className="absolute inset-[-2000px] pointer-events-none opacity-10"
                  style={{
                    backgroundImage:
                      "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)",
                    backgroundSize: "50px 50px",
                    backgroundPosition: "center center",
                  }}
                />
              )}
              {/* Render Objects */}
              {/* PERF FIX: Hoist anchor calculations OUTSIDE objects.map supaya
                  dikira SEKALI per render (bukan per-object). Sebelum ni, setiap
                  object kira getLogicalSizeForMode + DEVICE_PRESETS.find +
                  computeDevicePreviewRegion → O(N) per render → FPS drop bila
                  drag object (60fps × N objects × 3 expensive lookups). */}
              {(() => {
                const lsForAnchor = getLogicalSizeForMode(resolutionMode);
                const selectedDevForAnchor = DEVICE_PRESETS.find(d => d.id === devicePreview) || DEVICE_PRESETS[0];
                const editorVisRegion = devicePreview !== "native"
                  ? computeDevicePreviewRegion(selectedDevForAnchor.aspect, lsForAnchor)
                  : {
                      left: -lsForAnchor.w / 2,
                      top: -lsForAnchor.h / 2,
                      right: lsForAnchor.w / 2,
                      bottom: lsForAnchor.h / 2,
                      w: lsForAnchor.w,
                      h: lsForAnchor.h,
                    };
                // PARALLAX (editor preview): compensate the canvas pan so a
                // parallax layer moves slower when the user pans the editor.
                const editorParallax = computeParallaxFactors(displayObjects);
                return displayObjects.map((obj, idx) => {
                // VISIBILITY: skip hidden objects (and their children are
                // handled by the children render pass below via hiddenObjectIds).
                if (allEditorHiddenIds.has(obj.id)) return null;
                const spriteComp = obj.components?.find(
                  (c) => c.type === "sprite",
                ) as SpriteComponent;
                const textComp = obj.components?.find(
                  (c) => c.type === "text",
                ) as TextComponent;
                const rigidbodyComp = obj.components?.find(
                  (c) => c.type === "rigidbody",
                ) as RigidbodyComponent;
                // Anchor "stretch" is a layout instruction: an image must fill
                // the resolved object rectangle too. Previously the separate
                // Sprite "Stretch Image" toggle could leave object-fit:contain
                // inside a full-screen anchored object, creating visible gaps.
                // FIX (DEFENSIVE): Guard against missing transform.anchor —
                // can happen if a compressed project was imported without
                // going through parseGamePackage (legacy path). Default to
                // "free" which is the no-anchor behavior.
                const forceSpriteFill = obj.transform?.anchor === "stretch";
                // Image alpha is preserved for both contain and fill modes.
                // Stretch changes geometry only; the image must not acquire a
                // solid backing color when it contains transparent pixels.
                const bgColor = getSpriteBackgroundColor(spriteComp);
                const anchoredTransform = applyAnchor(obj.transform || { x: 0, y: 0, sX: 50, sY: 50, rot: 0, anchor: "free" }, editorVisRegion, lsForAnchor);
                const dispX = (typeof anchoredTransform.x === 'number' && !isNaN(anchoredTransform.x) && isFinite(anchoredTransform.x)) ? anchoredTransform.x : 0;
                const dispY = (typeof anchoredTransform.y === 'number' && !isNaN(anchoredTransform.y) && isFinite(anchoredTransform.y)) ? anchoredTransform.y : 0;
                const dispSX = Math.abs((typeof anchoredTransform.sX === 'number' && !isNaN(anchoredTransform.sX) && isFinite(anchoredTransform.sX)) ? anchoredTransform.sX : 0);
                const dispSY = Math.abs((typeof anchoredTransform.sY === 'number' && !isNaN(anchoredTransform.sY) && isFinite(anchoredTransform.sY)) ? anchoredTransform.sY : 0);
                // Objects without sprite/text (e.g. Nodes) have sX=1, sY=1 →
                // 1×1 pixel on canvas. Impossible to click. Enforce a minimum
                // visible + clickable size for these "container" objects.
                const isScroll = obj.type === 'scroll';
                // SCENE COMPOSITION: instance anchor — teal dashed frame + badge
                const isSceneAnchor = obj.type === "scene";
                const isNodeLike = !spriteComp && !textComp && !isScroll;
                // FIX: clip objects previously rendered with the same purple
                // dashed "node-like" outline, which read as a stuck dashed
                // border on the canvas. Clips now draw NO dashed border —
                // selection is shown by the blue ring only.
                const isClipObject = obj.type === "clip" || (obj as any).clipShape !== undefined;
                const MIN_NODE_SIZE = 32;
                const renderW = isNodeLike ? Math.max(dispSX, MIN_NODE_SIZE) : dispSX;
                const renderH = isNodeLike ? Math.max(dispSY, MIN_NODE_SIZE) : dispSY;
                return (
                  <div
                    key={`${obj.id}-${idx}`}
                    onPointerDown={(e) => { setSelectedChildId(null); handleObjPointerDown(e, obj.id); }}
                    onPointerMove={handleObjPointerMove}
                    onPointerUp={handleObjPointerUp}
                    onPointerCancel={handleObjPointerUp}
                    className={cn(
                      "absolute flex items-center justify-center font-bold text-white/50 select-none touch-none",
                      spriteComp ? "shadow-sm" : "",
                      transformMode === "free" || transformMode === "pos"
                        ? "cursor-move"
                        : "cursor-pointer",
                      selectedId === obj.id
                        ? "ring-2 ring-[#4a90e2] ring-offset-1 ring-offset-[#383838]"
                        : spriteComp || textComp
                          ? "hover:ring-1 hover:ring-white/30"
                          : "",
                      // v1.9.1 (permintaan user): JANGAN papar garisan kotak
                      // putus-putus pada script, tilemap, node, scroll, scene,
                      // grid, parallax atau objek tanpa sprite — kanvas bersih.
                    )}
                    style={{
                      left: dispX,
                      top: dispY,
                      width: renderW,
                      height: renderH,
                      marginLeft: -renderW / 2,
                      marginTop: -renderH / 2,
                      transform: `scale(${obj.transform.sX < 0 ? -1 : 1}, ${obj.transform.sY < 0 ? -1 : 1}) rotate(${(typeof obj.transform.rot === 'number' && !isNaN(obj.transform.rot) && isFinite(obj.transform.rot)) ? obj.transform.rot : 0}deg)`,
                      transformOrigin: "50% 50%",
                      // FIX (P1): Remote selection outline. If another peer has
                      // this object selected, show a colored box-shadow ring in
                      // THEIR peer color. This doesn't interfere with the local
                      // ring-2 ring-[#4a90e2] (which uses CSS outline via Tailwind
                      // ring utilities). Box-shadow is used here so it composes
                      // cleanly with the existing boxShadow on the wrapper.
                      boxShadow: remoteSelectionColors.has(obj.id) && selectedId !== obj.id
                        ? `0 0 0 2px ${remoteSelectionColors.get(obj.id)}`
                        : undefined,
                      // UPGRADE: Buang opacity dari wrapper! Sebelum ni, wrapper guna
                      // obj.transform.opacity → CSS opacity INHERIT ke semua children
                      // (sprite + text). Bila object opacity 0, text juga hilang.
                      // Sekarang: opacity dipindahkan ke SPRITE sahaja (img element).
                      // Text ada opacity sendiri → kekal visible walaupun object opacity 0.
                      // Background color: apply opacity via rgba conversion (rough for hex).
                      backgroundColor: (() => {
                        const op = (typeof obj.transform.opacity === 'number' && !isNaN(obj.transform.opacity) && isFinite(obj.transform.opacity)) ? obj.transform.opacity : 1;
                        if (op <= 0) return "transparent";
                        if (isSceneAnchor) return "rgba(255, 255, 255, 0.03)";
                        if (isScroll) return "rgba(255, 255, 255, 0.03)";
                        if (isNodeLike) return "rgba(255, 255, 255, 0.04)";
                        return bgColor;
                      })(),
                      // (v2.0.8) GIZMO TOUCH/Z FIX: objek DIPILIH sentiasa di
                      // atas SEMUA objek lain semasa edit. Dulu bump +1000 sahaja —
                      // objek lain dengan z >= 1000 (ditetapkan di Properties)
                      // melitupi gizmo move/scale/rotate → tap touchscreen kena
                      // objek atas, gizmo "tak work". 100000 > mana-mana z praktikal.
                      zIndex: selectedId === obj.id ? 100000 : (obj.transform.z || 0),
                    }}
                  >
                    {/* SCENE COMPOSITION: anchor badge — shows the source scene
                        name so the live reference is obvious on the canvas. */}
                    {isSceneAnchor && (
                      <span className="absolute -top-2 left-1 z-[2] bg-[#1a1a1a] text-[#999] text-[8px] font-medium px-1 rounded border border-white/10 pointer-events-none whitespace-nowrap">
                        {(() => {
                          const src = scenes.find((s) => s.id === (obj as any).sceneInstance?.sceneId);
                          return `${src?.name || "scene"} (scene)`;
                        })()}
                      </span>
                    )}
                    {/* FIX (USER): "benda kotak" (ikon node) + nama objek
                        DIBUANG sepenuhnya — walau selected atau tidak.
                        Kanvas kini bersih; identiti objek cukup dengan
                        Hierarchy panel di kanan. */}
                    {/* TILEMAP — kanvas chunk (viewport culled) di asalan objek (pusat div). */}
                    {(obj as any).type === "tilemap" && (() => {
                      const cw = containerRef.current?.clientWidth || 1280;
                      const ch = containerRef.current?.clientHeight || 800;
                      const z = canvasT.z || 1;
                      const vp = worldRectToTilemapViewport(
                        -canvasT.x / z, -canvasT.y / z,
                        (cw - canvasT.x) / z, (ch - canvasT.y) / z,
                        dispX, dispY, Number(obj.transform.rot || 0),
                      );
                      return (
                        <TilemapView
                          data={(obj as any).tilemap}
                          opacity={(typeof obj.transform.opacity === 'number' && isFinite(obj.transform.opacity)) ? obj.transform.opacity : 1}
                          viewport={vp}
                        />
                      );
                    })()}
                    {obj.uiControl && <UIControlView config={obj.uiControl} interactive={false} />}
                    {/* Visual for the sprite */}
                    {spriteComp && spriteComp.assetUrl ? (
                      spriteComp.tile ? (
                        <TiledSprite
                          assetUrl={spriteComp.assetUrl}
                          tileScale={spriteComp.tileScale}
                          tileOffsetX={spriteComp.tileOffsetX}
                          tileOffsetY={spriteComp.tileOffsetY}
                          tint={spriteComp.tint}
                          color={spriteComp.color}
                          opacity={(typeof obj.transform.opacity === 'number' && !isNaN(obj.transform.opacity) && isFinite(obj.transform.opacity)) ? obj.transform.opacity : 1}
                        />
                      ) : (
                        <SpriteVisual
                          assetUrl={spriteComp.assetUrl}
                          color={spriteComp.color}
                          tint={spriteComp.tint}
                          objectFit={resolveSpriteObjectFit(spriteComp.stretch, forceSpriteFill)}
                          frameRect={spriteComp.frameRect}
                          opacity={(typeof obj.transform.opacity === 'number' && !isNaN(obj.transform.opacity) && isFinite(obj.transform.opacity)) ? obj.transform.opacity : 1}
                          alt={obj.name}
                        />
                      )
                    ) : null}
                    {/* FIX (USER): label nama pada sprite tanpa imej dibuang —
                        nama objek tak lagi dilukis atas kanvas. */}
                    {textComp && (
                      <RichTextView
                        textComp={textComp}
                        displayText={translateGameText(
                          gameSettings.localization,
                          textComp.translationKey || "",
                          gameSettings.localization.previewLocale,
                          textComp.text,
                        )}
                        flipX={obj.transform.sX < 0}
                        flipY={obj.transform.sY < 0}
                      />
                    )}
                    {/* FIX (P1): Remote "editing by X" badge — shows when another
                        peer is editing this object's script. Renders a small
                        colored badge in the peer's color with their name, so
                        users know not to open the same script editor and clobber
                        each other's edits. Visible on root AND child objects. */}
                    {remoteEditingObjects.has(obj.id) && (() => {
                      const editor = remoteEditingObjects.get(obj.id)!;
                      return (
                        <div
                          className="absolute -top-3 left-1 text-white text-[8px] font-bold px-1.5 py-0.5 rounded shadow-md pointer-events-none z-30 flex items-center gap-1 whitespace-nowrap"
                          style={{ backgroundColor: editor.peerColor }}
                          title={`${editor.peerName} is editing this object's script`}
                        >
                          <span>✎</span>
                          <span className="max-w-[60px] truncate">{editor.peerName}</span>
                        </div>
                      );
                    })()}
                    {/* Collision Visual — FIX (USER): outline kuning HANYA
                        dipaparkan bila objek itu DIPILIH. Bila tak dipilih,
                        apa-apa visual collision disembunyikan. */}
                    {(() => {
                        const coll = obj.components?.find((c) => c.type === "collision") as CollisionComponent;
                        if (!coll) return null;
                        const isCircle = coll.collisionType === "circle";
                        const isPolygon = coll.collisionType === "polygon";
                        const isSelected = selectedId === obj.id;
                        if (!isSelected) return null;
                        const isCollisionMode = isSelected && transformMode === "collision";
                        const zoom = canvasT.z || 1;
                        const localDrag = (startX: number, startY: number, ev: PointerEvent) => {
                          const dx = (ev.clientX - startX) / zoom;
                          const dy = (ev.clientY - startY) / zoom;
                          const rad = -obj.transform.rot * (Math.PI / 180);
                          return {
                            x: dx * Math.cos(rad) - dy * Math.sin(rad),
                            y: dx * Math.sin(rad) + dy * Math.cos(rad),
                          };
                        };
                        const startCollisionDrag = (e: React.PointerEvent, mode: string, extra: any = {}) => {
                          e.stopPropagation();
                          const el = e.currentTarget as HTMLElement;
                          el.setPointerCapture(e.pointerId);
                          const sx = e.clientX;
                          const sy = e.clientY;
                          const start = {
                            offsetX: coll.offsetX || 0,
                            offsetY: coll.offsetY || 0,
                            width: Math.max(5, coll.width || Math.abs(obj.transform.sX) || 50),
                            height: Math.max(5, coll.height || Math.abs(obj.transform.sY) || 50),
                            points: (extra.points || coll.points || []).map((p: any) => ({...p})),
                          };
                          const move = (ev: PointerEvent) => {
                            const d = localDrag(sx, sy, ev);
                            // FIX (P3): Snap vertex movement to 10px grid when gridSnap is on.
                            // Applies only to "point" mode (vertex drag) — move/resize stay free
                            // so the collider can be positioned at sub-grid precision.
                            const snap = (v: number) => gridSnap ? Math.round(v / gridSnapValue) * gridSnapValue : v;
                            const patch: any = {};
                            if (mode === "move") {
                              patch.offsetX = start.offsetX + d.x;
                              patch.offsetY = start.offsetY + d.y;
                            } else if (mode === "resize") {
                              const side = extra.side;
                              if (isCircle) {
                                const delta = side.includes("l") || side === "left" ? -d.x : side.includes("r") || side === "right" ? d.x : side.includes("t") || side === "top" ? -d.y : d.y;
                                const dia = Math.max(5, start.width + delta * 2);
                                patch.width = dia;
                                patch.height = dia;
                              } else {
                                let w = start.width;
                                let h = start.height;
                                let ox = start.offsetX;
                                let oy = start.offsetY;
                                if (side.includes("l") || side === "left") { w = Math.max(5, start.width - d.x); ox = start.offsetX + d.x / 2; }
                                if (side.includes("r") || side === "right") { w = Math.max(5, start.width + d.x); ox = start.offsetX + d.x / 2; }
                                if (side.includes("t") || side === "top") { h = Math.max(5, start.height - d.y); oy = start.offsetY + d.y / 2; }
                                if (side.includes("b") || side === "bottom") { h = Math.max(5, start.height + d.y); oy = start.offsetY + d.y / 2; }
                                patch.width = w;
                                patch.height = h;
                                patch.offsetX = ox;
                                patch.offsetY = oy;
                              }
                            } else if (mode === "point") {
                              const idx = extra.index;
                              const pts = start.points.map((p: any) => ({...p}));
                              pts[idx] = { x: snap(pts[idx].x + d.x), y: snap(pts[idx].y + d.y) };
                              patch.points = pts;
                            }
                            updateComponent(coll.id, patch);
                          };
                          const up = (ev: PointerEvent) => {
                            el.removeEventListener("pointermove", move);
                            el.removeEventListener("pointerup", up);
                            el.removeEventListener("pointercancel", up);
                            try { el.releasePointerCapture(ev.pointerId); } catch {}
                          };
                          el.addEventListener("pointermove", move);
                          el.addEventListener("pointerup", up);
                          el.addEventListener("pointercancel", up);
                        };
                        const polygonWidth = Math.max(5, coll.width || Math.abs(obj.transform.sX) || 50);
                        const polygonHeight = Math.max(5, coll.height || Math.abs(obj.transform.sY) || 50);
                        const deletePolygonVertex = (e: React.PointerEvent, idx: number) => {
                          e.stopPropagation();
                          if (!e.shiftKey) return;
                          updateComponent(coll.id, {
                            points: removeClipPolygonVertex(coll.points, idx, polygonWidth, polygonHeight),
                          });
                        };
                        const insertPolygonVertex = (e: React.PointerEvent, afterIdx: number) => {
                          e.stopPropagation();
                          updateComponent(coll.id, {
                            points: insertClipPolygonVertex(coll.points, polygonWidth, polygonHeight, afterIdx),
                          });
                        };
                        if (isPolygon) {
                          const pts = getClipPolygonPoints(coll.points, polygonWidth, polygonHeight);
                          // Colored vertex dots — dahulu muncul seawal objek
                          // selected walaupun dalam mod Select (free). Kini hanya
                          // dalam mod Adjust Collision (untuk edit) atau Position/
                          // Scale (rujukan bentuk), bukan free-select.
                          const handlesActive = isCollisionMode || (isSelected && (transformMode === "pos" || transformMode === "scale"));
                          return (
                            <div
                              className={cn("absolute", isCollisionMode ? "z-30" : isSelected ? "z-20" : "z-5 opacity-70")}
                              style={{
                                left: "50%", top: "50%", width: 0, height: 0,
                                marginLeft: coll.offsetX || 0, marginTop: coll.offsetY || 0,
                                pointerEvents: handlesActive ? "auto" : "none",
                              }}
                            >
                              <PolygonEditOutline
                                points={pts}
                                variant="root-collision"
                                fillColor="none"
                                strokeColor={isSelected ? "rgb(250, 204, 21)" : "rgba(250, 204, 21, 0.5)"}
                                strokeWidth={isSelected ? POLYGON_OUTLINE_STROKE_PX : 1}
                              />
                              {handlesActive && (
                                <PolygonEditHandles
                                  points={pts}
                                  variant="root-collision"
                                  vertexColor={vertexColor}
                                  accentColor="#4a90e2"
                                  moveCenter={{ x: 0, y: 0 }}
                                  moveTitle="Move collision offset"
                                  onMovePointerDown={(e) => startCollisionDrag(e, "move")}
                                  onVertexPointerDown={(e, pIdx) => {
                                    if (e.shiftKey) deletePolygonVertex(e, pIdx);
                                    else startCollisionDrag(e, "point", { index: pIdx, points: pts });
                                  }}
                                  onEdgePointerDown={(e, pIdx) => insertPolygonVertex(e, pIdx)}
                                />
                              )}
                            </div>
                          );
                        }
                        const w = Math.max(5, coll.width || Math.abs(obj.transform.sX) || 50);
                        const h = isCircle ? w : Math.max(5, coll.height || Math.abs(obj.transform.sY) || 50);
                        const handles = [
                          {side:"tl", x:0, y:0, cursor:"nwse-resize"}, {side:"tr", x:w, y:0, cursor:"nesw-resize"},
                          {side:"bl", x:0, y:h, cursor:"nesw-resize"}, {side:"br", x:w, y:h, cursor:"nwse-resize"},
                          {side:"left", x:0, y:h/2, cursor:"ew-resize"}, {side:"right", x:w, y:h/2, cursor:"ew-resize"},
                          {side:"top", x:w/2, y:0, cursor:"ns-resize"}, {side:"bottom", x:w/2, y:h, cursor:"ns-resize"},
                        ];
                        return (
                          <div
                            // "dot-round": .sharp-ui * memaksa border-radius 0 — tanpa kelas
                            // pengecualian ini collider BULAT dilukis sebagai KOTAK.
                            className={cn("absolute border-[2px] border-yellow-400", isCollisionMode ? "z-30" : "z-5 opacity-70", isCircle ? "rounded-full dot-round" : "")}
                            style={{
                              left: "50%", top: "50%",
                              width: w, height: h,
                              marginLeft: -w / 2 + (coll.offsetX || 0),
                              marginTop: -h / 2 + (coll.offsetY || 0),
                              background: "transparent",
                              boxShadow: "none",
                              pointerEvents: isCollisionMode ? "auto" : "none",
                              borderColor: isSelected ? "rgb(250, 204, 21)" : "rgba(250, 204, 21, 0.5)",
                            }}
                          >
                            {isSelected && !isCollisionMode && (transformMode === "pos" || transformMode === "scale") && (() => {
                              // Colored shape dots — box = 4 corners, circle =
                              // 4 cardinal points. Dahulu muncul setiap kali
                              // selected (termasuk mod Select) — kini hanya dalam
                              // mod Position/Scale di mana ia relevan sebagai
                              // rujukan bentuk; dalam Select free tiada titik.
                              // In Adjust mode the interactive white handles
                              // take over instead.
                              const shapeDots = isCircle
                                ? [{ x: w / 2, y: 0 }, { x: w, y: h / 2 }, { x: w / 2, y: h }, { x: 0, y: h / 2 }]
                                : [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
                              return shapeDots.map((dot, dotIndex) => (
                                <span
                                  key={`collision-dot-${dotIndex}`}
                                  aria-hidden="true"
                                  data-polygon-vertex-dot="root-collision-shape"
                                  style={{
                                    position: "absolute",
                                    left: dot.x,
                                    top: dot.y,
                                    width: POLYGON_VERTEX_DOT_PX,
                                    height: POLYGON_VERTEX_DOT_PX,
                                    borderRadius: "50%",
                                    background: vertexColor(dotIndex),
                                    border: `${POLYGON_VERTEX_DOT_RING_PX}px solid #ffffff`,
                                    boxSizing: "border-box",
                                    transform: "translate(-50%, -50%)",
                                    pointerEvents: "none",
                                  }}
                                />
                              ));
                            })()}
                            {isCollisionMode && (() => {
                              // Clip-style handles (USER): titik bucu collision kini
                              // sama saiz & ciri warna dengan clip overlay — dot halus
                              // 5px (core vertexColor + ring putih 1px), tiada kotak
                              // putih besar / glow yang mengganggu pandangan. Hit area
                              // 12px telus kekal supaya drag tetap mudah.
                              const COLL_HIT_PX = 12;
                              const sideColorIdx: Record<string, number> = { tl: 0, tr: 1, br: 2, bl: 3, left: 4, right: 5, top: 6, bottom: 7 };
                              return (
                                <>
                                  <div
                                    className="absolute pointer-events-auto cursor-move"
                                    style={{ left: w/2 - COLL_HIT_PX/2, top: h/2 - COLL_HIT_PX/2, width: COLL_HIT_PX, height: COLL_HIT_PX, touchAction: "none" }}
                                    onPointerDown={(e) => startCollisionDrag(e, "move")}
                                    title="Move collision offset"
                                  >
                                    <span aria-hidden="true" style={{ position: "absolute", left: "50%", top: "50%", width: 4, height: 4, borderRadius: "50%", background: "#4a90e2", transform: "translate(-50%, -50%)", pointerEvents: "none" }} />
                                  </div>
                                  {handles.map((hd) => (
                                    <div key={hd.side} className="absolute pointer-events-auto" style={{ left: hd.x - COLL_HIT_PX/2, top: hd.y - COLL_HIT_PX/2, width: COLL_HIT_PX, height: COLL_HIT_PX, cursor: hd.cursor, touchAction: "none" }} onPointerDown={(e) => startCollisionDrag(e, "resize", {side: hd.side})} title={`Resize ${hd.side}`}>
                                      <span aria-hidden="true" style={{ position: "absolute", left: "50%", top: "50%", width: POLYGON_VERTEX_DOT_PX, height: POLYGON_VERTEX_DOT_PX, borderRadius: "50%", background: vertexColor(sideColorIdx[hd.side]), border: `${POLYGON_VERTEX_DOT_RING_PX}px solid #ffffff`, boxSizing: "border-box", transform: "translate(-50%, -50%)", pointerEvents: "none" }} />
                                    </div>
                                  ))}
                                </>
                              );
                            })()}
                          </div>
                        );
                      })()}
                    {/* WHEEL TRAVEL VISUAL: dipindah ke lapisan <WheelTravelGizmo> di
                        hujung bekas kanvas (v1.5.11) — gizmo lama di sini hanya
                        dilukis untuk objek ROOT, jadi tayar yang jadi ANAK badan
                        kereta (setup yang disyorkan) tak pernah nampak had. */}
                    {/* Clip overlays are drawn as soon as the clip is selected —
                        no Adjust mode required. Rect clips show their real region
                        (bounds − inset) as a thin outline + 4 colored corner dots;
                        polygon clips show full draggable vertex handles. */}
                    {(() => {
                      if (obj.type !== "clip" && obj.clipShape === undefined) return null;
                      if (selectedId !== obj.id || selectedChildId) return null;
                      // Pos/scale/rotate gizmo modes render a full-canvas overlay
                      // ABOVE these handles, making them unreachable — skip there.
                      // Free-select (select tool) juga tak paparkan titik berwarna
                      // lagi (permintaan user: dot tak sesuai dalam mod select) —
                      // kekal hanya dalam Adjust Collision di mana dot ini bahagian
                      // alatan edit.
                      if (transformMode !== "collision") return null;

                      const clipWidth = Math.abs(obj.transform.sX || 50);
                      const clipHeight = Math.abs(obj.transform.sY || 50);
                      const clipShape = (obj.clipShape || "rect") as "rect" | "polygon";

                      if (clipShape === "rect") {
                        // The real clipping region is the bounds shrunk by the
                        // inset (see clipGeometry.getRectClipPoints).
                        const safeInset = Math.max(0, Math.min(Math.min(clipWidth, clipHeight) / 2, Number(obj.clipInset) || 0));
                        const halfW = Math.max(0, clipWidth / 2 - safeInset);
                        const halfH = Math.max(0, clipHeight / 2 - safeInset);
                        const rectPts = [
                          { x: -halfW, y: -halfH },
                          { x: halfW, y: -halfH },
                          { x: halfW, y: halfH },
                          { x: -halfW, y: halfH },
                        ];
                        return (
                          <div
                            className="absolute z-20"
                            style={{ left: "50%", top: "50%", width: 0, height: 0, pointerEvents: "none" }}
                          >
                            <PolygonEditOutline
                              points={rectPts}
                              variant="root-clip"
                              strokeColor="rgba(74, 197, 226, 0.55)"
                              strokeWidth={1}
                            />
                            {rectPts.map((point, index) => (
                              <span
                                key={`rect-corner-${index}`}
                                aria-hidden="true"
                                data-polygon-vertex-dot="root-clip-rect"
                                style={{
                                  position: "absolute",
                                  left: point.x,
                                  top: point.y,
                                  width: POLYGON_VERTEX_DOT_PX,
                                  height: POLYGON_VERTEX_DOT_PX,
                                  borderRadius: "50%",
                                  background: vertexColor(index),
                                  border: `${POLYGON_VERTEX_DOT_RING_PX}px solid #ffffff`,
                                  boxSizing: "border-box",
                                  transform: "translate(-50%, -50%)",
                                  pointerEvents: "none",
                                }}
                              />
                            ))}
                          </div>
                        );
                      }

                      const pts = getClipPolygonPoints(obj.clipPoints, clipWidth, clipHeight);
                      const zoom = canvasT.z || 1;
                      const localDrag = (startX: number, startY: number, ev: PointerEvent) => {
                        const dx = (ev.clientX - startX) / zoom;
                        const dy = (ev.clientY - startY) / zoom;
                        const rad = -obj.transform.rot * (Math.PI / 180);
                        return {
                          x: dx * Math.cos(rad) - dy * Math.sin(rad),
                          y: dx * Math.sin(rad) + dy * Math.cos(rad),
                        };
                      };
                      const startClipPolyDrag = (e: React.PointerEvent, mode: string, extra: any = {}) => {
                        e.stopPropagation();
                        const el = e.currentTarget as HTMLElement;
                        try { el.setPointerCapture(e.pointerId); } catch {}
                        const sx = e.clientX;
                        const sy = e.clientY;
                        const startPts = (extra.points || pts).map((p: any) => ({ ...p }));
                        const move = (ev: PointerEvent) => {
                          const delta = localDrag(sx, sy, ev);
                          const snap = (value: number) => gridSnap ? Math.round(value / gridSnapValue) * gridSnapValue : value;
                          if (mode === "point") {
                            const next = startPts.map((p: any) => ({ ...p }));
                            const index = extra.index;
                            if (!next[index]) return;
                            next[index] = { x: snap(next[index].x + delta.x), y: snap(next[index].y + delta.y) };
                            updateSelectedObject({ clipPoints: next });
                          } else if (mode === "move") {
                            updateSelectedObject({
                              clipPoints: startPts.map((p: any) => ({
                                x: snap(p.x + delta.x),
                                y: snap(p.y + delta.y),
                              })),
                            });
                          }
                        };
                        const up = (ev: PointerEvent) => {
                          el.removeEventListener("pointermove", move);
                          el.removeEventListener("pointerup", up);
                          el.removeEventListener("pointercancel", up);
                          try { el.releasePointerCapture(ev.pointerId); } catch {}
                        };
                        el.addEventListener("pointermove", move);
                        el.addEventListener("pointerup", up);
                        el.addEventListener("pointercancel", up);
                      };
                      const deleteClipVertex = (e: React.PointerEvent, index: number) => {
                        e.stopPropagation();
                        if (!e.shiftKey) return;
                        updateSelectedObject({
                          clipPoints: removeClipPolygonVertex(pts, index, clipWidth, clipHeight),
                        });
                      };
                      const insertClipVertex = (e: React.PointerEvent, afterIndex: number) => {
                        e.stopPropagation();
                        updateSelectedObject({
                          clipPoints: insertClipPolygonVertex(pts, clipWidth, clipHeight, afterIndex),
                        });
                      };

                      return (
                        <div
                          className="absolute z-30"
                          style={{ left: "50%", top: "50%", width: 0, height: 0, pointerEvents: "none" }}
                        >
                          <PolygonEditOutline
                            points={pts}
                            variant="root-clip"
                            fillColor="none"
                            strokeColor="rgba(74, 197, 226, 0.9)"
                          />
                          <PolygonEditHandles
                            points={pts}
                            variant="root-clip"
                            vertexColor={vertexColor}
                            accentColor="#4a90e2"
                            moveCenter={getClipPolygonCenter(pts)}
                            moveTitle="Move clip polygon points"
                            onMovePointerDown={(e) => startClipPolyDrag(e, "move", { points: pts })}
                            onVertexPointerDown={(e, index) => {
                              if (e.shiftKey) deleteClipVertex(e, index);
                              else startClipPolyDrag(e, "point", { index, points: pts });
                            }}
                            onEdgePointerDown={(e, index) => insertClipVertex(e, index)}
                          />
                        </div>
                      );
                    })()}
                    {/* Custom Transform Gizmos — SVG arrows/boxes/circle.
                        UPGRADE (v3): Hybrid sizing — proportional to object + min screen size.
                        touchAction:none prevents browser scroll/zoom hijacking on touch.
                        onPointerMove/Up on wrapper div ensures drag works even if
                        setPointerCapture fails (belt-and-suspenders reliability).
                        zIndex 9999 ensures it renders above all objects. */}
                    {selectedId === obj.id && !selectedChildId && (transformMode === "pos" || transformMode === "scale" || transformMode === "rotate") && (
                      <div
                        className="absolute inset-0 pointer-events-auto"
                        style={{ zIndex: 9999, touchAction: 'none' }}
                        onPointerMove={(e) => { if (isDraggingCanvasObj.current) { e.stopPropagation(); handleObjPointerMove(e); } }}
                        onPointerUp={(e) => { if (isDraggingCanvasObj.current) { e.stopPropagation(); handleObjPointerUp(e); } }}
                        onPointerCancel={(e) => { if (isDraggingCanvasObj.current) { e.stopPropagation(); handleObjPointerUp(e); } }}
                      >
                      <TransformGizmos
                        obj={obj}
                        transformMode={transformMode}
                        canvasZoom={canvasT.z}
                        onHandleDown={(e, handleData) => {
                          e.stopPropagation();
                          // FIX (GIZMO TOUCH BUG): setPointerCapture on HTML div
                          // (not SVG <g>) — SVG container elements have no CSS
                          // layout box, so browsers silently fail setPointerCapture.
                          // Walk up: <g> → <svg> → gizmo wrapper <div>
                          {
                            const svgEl = (e.currentTarget as Element).parentElement; // <svg>
                            const gizmoDiv = svgEl?.parentElement;                    // wrapper <div>
                            if (gizmoDiv) {
                              try { gizmoDiv.setPointerCapture(e.pointerId); } catch {}
                            } else {
                              try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
                            }
                          }
                          isDraggingCanvasObj.current = true;
                          // For rotate, compute center in screen coords
                          // FIX (M2): Previously, TransformGizmos passed
                          // `{ _rotStartCenter: { __placeholder: true } }` as handleData
                          // and this code only overwrote it when containerRef.current
                          // was non-null. If containerRef was null during a click (e.g.
                          // during preview-mode transitions), the placeholder leaked
                          // into dragStartTransform and handleObjPointerMove then
                          // computed Math.atan2(NaN, NaN) → NaN rot, breaking the
                          // object. Now we only enter the rotate branch when the
                          // ref is available, and otherwise treat it as a non-rotate
                          // drag (no-op handle data) which `handleObjPointerMove`
                          // safely ignores.
                          if (transformMode === "rotate" && containerRef.current) {
                            const rect = containerRef.current.getBoundingClientRect();
                            dragStartTransform.current = {
                              ...obj.transform,
                              _rotStartCenter: {
                                x: rect.left + canvasT.x + obj.transform.x * canvasT.z,
                                y: rect.top + canvasT.y + obj.transform.y * canvasT.z,
                              },
                            } as any;
                          } else if (transformMode !== "rotate") {
                            dragStartTransform.current = { ...obj.transform, ...handleData } as any;
                          } else {
                            // transformMode === "rotate" but containerRef not ready — abort drag.
                            isDraggingCanvasObj.current = false;
                            return;
                          }
                          dragStartOffset.current = { x: e.clientX, y: e.clientY };
                          // (v2.0.9) WINDOW CAPTURE LISTENERS — sama macam child
                          // gizmo: jejak drag dari window supaya jari yang keluar
                          // dari kotak objek tidak memutus drag di tengah.
                          const winMove = (ev: PointerEvent) => handleObjPointerMove(ev as any);
                          const winUp = (ev: PointerEvent) => {
                            window.removeEventListener("pointermove", winMove, true);
                            window.removeEventListener("pointerup", winUp, true);
                            window.removeEventListener("pointercancel", winUp, true);
                            handleObjPointerUp(ev as any);
                          };
                          window.addEventListener("pointermove", winMove, true);
                          window.addEventListener("pointerup", winUp, true);
                          window.addEventListener("pointercancel", winUp, true);
                        }}
                      />
                      </div>
                    )}
                  </div>
                );
                });
              })()}
              {/* RENDER CHILDREN — recursive (unlimited depth) — clickable + gizmo support.
                  Guna flattenWithWorldTransform untuk dapatkan semua child berapa level sahaja
                  dengan world position yang betul (parent.x + child.x + grandchild.x...).
                  Kini guna getPosition callback supaya anchor offset parent dikira betul,
                  menyelesaikan Y position mismatch antara editor dan Run. */}
              {(() => {
                // Anchor-aware getPosition: resolve the root in world space and
                // resolve anchored children in local space before adding the
                // parent's display position. This keeps nested layout identical
                // to the runtime anchor bake.
                // PARALLAX (editor preview): inherited camera factors for the
                // canvas-pan compensation (computed once here, like root pass).
                const editorParallax = computeParallaxFactors(displayObjects);
                const childLs = getLogicalSizeForMode(resolutionMode);
                const childDevPreset = DEVICE_PRESETS.find(d => d.id === devicePreview) || DEVICE_PRESETS[0];
                // FIX: Sama macam root object — bila "native", guna browser window
                // size + displayMode supaya anchor offset konsisten dengan runtime.
                const childVisRegion = (() => {
                  if (devicePreview !== "native") {
                    return computeDevicePreviewRegion(childDevPreset.aspect, childLs);
                  }
                  // FIX: Sama macam root object — "native" mode = full logical canvas.
                  // Lihat editorVisRegion fix untuk penjelasan penuh.
                  return {
                    left: -childLs.w / 2,
                    top: -childLs.h / 2,
                    right: childLs.w / 2,
                    bottom: childLs.h / 2,
                    w: childLs.w,
                    h: childLs.h,
                  };
                })();
                const editorGetPosition = (
                  obj: any,
                  rawX: number,
                  rawY: number,
                  depth: number,
                  parentX: number,
                  parentY: number,
                ) => {
                  // Apply anchor offset for: (a) anchored objects (anchor != "free"),
                  // AND (b) UI objects with anchor="free" — applyAnchor returns
                  // the screen-space display position (visibleRegion.left + x + sX/2)
                  // for UI+free. Without this, a UI parent's children (e.g. a
                  // joystick knob) would compute their world position from the
                  // raw transform (0,0) instead of the parent's display position,
                  // causing the knob to drift to the canvas origin instead of
                  // sitting at the parent's center.
                  if (obj.transform && (
                    (obj.transform.anchor && obj.transform.anchor !== "free") ||
                    obj.transform.ui
                  )) {
                    const anchored = applyAnchor(obj.transform, childVisRegion, childLs);
                    // Bug #1 fix: applyAnchor returns WORLD coordinates for the
                    // anchor target (e.g. screen centre for stretch, screen
                    // top-left for tl). Anchored objects are "pinned to screen"
                    // regardless of parent position, so we return the WORLD
                    // position directly for ALL depths — do NOT add parentX.
                    // flattenWithWorldTransform stores this as the object's
                    // worldX/worldY, and passes it as parentX to the object's
                    // OWN children, so nested anchored descendants resolve
                    // correctly too.
                    const x = (typeof anchored.x === 'number' && !isNaN(anchored.x) && isFinite(anchored.x)) ? anchored.x : obj.transform.x;
                    const y = (typeof anchored.y === 'number' && !isNaN(anchored.y) && isFinite(anchored.y)) ? anchored.y : obj.transform.y;
                    return { x, y };
                  }
                  return { x: rawX, y: rawY };
                };
                const flat = flattenWithWorldTransform(displayObjects, editorGetPosition)
                  .filter(item => item.depth > 0 && !allEditorHiddenIds.has(item.obj.id));
                // FIX (CLIP GRANDCHILD): full flat list (incl. roots) so clip
                // ancestors can be found by walking up the parent chain, with
                // their anchor/scroll-aware world position.
                const allFlat = flattenWithWorldTransform(displayObjects, editorGetPosition);
                const worldFrameById = new Map<string, { x: number; y: number; rotation: number }>();
                for (const item of allFlat) {
                  worldFrameById.set(item.obj.id, { x: item.worldX, y: item.worldY, rotation: item.worldRot });
                }
                // WHEEL TRAVEL GIZMO (v1.5.11) — visual had Move X/Y untuk
                // SEMUA tayar (root ATAU anak). Dipaparkan bila tayar itu
                // dipilih (pemegang boleh diseret) atau bila badan keretanya
                // dipilih (paparan sahaja, malap). Bingkai = putaran badan
                // kereta (model Move X/Y) — sama dengan yang fizik kuatkuasakan.
                // v1.5.13: HANYA semasa dev menyentuh/menyunting komponen wheel
                // objek itu di Inspector atau menyeret pemegang gizmo
                // (wheelGizmoFor) — bukan setiap kali tayar/kereta dipilih.
                const activeSelId = selectedChildId || selectedId;
                const wheelGizmos = !activeSelId || !wheelGizmoFor ? null : allFlat.map((item: any) => {
                  const wobj = item.obj;
                  if (wobj.id !== wheelGizmoFor || activeSelId !== wobj.id) return null;
                  const wheel = wobj.components?.find((c: any) => c.type === "wheel") as WheelComponent | undefined;
                  if (!wheel) return null;
                  const chassisId = wheel.targetId || item.parentId || null;
                  const isWheelSelected = true;
                  if (allEditorHiddenIds.has(wobj.id)) return null;
                  const frame = resolveWheelFrame(wheel);
                  const chassisFrame = chassisId ? worldFrameById.get(chassisId) : null;
                  const wcoll = wobj.components?.find((c: any) => c.type === "collision") as CollisionComponent | undefined;
                  return (
                    <WheelTravelGizmo
                      key={`wheel-gizmo-${wobj.id}`}
                      x={item.worldX + Number(wcoll?.offsetX || 0)}
                      y={item.worldY + Number(wcoll?.offsetY || 0)}
                      rotation={frame.chassisLocal ? Number(chassisFrame?.rotation || 0) : 0}
                      frame={frame}
                      radius={wheelVisualRadius(wcoll, wobj.transform)}
                      scale={canvasT.z || 1}
                      dim={!isWheelSelected}
                      interactive={isWheelSelected && !virtualSelection}
                      onLimitChange={(axis, end, value) => {
                        // Seret pemegang → tulis medan had. Projek lama (paksi
                        // tegak/mendatar) berpindah ke model Move X/Y serentak.
                        const explicit = isLegacyWheelAxis(wheel) ? explicitWheelFields(wheel) : null;
                        const mode = explicit ? resolveWheelFrame({ ...wheel, ...explicit }).mode : frame.mode;
                        updateComponent(wheel.id, { ...(explicit || {}), [wheelLimitField(mode, axis, end)]: value });
                      }}
                    />
                  );
                });
                const childNodes = flat.map(({ obj: child, worldX: wx, worldY: wy, worldRot: wr, depth, isUI: inheritedUI }) => {
                  const childSprite = child.components?.find((c: any) => c.type === "sprite") as SpriteComponent;
                  const childText = child.components?.find((c: any) => c.type === "text") as TextComponent;
                  const forceChildFill = child.transform?.anchor === "stretch";
                  const childBg = getSpriteBackgroundColor(childSprite);
                  const isChildSelected = selectedChildId === child.id;
                  // Fasa 2: instance content rows — teal affordance atas canvas.
                  const isVirtualChildRow = instanceVirtualToAnchor.has(child.id);
                  // NODE (folder) FIX: nodes have sX/sY ≈ 1 → 1×1 px, impossible
                  // to click and their gizmo was squashed into a 1px box. Apply
                  // the SAME minimum render size as root nodes (32px) so a child
                  // Node behaves like a controllable folder: clickable, movable,
                  // and its move/scale/rotate gizmo renders correctly.
                  const isChildNodeLike = !childSprite && !childText;
                  const childBaseW = Math.abs((typeof child.transform.sX === 'number' && !isNaN(child.transform.sX) && isFinite(child.transform.sX)) ? child.transform.sX : 50);
                  const childBaseH = Math.abs((typeof child.transform.sY === 'number' && !isNaN(child.transform.sY) && isFinite(child.transform.sY)) ? child.transform.sY : 50);
                  const childRenderW = isChildNodeLike ? Math.max(childBaseW, 32) : childBaseW;
                  const childRenderH = isChildNodeLike ? Math.max(childBaseH, 32) : childBaseH;
                  // Apply the nearest Clip/Scroll ancestor in the child's local
                  // frame. Shared geometry keeps editor Run and export aligned,
                  // including when either the clip or child is rotated.
                  const childClipPath = (() => {
                    let clipAncestor: any = null;
                    let clipFrame: { x: number; y: number; rotation: number } | null = null;
                    let cursor: any = child;
                    const visited = new Set<string>();
                    while (cursor && !visited.has(cursor.id)) {
                      visited.add(cursor.id);
                      if (cursor.id !== child.id && (cursor.type === "clip" || cursor.clipShape !== undefined || cursor.type === "scroll")) {
                        clipAncestor = cursor;
                        clipFrame = worldFrameById.get(cursor.id) || null;
                        break;
                      }
                      cursor = cursor.parentId ? findByIdInTree(displayObjects, cursor.parentId)?.obj : null;
                    }
                    if (!clipAncestor || !clipFrame) return undefined;
                    const clipWidth = Math.abs(Number(clipAncestor.transform?.sX || 50)) || 50;
                    const clipHeight = Math.abs(Number(clipAncestor.transform?.sY || 50)) || 50;
                    return buildClipPathForChild(
                      {
                        shape: clipAncestor.clipShape || "rect",
                        points: clipAncestor.clipPoints,
                        inset: clipAncestor.clipInset,
                        width: clipWidth,
                        height: clipHeight,
                      },
                      { ...clipFrame, width: clipWidth, height: clipHeight },
                      {
                        x: wx,
                        y: wy,
                        rotation: wr,
                        width: Math.abs(Number(child.transform.sX || 50)) || 50,
                        height: Math.abs(Number(child.transform.sY || 50)) || 50,
                      },
                    );
                  })();
                  return (
                    <React.Fragment key={`child-${child.id}-${depth}`}>
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        // SCENE COMPOSITION (Fasa 2): instance content is
                        // SELECTABLE — panel/drag edits become per-instance
                        // overrides on the anchor (source scene untouched).
                        const childAnchorId = instanceVirtualToAnchor.get(child.id);
                        if (childAnchorId) {
                          selectChildObject(child.id);
                          // Nested-instance content (prefix masih virtual)
                          // read-only — select je, tiada drag.
                          if (!isVirtualInstanceId(childAnchorId) && (transformMode === "pos" || transformMode === "scale" || transformMode === "rotate")) {
                            (e.target as HTMLElement).setPointerCapture(e.pointerId);
                            isDraggingCanvasObj.current = true;
                            const pr0 = (typeof wr === 'number' && isFinite(wr) ? wr : 0) - Number(child.transform.rot || 0);
                            const po0 = rotateOffsetDeg(child.transform.x, child.transform.y, pr0);
                            // v2.0.2 ORBIT: simpan frame parent (world pos + rot) —
                            // drag convert world→local guna putaran parent.
                            dragStartTransform.current = { ...child.transform, _isChild: true, _parentX: wx - po0.x, _parentY: wy - po0.y, _parentRot: pr0 };
                            if (transformMode === "pos") {
                              dragStartOffset.current = {
                                x: (e.clientX - canvasT.x) / canvasT.z - wx,
                                y: (e.clientY - canvasT.y) / canvasT.z - wy,
                              };
                            } else {
                              dragStartOffset.current = { x: e.clientX, y: e.clientY };
                            }
                          }
                          return;
                        }
                        selectChildObject(child.id);
                        if (transformMode === "pos" || transformMode === "scale" || transformMode === "rotate") {
                          (e.target as HTMLElement).setPointerCapture(e.pointerId);
                          isDraggingCanvasObj.current = true;
                          const pr0 = (typeof wr === 'number' && isFinite(wr) ? wr : 0) - Number(child.transform.rot || 0);
                            const po0 = rotateOffsetDeg(child.transform.x, child.transform.y, pr0);
                            // v2.0.2 ORBIT: simpan frame parent (world pos + rot) —
                            // drag convert world→local guna putaran parent.
                            dragStartTransform.current = { ...child.transform, _isChild: true, _parentX: wx - po0.x, _parentY: wy - po0.y, _parentRot: pr0 };
                          if (transformMode === "pos") {
                            dragStartOffset.current = {
                              x: (e.clientX - canvasT.x) / canvasT.z - wx,
                              y: (e.clientY - canvasT.y) / canvasT.z - wy,
                            };
                          } else {
                            dragStartOffset.current = { x: e.clientX, y: e.clientY };
                          }
                        }
                      }}
                      onPointerMove={handleObjPointerMove}
                      onPointerUp={handleObjPointerUp}
                      onPointerCancel={handleObjPointerUp}
                      className={cn(
                        "absolute flex items-center justify-center font-bold text-white/50 select-none touch-none",
                        childSprite ? "shadow-sm" : "",
                        isChildSelected
                          ? "ring-2 ring-[#4a90e2] z-10 cursor-move"
                          : childSprite || childText
                            ? "z-0 hover:ring-1 hover:ring-white/30 cursor-pointer"
                            : "z-0 cursor-pointer",
                        // v1.9.1: tiada garisan putus-putus pada child (script,
                        // tilemap, node, text, virtual instance, dll.).
                      )}
                      style={{
                        left: (() => {
                          const bx = (typeof wx === 'number' && !isNaN(wx) && isFinite(wx)) ? wx : 0;
                          return bx;
                        })(),
                        top: (() => {
                          const by = (typeof wy === 'number' && !isNaN(wy) && isFinite(wy)) ? wy : 0;
                          return by;
                        })(),
                        width: childRenderW,
                        height: childRenderH,
                        marginLeft: -childRenderW / 2,
                        marginTop: -childRenderH / 2,
                        // Match runtime: signed dimensions flip the whole child once;
                        // its sprite/UV texture must not apply a second flip.
                        transform: `scale(${child.transform.sX < 0 ? -1 : 1}, ${child.transform.sY < 0 ? -1 : 1}) rotate(${(typeof wr === 'number' && !isNaN(wr) && isFinite(wr)) ? wr : 0}deg)`,
                        transformOrigin: "50% 50%",
                        // FIX (P1): Remote selection outline on CHILD objects.
                        // Same pattern as root — colored box-shadow ring in the
                        // remote peer's color. Previously only root objects got
                        // this; child selections by remote peers were invisible.
                        boxShadow: remoteSelectionColors.has(child.id) && !isChildSelected
                          ? `0 0 0 2px ${remoteSelectionColors.get(child.id)}`
                          : undefined,
                        // UPGRADE: Buang opacity dari wrapper (sama macam root).
                        // Background color apply opacity — bila object opacity 0, bg transparent.
                        backgroundColor: (() => {
                          const op = (typeof child.transform.opacity === 'number' && !isNaN(child.transform.opacity) && isFinite(child.transform.opacity)) ? child.transform.opacity : 1;
                          if (op <= 0) return "transparent";
                          return childBg;
                        })(),
                        // CLIP PATH — apply bila child ada Clip component.
                        // Bahagian luar clip area di-HIDE (bukan delete). Gerak child = ia ikut.
                        clipPath: childClipPath,
                        // (v2.0.8) GIZMO TOUCH/Z FIX — sama macam root: child
                        // dipilih (contoh tayar anak kereta) mesti di ATAS semua
                        // root/objek lain; dulu dikunci 1001 → root z > 1001
                        // melitupi gizmo child sepenuhnya.
                        zIndex: isChildSelected ? 100000 : (child.transform.z || 0) + depth,
                      }}
                    >
                      {(child as any).type === "tilemap" && (() => {
                        const cw = containerRef.current?.clientWidth || 1280;
                        const ch = containerRef.current?.clientHeight || 800;
                        const z = canvasT.z || 1;
                        const vp = worldRectToTilemapViewport(
                          -canvasT.x / z, -canvasT.y / z,
                          (cw - canvasT.x) / z, (ch - canvasT.y) / z,
                          wx, wy, Number(wr || 0),
                        );
                        return (
                          <TilemapView
                            data={(child as any).tilemap}
                            opacity={(typeof child.transform.opacity === 'number' && isFinite(child.transform.opacity)) ? child.transform.opacity : 1}
                            viewport={vp}
                          />
                        );
                      })()}
                      {child.uiControl && <UIControlView config={child.uiControl} interactive={false} />}
                      {childSprite && childSprite.assetUrl ? (
                        childSprite.tile ? (
                          <TiledSprite
                            assetUrl={childSprite.assetUrl}
                            tileScale={childSprite.tileScale}
                            tileOffsetX={childSprite.tileOffsetX}
                            tileOffsetY={childSprite.tileOffsetY}
                            tint={childSprite.tint}
                            color={childSprite.color}
                            opacity={(typeof child.transform.opacity === 'number' && !isNaN(child.transform.opacity) && isFinite(child.transform.opacity)) ? child.transform.opacity : 1}
                          />
                        ) : (
                          <SpriteVisual
                            assetUrl={childSprite.assetUrl}
                            color={childSprite.color}
                            tint={childSprite.tint}
                            // FIX (PARITY): dulu child objectFit dibungkus
                            // double prefix (template literal) — hasilnya class
                            // "object-object-contain" yang TAK WUJUD dalam
                            // Tailwind → img default ke object-fit:fill
                            // (stretch). Design view nampak child image
                            // TERSEMBUR, export nampak CONTAIN. Sekarang terus
                            // guna nilai helper ("object-contain"/"object-fill")
                            // — sama macam root loop.
                            objectFit={resolveSpriteObjectFit(childSprite.stretch, forceChildFill)}
                            frameRect={childSprite.frameRect}
                            opacity={(typeof child.transform.opacity === 'number' && !isNaN(child.transform.opacity) && isFinite(child.transform.opacity)) ? child.transform.opacity : 1}
                            alt={child.name}
                          />
                        )
                      ) : childText ? (
                        <RichTextView
                          textComp={childText}
                          displayText={translateGameText(
                            gameSettings.localization,
                            childText.translationKey || "",
                            gameSettings.localization.previewLocale,
                            childText.text,
                          )}
                        />
                      ) : null}
                      {/* FIX (USER): ikon kotak + nama pada node-like child
                          dibuang — sama seperti root objects. */}
                      {/* FIX (P1): Remote "editing by X" badge for CHILD objects.
                          Same as root — shows when a remote peer is editing this
                          child's script. Rendered INSIDE the child div (so it
                          inherits the child's transform), positioned at top-left. */}
                      {remoteEditingObjects.has(child.id) && (() => {
                        const editor = remoteEditingObjects.get(child.id)!;
                        return (
                          <div
                            className="absolute -top-3 left-1 text-white text-[8px] font-bold px-1.5 py-0.5 rounded shadow-md pointer-events-none z-30 flex items-center gap-1 whitespace-nowrap"
                            style={{ backgroundColor: editor.peerColor }}
                            title={`${editor.peerName} is editing this object's script`}
                          >
                            <span>✎</span>
                            <span className="max-w-[60px] truncate">{editor.peerName}</span>
                          </div>
                        );
                      })()}
                      {/* Child Collision Visual — FIX (USER): kuning hanya bila child dipilih */}
                      {(() => {
                        const coll = child.components?.find((c: any) => c.type === "collision") as CollisionComponent;
                        if (!coll) return null;
                        if (!isChildSelected) return null;
                        const isCircle = coll.collisionType === "circle";
                        const isPolygon = coll.collisionType === "polygon";
                        const cw = Math.max(5, coll.width || Math.abs(child.transform.sX) || 50);
                        const ch = isCircle ? cw : Math.max(5, coll.height || Math.abs(child.transform.sY) || 50);
                        const isChildCollMode = isChildSelected && transformMode === "collision";
                        // FIX (P1/P2/P3): Mirror root polygon editor handles on children
                        // so polygon colliders on children can be visually edited too.
                        // Previously only the static outline was shown — no vertex drag,
                        // no edge-insert, no delete. Children were numeric-only.
                        const childLocalDrag = (startX: number, startY: number, ev: PointerEvent) => {
                          const zoom = canvasT.z || 1;
                          const dx = (ev.clientX - startX) / zoom;
                          const dy = (ev.clientY - startY) / zoom;
                          // Child's local rotation = world rotation (wr) since
                          // gizmo handles are drawn in the child's local frame.
                          const rad = -(wr * Math.PI / 180);
                          return {
                            x: dx * Math.cos(rad) - dy * Math.sin(rad),
                            y: dx * Math.sin(rad) + dy * Math.cos(rad),
                          };
                        };
                        const startChildCollDrag = (e: React.PointerEvent, mode: string, extra: any = {}) => {
                          e.stopPropagation();
                          const el = e.currentTarget as HTMLElement;
                          el.setPointerCapture(e.pointerId);
                          const sx = e.clientX;
                          const sy = e.clientY;
                          const start = {
                            offsetX: coll.offsetX || 0,
                            offsetY: coll.offsetY || 0,
                            width: Math.max(5, coll.width || Math.abs(child.transform.sX) || 50),
                            height: Math.max(5, coll.height || Math.abs(child.transform.sY) || 50),
                            points: (extra.points || coll.points || []).map((p: any) => ({...p})),
                          };
                          const move = (ev: PointerEvent) => {
                            const d = childLocalDrag(sx, sy, ev);
                            const snap = (v: number) => gridSnap ? Math.round(v / gridSnapValue) * gridSnapValue : v;
                            const patch: any = {};
                            if (mode === "move") {
                              patch.offsetX = start.offsetX + d.x;
                              patch.offsetY = start.offsetY + d.y;
                            } else if (mode === "point") {
                              const idx = extra.index;
                              const pts = start.points.map((p: any) => ({...p}));
                              pts[idx] = { x: snap(pts[idx].x + d.x), y: snap(pts[idx].y + d.y) };
                              patch.points = pts;
                            }
                            updateComponent(coll.id, patch);
                          };
                          const up = (ev: PointerEvent) => {
                            el.removeEventListener("pointermove", move);
                            el.removeEventListener("pointerup", up);
                            el.removeEventListener("pointercancel", up);
                            try { el.releasePointerCapture(ev.pointerId); } catch {}
                          };
                          el.addEventListener("pointermove", move);
                          el.addEventListener("pointerup", up);
                          el.addEventListener("pointercancel", up);
                        };
                        const deleteChildPolygonVertex = (e: React.PointerEvent, idx: number) => {
                          e.stopPropagation();
                          if (!e.shiftKey) return;
                          updateComponent(coll.id, {
                            points: removeClipPolygonVertex(coll.points, idx, cw, ch),
                          });
                        };
                        const insertChildPolygonVertex = (e: React.PointerEvent, afterIdx: number) => {
                          e.stopPropagation();
                          updateComponent(coll.id, {
                            points: insertClipPolygonVertex(coll.points, cw, ch, afterIdx),
                          });
                        };
                        if (isPolygon) {
                          const pts = getClipPolygonPoints(coll.points, cw, ch);
                          return (
                            <div
                              className={cn("absolute", isChildCollMode ? "z-30" : "z-5 opacity-70")}
                              style={{
                                left: "50%", top: "50%", width: 0, height: 0,
                                marginLeft: coll.offsetX || 0, marginTop: coll.offsetY || 0,
                                pointerEvents: isChildCollMode ? "auto" : "none",
                              }}
                            >
                              <PolygonEditOutline
                                points={pts}
                                variant="child-collision"
                                fillColor="none"
                                strokeColor={isChildSelected ? "rgb(250, 204, 21)" : "rgba(250, 204, 21, 0.5)"}
                                strokeWidth={isChildSelected ? POLYGON_OUTLINE_STROKE_PX : 1}
                              />
                              {isChildCollMode && (
                                <PolygonEditHandles
                                  points={pts}
                                  variant="child-collision"
                                  vertexColor={vertexColor}
                                  accentColor="#4a90e2"
                                  moveCenter={{ x: 0, y: 0 }}
                                  moveTitle="Move collision offset"
                                  onMovePointerDown={(e) => startChildCollDrag(e, "move")}
                                  onVertexPointerDown={(e, pIdx) => {
                                    if (e.shiftKey) deleteChildPolygonVertex(e, pIdx);
                                    else startChildCollDrag(e, "point", { index: pIdx, points: pts });
                                  }}
                                  onEdgePointerDown={(e, pIdx) => insertChildPolygonVertex(e, pIdx)}
                                />
                              )}
                            </div>
                          );
                        }
                        return (
                          <div
                            className={cn("absolute pointer-events-none border-[2px]", isCircle ? "rounded-full dot-round" : "", isChildCollMode ? "z-30" : "z-5 opacity-70")}
                            style={{
                              left: "50%", top: "50%",
                              width: cw, height: ch,
                              marginLeft: -cw / 2 + (coll.offsetX || 0),
                              marginTop: -ch / 2 + (coll.offsetY || 0),
                              background: "transparent",
                              boxShadow: "none",
                              borderColor: isChildSelected ? "rgb(250, 204, 21)" : "rgba(250, 204, 21, 0.5)",
                            }}
                          />
                        );
                      })()}
                    </div>
                    {/* Child Clip polygons only show while explicitly adjusting. Rect clips
                        use the inspector's Inset field and never draw a selection box. */}
                    {isChildSelected && transformMode === "collision" &&
                      (child.type === "clip" || (child as any).clipShape !== undefined) &&
                      (((child as any).clipShape || "rect") === "polygon") && (() => {
                        const clipObj = child as any;
                        const clipWidth = Math.abs(child.transform.sX || 50);
                        const clipHeight = Math.abs(child.transform.sY || 50);
                        const pts = getClipPolygonPoints(clipObj.clipPoints, clipWidth, clipHeight);
                        const zoom = canvasT.z || 1;
                        const localDrag = (startX: number, startY: number, ev: PointerEvent) => {
                          const dx = (ev.clientX - startX) / zoom;
                          const dy = (ev.clientY - startY) / zoom;
                          const rad = -(wr * Math.PI / 180);
                          return {
                            x: dx * Math.cos(rad) - dy * Math.sin(rad),
                            y: dx * Math.sin(rad) + dy * Math.cos(rad),
                          };
                        };
                        const startClipPolyDrag = (e: React.PointerEvent, mode: string, extra: any = {}) => {
                          e.stopPropagation();
                          const el = e.currentTarget as HTMLElement;
                          try { el.setPointerCapture(e.pointerId); } catch {}
                          const sx = e.clientX;
                          const sy = e.clientY;
                          const startPts = (extra.points || pts).map((p: any) => ({ ...p }));
                          const move = (ev: PointerEvent) => {
                            const delta = localDrag(sx, sy, ev);
                            const snap = (value: number) => gridSnap ? Math.round(value / gridSnapValue) * gridSnapValue : value;
                            if (mode === "point") {
                              const next = startPts.map((p: any) => ({ ...p }));
                              const index = extra.index;
                              if (!next[index]) return;
                              next[index] = { x: snap(next[index].x + delta.x), y: snap(next[index].y + delta.y) };
                              updateSelectedObject({ clipPoints: next });
                            } else if (mode === "move") {
                              updateSelectedObject({
                                clipPoints: startPts.map((p: any) => ({
                                  x: snap(p.x + delta.x),
                                  y: snap(p.y + delta.y),
                                })),
                              });
                            }
                          };
                          const up = (ev: PointerEvent) => {
                            el.removeEventListener("pointermove", move);
                            el.removeEventListener("pointerup", up);
                            el.removeEventListener("pointercancel", up);
                            try { el.releasePointerCapture(ev.pointerId); } catch {}
                          };
                          el.addEventListener("pointermove", move);
                          el.addEventListener("pointerup", up);
                          el.addEventListener("pointercancel", up);
                        };
                        const deleteClipVertex = (e: React.PointerEvent, index: number) => {
                          e.stopPropagation();
                          if (!e.shiftKey) return;
                          updateSelectedObject({
                            clipPoints: removeClipPolygonVertex(pts, index, clipWidth, clipHeight),
                          });
                        };
                        const insertClipVertex = (e: React.PointerEvent, afterIndex: number) => {
                          e.stopPropagation();
                          updateSelectedObject({
                            clipPoints: insertClipPolygonVertex(pts, clipWidth, clipHeight, afterIndex),
                          });
                        };

                        return (
                          <div
                            className="absolute"
                            style={{
                              left: (typeof wx === "number" && Number.isFinite(wx)) ? wx : 0,
                              top: (typeof wy === "number" && Number.isFinite(wy)) ? wy : 0,
                              width: 0,
                              height: 0,
                              transform: `rotate(${Number.isFinite(wr) ? wr : 0}deg)`,
                              transformOrigin: "50% 50%",
                              zIndex: 9998,
                              pointerEvents: "none",
                            }}
                          >
                            <PolygonEditOutline
                              points={pts}
                              variant="child-clip"
                              fillColor="none"
                              strokeColor="rgba(74, 197, 226, 0.9)"
                            />
                            <PolygonEditHandles
                              points={pts}
                              variant="child-clip"
                              vertexColor={vertexColor}
                              accentColor="#4a90e2"
                              moveCenter={getClipPolygonCenter(pts)}
                              moveTitle="Move clip polygon points"
                              onMovePointerDown={(e) => startClipPolyDrag(e, "move", { points: pts })}
                              onVertexPointerDown={(e, index) => {
                                if (e.shiftKey) deleteClipVertex(e, index);
                                else startClipPolyDrag(e, "point", { index, points: pts });
                              }}
                              onEdgePointerDown={(e, index) => insertClipVertex(e, index)}
                            />
                          </div>
                        );
                      })()}
                    {/* CHILD GIZMO — rendered OUTSIDE the child div to escape clipPath.
                        Previously inside the child div, the gizmo was clipped by
                        clipPath: childClipPath (line ~3456). Now as a sibling,
                        the gizmo is never clipped — it always renders fully.
                        Positioned at the child's world coordinates (wx, wy) with
                        the same transform origin. The z-index is very high to
                        ensure it renders above all objects.
                        FIX (BUG #2): Since this is a SIBLING of child-object-div,
                        pointermove/up events from the gizmo NEVER bubble through
                        the child-object-div. We MUST add onPointerMove/Up handlers
                        directly on this wrapper div so drag works. */}
                    {isChildSelected && (transformMode === "pos" || transformMode === "scale" || transformMode === "rotate") && (
                      <div
                        className="absolute pointer-events-auto"
                        style={{
                          left: (typeof wx === 'number' && !isNaN(wx) && isFinite(wx)) ? wx : 0,
                          top: (typeof wy === 'number' && !isNaN(wy) && isFinite(wy)) ? wy : 0,
                          width: childRenderW,
                          height: childRenderH,
                          marginLeft: -childRenderW / 2,
                          marginTop: -childRenderH / 2,
                          transform: `rotate(${(typeof wr === 'number' && !isNaN(wr) && isFinite(wr)) ? wr : 0}deg)`,
                          transformOrigin: "50% 50%",
                          zIndex: 9999,
                          touchAction: 'none',
                          // NO clipPath here — gizmo must never be clipped
                        }}
                        onPointerMove={(e) => { if (isDraggingCanvasObj.current) { e.stopPropagation(); handleObjPointerMove(e); } }}
                        onPointerUp={(e) => { if (isDraggingCanvasObj.current) { e.stopPropagation(); handleObjPointerUp(e); } }}
                        onPointerCancel={(e) => { if (isDraggingCanvasObj.current) { e.stopPropagation(); handleObjPointerUp(e); } }}
                      >
                      <TransformGizmos
                        obj={child}
                        transformMode={transformMode}
                        canvasZoom={canvasT.z}
                        onHandleDown={(e, handleData) => {
                          e.stopPropagation();
                          // FIX (GIZMO TOUCH BUG): setPointerCapture on HTML div
                          // (not SVG <g>) — SVG container elements have no CSS
                          // layout box, so browsers silently fail setPointerCapture.
                          // Walk up: <g> → <svg> → gizmo wrapper <div>
                          {
                            const svgEl = (e.currentTarget as Element).parentElement; // <svg>
                            const gizmoDiv = svgEl?.parentElement;                    // wrapper <div>
                            if (gizmoDiv) {
                              try { gizmoDiv.setPointerCapture(e.pointerId); } catch {}
                            } else {
                              try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
                            }
                          }
                          isDraggingCanvasObj.current = true;
                          // FIX (M2): Guard rotate branch — abort drag if containerRef
                          // isn't ready, instead of leaving a placeholder that
                          // produces NaN rot values in handleObjPointerMove.
                          if (transformMode === "rotate") {
                            if (containerRef.current) {
                              const rect = containerRef.current.getBoundingClientRect();
                              const prB = (typeof wr === 'number' && isFinite(wr) ? wr : 0) - Number(child.transform.rot || 0);
                              const poB = rotateOffsetDeg(child.transform.x, child.transform.y, prB);
                              dragStartTransform.current = {
                                ...child.transform,
                                _isChild: true,
                                _parentX: wx - poB.x,
                                _parentY: wy - poB.y,
                                _parentRot: prB,
                                _worldRot: wr,
                                _rotStartCenter: {
                                  x: rect.left + canvasT.x + wx * canvasT.z,
                                  y: rect.top + canvasT.y + wy * canvasT.z,
                                },
                              } as any;
                            } else {
                              // containerRef not ready — abort drag.
                              isDraggingCanvasObj.current = false;
                              return;
                            }
                          } else {
                            // (v2.0.9) FIX PUNCA UTAMA: dulu IIFE mengira objek
                            // dragStartTransform tetapi NILAI DIBUANG (statement
                            // tanpa assignment) → dragStartTransform.current
                            // kekal null/stale → handleObjPointerMove early-return
                            // → anak panah move + titik scale gizmo CHILD (contoh
                            // disc/tayar anak kereta) TIADA RESPON langsung.
                            // Kini di-assign betul-betul.
                            dragStartTransform.current = (() => {
                              const prC = (typeof wr === 'number' && isFinite(wr) ? wr : 0) - Number(child.transform.rot || 0);
                              const poC = rotateOffsetDeg(child.transform.x, child.transform.y, prC);
                              return { ...child.transform, ...handleData, _isChild: true, _parentX: wx - poC.x, _parentY: wy - poC.y, _parentRot: prC, _worldRot: wr } as any;
                            })();
                          }
                          dragStartOffset.current = { x: e.clientX, y: e.clientY };
                          // (v2.0.9) WINDOW CAPTURE LISTENERS — drag gizmo dijejak
                          // dari peringkat window (capture phase): jari boleh
                          // keluar dari objek/kanvas separuh jalan tanpa drag
                          // "mati". handleObjPointerMove hanya guna e.clientX/Y +
                          // flag guard; handleObjPointerUp idempotent → selamat
                          // dipanggil dengan PointerEvent native.
                          const winMove = (ev: PointerEvent) => handleObjPointerMove(ev as any);
                          const winUp = (ev: PointerEvent) => {
                            window.removeEventListener("pointermove", winMove, true);
                            window.removeEventListener("pointerup", winUp, true);
                            window.removeEventListener("pointercancel", winUp, true);
                            handleObjPointerUp(ev as any);
                          };
                          window.addEventListener("pointermove", winMove, true);
                          window.addEventListener("pointerup", winUp, true);
                          window.addEventListener("pointercancel", winUp, true);
                        }}
                      />
                      </div>
                    )}
                    </React.Fragment>
                  );
                });
                // TOOL "Get Offset Camera": bingkai kamera game di sekeliling
                // objek sasaran (pusat = objek − offset, sama formula runtime).
                const cameraToolFrame = (() => {
                  if (!cameraTool || cameraTool.step !== "tune") return null;
                  const target = worldFrameById.get(cameraTool.targetId);
                  if (!target) return null;
                  const view = getLogicalSizeForMode(resolutionMode);
                  return (
                    <CameraOffsetFrame
                      objectX={target.x}
                      objectY={target.y}
                      offsetX={cameraTool.offsetX}
                      offsetY={cameraTool.offsetY}
                      viewW={view.w}
                      viewH={view.h}
                      scale={canvasT.z || 1}
                      onChange={(patch) => setCameraTool((prev) => (prev && prev.step === "tune" ? { ...prev, ...patch } : prev))}
                    />
                  );
                })();
                return (
                  <>
                    {childNodes}
                    {wheelGizmos}
                    {cameraToolFrame}
                  </>
                );
              })()}
            </div>
            {cameraTool && (
              <CameraOffsetPanel
                state={cameraTool}
                selectedName={editTarget ? (editTarget.name || "object") : null}
                onConfirm={confirmCameraOffsetTarget}
                onCancel={() => setCameraTool(null)}
                onChange={(patch) => setCameraTool((prev) => (prev && prev.step === "tune" ? { ...prev, ...patch } : prev))}
                onRecenter={() => { if (cameraTool.step === "tune") centerViewOnObject(cameraTool.targetId); }}
                onDone={() => setCameraTool(null)}
              />
            )}
            {/* TILEMAP — mod lukis: lapisan sentuhan atas kanvas + palette kiri bawah (2/3, boleh ubah saiz). */}
            {tilePaint && (() => {
              const flatItem = flattenWithWorldTransform(displayObjects as any).find((f: any) => f.obj.id === tilePaint.objectId);
              if (!flatItem || (flatItem.obj as any).type !== "tilemap") return null;
              const tm = normalizeTilemapData((flatItem.obj as any).tilemap);
              const patchPaint = (patch: Partial<TilePaintState>) => setTilePaint((prev) => (prev ? { ...prev, ...patch } : prev));
              const activeTerrain = (tm.terrains || []).find((t) => t.id === tilePaint.activeTerrainId) || (tm.terrains || [])[0] || null;
              return (
                <>
                  <TilemapPaintLayer
                    data={tm}
                    origin={{ x: flatItem.worldX, y: flatItem.worldY, rot: flatItem.worldRot || 0 }}
                    state={tilePaint}
                    view={canvasT}
                    getView={() => canvasTRef.current}
                    applyView={applyCanvasTransform}
                    commitView={() => setCanvasT(canvasTRef.current)}
                    onStamp={(x, y, stamp) => updateTilemapData(tilePaint.objectId, (d) => stampPattern(d, x, y, stamp))}
                    onPaintCells={(cells) => updateTilemapData(tilePaint.objectId, (d) => setTiles(d, cells))}
                    onFillRect={(x0, y0, x1, y1, stamp) => updateTilemapData(tilePaint.objectId, (d) => fillPatternRect(d, x0, y0, x1, y1, stamp))}
                    onBucket={(x, y, stamp) => updateTilemapData(tilePaint.objectId, (d) => floodFillTiles(d, x, y, stamp))}
                    onEraseCells={(coords) => updateTilemapData(tilePaint.objectId, (d) => eraseAutotile(d, coords))}
                    onEraseRect={(x0, y0, x1, y1) => updateTilemapData(tilePaint.objectId, (d) => {
                      const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
                      const ay = Math.min(y0, y1), by = Math.max(y0, y1);
                      if ((d.terrains || []).length === 0) return fillTileRect(d, ax, ay, bx, by, 0);
                      const coords: { x: number; y: number }[] = [];
                      if ((bx - ax + 1) * (by - ay + 1) > 250000) return d;
                      for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) coords.push({ x, y });
                      return eraseAutotile(d, coords);
                    })}
                    onEraseBucket={(x, y) => updateTilemapData(tilePaint.objectId, (d) => floodFillTiles(d, x, y, 0))}
                    onAutotile={(coords) => {
                      if (!activeTerrain) return;
                      updateTilemapData(tilePaint.objectId, (d) => paintAutotile(d, activeTerrain, coords));
                    }}
                    onPipet={(cell) => {
                      const base = tileBaseId(cell);
                      if (base <= 0) return;
                      patchPaint({
                        stamp: { width: 1, height: 1, cells: [base] },
                        transform: tileTransform(cell),
                        activePatternId: null,
                        tab: "tiles",
                        tool: "brush",
                      });
                    }}
                    onRestoreData={(snapshot) => {
                      // Pulih petak sesat daripada cubitan 2 jari TANPA mencemari sejarah Undo
                      setObjectsWithoutHistory((prev) =>
                        updateObjectInTree(prev, tilePaint.objectId, (o: any) => ({ ...o, tilemap: snapshot })),
                      );
                      // Buang entri batch yang baru direkod untuk sentuhan sesat tadi
                      if (historyRef.current.batchRecorded && historyRef.current.past.length > 0) {
                        historyRef.current.past.pop();
                        historyRef.current.batchRecorded = false;
                        bumpHistoryUi();
                      }
                    }}
                    onStrokeStart={() => beginHistoryBatch(historyRef.current)}
                    onStrokeEnd={() => endHistoryBatch(historyRef.current)}
                  />
                  <TilemapPalette
                    data={tm}
                    state={tilePaint}
                    onState={patchPaint}
                    onCollision={(tileId, shape) => updateTilemapData(tilePaint.objectId, (d) => setTileCollision(d, tileId, shape))}
                    onAddPattern={(pat) => {
                      const id = `pat_${Date.now().toString(36)}_${(tm.patterns || []).length + 1}`;
                      updateTilemapData(tilePaint.objectId, (d) => addTilePattern(d, { ...pat, id }));
                      patchPaint({ activePatternId: id });
                    }}
                    onRemovePattern={(patId) => updateTilemapData(tilePaint.objectId, (d) => removeTilePattern(d, patId))}
                    onSetAnimation={(frames, fps) => updateTilemapData(tilePaint.objectId, (d) => setTileAnimation(d, frames, fps))}
                    onRemoveAnimation={(baseId) => updateTilemapData(tilePaint.objectId, (d) => removeTileAnimation(d, baseId))}
                    onAddPatternAnimation={(anim) => updateTilemapData(tilePaint.objectId, (d) => addPatternAnimation(d, anim))}
                    onRemovePatternAnimation={(animId) => updateTilemapData(tilePaint.objectId, (d) => removePatternAnimation(d, animId))}
                    onAddTerrain={(col, row) => {
                      const ter = createTerrainFrom3x3(col, row);
                      updateTilemapData(tilePaint.objectId, (d) => addTileTerrain(d, ter));
                      patchPaint({ activeTerrainId: ter.id });
                    }}
                    onRemoveTerrain={(terId) => updateTilemapData(tilePaint.objectId, (d) => removeTileTerrain(d, terId))}
                    onDone={() => setTilePaint(null)}
                    onChooseImage={() => setShowAssetSelector({ tilemapImage: true })}
                  />
                </>
              );
            })()}
            {/* Get Offset Camera / lukis tilemap aktif → sorok toolbar terapung
                (Rot/Opa/Copy…) supaya panel alat tidak bertindih dan kanvas lapang. */}
            {!cameraTool && !tilePaint && (
            <FloatingToolbar
              transformMode={transformMode}
              setTransformMode={setTransformMode}
              selectedId={editTarget?.id || selectedId}
              selectedObj={editTarget}
              objects={objects}
              updateTransform={updateTransform}
              duplicateSelected={duplicateSelected}
              copySelected={copySelected}
              cutSelected={cutSelected}
              pasteSelected={pasteClipboardIntoSelected}
              canPaste={!!objectClipboard && !!editTarget}
              deleteSelected={deleteSelected}
              resetObjectSize={resetObjectSize}
              setShowDeleteConfirm={setShowDeleteConfirm}
              objTFrameIdRef={objTFrameId}
              deviceStripVisible={deviceStripVisible}
              onToggleDeviceStrip={() => setDeviceStripVisible((v) => !v)}
            />
            )}

            {showDeleteConfirm && (
                <div className="absolute inset-0 bg-black/40 z-30 flex items-center justify-center p-4 touch-none" onPointerDown={(e) => e.stopPropagation()}>
                  <div className="bg-[#282828] border border-[#1a1a1a] rounded-lg shadow-2xl p-4 w-full max-w-[240px]">
                    <h3 className="text-[13px] font-bold text-white mb-2">{t("delete.title_object")}</h3>
                    <p className="text-[#888] mb-1 text-[11px]">{tf("delete.confirm_object", { name: editTarget?.name || "" })}</p>
                    <p className="text-[#666] mb-4 text-[10px] italic">{t("delete.warning_permanent")}</p>
                    <div className="flex space-x-2 justify-end">
                      <button className="px-3 py-1.5 rounded bg-[#3a3a3a] hover:bg-[#4a4a4a] text-white font-medium text-xs" onClick={() => setShowDeleteConfirm(false)}>{t("common.cancel")}</button>
                      <button className="px-3 py-1.5 rounded bg-red-500/80 hover:bg-red-500 text-white font-medium flex items-center text-xs" onClick={deleteSelected}><Check size={14} className="mr-1" /> {t("common.delete")}</button>
                    </div>
                  </div>
                </div>
            )}

            <div className="absolute bottom-2 right-2 text-[9px] font-mono text-white/30 pointer-events-none">Zoom: {Math.round(canvasT.z * 100)}%</div>

            {/* DEVICE PREVIEW PICKER — ganti SafeZone lama.
                FIX (V1): Hidden when `deviceStripVisible` is false — toggled
                by the Eye/EyeOff button in the FloatingToolbar (after the
                Collision button). Useful for a clean canvas view.
                FIX (DISPLAY MODE MOVED): The Cover/Fit toggle that used to
                live here has been moved to Game Settings (per-project, affects
                Run + APK). Editor preview follows the game's displayMode. */}
            {deviceStripVisible && (
            <div className="absolute top-2 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-black/60 backdrop-blur-sm rounded-md px-1.5 py-1 z-10 border border-white/10">
              <span className="text-[9px] text-white/60 uppercase tracking-wider font-bold mr-1">Device</span>
              {DEVICE_PRESETS.map((dev) => (
                <button
                  key={dev.id}
                  onClick={() => setDevicePreview(dev.id)}
                  className={cn(
                    "text-[9px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider transition-colors",
                    devicePreview === dev.id
                      ? "text-white"
                      : "text-white/40 hover:text-white/70"
                  )}
                  style={devicePreview === dev.id ? { backgroundColor: dev.color } : {}}
                  title={`Preview layout untuk ${dev.label}`}
                >
                  {dev.id === "native" ? "16:9" : dev.label.split("(")[1]?.replace(")", "") || dev.id}
                </button>
              ))}
            </div>
            )}
          </div>
        )}
        {/* Right Panel */}
        {previewMode === "edit" && isPanelOpen && (
            <div className="flex flex-col bg-[#282828] border-l border-[#1a1a1a] w-[200px] sm:w-56 shrink-0 z-20 h-full overflow-hidden touch-none" onPointerDown={(e) => e.stopPropagation()}>
              <HierarchyPanel
                objects={displayObjects}
                virtualChildAnchors={instanceVirtualToAnchor}
                selectedId={selectedId}
                setSelectedId={selectRootObject}
                handleAddObjectClick={handleAddObjectClick}
                selectedObj={selectedObj}
                selectedChildId={selectedChildId}
                onSelectChild={selectChildObject}
                onSelectVirtualChild={(id: string) => selectChildObject(id)}
                onRemoveChild={removeChildFromObject}
                activeTab={hierarchyTab}
                setActiveTab={setHierarchyTab}
                onAddNode={addNodeObject}
                onRemoveRoot={removeRootObject}
                onDuplicateRoot={duplicateRootObject}
                onDuplicateChild={duplicateChild}
                clipboard={objectClipboard}
                onCopyObject={copyObjectById}
                onCutObject={cutObjectById}
                onRequestDelete={requestDeleteObject}
                onPasteAsChild={pasteAsChild}
                onReorderRoots={reorderRoots}
                onDropRootToRoot={dropRootToRoot}
                expandedParents={expandedParents}
                setExpandedParents={setExpandedParents}
                editorHiddenIds={effectiveEditorHiddenIds}
                editorHiddenExplicitIds={editorHiddenIds}
                onToggleEditorHidden={toggleEditorHidden}
              />
            {/* Properties Section (Bottom Half) - takes remaining space */}
            <div data-tutorial="properties" className="flex flex-col flex-1 min-h-0 bg-[#282828]">
              <div className="bg-[#222222] p-1.5 px-2 border-b border-[#1a1a1a] flex items-center justify-between font-semibold text-[#888] shadow-sm relative shrink-0">
                <div className="flex items-center space-x-1.5">
                  <Settings2 size={12} />
                  <span className="text-[10px]">Properties</span>
                </div>
                {editTarget && !virtualSelection && (editTarget.allowAddComponent !== false) && (
                  <div className="relative">
                    <button data-tutorial="add-comp"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowAddMenu(!showAddMenu);
                      }}
                      className="bg-[#4a90e2] hover:bg-[#357abd] text-white p-0.5 rounded border border-[#1a1a1a] text-[9px] uppercase tracking-widest font-bold px-1.5 focus:outline-none focus:ring-1 focus:ring-white/20"
                    >
                      + Comp
                    </button>
                    {showAddMenu && (
                      <>
                      <div className="fixed inset-0 z-40 bg-black/60 flex items-center justify-center p-4">
                        <div className="bg-[#282828] border border-[#1a1a1a] rounded-xl shadow-2xl z-50 w-full max-w-sm flex flex-col max-h-[80vh]" onClick={(e) => e.stopPropagation()}>
                          <div className="flex justify-between items-center p-4 border-b border-[#1a1a1a]">
                            <span className="text-white text-sm font-bold uppercase tracking-widest">Add Component</span>
                            <button onClick={() => setShowAddMenu(false)} className="text-[#888] hover:text-red-400">
                              <X size={16} />
                            </button>
                          </div>
                          <div className="p-2 grid grid-cols-2 gap-2 overflow-y-auto">
                            {["rigidbody", "sprite", "animation", "text", "collision", "wheel"].map(
                              (type) => (
                                <button data-tutorial={type === "rigidbody" ? "comp-rigidbody" : undefined}
                                  key={type}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    addComponent(type as ComponentType);
                                    setShowAddMenu(false);
                                  }}
                                  className="w-full text-center px-3 py-3 border border-[#333] rounded-lg text-sm font-bold text-[#e0e0e0] hover:bg-[#4a90e2]/20 hover:border-[#4a90e2] hover:text-[#4a90e2] uppercase tracking-wider transition-colors"
                                >
                                  {type}
                                </button>
                              ),
                            )}
                          </div>
                        </div>
                      </div>
                      </>
                    )}
                  </div>
                )}
              </div>
              <div className="flex-1 overflow-y-auto p-2 scrollbar-thin scrollbar-thumb-[#3a3a3a]">
                {(() => {
                  // Regular Properties
                  return editTarget ? (
                  <div className="space-y-0.5">
                    {/* SCENE COMPOSITION (Fasa 2): bar ringkas untuk content
                        instance — nama source + satu button. Tiada penerangan
                        panjang (USER: "letak button Buka Source scene sahaja"). */}
                    {virtualSelection && (
                      <div className="flex items-center gap-1.5 mb-1 px-1.5 py-1 rounded border border-[#333] bg-[#252526]">
                        <SceneIcon size={10} className="shrink-0 text-[#888]" />
                        <span className="truncate text-[10px] text-[#aaa]" title={`Instance content — ${virtualSelection.sourceSceneName || "scene"}`}>
                          {virtualSelection.sourceSceneName || "instance content"}
                        </span>
                        <button
                          onClick={() => openVirtualInSource()}
                          className="ml-auto shrink-0 text-[9px] font-medium text-[#ccc] hover:text-white px-1.5 py-0.5 rounded border border-[#3a3a3a] hover:border-[#4a90e2]/60 hover:bg-[#4a90e2]/10 transition-colors"
                        >
                          Buka Source Scene
                        </button>
                      </div>
                    )}
                    {/* Name Property */}
                    <div className="flex flex-col space-y-0">
                      <div
                        className="flex items-center cursor-pointer select-none group"
                        onClick={() =>
                          setCollapsedComps((prev) => ({
                            ...prev,
                            _name: !prev._name,
                          }))
                        }
                      >
                        <ChevronDown
                          size={12}
                          className={cn(
                            "text-[#888] mr-1 transition-transform group-hover:text-white",
                            collapsedComps._name ? "-rotate-90" : "",
                          )}
                        />
                        <label className="text-[#888] font-bold uppercase tracking-wider text-[9px] cursor-pointer group-hover:text-white">
                          Name
                        </label>
                      </div>
                      {!collapsedComps._name && (
                        <input data-tutorial="name-input"
                          type="text"
                          value={editTarget.name}
                          readOnly={!!virtualSelection && !virtualSelection.editable}
                          onKeyDown={handleInputKeyDown}
                          onChange={(e) =>
                            updateSelectedObject({ name: e.target.value })
                          }
                          onFocus={() => {
                            // FIX (INPUT LOCK): Mark this object as "locally
                            // being edited" so remote snapshots don't overwrite
                            // the user's in-progress typing.
                            localEditingInputRef.current = editTarget.id;
                            if (connected) setEditingObject(editTarget.id);
                          }}
                          onBlur={() => {
                            localEditingInputRef.current = null;
                            if (connected) setEditingObject(undefined);
                          }}
                          className="bg-[#1e1e1e] border border-[#3a3a3a] rounded px-2 py-0.5 focus:border-[#4a90e2] outline-none text-[#e0e0e0] w-full text-xs mt-0.5"
                        />
                      )}
                    </div>
                    {/* Object ID — read-only, sequential (o1, o2, ...).
                        Boleleh dirujuk dalam Python: find_obj_by_id("o3") */}
                    <div className="flex items-center justify-between bg-[#1a1a1a] rounded px-2 py-1 mt-0.5">
                      <label className="text-[#666] font-bold uppercase tracking-wider text-[8px]">
                        ID
                      </label>
                      <div className="flex items-center gap-1">
                        <code className="text-[#4fc1ff] text-[10px] font-mono">{editTarget.id}</code>
                        <button
                          onClick={() => {
                            if (navigator.clipboard) {
                              navigator.clipboard.writeText(editTarget.id).catch(() => {});
                            }
                          }}
                          className="text-[#666] hover:text-[#4fc1ff] transition-colors"
                          title="Copy ID to use in Python (find_obj_by_id)"
                        >
                          <Copy size={10} />
                        </button>
                      </div>
                    </div>
                    <div className="h-px bg-[#1a1a1a] my-0.5" />
                    {/* Transform — disembunyikan untuk script-only object (logic-only, tak perlu spatial). */}
                    {!isScriptOnlyObject(editTarget) && (
                    <div>
                      <div
                        className="flex items-center mb-1 cursor-pointer select-none group"
                        onClick={() =>
                          setCollapsedComps((prev) => ({
                            ...prev,
                            _transform: !prev._transform,
                          }))
                        }
                      >
                        <ChevronDown
                          size={12}
                          className={cn(
                            "text-[#888] mr-1 transition-transform group-hover:text-white",
                            collapsedComps._transform ? "-rotate-90" : "",
                          )}
                        />
                        <label className="text-[#888] font-bold uppercase tracking-wider text-[9px] cursor-pointer group-hover:text-white block">
                          Transform
                        </label>
                      </div>
                      {!collapsedComps._transform && (
                        <div className="pl-0 mt-0.5 space-y-0.5">
                          {/* Position */}
                          <div className="flex space-x-1">
                            <DraggableNumber
                              label="X"
                              value={editTarget.transform.x}
                              onChange={(v) => updateTransform({ x: v })}
                              step={1}
                            />
                            <DraggableNumber dataTutorial="pos-y"
                              label="Y"
                              value={editTarget.transform.y}
                              onChange={(v) => updateTransform({ y: v })}
                              step={1}
                            />
                          </div>
                          {/* WORLD position readout — for children, X/Y above are
                              LOCAL (relative to parent). World = real spot on
                              screen (matches the Python world_x/world_y). */}
                          {selectedChildId && (
                            <div className="flex items-center justify-between px-0.5 text-[9px] text-[#5a8fc9]">
                              <span>World</span>
                              <span className="font-mono">
                                x {Math.round(editTargetWorld.x * 10) / 10} · y {Math.round(editTargetWorld.y * 10) / 10}
                              </span>
                            </div>
                          )}
                          {/* Scale — hidden for clip objects: a clip's region is
                              defined by its Inset (rect) or its polygon vertices,
                              so W/H fields were redundant and confusing here. */}
                          {!(editTarget.type === "clip" || (editTarget as any).clipShape !== undefined) && (
                          <div className="flex space-x-1" data-tutorial="scale-wh">
                            <DraggableNumber
                              label="W"
                              value={editTarget.transform.sX}
                              onChange={(v) => updateTransform({ sX: v })}
                              step={1}
                            />
                            <DraggableNumber
                              label="H"
                              value={editTarget.transform.sY}
                              onChange={(v) => updateTransform({ sY: v })}
                              step={1}
                            />
                          </div>
                          )}
                          {/* Anchor — Responsive Layout System (ganti SafeZone lama) */}
                          <div className="flex flex-col gap-1 mt-1">
                            <div className="flex items-center justify-between">
                              <label className="text-[#888] font-bold uppercase tracking-wider text-[8px]">
                                Anchor
                              </label>
                              <select
                                value={editTarget.transform.anchor || "free"}
                                onChange={(e) => updateTransform({ anchor: e.target.value as AnchorPreset })}
                                className="bg-[#1a1a1a] border border-[#333] text-[#ccc] text-[9px] rounded px-1 py-0.5 outline-none w-[80px]"
                              >
                                <option value="free">Free (legacy)</option>
                                <option value="stretch">Stretch (fill)</option>
                                <option value="tl">↖ Top-Left</option>
                                <option value="tc">↑ Top-Center</option>
                                <option value="tr">↗ Top-Right</option>
                                <option value="ml">← Mid-Left</option>
                                <option value="mc">● Center</option>
                                <option value="mr">→ Mid-Right</option>
                                <option value="bl">↙ Bot-Left</option>
                                <option value="bc">↓ Bot-Center</option>
                                <option value="br">↘ Bot-Right</option>
                              </select>
                            </div>
                            {/* 3x3 grid visual picker */}
                            <div data-tutorial="anchor-grid" className="grid grid-cols-3 gap-0.5 w-[70px] mx-auto">
                              {([
                                { v: "tl", label: "↖" }, { v: "tc", label: "↑" }, { v: "tr", label: "↗" },
                                { v: "ml", label: "←" }, { v: "mc", label: "●" }, { v: "mr", label: "→" },
                                { v: "bl", label: "↙" }, { v: "bc", label: "↓" }, { v: "br", label: "↘" },
                              ] as const).map((cell) => (
                                <button
                                  key={cell.v}
                                  onClick={() => updateTransform({ anchor: cell.v as AnchorPreset })}
                                  className={cn(
                                    "aspect-square text-[10px] rounded border transition-colors flex items-center justify-center",
                                    (editTarget.transform.anchor || "free") === cell.v
                                      ? "bg-[#4a90e2]/30 border-[#4a90e2] text-[#4a90e2]"
                                      : "bg-[#1a1a1a] border-[#333] text-[#666] hover:bg-[#2a2a2a]"
                                  )}
                                >
                                  {cell.label}
                                </button>
                              ))}
                            </div>
                            {/* Free + Stretch quick buttons */}
                            <div className="flex gap-1">
                              <button
                                onClick={() => updateTransform({ anchor: "free" })}
                                className={cn(
                                  "flex-1 text-[8px] py-0.5 rounded border uppercase font-bold tracking-wider",
                                  (editTarget.transform.anchor || "free") === "free"
                                    ? "bg-[#4a90e2]/30 border-[#4a90e2] text-[#4a90e2]"
                                    : "bg-[#1a1a1a] border-[#333] text-[#666]"
                                )}
                              >
                                Free
                              </button>
                              <button
                                onClick={() => updateTransform({ anchor: "stretch" })}
                                className={cn(
                                  "flex-1 text-[8px] py-0.5 rounded border uppercase font-bold tracking-wider",
                                  editTarget.transform.anchor === "stretch"
                                    ? "bg-[#4a90e2]/30 border-[#4a90e2] text-[#4a90e2]"
                                    : "bg-[#1a1a1a] border-[#333] text-[#666]"
                                )}
                              >
                                Stretch
                              </button>
                            </div>
                            <p className="text-[8px] text-[#666] leading-tight">
                              {editTarget.transform.anchor === "stretch"
                                ? "Fill visible region. X/Y and sX/sY are ignored by Stretch."
                                : editTarget.transform.anchor && editTarget.transform.anchor !== "free"
                                ? "Position auto-adjusts at runtime so the offset from the anchor stays the same on any device aspect ratio."
                                : "Legacy mode — uses absolute coords. May be cropped if outside the visible region."}
                            </p>
                          </div>
                          {/* Rotation and Opacity */}
                          <div className="flex space-x-1">
                            {(() => {
                              const rotMeta = getInspectorField("transform", "rot");
                              const opMeta = getInspectorField("transform", "opacity");
                              const opMin = opMeta.min ?? 0;
                              const opMax = opMeta.max ?? 1;
                              return (
                                <>
                                  <DraggableNumber
                                    label={rotMeta.label}
                                    value={editTarget.transform.rot}
                                    onChange={(v) => updateTransform({ rot: v })}
                                    step={rotMeta.step ?? 1}
                                  />
                                  <DraggableNumber
                                    label={opMeta.label}
                                    value={editTarget.transform.opacity ?? Number(opMeta.defaultValue ?? 1)}
                                    onChange={(v) => updateTransform({ opacity: Math.max(opMin, Math.min(opMax, v)) })}
                                    step={opMeta.step ?? 0.1}
                                  />
                                </>
                              );
                            })()}
                          </div>
                          {/* Z-Order — menentukan objek ni depan atau belakang.
                              Lebih besar = lebih depan (atas). Lebih kecil = belakang.
                              Contoh: bg z=-10, player z=0, ui z=10. */}
                          <div className="flex items-center gap-1 mt-1">
                            <DraggableNumber dataTutorial="z-order"
                              label="Z"
                              value={editTarget.transform.z ?? 0}
                              onChange={(v) => updateTransform({ z: v })}
                              step={1}
                            />
                            <div className="flex flex-col gap-0.5">
                              <button
                                onClick={() => updateTransform({ z: (editTarget.transform.z ?? 0) + 1 })}
                                className="text-[#888] hover:text-[#4a90e2] text-[9px] px-1 py-0.5 rounded bg-[#1a1a1a] hover:bg-[#2a2a2a] transition-colors"
                                title="Bring forward (z+1)"
                              >▲</button>
                              <button
                                onClick={() => updateTransform({ z: (editTarget.transform.z ?? 0) - 1 })}
                                className="text-[#888] hover:text-[#4a90e2] text-[9px] px-1 py-0.5 rounded bg-[#1a1a1a] hover:bg-[#2a2a2a] transition-colors"
                                title="Send backward (z-1)"
                              >▼</button>
                            </div>
                          </div>
                          {/* UI Flag — object melekat pada screen (tak ikut camera).
                              Bagus untuk: HP bar, score, minimap, joystick, dialog box.
                              Default: OFF (object ikut camera normal). */}
                          <button data-tutorial="ui-toggle"
                            onClick={() => updateTransform({ ui: !editTarget.transform.ui })}
                            className={cn(
                              "w-full mt-1 px-2 py-1 rounded text-[9px] font-bold uppercase tracking-wider transition-colors flex items-center justify-between",
                              editTarget.transform.ui
                                ? "bg-[#4a90e2]/20 border border-[#4a90e2]/40 text-[#4a90e2]"
                                : "bg-[#1a1a1a] border border-[#333] text-[#666] hover:text-[#aaa]"
                            )}
                            title="UI object: render tanpa camera offset (screen-space)"
                          >
                            <span>UI Layer</span>
                            <span className="text-[8px]">
                              {editTarget.transform.ui ? "ON — sticks to screen" : "OFF — follows camera"}
                            </span>
                          </button>
                          {/* Visibility toggle moved to the Hierarchy hold menu
                              (editor-only show/hide) — the old Properties
                              "Visible" button was a RUNTIME property that
                              leaked into the exported game result. */}
                        </div>
                      )}
                    </div>
                    )}
                    <div className="h-px bg-[#1a1a1a] my-0.5" />
                    {/* Children management moved to Children tab in HierarchyPanel */}
                    {/* Components section */}
                    <div className="flex items-center justify-between mb-0.5">
                      <label className="text-[#888] font-bold uppercase tracking-wider text-[9px] ml-0.5">
                        Components
                      </label>
                    </div>
                    {/* Clip inspector — rect clips use a bounded Inset value; polygon clips
                        initialize to the object's bounds and expose real vertex editing. */}
                    {(editTarget.type === "clip" || (editTarget as any).clipShape !== undefined) && (() => {
                      const clip = editTarget as any;
                      const clipShape = clip.clipShape || "rect";
                      const clipWidth = Math.abs(Number(clip.transform?.sX || 50)) || 50;
                      const clipHeight = Math.abs(Number(clip.transform?.sY || 50)) || 50;
                      const clipPoints = getClipPolygonPoints(clip.clipPoints, clipWidth, clipHeight);
                      const maxInset = Math.min(clipWidth, clipHeight) / 2;
                      const insetValue = Math.max(0, Math.min(maxInset, Number(clip.clipInset) || 0));
                      const setClipShape = (nextShape: "rect" | "polygon") => {
                        const patch: any = { clipShape: nextShape };
                        if (nextShape === "polygon") patch.clipPoints = clipPoints;
                        updateSelectedObject(patch);
                        if (nextShape === "rect" && transformMode === "collision") setTransformMode("free");
                      };

                      return (
                        <div className="space-y-2 mb-2 pb-2 border-b border-[#1a1a1a]">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-[#888] flex-1">Shape</span>
                            <div className="flex gap-1">
                              {(["rect", "polygon"] as const).map((shape) => (
                                <button
                                  key={shape}
                                  onClick={() => setClipShape(shape)}
                                  className={cn(
                                    "px-2 py-0.5 text-[9px] rounded font-bold uppercase transition-all",
                                    clipShape === shape
                                      ? "bg-[#4a90e2] text-white"
                                      : "bg-[#1e1e1e] border border-[#333] text-[#666] hover:text-[#aaa]",
                                  )}
                                >
                                  {shape}
                                </button>
                              ))}
                            </div>
                            {clipShape === "polygon" && (
                              <button
                                onClick={() => setTransformMode("collision")}
                                className={cn(
                                  "text-[9px] px-1.5 py-0.5 rounded font-bold uppercase",
                                  transformMode === "collision"
                                    ? "bg-[#4a90e2] text-white"
                                    : "bg-[#4a90e2]/20 text-[#4a90e2] hover:bg-[#4a90e2]/40",
                                )}
                                title="Show compact polygon handles on the canvas"
                              >
                                Adjust
                              </button>
                            )}
                          </div>

                          {clipShape === "rect" ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] text-[#888] flex-1">Inset (px)</span>
                                <DraggableNumber
                                  className="w-24"
                                  label="in"
                                  value={insetValue}
                                  onChange={(v) => updateSelectedObject({ clipInset: Math.max(0, Math.min(maxInset, Math.round(v))) })}
                                  step={1}
                                  min={0}
                                  max={maxInset}
                                />
                              </div>
                              <p className="text-[8px] text-[#666] leading-tight">
                                Selected clip shows 4 colored corner dots on the canvas marking the real clip region (bounds − inset).
                              </p>
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <div className="flex justify-between items-center">
                                <span className="text-[#4a90e2] uppercase tracking-wider text-[9px]">Clip Vertices ({clipPoints.length})</span>
                                <button
                                  onClick={() => updateSelectedObject({
                                    clipShape: "polygon",
                                    clipPoints: insertClipPolygonVertex(clipPoints, clipWidth, clipHeight),
                                  })}
                                  className="text-[#4a90e2] font-bold px-1 bg-[#4a90e2]/10 rounded text-[9px]"
                                  title="Insert a vertex on the longest edge"
                                >
                                  + Vertex
                                </button>
                              </div>
                              <p className="text-[8px] text-[#666] leading-tight">
                                Colored dots appear on the canvas as soon as the clip is selected. Drag a point; click an edge plus to insert; Shift-click a point to delete.
                              </p>
                              {clipPoints.map((point: any, pointIndex: number) => (
                                <div key={pointIndex} className="flex gap-1 items-center">
                                  <PolygonVertexColorDot index={pointIndex} color={vertexColor(pointIndex)} />
                                  <span className="text-[8px] text-[#777] w-4 shrink-0">V{pointIndex}</span>
                                  <div className="flex-1">
                                    <DraggableNumber
                                      label="x"
                                      value={point.x}
                                      onChange={(value) => {
                                        const next = [...clipPoints];
                                        next[pointIndex] = { ...next[pointIndex], x: value };
                                        updateSelectedObject({ clipPoints: next });
                                      }}
                                      step={1}
                                    />
                                  </div>
                                  <div className="flex-1">
                                    <DraggableNumber
                                      label="y"
                                      value={point.y}
                                      onChange={(value) => {
                                        const next = [...clipPoints];
                                        next[pointIndex] = { ...next[pointIndex], y: value };
                                        updateSelectedObject({ clipPoints: next });
                                      }}
                                      step={1}
                                    />
                                  </div>
                                  <button
                                    disabled={clipPoints.length <= 3}
                                    onClick={() => updateSelectedObject({
                                      clipPoints: removeClipPolygonVertex(clipPoints, pointIndex, clipWidth, clipHeight),
                                    })}
                                    className="text-red-500/60 hover:text-red-500 disabled:opacity-25 disabled:cursor-not-allowed text-[14px] leading-none px-1"
                                    title={clipPoints.length <= 3 ? "A clip polygon needs at least 3 vertices" : "Delete vertex"}
                                  >
                                    ×
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Raw UI primitive — every visible style token is authored here. */}
                    {editTarget.type === "ui-control" && editTarget.uiControl && (() => {
                      const c = editTarget.uiControl!;
                      const patch = (next: any) =>
                        updateSelectedObject((obj: any) => ({
                          ...obj,
                          uiControl: { ...(obj.uiControl || c), ...next },
                        }));
                      const fullSelectCls = "min-w-0 flex-1 bg-[#161616] border border-[#444] rounded px-1.5 py-1 text-[10px] text-white outline-none";
                      const fullRowCls = "min-w-0 w-full flex items-center gap-2 text-[9px] text-[#aaa]";
                      const labelCls = "w-14 shrink-0 truncate";
                      const colorRowCls = "min-w-0 w-full flex items-center justify-between gap-2 text-[9px] text-[#aaa]";
                      // Number fields — tap = NumberScrubPopup (drag nombor ←→ + keyboard input),
                      // bukan terus buka keyboard device. Lihat DraggableNumber.
                      const field = (label: string, key: string, value: any, type = "text") => type === "color" ? (
                        <label key={key} title={label} className={colorRowCls}>
                          <span className="min-w-0 truncate">{label}</span>
                          <ColorPickerButton color={typeof value === "string" && value ? value : "#ffffff"}
                            onChange={(color) => patch({ [key]: color })} className="shrink-0"
                            buttonClassName="!p-0 !border-0 !bg-transparent hover:!bg-transparent shadow-none" />
                        </label>
                      ) : type === "number" ? (() => {
                        const raw = value ?? "";
                        const meta = getInspectorField("uiControl", key);
                        const num = raw === "" || !Number.isFinite(Number(raw)) ? Number(meta.defaultValue ?? 0) : Number(raw);
                        return (
                          <div key={key} className="min-w-0 w-full" title={label}>
                            <DraggableNumber
                              label={label}
                              value={num}
                              onChange={(v) => patch({ [key]: v })}
                              step={meta.step ?? 1}
                              precision={meta.precision}
                              min={meta.min}
                              max={meta.max}
                              emptyToZero
                            />
                          </div>
                        );
                      })() : (
                        <label key={key} title={label} className={fullRowCls}>
                          <span className={labelCls}>{label}</span>
                          <input type={type} value={value ?? ""} onChange={(e) => {
                            patch({ [key]: e.currentTarget.value });
                          }} className={fullSelectCls} />
                        </label>
                      );
                      const fontWeightStr = String(c.fontWeight || "400");
                      const textAlignStr = String(c.textAlign || "center");
                      const options = c.options || [];
                      const currentValStr = String(c.value ?? "");
                      const sceneObjects: { id: string; name: string }[] = [];
                      const collectObjects = (list: any[]) => {
                        for (const o of list || []) {
                          if (!o || o.id === editTarget.id) continue;
                          sceneObjects.push({ id: o.id, name: o.name || o.id });
                          if (Array.isArray(o.children) && o.children.length > 0) collectObjects(o.children);
                        }
                      };
                      collectObjects(objects);
                      const targetIdStr = c.targetObjectId || "";
                      const hasTargetInList = !targetIdStr || sceneObjects.some((o) => o.id === targetIdStr);
                      return <section className="min-w-0 max-w-full space-y-1.5 mb-2 p-2 bg-[#202020] border border-[#333] rounded" data-ui-control-properties>
                        <div className="text-[9px] font-bold uppercase tracking-wider text-[#c4a875]">Raw UI · {c.kind.replace("_", " ")}</div>
                        {field("Label", "label", c.label)}
                        {(c.kind === "text_input" || c.kind === "tooltip" || c.kind === "dropdown") && field(c.kind === "tooltip" ? "Tooltip" : "Placeholder", "placeholder", c.placeholder)}
                        {c.kind === "toggle" && <label className="flex items-center gap-2 text-[9px] text-[#aaa]"><input type="checkbox" checked={Boolean(c.value)} onChange={(e) => patch({ value: e.target.checked })} /> Initial ON</label>}
                        {c.kind === "text_input" && field("Initial", "value", c.value)}
                        {(c.kind === "dropdown" || c.kind === "tab") && (
                          <label className={fullRowCls} title="Initial selected option">
                            <span className={labelCls}>Initial</span>
                            <select value={currentValStr} onChange={(e) => patch({ value: e.target.value })} className={fullSelectCls}>
                              {c.kind === "dropdown" && <option value="">(none)</option>}
                              {currentValStr && !options.some((o) => o.value === currentValStr) && (
                                <option value={currentValStr}>{currentValStr} (custom)</option>
                              )}
                              {options.map((o) => (
                                <option key={o.value} value={o.value}>{o.label}</option>
                              ))}
                            </select>
                          </label>
                        )}
                        {(c.kind === "dropdown" || c.kind === "tab") && <label className="block min-w-0 text-[9px] text-[#aaa]">Options (one per line: label | value)
                          <DraftTextarea ariaLabel="UI control options" value={options.map((x) => `${x.label} | ${x.value}`).join("\n")}
                            onChange={(draft) => patch({ options: draft.split("\n").filter(Boolean).map((line) => { const i = line.indexOf("|"); const label = (i < 0 ? line : line.slice(0, i)).trim(); const value = (i < 0 ? line : line.slice(i + 1)).trim(); return { label, value }; }) })}
                            className="mt-1 block w-full min-w-0 h-20 resize-y bg-[#161616] border border-[#444] rounded p-1.5 font-mono text-[9px] text-white" />
                        </label>}
                        {c.kind === "tooltip" && (
                          <label className={fullRowCls} title="Target object">
                            <span className={labelCls}>Target</span>
                            <select value={targetIdStr} onChange={(e) => patch({ targetObjectId: e.target.value })} className={fullSelectCls}>
                              <option value="">(self)</option>
                              {!hasTargetInList && <option value={targetIdStr}>{targetIdStr} (custom)</option>}
                              {sceneObjects.map((o) => (
                                <option key={o.id} value={o.id}>{o.name}</option>
                              ))}
                            </select>
                          </label>
                        )}
                        <div className="pt-1 border-t border-[#333] space-y-1.5">
                          {/* Font — full-width dropdown: engine fonts + installed fonts. */}
                          <div className={fullRowCls} title="Font family">
                            <span className={labelCls}>Font</span>
                            <FontFamilyField
                              value={c.fontFamily || "sans-serif"}
                              fonts={fonts}
                              onChange={(family) => patch({ fontFamily: family })}
                              onImport={() => setShowFontSelector(true)}
                            />
                          </div>
                          {/* Font weight — full-width dropdown. */}
                          <div className={fullRowCls} title="Font weight">
                            <span className={labelCls}>Weight</span>
                            <select value={fontWeightStr} onChange={(e) => patch({ fontWeight: e.target.value })} className={fullSelectCls}>
                              {!["100", "300", "400", "500", "600", "700", "800", "900"].includes(fontWeightStr) && <option value={fontWeightStr}>{fontWeightStr}</option>}
                              <option value="100">Thin 100</option>
                              <option value="300">Light 300</option>
                              <option value="400">Normal 400</option>
                              <option value="500">Medium 500</option>
                              <option value="600">Semi 600</option>
                              <option value="700">Bold 700</option>
                              <option value="800">XBold 800</option>
                              <option value="900">Black 900</option>
                            </select>
                          </div>
                          {/* Text align — full-width dropdown. */}
                          <div className={fullRowCls} title="Text align">
                            <span className={labelCls}>Align</span>
                            <select value={textAlignStr} onChange={(e) => patch({ textAlign: e.target.value })} className={fullSelectCls}>
                              {!["left", "center", "right"].includes(textAlignStr) && <option value={textAlignStr}>{textAlignStr}</option>}
                              <option value="left">Left</option>
                              <option value="center">Center</option>
                              <option value="right">Right</option>
                            </select>
                          </div>
                        </div>
                        <div className="pt-1 border-t border-[#333] grid grid-cols-2 gap-1.5">
                          {field("Background", "backgroundColor", c.backgroundColor, "color")}
                          {field("Text", "textColor", c.textColor, "color")}
                          {(c.kind === "text_input" || c.kind === "dropdown") && field("Placeholder", "placeholderColor", c.placeholderColor || "#999999", "color")}
                          {c.kind === "dropdown" && field("Menu bg", "menuBackgroundColor", c.menuBackgroundColor || c.backgroundColor, "color")}
                          {c.kind === "dropdown" && field("Menu text", "menuTextColor", c.menuTextColor || c.textColor, "color")}
                          {field("Border", "borderColor", c.borderColor, "color")}
                          {field("Hover", "hoverColor", c.hoverColor, "color")}
                          {(c.kind === "dropdown" || c.kind === "tab") && field("Active", "activeColor", c.activeColor, "color")}
                          {c.kind === "toggle" && field("Off track", "disabledColor", c.disabledColor, "color")}
                          {(c.kind === "toggle" || c.kind === "tab") && field("Accent", "accentColor", c.accentColor, "color")}
                          {c.kind === "toggle" && field("Knob", "knobColor", c.knobColor || c.textColor, "color")}
                        </div>
                        <div className="pt-1 border-t border-[#333] grid grid-cols-2 gap-1.5">
                          {field("Font size", "fontSize", c.fontSize, "number")}
                          {field("Gap", "contentGap", c.contentGap ?? 8, "number")}
                          {field("Padding", "padding", c.padding, "number")}
                          {field("Border W", "borderWidth", c.borderWidth, "number")}
                          {field("Radius", "cornerRadius", c.cornerRadius, "number")}
                          {field("Opacity", "opacity", c.opacity, "number")}
                          {c.kind === "toggle" && field("Toggle W", "toggleWidth", c.toggleWidth ?? 34, "number")}
                          {c.kind === "toggle" && field("Toggle H", "toggleHeight", c.toggleHeight ?? 20, "number")}
                          {c.kind === "toggle" && field("Knob size", "toggleKnobSize", c.toggleKnobSize ?? 16, "number")}
                          {c.kind === "toggle" && field("Toggle rad", "toggleRadius", c.toggleRadius ?? 99, "number")}
                          {c.kind === "toggle" && field("Inset", "toggleInset", c.toggleInset ?? 2, "number")}
                          {c.kind === "tab" && field("Indicator", "tabIndicatorSize", c.tabIndicatorSize ?? 2, "number")}
                        </div>
                        <label className="flex items-center gap-2 text-[9px] text-[#aaa]"><input type="checkbox" checked={!!c.disabled} onChange={(e) => patch({ disabled: e.target.checked })} /> Disabled</label>
                      </section>;
                    })()}

                    {/* GRID OBJECT PROPERTIES — type="grid". Auto-layout children. */}
                    {editTarget.type === "grid" && (() => {
                      const colMeta = getInspectorField("grid", "columns");
                      const cellWMeta = getInspectorField("grid", "cellW");
                      const cellHMeta = getInspectorField("grid", "cellH");
                      const gapXMeta = getInspectorField("grid", "gapX");
                      const gapYMeta = getInspectorField("grid", "gapY");
                      const alignMeta = getInspectorField("grid", "align");
                      const gr = (editTarget as any).grid || {
                        columns: Number(colMeta.defaultValue ?? 3),
                        cellW: Number(cellWMeta.defaultValue ?? 64),
                        cellH: Number(cellHMeta.defaultValue ?? 64),
                        gapX: Number(gapXMeta.defaultValue ?? 8),
                        gapY: Number(gapYMeta.defaultValue ?? 8),
                      };
                      const upd = (patch: any) => updateSelectedObject({ grid: { ...gr, ...patch } });
                      return (
                        <div className="space-y-1.5 mb-2 pb-2 border-b border-[#1a1a1a]">
                          <div className="text-[9px] font-bold uppercase tracking-wider text-[#4a90e2]">Grid Layout</div>
                          <div className="flex space-x-1">
                            <DraggableNumber label={colMeta.label} value={gr.columns ?? Number(colMeta.defaultValue ?? 3)} onChange={(v) => upd({ columns: Math.max(colMeta.min ?? 1, Math.round(v)) })} step={colMeta.step ?? 1} />
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-[#888]">{alignMeta.label}</span>
                              {(alignMeta.choices || ["start", "center"]).map((choice) => (
                                <button key={choice} onClick={() => upd({ align: choice })}
                                  className={cn("px-1.5 py-0.5 text-[8px] rounded font-bold uppercase", (gr.align ?? alignMeta.defaultValue ?? "start") === choice ? "bg-[#4a90e2] text-black" : "bg-[#1e1e1e] border border-[#333] text-[#666] hover:text-[#aaa]")}>
                                  {choice}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="flex space-x-1">
                            <DraggableNumber label={cellWMeta.label} value={gr.cellW ?? Number(cellWMeta.defaultValue ?? 64)} onChange={(v) => upd({ cellW: Math.max(cellWMeta.min ?? 1, v) })} step={cellWMeta.step ?? 1} />
                            <DraggableNumber label={cellHMeta.label} value={gr.cellH ?? Number(cellHMeta.defaultValue ?? 64)} onChange={(v) => upd({ cellH: Math.max(cellHMeta.min ?? 1, v) })} step={cellHMeta.step ?? 1} />
                          </div>
                          <div className="flex space-x-1">
                            <DraggableNumber label={gapXMeta.label} value={gr.gapX ?? Number(gapXMeta.defaultValue ?? 8)} onChange={(v) => upd({ gapX: Math.max(gapXMeta.min ?? 0, v) })} step={gapXMeta.step ?? 1} />
                            <DraggableNumber label={gapYMeta.label} value={gr.gapY ?? Number(gapYMeta.defaultValue ?? 8)} onChange={(v) => upd({ gapY: Math.max(gapYMeta.min ?? 0, v) })} step={gapYMeta.step ?? 1} />
                          </div>
                          <div className="pt-2 mt-1 border-t border-[#333] space-y-1.5" data-grid-repeat-properties>
                            <div className="text-[9px] font-bold uppercase tracking-wider text-[#c4a875]">Template + Data Repeat</div>
                            <p className="text-[8px] text-[#777]">Generate an item per data row; Grid Layout above only positions children.</p>
                            <label className="flex items-center justify-between text-[9px] text-[#aaa]">Template
                              <select value={gr.repeat?.templateObjectId || ""} onChange={(e) => upd({ repeat: e.target.value ? { ...(gr.repeat || {}), templateObjectId: e.target.value, sourcePath: gr.repeat?.sourcePath || "self.grid.repeat.data", data: gr.repeat?.data || [], bindings: gr.repeat?.bindings || [] } : undefined })} className="w-32 bg-[#161616] border border-[#444] rounded px-1 py-1 text-[9px] text-white">
                                <option value="">Manual children</option>{(editTarget.children || []).map((child: any) => <option key={child.id} value={child.id}>{child.name}</option>)}
                              </select>
                            </label>
                            {gr.repeat?.templateObjectId && <>
                              <label className="block text-[9px] text-[#aaa]">Data source path
                                <input value={gr.repeat.sourcePath || "self.grid.repeat.data"} onChange={(e) => upd({ repeat: { ...gr.repeat, sourcePath: e.target.value } })} placeholder="self.props.items" className="mt-0.5 w-full bg-[#161616] border border-[#444] rounded px-1.5 py-1 text-[9px] text-white" />
                              </label>
                              <label className="block text-[9px] text-[#aaa]">Inline data (JSON array; optional if using source path)
                                <DraftTextarea ariaLabel="Grid repeat data JSON" value={JSON.stringify(gr.repeat.data || [], null, 2)} onChange={(draft) => { try { const v = JSON.parse(draft); if (Array.isArray(v)) upd({ repeat: { ...gr.repeat, data: v } }); } catch { /* keep draft text visible while JSON is incomplete */ } }} className="mt-0.5 block w-full min-w-0 h-20 resize-y bg-[#161616] border border-[#444] rounded p-1.5 font-mono text-[9px] text-white" />
                              </label>
                              <label className="block text-[9px] text-[#aaa]">Bindings (one per line: template.path | item.path)
                                <DraftTextarea ariaLabel="Grid repeat bindings" value={(gr.repeat.bindings || []).map((b: any) => `${b.targetPath} | ${b.sourcePath}`).join("\n")} onChange={(draft) => upd({ repeat: { ...gr.repeat, bindings: draft.split("\n").filter(Boolean).map((line: string) => { const i = line.indexOf("|"); return { targetPath: (i < 0 ? line : line.slice(0, i)).trim(), sourcePath: (i < 0 ? "" : line.slice(i + 1)).trim() }; }).filter((b: any) => b.targetPath && b.sourcePath) } })} placeholder="self.name | title" className="mt-0.5 block w-full min-w-0 h-14 resize-y bg-[#161616] border border-[#444] rounded p-1.5 font-mono text-[9px] text-white" />
                              </label>
                              <label className="flex items-center justify-between text-[9px] text-[#aaa]">Stable key field<input value={gr.repeat.keyField || ""} onChange={(e) => upd({ repeat: { ...gr.repeat, keyField: e.target.value || undefined } })} className="w-32 bg-[#161616] border border-[#444] rounded px-1 py-1 text-[9px] text-white" /></label>
                            </>}
                          </div>
                          <p className="text-[8px] text-[#666] leading-tight">Children auto-layout by index. Child X/Y = offset within its cell.</p>
                        </div>
                      );
                    })()}
                    {/* TILEMAP OBJECT PROPERTIES — type="tilemap" (v1.6.0). */}
                    {(editTarget as any).type === "tilemap" && (() => {
                      const tm = normalizeTilemapData((editTarget as any).tilemap);
                      const upd = (patch: Partial<TilemapData>) => updateSelectedObject({ tilemap: { ...tm, ...patch, rev: tm.rev + 1 } } as any);
                      const painting = tilePaint?.objectId === editTarget.id;
                      const tiles = countTiles(tm);
                      return (
                        <div className="space-y-1.5 mb-2 pb-2 border-b border-[#1a1a1a]" data-tilemap-panel>
                          <div className="text-[9px] font-bold uppercase tracking-wider text-[#999999]">Tilemap</div>
                          <div className="flex items-center gap-2">
                            <div className="w-10 h-10 shrink-0 bg-[#161616] border border-[#3a3a3a] overflow-hidden flex items-center justify-center">
                              {tm.assetUrl
                                ? <img src={tm.assetUrl} alt="" className="max-w-full max-h-full" style={{ imageRendering: "pixelated" }} />
                                : <span className="text-[8px] text-[#555]">none</span>}
                            </div>
                            <button
                              data-tilemap-choose-image
                              onClick={() => setShowAssetSelector({ tilemapImage: true })}
                              className="flex-1 bg-[#3a3a3a] hover:bg-[#4a4a4a] text-[#ccc] py-1 text-[10px]"
                            >
                              {tm.assetUrl ? "Change tileset image" : "Choose tileset image"}
                            </button>
                          </div>
                          <div className="text-[9px] text-[#888]">Tile size in the image (px)</div>
                          <div className="flex space-x-1">
                            <DraggableNumber label="W" value={tm.tileW} onChange={(v) => upd({ tileW: Math.max(1, Math.round(v)) })} step={1} />
                            <DraggableNumber label="H" value={tm.tileH} onChange={(v) => upd({ tileH: Math.max(1, Math.round(v)) })} step={1} />
                          </div>
                          <div className="text-[9px] text-[#888]">Cell size in the game (px)</div>
                          <div className="flex space-x-1">
                            <DraggableNumber label="W" value={tm.cellW} onChange={(v) => upd({ cellW: Math.max(1, Math.round(v)) })} step={1} />
                            <DraggableNumber label="H" value={tm.cellH} onChange={(v) => upd({ cellH: Math.max(1, Math.round(v)) })} step={1} />
                          </div>
                          <button
                            data-tilemap-paint-toggle
                            onClick={() => {
                              if (painting) {
                                setTilePaint(null);
                              } else {
                                setTilePaint(createInitialTilePaintState(editTarget.id, tilePaint));
                                // Auto-sorok panel kanan bila mula lukis (pengguna bebas tekan Show Panel balik).
                                setIsPanelOpen(false);
                              }
                            }}
                            className={cn("w-full py-1.5 text-[10px] font-bold uppercase tracking-wider", painting ? "bg-[#4a90e2] text-white" : "bg-[#d6d6d6] text-[#111] hover:bg-[#e6e6e6]")}
                          >
                            {painting ? "Stop painting" : "Paint tiles"}
                          </button>
                          <div className="flex items-center justify-between">
                            <span className="text-[9px] text-[#777]">{tiles} tile{tiles === 1 ? "" : "s"} · {Object.keys(tm.collision).length} with collision</span>
                            {tiles > 0 && (
                              <button
                                onClick={() => { if (window.confirm("Remove every painted tile from this tilemap?")) upd({ chunks: {} }); }}
                                className="text-[9px] text-[#888] hover:text-red-400"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                          <p className="text-[8px] text-[#666] leading-tight">
                            X / Y above is the top-left corner of cell (0, 0). Collision is set per tile: Paint tiles → Collision → tap the tiles that should be solid or a slope.
                          </p>
                        </div>
                      );
                    })()}
                    {/* PARALLAX OBJECT PROPERTIES — type="parallax". */}
                    {editTarget.type === "parallax" && (() => {
                      const fxMeta = getInspectorField("parallax", "factorX");
                      const fyMeta = getInspectorField("parallax", "factorY");
                      const pl = (editTarget as any).parallax || { factorX: fxMeta.defaultValue ?? 0.5, factorY: fyMeta.defaultValue ?? 0.5 };
                      const upd = (patch: any) => updateSelectedObject({ parallax: { ...pl, ...patch } });
                      return (
                        <div className="space-y-1.5 mb-2 pb-2 border-b border-[#1a1a1a]">
                          <div className="text-[9px] font-bold uppercase tracking-wider text-[#999999]">Parallax</div>
                          <div className="flex space-x-1">
                            <DraggableNumber label={fxMeta.label} value={pl.factorX ?? Number(fxMeta.defaultValue ?? 0.5)} onChange={(v) => upd({ factorX: v })} step={fxMeta.step ?? 0.1} precision={fxMeta.precision ?? 2} />
                            <DraggableNumber label={fyMeta.label} value={pl.factorY ?? Number(fyMeta.defaultValue ?? 0.5)} onChange={(v) => upd({ factorY: v })} step={fyMeta.step ?? 0.1} precision={fyMeta.precision ?? 2} />
                          </div>
                          <p className="text-[8px] text-[#666] leading-tight">
                            Children move with the camera at this speed: 0 = stuck (like UI), 1 = normal, 0.5 = half speed. Python: <code className="text-zinc-400">{editTarget.name}.parallax.factorX</code>
                          </p>
                        </div>
                      );
                    })()}
                    {/* RENDER COMPONENTS */}
                    <div className="flex flex-col space-y-0.5 pb-10">
                      {/* Fasa 2: content instance → komponen READ-ONLY + pintasan
                          "Edit script" yang buka source scene terus. */}
                      {virtualSelection ? (
                        <div className="space-y-1">
                          {(editTarget.components || []).map((comp: any) => (
                            <div key={comp.id} className="flex items-center justify-between gap-1 bg-[#222222] border border-[#1a1a1a] rounded px-2 py-1">
                              <span className="text-[10px] text-[#ccc] truncate">{comp.name || comp.type}</span>
                              {comp.type === "script" ? (
                                <button
                                  onClick={() => openVirtualInSource(comp.id)}
                                  className="shrink-0 bg-[#4a90e2]/20 hover:bg-[#4a90e2]/40 text-[#7fc0ff] text-[8px] font-bold uppercase tracking-wider py-0.5 px-1.5 rounded border border-[#4a90e2]/30 transition-colors"
                                >
                                  Edit script
                                </button>
                              ) : (
                                <span className="shrink-0 text-[8px] uppercase tracking-wider text-[#888]">{comp.type}</span>
                              )}
                            </div>
                          ))}
                          <p className="text-[9px] text-[#777] leading-snug">
                            {t("editor.component_readonly")}
                          </p>
                        </div>
                      ) : (
                      <>
                      {editTarget.components &&
                        editTarget.components.map((comp) => {
                          // Count duplicates
                          const isDuplicate =
                            editTarget.components.filter(
                              (c) => c.type === comp.type,
                            ).length > 1;
                          return (
                            <div
                              key={comp.id}
                              className="bg-[#222222] border border-[#1a1a1a] rounded p-1 relative"
                              onContextMenu={(e) => {
                                e.preventDefault();
                                setContextMenuCompId(comp.id);
                              }}
                            >
                              <div
                                className="flex justify-between items-center cursor-pointer select-none"
                                onClick={() =>
                                  setCollapsedComps((prev) => ({
                                    ...prev,
                                    [comp.id]: !prev[comp.id],
                                  }))
                                }
                              >
                                <span className="text-[#aaa] hover:text-[#fff] font-bold uppercase tracking-wider text-[9px] capitalize flex items-center transition-colors">
                                  <ChevronDown
                                    size={12}
                                    className={cn(
                                      "inline mr-1 transition-transform",
                                      collapsedComps[comp.id]
                                        ? "-rotate-90"
                                        : "",
                                    )}
                                  />
                                  {comp.type === "script" ? (
                                    // Ikon ikut mod skrip: blok → puzzle, code → skrol.
                                    (comp as any).editorMode === "visual"
                                      ? <BlocksIcon size={10} className="inline mr-1 text-[#999999]" />
                                      : <ScriptIcon size={10} className="inline mr-1 text-[#999999]" />
                                  ) : null}
                                  {comp.type}
                                  {isDuplicate && (
                                    <span className="text-red-500 ml-2 lowercase normal-case text-[8px]">
                                      (preview might break)
                                    </span>
                                  )}
                                </span>
                              </div>
                              {!collapsedComps[comp.id] && (
                                <>
                                  {/* Collision properties */}
                                  {comp.type === "collision" && (
                                    <div className="space-y-2 mt-2">
                                      {/* FIX (V1): Replaced segmented button group with a compact
                                          custom dropdown — easier to scan all 3 shape options at
                                          once and keeps the row narrow. */}
                                      <div className="flex items-center gap-2 mb-1">
                                        <span className="text-[9px] text-[#888] uppercase tracking-wider w-12">Shape</span>
                                        <MiniDropdown
                                          value={(comp as CollisionComponent).collisionType || "box"}
                                          options={[
                                            { value: "box", label: "Box", hint: "AABB rectangle" },
                                            { value: "circle", label: "Circle", hint: "Circle collider" },
                                            { value: "polygon", label: "Polygon", hint: "Custom vertices" },
                                          ]}
                                          onChange={(nextType) => {
                                            const c = comp as CollisionComponent;
                                            const patch: any = { collisionType: nextType };
                                            if (nextType === "circle") {
                                              // Default diameter: prefer an existing collider size (≥5),
                                              // else the object size. Node-like containers render at
                                              // MIN_NODE_SIZE (32px) on canvas, so floor their default
                                              // circle to 32px — before this fix, switching to circle on
                                              // a node produced a 5px invisible dot ("circle tak work").
                                              const wRaw = Number(c.width || 0);
                                              const hRaw = Number(c.height || 0);
                                              const sXv = Math.abs(Number(editTarget.transform?.sX) || 0);
                                              const sYv = Math.abs(Number(editTarget.transform?.sY) || 0);
                                              const nodeLike = !editTarget.components?.some((x: any) => x.type === "sprite" || x.type === "text") && editTarget.type !== "scroll";
                                              const d = Math.max(5, wRaw >= 5 ? wRaw : 0, hRaw >= 5 ? hRaw : 0, nodeLike ? 32 : Math.max(sXv, sYv));
                                              patch.width = d;
                                              patch.height = d;
                                            }
                                            if (nextType === "polygon" && (!c.points || c.points.length < 3)) {
                                              const w = Math.max(20, Number(c.width || editTarget.transform.sX || 50));
                                              const h = Math.max(20, Number(c.height || editTarget.transform.sY || 50));
                                              patch.points = [
                                                {x: -w/2, y: -h/2}, {x: w/2, y: -h/2}, {x: w/2, y: h/2}, {x: -w/2, y: h/2}
                                              ];
                                            } else {
                                              patch.points = c.points;
                                            }
                                            updateComponent(comp.id, patch);
                                          }}
                                          title="Choose collider shape"
                                        />
                                        <button
                                          onClick={() => setTransformMode("collision")}
                                          className="text-[9px] bg-[#4a90e2]/20 text-[#4a90e2] hover:bg-[#4a90e2]/40 px-1.5 py-0.5 rounded font-bold uppercase"
                                        >
                                          Adjust
                                        </button>
                                      </div>
                                      {/* COLLISION LAYER/MASK (v1.5.10, pola Godot) — KLIK buka
                                          popup di TENGAH dengan grid nombor 1–32 (tiada lagi
                                          drag kiri-kanan yang mudah tersalah tekan). Layer =
                                          satu nombor; Mask = pilih banyak (bitmask). Berkesan
                                          untuk box/circle/polygon. Penerangan penuh di
                                          Scripting Guide bab "Collision Layers". */}
                                      <div className="flex items-center gap-2 mb-1">
                                        <span className="text-[9px] text-[#888] uppercase tracking-wider w-12">Layer</span>
                                        <LayerMaskPicker
                                          kind="layer"
                                          value={(comp as CollisionComponent).layer ?? 1}
                                          onChange={(v) => updateComponent(comp.id, { layer: Math.max(1, Math.min(32, Math.round(v || 1))) })}
                                        />
                                      </div>
                                      <div className="flex items-center gap-2 mb-1">
                                        <span className="text-[9px] text-[#888] uppercase tracking-wider w-12">Mask</span>
                                        <LayerMaskPicker
                                          kind="mask"
                                          value={(comp as CollisionComponent).mask ?? 65535}
                                          onChange={(v) => updateComponent(comp.id, { mask: Math.max(0, Math.min(65535, Math.round(v || 0))) })}
                                        />
                                      </div>
                                      {(comp as CollisionComponent).collisionType === 'polygon' && (
                                         <div className="text-[10px] text-[#ccc] bg-[#222] p-1.5 rounded space-y-1">
                                            <div className="flex justify-between items-center">
                                                <span className="text-[#aaa] uppercase tracking-wider text-[9px]">Vertices</span>
                                                <button onClick={() => {
                                                   const collider = comp as CollisionComponent;
                                                   const width = Math.max(5, collider.width || Math.abs(editTarget.transform.sX) || 50);
                                                   const height = Math.max(5, collider.height || Math.abs(editTarget.transform.sY) || 50);
                                                   updateComponent(comp.id, {
                                                     points: insertClipPolygonVertex(collider.points, width, height),
                                                   });
                                                }} className="text-[#4a90e2] font-bold px-1 bg-[#4a90e2]/10 rounded text-[9px]" title="Insert a vertex on the longest edge">+ Vertex</button>
                                            </div>
                                            <div className="text-[9px] text-[#666] leading-tight">
                                              Drag handles on canvas to move vertices. Click cyan <span className="text-cyan-400">+</span> on edges to insert. Shift+click a vertex to delete.
                                            </div>
                                            {/* FIX (P4): Replace native <input type="number"> (Chrome-style spinners)
                                                with DraggableNumber — consistent with the rest of the engine's
                                                custom numeric inputs, and supports drag-to-adjust. */}
                                            {/* FIX (V1): Each vertex has its own color (golden-ratio hue
                                                distribution via vertexColor()). The same color appears on
                                                the canvas drag handle, so the user can correlate which
                                                numeric row matches which handle without reading the index. */}
                                            {(comp as CollisionComponent).points?.map((p, pIdx) => (
                                                <div key={pIdx} className="flex gap-1 items-center">
                                                   <PolygonVertexColorDot index={pIdx} color={vertexColor(pIdx)} />
                                                   <div className="flex-1">
                                                     <DraggableNumber
                                                       label="x"
                                                       value={p.x}
                                                       onChange={(v) => {
                                                          const pts = [...((comp as CollisionComponent).points || [])];
                                                          pts[pIdx] = {...p, x: v};
                                                          updateComponent(comp.id, { points: pts });
                                                       }}
                                                       step={1}
                                                     />
                                                   </div>
                                                   <div className="flex-1">
                                                     <DraggableNumber
                                                       label="y"
                                                       value={p.y}
                                                       onChange={(v) => {
                                                          const pts = [...((comp as CollisionComponent).points || [])];
                                                          pts[pIdx] = {...p, y: v};
                                                          updateComponent(comp.id, { points: pts });
                                                       }}
                                                       step={1}
                                                     />
                                                   </div>
                                                   <button
                                                     disabled={((comp as CollisionComponent).points?.length || 0) <= 3}
                                                     onClick={() => {
                                                        const collider = comp as CollisionComponent;
                                                        const width = Math.max(5, collider.width || Math.abs(editTarget.transform.sX) || 50);
                                                        const height = Math.max(5, collider.height || Math.abs(editTarget.transform.sY) || 50);
                                                        updateComponent(comp.id, {
                                                          points: removeClipPolygonVertex(collider.points, pIdx, width, height),
                                                        });
                                                     }}
                                                     className="text-red-500/50 hover:text-red-500 disabled:opacity-25 disabled:cursor-not-allowed text-[14px] leading-none px-1"
                                                     title="A polygon needs at least 3 vertices"
                                                   >×</button>
                                                </div>
                                            ))}
                                         </div>
                                      )}
                                      {/* Auto-reset button moved into the Preset row above (only for polygon).
                                          For box/circle, keep a standalone reset button here. */}
                                      {(comp as CollisionComponent).collisionType !== 'polygon' && (
                                        <button
                                          onClick={() => {
                                            const c = comp as CollisionComponent;
                                            const patch: any = { offsetX: 0, offsetY: 0 };
                                            if (c.collisionType === "circle") {
                                              const sXv = Math.abs(Number(editTarget.transform?.sX) || 0);
                                              const sYv = Math.abs(Number(editTarget.transform?.sY) || 0);
                                              const nodeLike = !editTarget.components?.some((x: any) => x.type === "sprite" || x.type === "text") && editTarget.type !== "scroll";
                                              const d = nodeLike ? 32 : Math.max(5, sXv, sYv);
                                              patch.width = d;
                                              patch.height = d;
                                            } else {
                                              patch.width = editTarget.transform.sX;
                                              patch.height = editTarget.transform.sY;
                                            }
                                            updateComponent(comp.id, patch);
                                          }}
                                          className="text-[9px] bg-[#3a3a3a] hover:bg-[#4a4a4a] text-[#888] px-1.5 py-0.5 rounded"
                                        >
                                          Auto Reset
                                        </button>
                                      )}
                                      <div className="flex space-x-2">
                                        <DraggableNumber
                                          label="x"
                                          value={
                                            (comp as CollisionComponent).offsetX
                                          }
                                          onChange={(v) =>
                                            updateComponent(comp.id, {
                                              offsetX: v,
                                            })
                                          }
                                          step={1}
                                        />
                                        <DraggableNumber
                                          label="y"
                                          value={
                                            (comp as CollisionComponent).offsetY
                                          }
                                          onChange={(v) =>
                                            updateComponent(comp.id, {
                                              offsetY: v,
                                            })
                                          }
                                          step={1}
                                        />
                                      </div>
                                      {/* W/H (or diameter) fields — box/circle only.
                                          Polygon colliders are sized purely by their
                                          vertices, so numeric W/H here was misleading. */}
                                      {(comp as CollisionComponent).collisionType !== 'polygon' && (
                                      <div className="flex space-x-2">
                                        <DraggableNumber
                                          label={(comp as CollisionComponent).collisionType === "circle" ? "dia" : "w"}
                                          value={
                                            (comp as CollisionComponent).width
                                          }
                                          onChange={(v) =>
                                            updateComponent(comp.id, (comp as CollisionComponent).collisionType === "circle" ? {
                                              width: Math.max(5, v),
                                              height: Math.max(5, v),
                                            } : {
                                              width: v,
                                            })
                                          }
                                          step={1}
                                        />
                                        {(comp as CollisionComponent).collisionType !== "circle" && (
                                          <DraggableNumber
                                            label="h"
                                            value={
                                              (comp as CollisionComponent).height
                                            }
                                            onChange={(v) =>
                                              updateComponent(comp.id, {
                                                height: v,
                                              })
                                            }
                                            step={1}
                                          />
                                        )}
                                      </div>
                                      )}
                                    </div>
                                  )}
                                  {/* Wheel properties (v1.5.7) — komponen roda kereta: suspensi
                                      disambung ke chassis. Pola Unity WheelCollider: setup di Inspector,
                                      motor dikawal melalui skrip set_wheel_motor(). */}
                                  {comp.type === "wheel" && (
                                    <div
                                      className="space-y-2 mt-2 pt-1 border-t border-[#1a1a1a]"
                                      data-wheel-panel
                                      // Sentuh / fokus mana-mana medan wheel → tunjuk gizmo
                                      // had di kanvas; sentuh tempat lain → sembunyi semula.
                                      onPointerDownCapture={() => { if (editTarget) setWheelGizmoFor(editTarget.id); }}
                                      onFocusCapture={() => { if (editTarget) setWheelGizmoFor(editTarget.id); }}
                                    >
                                      <div className="flex flex-col space-y-1">
                                        <span className="text-[10px] text-[#888]">Target chassis</span>
                                        <select
                                          value={(comp as WheelComponent).targetId || "__parent"}
                                          onChange={(e) =>
                                            updateComponent(comp.id, {
                                              targetId: e.target.value === "__parent" ? "" : e.target.value,
                                            })
                                          }
                                          className="bg-[#1e1e1e] border border-[#3a3a3a] rounded px-2 py-1 text-xs text-[#e0e0e0] outline-none"
                                        >
                                          <option value="__parent">Parent (auto — tayar sebagai anak)</option>
                                          {objects.filter((o: RenderObject) => o.id !== editTarget.id).map((o: RenderObject) => (
                                            <option key={o.id} value={o.id}>{o.name}</option>
                                          ))}
                                        </select>
                                      </div>
                                      <div className="flex flex-col space-y-1">
                                        <span className="text-[10px] text-[#888]">{getInspectorField("wheel", "stiffness").label}</span>
                                        <div>
                                          {(() => {
                                            const meta = getInspectorField("wheel", "stiffness");
                                            return (
                                              <DraggableNumber
                                                label="Hz"
                                                value={(comp as WheelComponent).stiffness ?? Number(meta.defaultValue ?? 4)}
                                                onChange={(v) => updateComponent(comp.id, { stiffness: v })}
                                                step={meta.step ?? 0.5}
                                              />
                                            );
                                          })()}
                                        </div>
                                      </div>
                                      <div className="flex flex-col space-y-1">
                                        <span className="text-[10px] text-[#888]">{getInspectorField("wheel", "damping").label}</span>
                                        <div>
                                          {(() => {
                                            const meta = getInspectorField("wheel", "damping");
                                            return (
                                              <DraggableNumber
                                                label="ζ"
                                                value={(comp as WheelComponent).damping ?? Number(meta.defaultValue ?? 0.6)}
                                                onChange={(v) => updateComponent(comp.id, { damping: Math.max(meta.min ?? 0, Math.min(meta.max ?? 1, v)) })}
                                                step={meta.step ?? 0.05}
                                              />
                                            );
                                          })()}
                                        </div>
                                      </div>
                                      {/* MOVE X / MOVE Y + HAD MIN/MAX (v1.5.11).
                                          Dahulu tersorok dalam "Advanced" sebagai vektor paksi
                                          (X, Y) + min/max tanpa arah — dev terpaksa meneka. Kini:
                                          toggle arah yang dibenarkan + had setiap arah dengan anak
                                          panah, dan gizmo di kanvas melukis julat yang SAMA
                                          (lib/wheelLimits.ts — juga dipakai fizik). */}
                                      {(() => {
                                        const wc = comp as WheelComponent;
                                        const legacy = isLegacyWheelAxis(wc);
                                        const explicit = explicitWheelFields(wc);
                                        const wframe = resolveWheelFrame(wc);
                                        const customAxis = legacy && !explicit;
                                        // Sebarang suntingan memindahkan komponen lama (paksi
                                        // tegak/mendatar) ke model Move X/Y tanpa ubah kelakuan.
                                        const patchWheel = (patch: Partial<WheelComponent>) =>
                                          updateComponent(comp.id, { ...(legacy && explicit ? explicit : {}), ...patch });
                                        const numField = (label: string, value: number, onChange: (v: number) => void) => (
                                          <div className="flex flex-col space-y-0.5 flex-1 min-w-0">
                                            <span className="text-[9px] text-[#777] whitespace-nowrap">{label}</span>
                                            <DraggableNumber label="px" value={value} onChange={onChange} step={1} />
                                          </div>
                                        );
                                        return (
                                          <div className="space-y-2 mt-1 pt-2 border-t border-[#1a1a1a]" data-wheel-movement>
                                            <div className="text-[10px] text-[#888]">
                                              Allowed movement <span className="text-[#666]">(relative to the car body)</span>
                                            </div>
                                            {customAxis ? (
                                              <div className="space-y-2">
                                                <p className="text-[9px] leading-snug text-[#c9a227]">
                                                  Custom axis (old project). The wheel slides along this axis only.
                                                </p>
                                                <div className="flex items-center gap-2">
                                                  <DraggableNumber label="X" value={wc.axisX ?? 0} onChange={(v) => updateComponent(comp.id, { axisX: v })} step={0.1} />
                                                  <DraggableNumber label="Y" value={wc.axisY ?? 1} onChange={(v) => updateComponent(comp.id, { axisY: v })} step={0.1} />
                                                </div>
                                                <div className="flex items-start gap-2">
                                                  {numField("min", wframe.lo1, (v) => updateComponent(comp.id, { travelMin: Math.min(v, wframe.hi1) }))}
                                                  {numField("max", wframe.hi1, (v) => updateComponent(comp.id, { travelMax: Math.max(v, wframe.lo1) }))}
                                                </div>
                                                <button
                                                  type="button"
                                                  className="w-full text-[10px] px-2 py-1 rounded bg-[#3a3a3a] hover:bg-[#4a4a4a] text-[#e0e0e0]"
                                                  onClick={() => updateComponent(comp.id, { moveX: false, moveY: true, axisX: 0, axisY: 1 })}
                                                >
                                                  Use Move X / Move Y instead
                                                </button>
                                              </div>
                                            ) : (
                                              <>
                                                <label className="flex items-center gap-2 text-[10px] text-[#e0e0e0]">
                                                  <input
                                                    type="checkbox"
                                                    data-wheel-move="y"
                                                    checked={!!explicit!.moveY}
                                                    onChange={(e) => patchWheel({ moveY: e.target.checked, moveX: !!explicit!.moveX })}
                                                    className="accent-[#4ade80]"
                                                  />
                                                  Move Y <span className="text-[#777]">↑↓ up / down</span>
                                                </label>
                                                {explicit!.moveY && (
                                                  <div className="flex items-start gap-2 pl-5">
                                                    {numField("min ↑ (up)", explicit!.travelMin, (v) => patchWheel({ travelMin: Math.min(v, explicit!.travelMax) }))}
                                                    {numField("max ↓ (down)", explicit!.travelMax, (v) => patchWheel({ travelMax: Math.max(v, explicit!.travelMin) }))}
                                                  </div>
                                                )}
                                                <label className="flex items-center gap-2 text-[10px] text-[#e0e0e0]">
                                                  <input
                                                    type="checkbox"
                                                    data-wheel-move="x"
                                                    checked={!!explicit!.moveX}
                                                    onChange={(e) => patchWheel({ moveX: e.target.checked, moveY: !!explicit!.moveY })}
                                                    className="accent-[#4ade80]"
                                                  />
                                                  Move X <span className="text-[#777]">←→ left / right</span>
                                                </label>
                                                {explicit!.moveX && (
                                                  <div className="flex items-start gap-2 pl-5">
                                                    {numField("min ← (left)", explicit!.travelMinX, (v) => patchWheel({ travelMinX: Math.min(v, explicit!.travelMaxX) }))}
                                                    {numField("max → (right)", explicit!.travelMaxX, (v) => patchWheel({ travelMaxX: Math.max(v, explicit!.travelMinX) }))}
                                                  </div>
                                                )}
                                                {!explicit!.moveX && !explicit!.moveY && (
                                                  <p className="text-[9px] leading-snug text-[#888] pl-5">Locked — the wheel only spins on its axle.</p>
                                                )}
                                              </>
                                            )}
                                            <p className="text-[9px] leading-snug text-[#666]">
                                              0 = where the wheel sits now. While you touch or edit anything in this Wheel section, a green guide on the canvas shows this exact range (blue = min, orange = max) — drag its square handles to adjust. It hides again when you touch something else. The wheel can never leave the range while the game runs.
                                            </p>
                                            <label className="flex items-center gap-2 text-[10px] text-[#888]">
                                              <input
                                                type="checkbox"
                                                checked={wc.collide ?? false}
                                                onChange={(e) => updateComponent(comp.id, { collide: e.target.checked })}
                                                className="accent-[#4a90e2]"
                                              />
                                              Collide with chassis
                                            </label>
                                          </div>
                                        );
                                      })()}
                                    </div>
                                  )}
                                  {/* Rigidbody properties */}
                                  {comp.type === "rigidbody" && (
                                    <div className="space-y-2 mt-2 pt-1 border-t border-[#1a1a1a]">
                                      <div className="flex flex-col space-y-1">
                                        <span className="text-[10px] text-[#888]">
                                          Type
                                        </span>
                                        <select data-tutorial="rb-type"
                                          value={
                                            (comp as RigidbodyComponent)
                                              .bodyType
                                          }
                                          onChange={(e) =>
                                            updateComponent(comp.id, {
                                              bodyType: e.target.value,
                                            })
                                          }
                                          className="bg-[#1e1e1e] border border-[#3a3a3a] rounded px-2 py-1 text-xs text-[#e0e0e0] outline-none"
                                        >
                                          <option value="dynamic">
                                            Dynamic
                                          </option>
                                          <option value="static">Static</option>
                                        </select>
                                      </div>
                                      <div className="flex flex-col space-y-1">
                                        <span className="text-[10px] text-[#888]">
                                          Sensor/Solid
                                        </span>
                                        <select
                                          value={
                                            (comp as RigidbodyComponent)
                                              .sensorType
                                          }
                                          onChange={(e) =>
                                            updateComponent(comp.id, {
                                              sensorType: e.target.value,
                                            })
                                          }
                                          className="bg-[#1e1e1e] border border-[#3a3a3a] rounded px-2 py-1 text-xs text-[#e0e0e0] outline-none"
                                        >
                                          <option value="solid">
                                            Solid (No Passthrough)
                                          </option>
                                          <option value="sensor">
                                            Sensor (Passthrough + Detect)
                                          </option>
                                          <option value="none">
                                            None (Passthrough - No Detect)
                                          </option>
                                        </select>
                                      </div>
                                      <div>
                                        {(() => {
                                          const meta = getInspectorField("rigidbody", "gravity");
                                          return (
                                            <DraggableNumber
                                              label="g"
                                              value={
                                                (comp as RigidbodyComponent).gravity
                                              }
                                              onChange={(v) =>
                                                updateComponent(comp.id, {
                                                  gravity: v,
                                                })
                                              }
                                              step={meta.step ?? 0.1}
                                            />
                                          );
                                        })()}
                                      </div>

                                      {/* === RIGIDBODY PHYSICS FIELDS === */}
                                      {/* Standard physics fields. */}

                                      {/* Mass — object weight */}
                                      <div>
                                        {(() => {
                                          const meta = getInspectorField("rigidbody", "mass");
                                          return (
                                            <DraggableNumber
                                              label="mass"
                                              value={
                                                (comp as RigidbodyComponent).mass ?? Number(meta.defaultValue ?? 1)
                                              }
                                              onChange={(v) =>
                                                updateComponent(comp.id, {
                                                  mass: v,
                                                })
                                              }
                                              step={meta.step ?? 0.1}
                                            />
                                          );
                                        })()}
                                      </div>

                                      {/* Restitution — bounce */}
                                      <div>
                                        {(() => {
                                          const meta = getInspectorField("rigidbody", "restitution");
                                          return (
                                            <DraggableNumber
                                              label="bounce"
                                              value={
                                                (comp as RigidbodyComponent)
                                                  .restitution ?? Number(meta.defaultValue ?? 0)
                                              }
                                              onChange={(v) =>
                                                updateComponent(comp.id, {
                                                  restitution: v,
                                                })
                                              }
                                              step={meta.step ?? 0.1}
                                            />
                                          );
                                        })()}
                                      </div>

                                      {/* Freeze Rotation — toggle */}
                                      <div className="flex items-center gap-2">
                                        <input
                                          type="checkbox"
                                          id={`freeze-rot-${comp.id}`}
                                          checked={
                                            (comp as RigidbodyComponent)
                                              .freezeRotation ?? false
                                          }
                                          onChange={(e) =>
                                            updateComponent(comp.id, {
                                              freezeRotation: e.target.checked,
                                            })
                                          }
                                          className="w-3 h-3 accent-[#4a90e2]"
                                        />
                                        <label
                                          htmlFor={`freeze-rot-${comp.id}`}
                                          className="text-[10px] text-[#888] cursor-pointer"
                                        >
                                          Freeze Rotation (stay upright)
                                        </label>
                                      </div>
                                    </div>
                                  )}
                                  {/* Sprite properties */}
                                  {comp.type === "sprite" && (
                                    <div className="space-y-2 mt-2 pt-1 border-t border-[#1a1a1a]">
                                      <div className="flex items-center space-x-2">
                                        <span className="text-[10px] text-[#888] w-6">
                                          Col
                                        </span>
                                        <ColorPickerButton
                                          color={(comp as SpriteComponent).color}
                                          onChange={(hex) => updateComponent(comp.id, { color: hex })}
                                        />
                                      </div>
                                      <div className="flex flex-col space-y-1">
                                        <span className="text-[10px] text-[#888]">
                                          Asset
                                        </span>
                                        <div className="flex flex-col items-center p-2 bg-[#1e1e1e] border border-[#3a3a3a] rounded">
                                          <div className="w-16 h-16 bg-[#111] mb-2 flex items-center justify-center rounded overflow-hidden">
                                            {(comp as SpriteComponent)
                                              .assetUrl ? (
                                              <img
                                                src={
                                                  (comp as SpriteComponent)
                                                    .assetUrl
                                                }
                                                alt="sprite"
                                                className="w-full h-full object-contain"
                                              />
                                            ) : (
                                              <ImageIcon
                                                size={16}
                                                className="text-[#555]"
                                              />
                                            )}
                                          </div>
                                          <span className="text-[9px] text-[#aaa] font-mono truncate w-full text-center">
                                            {(comp as SpriteComponent).assetUrl
                                              ? (
                                                  comp as SpriteComponent
                                                ).assetUrl
                                                  ?.split("/")
                                                  .pop() || "sprite_image"
                                              : "cube (default)"}
                                          </span>
                                        </div>
                                        <button
                                          onClick={() =>
                                            setShowAssetSelector({
                                              compId: comp.id,
                                            })
                                          }
                                          className="mt-1 w-full bg-[#3a3a3a] hover:bg-[#4a4a4a] text-[#ccc] py-1 rounded text-[10px] uppercase font-bold tracking-wider transition-colors"
                                        >
                                          Change Asset
                                        </button>
                                      </div>
                                      {(comp as SpriteComponent).assetUrl && (
                                        <div className="flex items-center space-x-2 pt-1 border-t border-[#1a1a1a]">
                                          <span className="text-[10px] text-[#888] flex-1">
                                            Stretch Image
                                          </span>
                                          <button
                                            onClick={() => {
                                              const stretch = !(comp as SpriteComponent).stretch;
                                              // Stretch and UV repeat are mutually exclusive render modes.
                                              updateComponent(comp.id, { stretch, ...(stretch ? { tile: false } : {}) });
                                            }}
                                            className={`toggle-pill w-8 h-4 rounded-full relative transition-colors ${(comp as SpriteComponent).stretch ? "bg-[#4a90e2]" : "bg-[#555]"}`}
                                          >
                                            <div
                                              className={`toggle-thumb absolute top-[2px] w-3 h-3 bg-white rounded-full transition-transform`}
                                              style={{ left: (comp as SpriteComponent).stretch ? "18px" : "2px" }}
                                            />
                                          </button>
                                        </div>
                                      )}
                                      {/* TINT IMAGE — RGB multiply tint with the source alpha kept
                                          unchanged by a color-matrix filter. Default unticked, so the
                                          image is not recolored until the user enables this. */}
                                      {(comp as SpriteComponent).assetUrl && (
                                        <div className="flex items-center space-x-2 pt-1 border-t border-[#1a1a1a]">
                                          <span className="text-[10px] text-[#888] flex-1">
                                            Tint Image
                                          </span>
                                          <button
                                            onClick={() => updateComponent(comp.id, { tint: !(comp as SpriteComponent).tint })}
                                            className={`toggle-pill w-8 h-4 rounded-full relative transition-colors ${(comp as SpriteComponent).tint ? "bg-[#4a90e2]" : "bg-[#555]"}`}
                                          >
                                            <div
                                              className={`toggle-thumb absolute top-[2px] w-3 h-3 bg-white rounded-full transition-transform`}
                                              style={{ left: (comp as SpriteComponent).tint ? "18px" : "2px" }}
                                            />
                                          </button>
                                        </div>
                                      )}

                                      {/* UV TILING — ulang image dalam objek (macam background-repeat).
                                          Selalu tunjuk walaupun tanpa image — user boleh enable dulu,
                                          lepas upload image ia akan berfungsi. */}
                                      <div className="space-y-2 pt-1 border-t border-[#1a1a1a]">
                                          <div className="flex items-center space-x-2">
                                            <span className="text-[10px] text-[#888] flex-1">
                                              Tile (UV Repeat)
                                            </span>
                                            <button
                                              onClick={() => {
                                                const tile = !(comp as SpriteComponent).tile;
                                                // Tile takes precedence in rendering, so switch Stretch off
                                                // when enabling it rather than leaving two active modes.
                                                updateComponent(comp.id, { tile, ...(tile ? { stretch: false } : {}) });
                                              }}
                                              className={`toggle-pill w-8 h-4 rounded-full relative transition-colors ${(comp as SpriteComponent).tile ? "bg-[#4a90e2]" : "bg-[#555]"}`}
                                            >
                                              <div
                                                className={`toggle-thumb absolute top-[2px] w-3 h-3 bg-white rounded-full transition-transform`}
                                                style={{ left: (comp as SpriteComponent).tile ? "18px" : "2px" }}
                                              />
                                            </button>
                                          </div>
                                          {(comp as SpriteComponent).tile && (
                                            <>
                                              <div className="flex items-center space-x-2">
                                                <span className="text-[10px] text-[#888] flex-1" title="1 = original asset size; 2 = twice as large">
                                                  Tile Scale
                                                </span>
                                                <DraggableNumber
                                                  label="S"
                                                  value={(comp as SpriteComponent).tileScale ?? 1}
                                                  onChange={(v) => updateComponent(comp.id, { tileScale: v })}
                                                  step={0.05}
                                                  min={0}
                                                  max={64}
                                                  precision={2}
                                                  emptyToZero
                                                  className="flex-1"
                                                />
                                              </div>
                                              <div className="grid grid-cols-2 gap-1.5">
                                                <label className="flex items-center gap-1 min-w-0">
                                                  <span className="text-[9px] text-[#777] shrink-0">Offset X</span>
                                                  <DraggableNumber
                                                    label="X"
                                                    value={(comp as SpriteComponent).tileOffsetX ?? 0}
                                                    onChange={(v) => updateComponent(comp.id, { tileOffsetX: v })}
                                                    step={1}
                                                    emptyToZero
                                                    className="flex-1"
                                                  />
                                                </label>
                                                <label className="flex items-center gap-1 min-w-0">
                                                  <span className="text-[9px] text-[#777] shrink-0">Offset Y</span>
                                                  <DraggableNumber
                                                    label="Y"
                                                    value={(comp as SpriteComponent).tileOffsetY ?? 0}
                                                    onChange={(v) => updateComponent(comp.id, { tileOffsetY: v })}
                                                    step={1}
                                                    emptyToZero
                                                    className="flex-1"
                                                  />
                                                </label>
                                              </div>
                                              <p className="text-[8px] leading-relaxed text-[#666]">Drag label S/X/Y untuk ubah. Kosongkan & blur = 0, jadi boleh taip 0.1 tanpa dipaksa reset ke 1.</p>
                                            </>
                                          )}
                                        </div>
                                    </div>
                                  )}
                                  {/* Animation properties */}
                                  {comp.type === "animation" && (
                                    <div className="space-y-2 mt-2 pt-1 border-t border-[#1a1a1a]">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-[10px] text-[#888] flex-1">Clip</span>
                                        <select
                                          value={(comp as AnimationComponent).clipId || ""}
                                          onChange={(e) => updateComponent(comp.id, { clipId: e.target.value, _idx: 0, _lastTime: 0 })}
                                          className="flex-1 bg-[#1e1e1e] border border-[#3a3a3a] rounded px-2 py-1 text-xs text-[#e0e0e0] outline-none"
                                        >
                                          <option value="">None</option>
                                          {animationClips.map((clip) => <option key={clip.id} value={clip.id}>{clip.name}</option>)}
                                        </select>
                                      </div>
                                      {(comp as AnimationComponent).clipId && !animationClips.some((clip) => clip.id === (comp as AnimationComponent).clipId) && (
                                        <div className="text-[9px] text-red-300 bg-red-500/10 border border-red-500/20 rounded p-1">
                                          Missing clip. Select another clip or open Animation Editor.
                                        </div>
                                      )}
                                      <div className="flex items-center space-x-2">
                                        <span className="text-[10px] text-[#888] flex-1">Autoplay</span>
                                        <button onClick={() => updateComponent(comp.id, { autoplay: !(comp as AnimationComponent).autoplay })}
                                          className={`toggle-pill w-6 h-3 rounded-full relative transition-colors ${(comp as AnimationComponent).autoplay ? "bg-[#4a90e2]" : "bg-[#555]"}`}>
                                          <div className={`toggle-thumb absolute w-3 h-3 bg-white rounded-full transition-transform ${(comp as AnimationComponent).autoplay ? "translate-x-3" : "translate-x-0"}`} />
                                        </button>
                                      </div>
                                      <div className="flex items-center space-x-2">
                                        <span className="text-[10px] text-[#888] flex-1">Loop</span>
                                        <button onClick={() => updateComponent(comp.id, { loop: !(comp as AnimationComponent).loop })}
                                          className={`toggle-pill w-6 h-3 rounded-full relative transition-colors ${(comp as AnimationComponent).loop ? "bg-[#4a90e2]" : "bg-[#555]"}`}>
                                          <div className={`toggle-thumb absolute w-3 h-3 bg-white rounded-full transition-transform ${(comp as AnimationComponent).loop ? "translate-x-3" : "translate-x-0"}`} />
                                        </button>
                                      </div>
                                      <div className="flex items-center space-x-2">
                                        <span className="text-[10px] text-[#888] flex-1">Speed</span>
                                        <DraggableNumber className="w-20" label="×" value={(comp as AnimationComponent).speed ?? 1}
                                          onChange={(v) => updateComponent(comp.id, { speed: v })}
                                          onCommit={(v) => updateComponent(comp.id, { speed: v || 1 })}
                                          step={0.1} precision={2} min={0} />
                                      </div>
                                      <button onClick={() => setShowAnimationEditor(true)} className="w-full bg-[#3a3a3a] hover:bg-[#4a4a4a] text-[#4a90e2] py-1 rounded text-[10px] uppercase font-bold tracking-wider">
                                        Animation Editor
                                      </button>
                                      <div className="text-[9px] text-[#666] leading-relaxed">
                                        Frames are stored in reusable global clips. Use Autoplay for default playback or Python play_anim/play_anim_obj for gameplay.
                                      </div>
                                    </div>
                                  )}
                                  {/* Text Properties */}
                                  {comp.type === "text" && (
                                    <div className="space-y-2 mt-2 pt-1 border-t border-[#1a1a1a]">
                                      <div className="flex flex-col space-y-1">
                                        <span className="text-[10px] text-[#888]">Text Content <span className="text-[#555]">(supports BBCode)</span></span>
                                        <textarea
                                          rows={3}
                                          value={(comp as TextComponent).text}
                                          onChange={(e) => updateComponent(comp.id, { text: e.target.value })}
                                          placeholder="Hello [color=#ffdf4d][wave]World[/wave][/color]!"
                                          className="bg-[#1e1e1e] border border-[#3a3a3a] rounded px-2 py-1 text-xs text-[#e0e0e0] outline-none resize-y focus:border-[#4a90e2]"
                                        />
                                        <details className="text-[8px] text-[#777] leading-snug" data-text-bbcode-help>
                                          <summary className="cursor-pointer hover:text-[#aaa]">BBCode tags — what do these do?</summary>
                                          <div className="mt-1 pl-2 space-y-0.5">
                                            <div><code>[b]text[/b]</code> makes text bold; <code>[i]text[/i]</code> makes it italic.</div>
                                            <div><code>[color=#ffdf4d]text[/color]</code> changes its colour; <code>[size=28]text[/size]</code> changes its size in pixels.</div>
                                            <div><code>[wave]text[/wave]</code> moves letters up/down; <code>[shake]text[/shake]</code> jitters; <code>[rainbow]text[/rainbow]</code> cycles colours; <code>[pulse]text[/pulse]</code> fades in/out.</div>
                                            <div><code>[pause=0.5]</code> pauses a typewriter for half a second; <code>[speed=2]</code> makes it type twice as fast from that point. These two timing tags only affect <code>text_write()</code>.</div>
                                          </div>
                                        </details>
                                      </div>
                                      <div className="flex flex-col space-y-1 rounded border border-[#4a90e2]/20 bg-[#4a90e2]/5 p-1.5">
                                        <span className="text-[10px] text-[#8ab8e8]">Translation Key <span className="text-[#777]">(optional)</span></span>
                                        <input
                                          type="text"
                                          value={(comp as TextComponent).translationKey || ""}
                                          onKeyDown={handleInputKeyDown}
                                          onChange={(e) => updateComponent(comp.id, { translationKey: e.target.value.trim() || undefined })}
                                          placeholder="menu.play"
                                          className="bg-[#1e1e1e] border border-[#3a3a3a] rounded px-2 py-1 text-xs text-[#e0e0e0] outline-none focus:border-[#4a90e2]"
                                        />
                                        <span className="text-[8px] leading-snug text-[#777]">
                                          Enter a key such as <code>menu.play</code> that you also add under <b>Game Settings → Localization → Languages → Strings</b>. At runtime the translation for the player's language replaces Text Content. If the key or language translation is missing, Text Content is shown instead. Leave blank if the text only needs one language.
                                        </span>
                                      </div>
                                      <div className="flex items-center space-x-2">
                                        <span className="text-[10px] text-[#888] flex-1">{getInspectorField("text", "fontSize").label}</span>
                                        {(() => {
                                          const meta = getInspectorField("text", "fontSize");
                                          return (
                                            <DraggableNumber
                                              className="w-20"
                                              label="px"
                                              value={(comp as TextComponent).fontSize}
                                              onChange={(v) => updateComponent(comp.id, { fontSize: Math.max(meta.min ?? 1, Math.round(v)) })}
                                              step={meta.step ?? 1}
                                              min={meta.min ?? 1}
                                            />
                                          );
                                        })()}
                                      </div>
                                      <div className="flex items-center space-x-2">
                                        <span className="text-[10px] text-[#888] flex-1">Color</span>
                                        <ColorPickerButton
                                          color={(comp as TextComponent).color}
                                          onChange={(hex) => updateComponent(comp.id, { color: hex })}
                                        />
                                      </div>
                                      <div className="flex items-center space-x-2">
                                        <span className="text-[10px] text-[#888] flex-1">Align X</span>
                                        <div className="flex gap-1">
                                          {(["left", "center", "right", "justify"] as const).map(a => {
                                            const current = (comp as TextComponent).align || "center";
                                            const isActive = current === a;
                                            return (
                                              <button
                                                key={a}
                                                onClick={() => updateComponent(comp.id, { align: a })}
                                                className={cn(
                                                  "px-2 py-1 text-[10px] rounded font-bold uppercase transition-all",
                                                  isActive
                                                    ? "bg-[#4a90e2] border border-[#4a90e2] text-white"
                                                    : "bg-[#1e1e1e] border border-[#333] text-[#666] hover:text-[#aaa] hover:border-[#555]"
                                                )}
                                                title={`Align ${a}`}
                                              >
                                                {a === "left" ? "L" : a === "center" ? "C" : a === "right" ? "R" : "J"}
                                              </button>
                                            );
                                          })}
                                        </div>
                                      </div>
                                      <div className="flex items-center space-x-2">
                                        <span className="text-[10px] text-[#888] flex-1">Align Y</span>
                                        <div className="flex gap-1">
                                          {(["top", "middle", "bottom"] as const).map(v => {
                                            const current = (comp as TextComponent).valign || "middle";
                                            const isActive = current === v;
                                            return (
                                              <button
                                                key={v}
                                                onClick={() => updateComponent(comp.id, { valign: v })}
                                                className={cn(
                                                  "px-2 py-1 text-[10px] rounded font-bold uppercase transition-all",
                                                  isActive
                                                    ? "bg-[#4a90e2] border border-[#4a90e2] text-white"
                                                    : "bg-[#1e1e1e] border border-[#333] text-[#666] hover:text-[#aaa] hover:border-[#555]"
                                                )}
                                                title={`Vertical align ${v}`}
                                              >
                                                {v === "top" ? "Top" : v === "middle" ? "Mid" : "Bot"}
                                              </button>
                                            );
                                          })}
                                        </div>
                                      </div>
                                      <div className="flex items-center space-x-2">
                                        <span className="text-[10px] text-[#888] flex-1">Wrap</span>
                                        <select
                                          value={(comp as TextComponent).wrap || "wrap"}
                                          onChange={(e) => updateComponent(comp.id, { wrap: e.target.value as any })}
                                          className="bg-[#1e1e1e] border border-[#3a3a3a] rounded px-2 py-1 text-xs text-[#e0e0e0] outline-none"
                                        >
                                          <option value="wrap">Word Wrap</option>
                                          <option value="nowrap">No Wrap</option>
                                          <option value="clip">Clip</option>
                                        </select>
                                      </div>
                                      <div className="flex items-center space-x-2">
                                        <span className="text-[10px] text-[#888] flex-1" title="-1 shows all characters; 0..N hides later chars without shifting layout">{getInspectorField("text", "visibleChars").label}</span>
                                        {(() => {
                                          const meta = getInspectorField("text", "visibleChars");
                                          return (
                                            <DraggableNumber
                                              className="w-20"
                                              label="ch"
                                              value={(comp as TextComponent).visibleChars ?? Number(meta.defaultValue ?? -1)}
                                              onChange={(v) => updateComponent(comp.id, { visibleChars: Math.max(meta.min ?? -1, Math.floor(v)) })}
                                              step={meta.step ?? 1}
                                              min={meta.min ?? -1}
                                            />
                                          );
                                        })()}
                                      </div>
                                      <div className="flex items-center space-x-2">
                                        <span className="text-[10px] text-[#888] flex-1">Line / Spacing</span>
                                        {(() => {
                                          const meta = getInspectorField("text", "lineHeight");
                                          const lhMin = meta.min ?? 0.5;
                                          const lhMax = meta.max ?? 4;
                                          return (
                                            <DraggableNumber
                                              className="w-16"
                                              label="lh"
                                              value={(comp as TextComponent).lineHeight ?? Number(meta.defaultValue ?? 1.25)}
                                              onChange={(v) => updateComponent(comp.id, { lineHeight: Math.max(lhMin, Math.min(lhMax, v)) })}
                                              step={meta.step ?? 0.1}
                                              precision={meta.precision ?? 2}
                                              min={lhMin}
                                              max={lhMax}
                                            />
                                          );
                                        })()}
                                        <DraggableNumber
                                          className="w-16"
                                          label="ls"
                                          value={(comp as TextComponent).letterSpacing ?? 0}
                                          onChange={(v) => updateComponent(comp.id, { letterSpacing: v })}
                                          step={0.5}
                                          precision={2}
                                        />
                                      </div>
                                      <label className="flex items-center gap-2 text-[10px] text-[#888]">
                                        <input
                                          type="checkbox"
                                          checked={(comp as TextComponent).bbcode !== false}
                                          onChange={(e) => updateComponent(comp.id, { bbcode: e.target.checked })}
                                          className="accent-[#4a90e2]"
                                        />
                                        Enable BBCode ([color], [wave], [shake], [pause=0.4])
                                      </label>
                                      <div className="flex items-center space-x-2">
                                        <span className="text-[10px] text-[#888] flex-1">Outline</span>
                                        {(() => {
                                          const meta = getInspectorField("text", "outlineWidth");
                                          return (
                                            <DraggableNumber
                                              className="w-16"
                                              label="px"
                                              value={(comp as TextComponent).outlineWidth || Number(meta.defaultValue ?? 0)}
                                              onChange={(v) => updateComponent(comp.id, { outlineWidth: Math.max(meta.min ?? 0, v) })}
                                              step={meta.step ?? 1}
                                              min={meta.min ?? 0}
                                            />
                                          );
                                        })()}
                                        <ColorPickerButton
                                          color={(comp as TextComponent).outlineColor || "#000000"}
                                          onChange={(hex) => updateComponent(comp.id, { outlineColor: hex })}
                                        />
                                      </div>
                                      <div className="flex items-center space-x-2">
                                        <span className="text-[10px] text-[#888] w-10 shrink-0">Font</span>
                                        <FontFamilyField
                                          value={(comp as TextComponent).fontFamily || "sans-serif"}
                                          fonts={fonts}
                                          onChange={(family) => updateComponent(comp.id, { fontFamily: family })}
                                          onImport={() => setShowFontSelector(true)}
                                        />
                                        <button
                                          onClick={() => setShowFontSelector(true)}
                                          className="text-[9px] bg-[#4a90e2]/20 hover:bg-[#4a90e2]/40 text-[#4a90e2] px-1.5 py-0.5 rounded font-bold uppercase border border-[#4a90e2]/30 whitespace-nowrap"
                                          title="Import / Select Font"
                                        >
                                          +
                                        </button>
                                      </div>
                                      <div className="flex items-center space-x-2 pt-1">
                                        <span className="text-[10px] text-[#888] flex-1">
                                          Shadow / Outline
                                        </span>
                                        <button
                                          onClick={() => updateComponent(comp.id, {
                                              shadow: !(comp as TextComponent).shadow
                                          })}
                                          className={`toggle-pill w-6 h-3 rounded-full relative transition-colors ${(comp as TextComponent).shadow ? "bg-[#4a90e2]" : "bg-[#555]"}`}
                                        >
                                          <div
                                            className={`toggle-thumb absolute top-0.5 w-2 h-2 bg-white rounded-full transition-transform`}
                                            style={{ left: (comp as TextComponent).shadow ? "14px" : "2px" }}
                                          />
                                        </button>
                                      </div>
                                      {/* Text Opacity — independent from object opacity.
                                          Jika objek opacity 0, text juga akan 0 (digabung).
                                          Jika text opacity 0 sahaja (object opacity 1), text hilang
                                          tetapi sprite/collision masih visible. */}
                                      <div className="flex items-center space-x-2 pt-1">
                                        <span className="text-[10px] text-[#888] flex-1">
                                          Text Opacity
                                        </span>
                                        <input
                                          type="range"
                                          min={0}
                                          max={1}
                                          step={0.05}
                                          value={(comp as TextComponent).opacity ?? 1}
                                          onChange={(e) => updateComponent(comp.id, { opacity: Number(e.target.value) })}
                                          className="w-20 h-1 accent-[#4a90e2] cursor-pointer"
                                        />
                                        <span className="text-[9px] text-[#aaa] w-8 text-right font-mono">
                                          {Math.round(((comp as TextComponent).opacity ?? 1) * 100)}%
                                        </span>
                                      </div>
                                    </div>
                                  )}
                                  {/* Script Properties — rename + Open editor button.
                                      Script muncul di Explorer, tapi bila object dipilih,
                                      user boleh rename & buka editor dari sini juga. */}
                                  {comp.type === "script" && (
                                    <div className="space-y-2 mt-2 pt-1 border-t border-[#1a1a1a]">
                                      <div className="flex flex-col space-y-1">
                                        <span className="text-[10px] text-[#888]">Script Name</span>
                                        <input
                                          type="text"
                                          value={(comp as ScriptComponent).name || "New Script"}
                                          onKeyDown={handleInputKeyDown}
                                          onChange={(e) => updateComponent(comp.id, { name: e.target.value })}
                                          className="bg-[#1e1e1e] border border-[#3a3a3a] rounded px-2 py-1 text-xs text-[#e0e0e0] outline-none font-mono"
                                        />
                                      </div>
                                      <button data-tutorial="open-editor"
                                        onClick={() => {
                                          setSelectedScriptId(comp.id);
                                          setEditingScript({
                                            objId: editTarget.id,
                                            compId: comp.id,
                                          });
                                          // FIX (P1): Broadcast "I'm editing this object's
                                          // script" to remote peers. They'll see a badge on
                                          // the object indicating someone is editing its script.
                                          if (connected) setEditingObject(editTarget.id);
                                        }}
                                        className="w-full bg-[#4a90e2] hover:bg-[#5b9cf2] text-white text-[10px] font-bold uppercase tracking-wider py-1.5 px-2 rounded transition-colors flex items-center justify-center gap-1.5"
                                      >
                                        <ScriptIcon size={12} /> Open Editor
                                      </button>
                                    </div>
                                  )}
                                </>
                              )}
                              {/* Context Menu for Delete */}
                              {contextMenuCompId === comp.id && (
                                <div className="absolute top-0 right-0 mt-1 mr-1 bg-[#282828] border border-[#1a1a1a] shadow-xl rounded py-1 z-30 flex pl-0">
                                  <button
                                    className="px-2 py-1 hover:bg-[#3a3a3a] text-xs text-[#ccc]"
                                    onClick={() => setContextMenuCompId(null)}
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    className="px-2 py-1 hover:bg-red-500/20 text-xs text-red-400"
                                    onClick={() => deleteComponent(comp.id)}
                                  >
                                    Delete
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center h-full text-[#666]">
                    <MousePointer2 size={24} className="mb-2 opacity-20" />
                    <p className="text-[10px]">Select object in Assets</p>
                  </div>
                );
                })()}
              </div>
            </div>
          </div>
        )}
      </div>
      {previewMode === "edit" &&
        editingScript &&
        (() => {
          // Recursive search — support nested child (any depth)
          const targetObj = findByIdInTree(objects, editingScript.objId)?.obj;
          const targetScript = targetObj?.components?.find(
            (c) => c.id === editingScript.compId,
          ) as ScriptComponent;
          if (!targetObj || !targetScript) return null;
          const updateScript = (updates: Partial<ScriptComponent>) => {
            // Recursive update — guna updateObjectInTree supaya nested child juga update
            setObjects((prev) => updateObjectInTree(prev, editingScript.objId, (o) => ({
              ...o,
              components: (o.components || []).map((c) =>
                c.id === editingScript.compId
                  ? { ...c, ...updates } as any
                  : c,
              ),
            })));
          };

          // Code and Visual are two editors over the exact same source string.
          // An undefined/new script starts empty; legacy nodes are migrated only
          // when the user explicitly opens Visual or uses the migration action.
          const currentCode = targetScript.useCode === false
            ? migrateNodesToCode(targetScript.nodes || [], targetScript.wires || [], targetScript.localVars || [])
            : (targetScript.code ?? "");

          const handleMigrateFromNodes = () => {
            const migrated = migrateNodesToCode(
              targetScript.nodes || [],
              targetScript.wires || [],
              targetScript.localVars || [],
            );
            updateScript({
              useCode: true,
              code: (targetScript.code && targetScript.code.trim()
                ? targetScript.code + "\n\n# === Migrated from visual script ===\n" + migrated
                : migrated),
            });
          };

          return (
            <div data-tutorial="script-editor" className="fixed inset-0 bg-[#141417] z-50 flex flex-col overflow-hidden">
              {/* Script header — padat, rata, rapat penuh skrin (kedua-dua Code & Blockscript). */}
              <div className="h-10 shrink-0 px-2 border-b border-[#2a2a32] bg-[#1c1c20] flex items-center gap-2">
                <button
                  onClick={() => {
                    setEditingScript(null);
                    if (connected) setEditingObject(null);
                  }}
                  className="h-7 px-2 text-[#bbb] hover:text-white hover:bg-[#2c2c34] flex items-center text-[10.5px] font-semibold"
                >
                  <ChevronDown className="rotate-90 mr-1" size={14} /> Close
                </button>
                <input
                  type="text"
                  value={targetScript.name}
                  onChange={(e) => updateScript({ name: e.target.value })}
                  className="min-w-0 flex-1 max-w-56 h-7 bg-[#101014] border border-[#2f2f36] px-2 text-[11px] text-[#e4e4e7] outline-none focus:border-[#4a90e2]"
                  aria-label="Script name"
                />
                {/* Undo / Redo untuk kedua-dua Script Block & Code Editor */}
                <div className="flex items-center border border-[#32323c] bg-[#141418] p-0.5 shrink-0">
                  <button
                    type="button"
                    data-script-undo
                    onClick={handleUndo}
                    disabled={!canUndo}
                    title="Undo (Ctrl+Z)"
                    aria-label="Undo"
                    className="h-6 px-1.5 text-[#ccc] hover:bg-[#2c2c34] hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  >
                    <Undo2 size={13} />
                  </button>
                  <button
                    type="button"
                    data-script-redo
                    onClick={handleRedo}
                    disabled={!canRedo}
                    title="Redo (Ctrl+Y)"
                    aria-label="Redo"
                    className="h-6 px-1.5 text-[#ccc] hover:bg-[#2c2c34] hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                  >
                    <Redo2 size={13} />
                  </button>
                </div>
                <span className="flex-1" />
                {/* Guide hanya dalam Code Editor (dibuang dari Blockscript atas permintaan) */}
                {!(VISUAL_SCRIPT_UI_ENABLED && targetScript.editorMode === "visual") && (
                  <button
                    onClick={() => setShowScriptGuide(true)}
                    className="h-7 px-2 border border-[#32323c] bg-[#24242b] hover:bg-[#2e2e38] text-[#d4d4d8] hover:text-white text-[10px] font-semibold flex items-center gap-1"
                  >
                    <Lightbulb size={11} className="text-[#4a90e2]" /> Guide
                  </button>
                )}
              </div>

              <div className="flex flex-1 min-h-0 min-w-0">
              {/* Left reference sidebar — hanya untuk Code mode. Dalam mod visual
                  (blok Scratch) ia disembunyikan supaya workspace penuh ruang. */}
              {!VISUAL_SCRIPT_UI_ENABLED || targetScript.editorMode !== "visual" ? (
              <div className="hidden sm:flex w-48 bg-[#252526] border-r border-[#1a1a1a] flex-col h-full shrink-0">
                {/* Migration tool */}
                {VISUAL_SCRIPT_UI_ENABLED && targetScript.nodes && targetScript.nodes.length > 0 && (
                  <div className="p-2 border-b border-[#1a1a1a]">
                    <button
                      onClick={handleMigrateFromNodes}
                      className="w-full bg-[#4a90e2]/20 hover:bg-[#4a90e2]/40 text-[#4a90e2] text-[9px] p-1.5 rounded font-bold uppercase tracking-wider transition-colors border border-[#4a90e2]/30"
                    >
                      {t("script.migrate_nodes_to_code")}
                    </button>
                  </div>
                )}

                {/* Mini Quick Ref (still visible — most-used only) */}
                <div className="flex-1 overflow-y-auto p-2 mt-2 text-[9px] text-[#888] leading-relaxed">
                  <div className="font-bold text-[#aaa] uppercase tracking-wider mb-1">{t("script.quick_start")}</div>
                  <div className="space-y-1 font-mono">
                    <div><span className="text-[#c586c0]">on</span> <span className="text-[#9cdcfe]">run</span>:</div>
                    <div><span className="text-[#c586c0]">on</span> <span className="text-[#9cdcfe]">tick</span>:</div>
                    <div><span className="text-[#c586c0]">on</span> <span className="text-[#9cdcfe]">obj_touch</span>("<span className="text-[#ce9178]">down</span>", "<span className="text-[#ce9178]">enemy</span>"):</div>
                    <div className="text-[#666] mt-2">{t("script.variables")}</div>
                    <div><span className="text-[#4fc1ff]">g.name</span> = global</div>
                    <div><span className="text-[#4fc1ff]">l.name</span> = local</div>
                    <div><span className="text-[#4fc1ff]">g.x</span> += 1 <span className="text-[#666]">direct!</span></div>
                    <div className="text-[#666] mt-2">{t("script.click_guide_full_list")}</div>
                  </div>
                </div>
              </div>
              ) : null}

              {/* Main area - Code Editor or Visual Editor.
                  MOD KEKAL mengikut skrip: editorMode "code" → Code Editor,
                  editorMode "visual" → editor blok. (v1.5.3 REVERT: skrip code
                  tidak dipaksa jadi visual lagi.) */}
              {!VISUAL_SCRIPT_UI_ENABLED || targetScript.editorMode !== "visual" ? (
                <div className="flex-1 flex flex-col overflow-hidden">
                  <CodeEditor
                    value={currentCode}
                    onChange={(val) => updateScript({ useCode: true, editorMode: "code", code: val })}
                    fontSize={13}
                    objectNames={(() => {
                        // Include full hierarchy paths. LocalStorage descendants also
                        // get relative aliases (Enemy, Enemy.Gun) so stored templates are
                        // easy to discover while full localStorage.Enemy paths remain valid.
                        const names: { name: string; id: string }[] = [];
                        const seen = new Set<string>();
                        function add(name: string, id: string) {
                            const key = `${name.toLowerCase()}::${id}`;
                            if (!seen.has(key)) { seen.add(key); names.push({ name, id }); }
                        }
                        function collectAlias(obj: any, parentPath: string) {
                            const path = parentPath ? `${parentPath}.${obj.name}` : obj.name;
                            add(path, obj.id);
                            if (obj.children) obj.children.forEach((c: any) => collectAlias(c, path));
                        }
                        function collect(obj: any, parentPath: string) {
                            const path = parentPath ? `${parentPath}.${obj.name}` : obj.name;
                            add(path, obj.id);
                            if (obj.type === "localStorage") {
                                (obj.children || []).forEach((c: any) => collectAlias(c, ""));
                            }
                            if (obj.children) obj.children.forEach((c: any) => collect(c, path));
                        }
                        displayObjects.forEach((o: any) => collect(o, ""));
                        return names;
                    })()}
                    // CROSS-SCRIPT GLOBALS: pass every `g.<var> = ...` and
                    // `set_var("<var>", ...)` assignment declared in ANY OTHER
                    // script in the project so the autocomplete popup shows
                    // globals from sibling scripts (e.g. joystick widget's
                    // g.joy_x, g.joy_mag, g.joy_deg ...) when editing the
                    // player script. The CURRENT object is excluded — its
                    // globals are extracted live from the textarea instead,
                    // so unsaved edits win.
                    extraGlobalVars={collectCompositionGlobalVars(scenes, activeSceneId, objects, editingScript.objId)}
                  />
                </div>
              ) : (
                <div className="flex-1 min-w-0 overflow-hidden">
                  <VisualScriptEditor
                    value={currentCode}
                    snapshot={targetScript.visualCodeSnapshot}
                    onChange={(code) => updateScript({
                      useCode: true,
                      editorMode: "visual",
                      code,
                      visualCodeSnapshot: code,
                    })}
                  />
                </div>
              )}
              </div>

              {/* Script guide popup — bilingual EN + BM */}
              <ScriptingGuidePopup visible={showScriptGuide} onClose={() => setShowScriptGuide(false)} />
            </div>
          );
        })()}

      {editingExpr &&
        (() => {
          const targetScript = objects
            .find((o) => o.id === editingExpr.objId)
            ?.components?.find(
              (c) => c.id === editingExpr.compId,
            ) as ScriptComponent;
          const applyExpr = (val: string) => {
            setObjects((prev) =>
              prev.map((o) =>
                o.id === editingExpr.objId
                  ? {
                      ...o,
                      components: o.components.map((c) => {
                        if (c.id !== editingExpr.compId) return c;
                        const sc = c as ScriptComponent;
                        return {
                          ...sc,
                          nodes: sc.nodes.map((n) =>
                            n.id === editingExpr.nodeId
                              ? {
                                  ...n,
                                  params: {
                                    ...n.params,
                                    [editingExpr.paramKey]: val,
                                  },
                                }
                              : n,
                          ),
                        };
                      }),
                    }
                  : o,
              ),
            );
            setEditingExpr(null);
          };
          return (
            <ExpressionEditor
              initialExpr={editingExpr.expr}
              variables={variables}
              localVars={targetScript?.localVars || []}
              objects={objects}
              currentObjId={editingScript?.objId}
              onApply={applyExpr}
              onCancel={() => setEditingExpr(null)}
            />
          );
        })()}
      <SoundManagerModal
        showSoundManager={showSoundManager}
        setShowSoundManager={setShowSoundManager}
        assets={assets}
        setAssets={setAssets}
      />
      {/* Drawing Editor — pixel art / sprite editor */}
      <AnimationClipEditor
        open={showAnimationEditor}
        onClose={() => setShowAnimationEditor(false)}
        clips={animationClips}
        setClips={setAnimationClips}
        assets={assets}
        drawAssets={drawAssets}
        onDeleteClip={clearAnimationClipReferences}
      />
      <DrawingEditor
        open={showDrawingEditor}
        onClose={() => { setShowDrawingEditor(false); setEditingDrawAsset(null); }}
        editingAsset={editingDrawAsset}
        existingAssets={assets.filter(a => a.url.startsWith("data:image") || !a.url.startsWith("data:audio"))}
        onSave={(asset) => {
          // Save DrawAsset + auto-add PNG ke assets list
          setDrawAssets(prev => {
            const existing = prev.findIndex(a => a.id === asset.id);
            if (existing >= 0) {
              const next = [...prev];
              next[existing] = asset;
              return next;
            }
            return [...prev, asset];
          });
          // Also add/update PNG in assets array supaya boleh pilih di AssetSelector
          setAssets(prev => {
            const existing = prev.findIndex(a => a.id === asset.id);
            if (existing >= 0) {
              const next = [...prev];
              next[existing] = { id: asset.id, name: asset.name, url: asset.pngUrl };
              return next;
            }
            return [...prev, { id: asset.id, name: asset.name, url: asset.pngUrl }];
          });
          setEditingDrawAsset(null);
        }}
      />
      <JoystickSettingsModal
        open={showProjectConfig}
        onClose={() => setShowProjectConfig(false)}
        joysticks={joysticks}
        setJoysticks={setJoysticks}
      />
      <ToolsMenu
        open={showToolsMenu}
        onClose={() => setShowToolsMenu(false)}
        onStartCameraOffset={startCameraOffsetTool}
      />
      <SettingsModal
        showSettings={showSettings}
        setShowSettings={setShowSettings}
        editorGrid={editorGrid}
        setEditorGrid={setEditorGrid}
        resolutionMode={resolutionMode}
        // FIX (ORIENTATION PARITY): Engine Settings and Game Settings share ONE
        // handler — changing Display Orientation here also updates the per-game
        // device lock in gameSettings so exports always agree with the canvas.
        setResolutionMode={handleChangeResolutionMode}
        // Display Mode (Cover/Fit) moved here from Game Settings (user request).
        displayMode={gameSettings.displayMode}
        setDisplayMode={(m) => setGameSettings({ ...gameSettings, displayMode: m })}
        onOpenResolutionGuide={() => setShowResolutionGuide(true)}
        showWorldLines={showWorldLines}
        setShowWorldLines={setShowWorldLines}
        showCameraLines={showCameraLines}
        setShowCameraLines={setShowCameraLines}
        showWheelDebug={showWheelDebug}
        setShowWheelDebug={setShowWheelDebug}
        renameCopiedObjects={renameCopiedObjects}
        setRenameCopiedObjects={setRenameCopiedObjects}
        offsetDuplicatedObjects={offsetDuplicatedObjects}
        setOffsetDuplicatedObjects={setOffsetDuplicatedObjects}
      />
      {showResolutionGuide && (
        <ScriptingGuidePopup
          visible
          initialChapterId="resolution"
          onClose={() => setShowResolutionGuide(false)}
        />
      )}
      {/* Game Settings Modal — app-level config for APK export.
          Separate from editor SettingsModal — this is for app metadata (name, package, icon, splash, startup scene).
          Display Orientation/Mode live in Engine Settings only (user request). */}
      <GameSettingsModal
        visible={showGameSettings}
        onClose={() => setShowGameSettings(false)}
        settings={gameSettings}
        onChange={setGameSettings}
        scenes={scenes.map(s => ({ id: s.id, name: s.name }))}
        // Pratonton splash ikut orientasi sebenar game (v1.4.0) — kunci
        // eksplisit dev menang (parity resolveExportOrientationLock).
        orientation={
          gameSettings.orientation === "portrait" || gameSettings.orientation === "landscape"
            ? gameSettings.orientation
            : resolutionMode
        }
      />
      {/* Tutorial — Project menu (three dots) → Tutorial. */}
      <TutorialMenuModal
        open={tutorialMenuOpen}
        onClose={() => setTutorialMenuOpen(false)}
        onStart={(id) => setActiveTutorialId(id)}
      />
      {showTutorialOnboarding && !activeTutorialId && TUTORIALS[0] && (
        <OnboardingPrompt
          onStart={() => {
            setShowTutorialOnboarding(false);
            setActiveTutorialId(TUTORIALS[0]?.definition.id ?? null);
          }}
          onDismiss={() => setShowTutorialOnboarding(false)}
        />
      )}
      {activeTutorialId && (
        <TutorialRunner
          key={activeTutorialId}
          tutorialId={activeTutorialId}
          snapshot={{
            objects: objects as unknown as TutorialObject[],
            // Tutorial checks need the actual selected object, not only its root.
            selectedId: selectedChildId ?? selectedId,
            addDestination,
            addMenuOpen: showAddObjectMenu,
            compMenuOpen: showAddMenu,
            editingScript,
            runCount: tutorialRunCount,
          }}
          onExit={() => setActiveTutorialId(null)}
        />
      )}
      <ProjectBackupsModal
        open={showProjectBackups}
        projectId={project.id}
        onClose={() => setShowProjectBackups(false)}
        onRestore={async (backupProject) => {
          setShowProjectBackups(false);
          await onBack(backupProject);
        }}
      />
    </div>
    {/* FontSelector — di LUAR main layout div supaya tak ter-clipping oleh overflow-hidden.
        Sama macam AssetSelector fix. */}
    {showFontSelector && (
      <FontSelector
        fonts={fonts}
        onAddFonts={(newFonts) => setFonts([...fonts, ...newFonts])}
        onDeleteFont={(id) => setFonts(fonts.filter(f => f.id !== id))}
        onSelect={(family) => {
          // Apply chosen font to selected text components AND raw UI controls.
          if (selectedId || selectedChildId) {
            updateSelectedObject((obj: any) => ({
              ...obj,
              uiControl: obj.uiControl ? { ...obj.uiControl, fontFamily: family } : obj.uiControl,
              components: Array.isArray(obj.components)
                ? obj.components.map((c: any) =>
                    c.type === "text" ? { ...c, fontFamily: family } : c
                  )
                : obj.components,
            }));
          }
          setShowFontSelector(false);
        }}
        onClose={() => setShowFontSelector(false)}
      />
    )}
    {/* ResourcesPanel — File Manager (images/music/fonts in special folders). */}
    <ResourcesPanel
      open={showResources}
      onClose={() => setShowResources(false)}
      assets={assets}
      onAddAssets={(newAssets) => setAssets((prev) => [...prev, ...newAssets])}
      onDeleteAsset={(id) => setAssets((prev) => prev.filter((a) => a.id !== id))}
      fonts={fonts}
      onAddFonts={(newFonts) => setFonts((prev) => [...prev, ...newFonts])}
      onDeleteFont={(id) => setFonts((prev) => prev.filter((f) => f.id !== id))}
      onSelectImage={(url) => {
        setShowResources(false);
        addSpriteObject(url);
      }}
      onOpenAnimations={() => setShowAnimationEditor(true)}
    />
    {/* AssetSelector — di LUAR main layout div supaya tak ter-clipping oleh overflow-hidden.
        Fix bug: AssetSelector tak muncul bila click Sprite dari Add popup. */}
    {showAssetSelector && (
      <AssetSelector
        assets={assets.filter(a => a.url.startsWith("data:image") || !a.url.startsWith("data:audio"))}
        onAddAssets={(newAssets) => setAssets([...assets, ...newAssets])}
        onCreate={() => { setShowAssetSelector(null); setEditingDrawAsset(null); setShowDrawingEditor(true); }}
        drawAssets={drawAssets}
        onEditDrawAsset={(asset) => { setShowAssetSelector(null); setEditingDrawAsset(asset); setShowDrawingEditor(true); }}
        onEditAsset={(asset) => { setShowAssetSelector(null); setEditingDrawAsset(null); setShowDrawingEditor(true); }}
        onDuplicateAsset={(asset) => {
          const newId = Math.random().toString(36).substr(2, 9);
          const newName = asset.name + " Copy";
          setAssets(prev => [...prev, { id: newId, name: newName, url: asset.url }]);
          const drawAsset = drawAssets.find(d => d.id === asset.id);
          if (drawAsset) {
            setDrawAssets(prev => [...prev, { ...drawAsset, id: newId, name: newName, createdAt: Date.now(), updatedAt: Date.now() }]);
          }
        }}
        onRenameAsset={(asset, newName) => {
          setAssets(prev => prev.map(a => a.id === asset.id ? { ...a, name: newName } : a));
          setDrawAssets(prev => prev.map(a => a.id === asset.id ? { ...a, name: newName, updatedAt: Date.now() } : a));
        }}
        onDeleteAsset={(asset) => {
          setAssets(prev => prev.filter(a => a.id !== asset.id));
          setDrawAssets(prev => prev.filter(a => a.id !== asset.id));
        }}
        onSelect={(url) => {
          if (showAssetSelector.tilemapImage && editTarget && (editTarget as any).type === "tilemap") {
            const tm = normalizeTilemapData((editTarget as any).tilemap);
            updateSelectedObject({ tilemap: { ...tm, assetUrl: url, rev: tm.rev + 1 } } as any);
            setShowAssetSelector(null);
          } else if (showAssetSelector.scrollbarTrack && selectedId) {
            updateSelectedObject((obj: any) => ({
              ...obj,
              scroll: { ...(obj.scroll || {}), scrollbar: { ...(obj.scroll?.scrollbar || {}), trackImage: url } },
            }));
            setShowAssetSelector(null);
          } else if (showAssetSelector.scrollbarThumb && selectedId) {
            updateSelectedObject((obj: any) => ({
              ...obj,
              scroll: { ...(obj.scroll || {}), scrollbar: { ...(obj.scroll?.scrollbar || {}), thumbImage: url } },
            }));
            setShowAssetSelector(null);
          } else if (showAssetSelector.forNewObject) {
            addSpriteObject(url);
          } else if (showAssetSelector.forNewChild && showAssetSelector.childParentId) {
            addChildSpriteToTarget(showAssetSelector.childParentId, url);
            setShowAssetSelector(null);
          } else if (showAssetSelector.forChild && showAssetSelector.childParentId && showAssetSelector.childId) {
            updateChild(showAssetSelector.childParentId, showAssetSelector.childId, (c) => ({
              ...c,
              components: (c.components || []).map((cp: any) =>
                cp.id === showAssetSelector.compId
                  ? { ...cp, assetUrl: url }
                  : cp
              ),
            }));
            setShowAssetSelector(null);
          } else if (showAssetSelector.compId && selectedId) {
            updateSelectedObject((obj: any) => ({
              ...obj,
              components: obj.components.map((c: any) =>
                c.id === showAssetSelector.compId
                  ? { ...c, assetUrl: url }
                  : c,
              ),
            }));
            setShowAssetSelector(null);
          } else if (showAssetSelector.animCompId && selectedId) {
            updateSelectedObject((obj: any) => ({
              ...obj,
              components: obj.components.map((c: any) => {
                if (c.id === showAssetSelector.animCompId && c.type === "animation") {
                  const nextF = [...(c.frames || [])];
                  if (showAssetSelector.animFrameIndex !== undefined && showAssetSelector.animFrameIndex >= 0) {
                    nextF[showAssetSelector.animFrameIndex] = url;
                  } else {
                    nextF.push(url);
                  }
                  return { ...c, frames: nextF };
                }
                return c;
              })
            }));
            setShowAssetSelector(null);
          }
        }}
        onClose={() => setShowAssetSelector(null)}
      />
    )}
    {/* Teamwork sidebar — only renders when user is in a collaboration room
        HIDDEN bila COLLAB_ENABLED=false. */}
    {COLLAB_ENABLED && <TeamworkSidebar />}
    {/* Teamwork URL handler is now mounted at the App root (page.tsx)
        so it works on BOTH the homepage and the editor. Previously
        only mounted here, which meant invite links / deep links
        opened the homepage with no modal. */}
    {/* PLAY-LIKE-EXPORT overlay — runs the REAL export package in a
        fullscreen iframe via /play?local=blob. No Exit button: the user
        exits with ESC (desktop) or the Android back button. */}
    {playExportSrc && (
      <PlayExportOverlay
        src={playExportSrc}
        onClose={() => {
          closePlayExportSession();
          setPlayExportSrc(null);
        }}
      />
    )}
    {/* Building the local export package — brief in-browser overlay so the
        RUN click shows instant feedback (build is 100% local: no server,
        no network). Prevents the "is this processing on a server?" feel. */}
    {buildingPlayExport && (
      <div className="fixed inset-0 z-[110] bg-black/85 flex items-center justify-center" style={{ touchAction: "none" }}>
        <div className="flex flex-col items-center gap-3">
          <div
            className="w-8 h-8 rounded-full border-2 border-white/20 border-t-white animate-spin"
            role="status"
            aria-label="Building local game package"
          />
          <div className="text-white/80 text-xs tracking-wide">Building game (local)…</div>
        </div>
      </div>
    )}

    {/* Plugin Finder Popup — global, dipanggil via custom event dari
        PluginTab "Find" button. Without this, the Find button has no popup. */}
    <PluginFinderPopup />
    </>
  );
}
