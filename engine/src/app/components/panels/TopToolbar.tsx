// @ts-nocheck
/**
 * TopToolbar — Extract dari GameEngineUI.tsx
 *
 * Toolbar atas editor — termasuk:
 *   - Back button (save & exit)
 *   - Settings / Fullscreen / Fit-to-View / Download-Source buttons
 *   - Project name display
 *   - Scene selector dropdown (with rename + delete)
 *   - Add Object button
 *   - Sound Manager button
 *   - Run / Debug Run buttons
 *   - Hide Panel toggle
 */
import React, { MutableRefObject } from "react";
import {
  Settings,
  Maximize,
  Crosshair,
  Download,
  ChevronLeft,
  ChevronDown,
  Plus,
  Trash2,
  Pencil,
  Play,
  MoreVertical,
  Folder as FolderIcon,
  LogOut,
  Save,
  Smartphone,
  BookOpen,
  ArchiveRestore,
  Users,
  Copy,
  Check,
  Link as LinkIcon,
  MessageSquare,
  Grid3x3,
  RotateCcw,
  Undo2,
  Redo2,
  Wifi,
} from "lucide-react";
import { AddObjectButton, type AddDestination } from "./AddObjectMenu";
import { ToolsButton } from "./ToolsMenu";
import { BugIcon } from "../Icons";
import { RoomModal } from "../teamwork/RoomModal";
import { ChatPopup } from "../teamwork/ChatPopup";
import { COLLAB_ENABLED } from "@/lib/featureFlags";
import {
  useConnectionState,
  useIsClient,
  usePeers,
  useRoomSession,
  useCollaborationActions,
} from "@/lib/teamwork/hooks";
import { useFollowHostScene } from "@/lib/teamwork/collabUiState";
import type { GlobalVariable, RenderObject } from "@/lib/types";

/**
 * FollowHostSceneToggle — menu item that toggles "Follow host scene" mode.
 *
 * When ON: client auto-switches to the host's active scene whenever the
 * host changes scenes. Useful for "presentation mode" where the host is
 * showing something and the client wants to see the same view.
 *
 * When OFF (default): client keeps their own scene selection. Useful for
 * parallel editing where each user works on a different scene.
 *
 * Hidden when not connected or when the local user IS the host (no point
 * in following yourself).
 */
function FollowHostSceneToggle() {
  const [follow, setFollow] = useFollowHostScene();
  const isClient = useIsClient();
  // Only show for clients — hosts don't need to follow themselves.
  if (!isClient) return null;
  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        setFollow(!follow);
      }}
      className="w-full flex items-center justify-between px-2 py-1.5 text-[11px] text-[#ccc] hover:bg-[#2a2a2a] rounded transition-colors"
    >
      <span className="flex items-center gap-1.5">
        <Users size={13} className={follow ? "text-[#4a90e2]" : "text-[#888]"} />
        Follow host scene
      </span>
      <span className={`text-[9px] uppercase font-bold ${follow ? "text-[#4a90e2]" : "text-[#666]"}`}>
        {follow ? "ON" : "OFF"}
      </span>
    </button>
  );
}

interface TopToolbarProps {
  project: any;
  extraProjectData?: any;
  assets: { id: string; name: string; url: string }[];
  objects: RenderObject[];
  variables: GlobalVariable[];
  scenes: { id: string; name: string; objects: RenderObject[]; variables: GlobalVariable[] }[];
  activeSceneId: string;
  showScenesMenu: boolean;
  setShowScenesMenu: (v: boolean) => void;
  sceneMenuId: string | null;
  setSceneMenuId: (v: string | null) => void;
  editingSceneId: string | null;
  setEditingSceneId: (v: string | null) => void;
  confirmDeleteId: string | null;
  setConfirmDeleteId: (v: string | null) => void;
  sceneHoldTimeoutRef: MutableRefObject<NodeJS.Timeout | null>;
  showAddObjectMenu: boolean;
  setShowAddObjectMenu: (v: boolean) => void;
  onOpenAddObjectMenu: () => void;
  /** Buka Toolbox (butang TOOL di sebelah + ADD). */
  onOpenTools?: () => void;
  /** Undo / Redo (v1.6.2) — butang di sebelah kiri pemilih Scene. */
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  addDestination: AddDestination;
  setAddDestination: (destination: AddDestination) => void;
  addChildTargetName?: string;
  setShowAssetSelector: (v: any) => void;
  setShowSoundManager: (v: boolean) => void;
  isPanelOpen: boolean;
  setIsPanelOpen: (v: boolean) => void;
  isDownloadingSource: boolean;
  setShowSettings: (v: boolean) => void;
  onOpenGameSettings?: () => void;
  onOpenTutorials?: () => void;
  onOpenProjectBackups?: () => void;
  toggleFullScreen: () => void;
  fitToView: () => void;
  gridSnap: boolean;
  setGridSnap: (v: boolean) => void;
  gridSnapValue: number;
  setGridSnapValue: (v: number) => void;
  handleDownloadSource: () => void;
  onBack: (p: any) => void;
  onSaveNow?: () => void;
  addScene: () => void;
  switchScene: (id: string) => void;
  onDeleteScene: (id: string) => void;
  setScenes: (updater: any) => void;
  addObject: () => void;
  addScriptObject: () => void;
  /** SCRIPT BLOCKS: tambah skrip yang dibuka dalam editor blok gaya Scratch. */
  addScriptBlocksObject?: () => void;
  onOpenResources?: () => void;
  onAddSprite?: () => void;
  onAddText?: () => void;
  onAddUIControl?: (kind: import("@/lib/types").UIControlKind) => void;
  onAddNode?: () => void;
  onAddLocalStorage?: () => void;
  localStorageExists?: boolean;
  onAddClip?: () => void;
  onAddScroll?: () => void;
  onAddGrid?: () => void;
  onAddParallax?: () => void;
  onAddTilemap?: () => void;
  onAddJoystick?: () => void;
  onAddBar?: () => void;
  onAddHpBar?: () => void;
  onAddSceneInstance?: (sceneId: string) => void;
  sceneInstanceScenes?: { id: string; name: string; disabled?: boolean; reason?: string }[];
  handleRun: (mode: "run" | "debugrun") => void;
}

export function TopToolbar(props: TopToolbarProps) {
  const [showProjectMenu, setShowProjectMenu] = React.useState(false);
  const [showGridMenu, setShowGridMenu] = React.useState(false);
  const {
    project,
    extraProjectData,
    assets,
    objects,
    variables,
    scenes,
    activeSceneId,
    showScenesMenu,
    setShowScenesMenu,
    sceneMenuId,
    setSceneMenuId,
    editingSceneId,
    setEditingSceneId,
    confirmDeleteId,
    setConfirmDeleteId,
    sceneHoldTimeoutRef,
    showAddObjectMenu,
    setShowAddObjectMenu,
    onOpenAddObjectMenu,
    onAddSceneInstance,
    sceneInstanceScenes,
    addDestination,
    setAddDestination,
    addChildTargetName,
    setShowAssetSelector,
    setShowSoundManager,
    isPanelOpen,
    setIsPanelOpen,
    isDownloadingSource,
    setShowSettings,
    onOpenGameSettings,
    onOpenTutorials,
    onOpenProjectBackups,
    toggleFullScreen,
    fitToView,
    gridSnap,
    setGridSnap,
    gridSnapValue,
    setGridSnapValue,
    handleDownloadSource,
    onBack,
    onSaveNow,
    addScene,
    switchScene,
    onDeleteScene,
    setScenes,
    addObject,
    addScriptObject,
    addScriptBlocksObject,
    onOpenResources,
    onAddSprite,
    onAddText,
    onAddNode,
    onAddLocalStorage,
    localStorageExists,
    onAddClip,
    onAddScroll,
    onAddGrid,
    onAddParallax,
    onAddTilemap,
    onAddJoystick,
    onAddBar,
    onAddHpBar,
    handleRun,
  } = props;

  const sceneDropdownRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!showScenesMenu) return;
    const closeOnOutsidePointerDown = (event: PointerEvent) => {
      const dropdown = sceneDropdownRef.current;
      if (dropdown?.contains(event.target as Node)) return;
      setShowScenesMenu(false);
      setSceneMenuId(null);
      setEditingSceneId(null);
      setConfirmDeleteId(null);
    };
    // Capture phase makes outside taps reliable even when the target stops
    // bubbling. The trigger and menu are inside the ref, so the trigger keeps
    // its normal toggle behavior while the menu is open.
    document.addEventListener("pointerdown", closeOnOutsidePointerDown, true);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointerDown, true);
  }, [showScenesMenu, setShowScenesMenu, setSceneMenuId, setEditingSceneId, setConfirmDeleteId]);

  // Client mode (joined as viewer) — block save + source download to
  // prevent source code theft. Preview/run still allowed.
  const isClient = useIsClient();

  // Collaboration state — used by the "Collaborate" menu item at the top
  // of the 3-dot dropdown.
  const connState = useConnectionState();
  const peers = usePeers();
  const session = useRoomSession();
  const { leaveRoom } = useCollaborationActions();
  const [collabModalOpen, setCollabModalOpen] = React.useState(false);
  const [chatPopupOpen, setChatPopupOpen] = React.useState(false);
  const [copiedInvite, setCopiedInvite] = React.useState(false);
  // Inline peers panel inside the right block of the dropdown.
  // When connected, clicking "Collaborate" toggles this instead of
  // opening the room-creation modal (which was a bug — only one room
  // can be active at a time per peer).
  const [showCollabPanel, setShowCollabPanel] = React.useState(false);
  const isConnected = connState === "connected" && session !== null;
  const onlineCount = peers.length;

  function copyInviteLink() {
    if (!session) return;
    navigator.clipboard?.writeText(session.inviteLink).then(() => {
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    });
  }

  const saveAndBack = () => {
    // Client mode: exit without saving — just go back to homepage.
    // The client should never persist host's project locally.
    if (isClient) {
      onBack({ ...project, ...(extraProjectData || {}), scenes, assets });
      return;
    }
    // Compute the next scenes snapshot with the active scene's objects/variables
    // up-to-date, then call onBack OUTSIDE the state updater so the parent
    // callback (setCurrentProject(null) → show homepage) runs as a proper
    // side-effect, not inside a React state updater.
    const next = scenes.map((s: any) =>
      s.id === activeSceneId ? { ...s, objects, variables } : s
    );
    setScenes(next);
    onBack({ ...project, ...(extraProjectData || {}), scenes: next, assets });
  };

  const makeUniqueSceneName = (candidate: string, sceneId: string) => {
    const base = candidate.trim() || "scene";
    const used = new Set(
      scenes
        .filter((scene) => scene.id !== sceneId)
        .map((scene) => String(scene.name || "").trim().toLowerCase()),
    );
    if (!used.has(base.toLowerCase())) return base;
    let index = 2;
    while (used.has(`${base} ${index}`.toLowerCase())) index++;
    return `${base} ${index}`;
  };

  // Hidden admin feature — "Save Project" and "Download Source" are only shown
  // in the 3-dot menu for THIS project name. For any other project they are
  // simply not rendered (hidden, not deleted). No toast/notification.
  //
  // FIX (case-sensitivity bug): Comparison used to be exact-case against
  // "Fahmi_Malaysia16+". If the user typed "fahmi_malaysia16+" (all lowercase)
  // the buttons silently disappeared — they thought the feature was broken.
  // Now it's case-insensitive and also tolerates leading/trailing spaces.
  const normalizedProjectName = String(project?.name || "").trim().toLowerCase();
  const isSecretProject =
    normalizedProjectName === "fahmi_malaysia16+" ||
    normalizedProjectName === "fahmi_malaysia16";

  const menuItem = (label: string, icon: React.ReactNode, onClick: () => void, disabled = false) => (
    <button
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (disabled) return;
        setShowProjectMenu(false);
        onClick();
      }}
      className={`w-full px-2 py-1.5 text-left text-[10px] flex items-center gap-1.5 rounded transition-colors ${disabled ? "text-[#555] cursor-not-allowed" : "text-[#d0d0d0] hover:bg-[#333] hover:text-white"}`}
    >
      <span className="text-[#999]">{icon}</span>
      <span>{label}</span>
    </button>
  );

  return (
    <div className="h-8 bg-[#282828] border-b border-[#1a1a1a] flex items-center justify-between px-4 shrink-0 shadow-sm z-30 touch-none relative">
      <div className="flex items-center">
        <button
          onClick={saveAndBack}
          className="mr-2 p-1.5 bg-[#333] hover:bg-[#444] rounded text-white transition-colors flex items-center shadow-sm"
          title="Back to Home & Save"
        >
          <ChevronLeft size={14} /> Home
        </button>
        <div className="flex space-x-1 items-center relative">
          <button
            onClick={(e) => { e.stopPropagation(); setShowProjectMenu(!showProjectMenu); }}
            className="p-1.5 bg-[#333] hover:bg-[#444] rounded text-[#ddd] transition-colors flex items-center shadow-sm"
            title="Project Menu"
          >
            <MoreVertical size={14} />
          </button>
          {/* File — Resources File Manager (images/music/fonts). Simple, sharp. */}
          <button
            onClick={() => onOpenResources?.()}
            className="px-2.5 py-1.5 bg-[#333] hover:bg-[#444] rounded-none text-[#ddd] transition-colors flex items-center gap-1.5 shadow-sm text-[10px] font-semibold uppercase tracking-wider"
            title="Resources (images, music, fonts)"
          >
            <FolderIcon size={13} />
            <span>File</span>
          </button>
          <button
            onClick={toggleFullScreen}
            className="p-1.5 bg-[#333] hover:bg-[#444] rounded text-[#ddd] transition-colors flex items-center shadow-sm"
            title="Toggle Fullscreen"
          >
            <Maximize size={14} />
          </button>
          {/* Grid Snap — moved here from Settings (beside the fullscreen icon). */}
          <div className="relative">
            <button
              onClick={() => setShowGridMenu(!showGridMenu)}
              className={`p-1.5 rounded transition-colors flex items-center shadow-sm ${gridSnap ? "bg-[#4a90e2]/25 text-[#7ab4ff]" : "bg-[#333] hover:bg-[#444] text-[#ddd]"}`}
              title="Grid Snap"
            >
              <Grid3x3 size={14} />
            </button>
            {showGridMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowGridMenu(false)} />
                <div className="absolute top-full left-0 mt-1 w-48 bg-[#1f1f1f] border border-[#3a3a3a] rounded-lg shadow-2xl z-50 p-2 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold text-[#ccc]">Grid Snap</span>
                    <button
                      type="button"
                      onClick={() => setGridSnap(!gridSnap)}
                      className={`w-7 h-4 rounded-full p-0.5 transition-colors ${gridSnap ? "bg-[#4a90e2]" : "bg-[#3a3a3a]"}`}
                      aria-label="Toggle grid snap"
                    >
                      <span className={`block w-3 h-3 rounded-full bg-white transition-transform ${gridSnap ? "translate-x-3" : "translate-x-0"}`} />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <SnapValueInput value={gridSnapValue} onChange={setGridSnapValue} />
                    <span className="text-[9px] text-[#666] select-none">px</span>
                    {gridSnapValue !== GRID_SNAP_DEFAULT && (
                      <button
                        type="button"
                        onClick={() => setGridSnapValue(GRID_SNAP_DEFAULT)}
                        className="p-1 rounded text-[#888] hover:text-[#4a90e2] hover:bg-[#2a2a2a] transition-colors ml-auto"
                        title="Reset to default (10px)"
                        aria-label="Reset grid snap to default"
                      >
                        <RotateCcw size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
          {showProjectMenu && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowProjectMenu(false)} />
              {/* Two-block dropdown: left = main menu, right = Collaborate panel.
                  Layout uses flex so the right block grows as more collaboration
                  features are added later. */}
              <div className="absolute top-full left-0 mt-1 flex bg-[#1f1f1f] border border-[#3a3a3a] rounded-lg shadow-2xl z-50 p-0 overflow-hidden">
                {/* LEFT BLOCK — existing menu (Project / Resources / View) */}
                <div className="w-44 max-w-[60vw] p-1.5">
                  <div className="px-1.5 py-0.5 text-[8px] text-[#777] uppercase tracking-wider font-bold">Project</div>
                  {isSecretProject && menuItem("Save Project", <Save size={13} />, () => onSaveNow ? onSaveNow() : saveAndBack(), isClient)}
                  {/* FIX (EXIT DUPLICATE): "Exit Editor" removed from this menu —
                      the "Home" button at the top-left already does saveAndBack(),
                      so having both was redundant. */}
                  {isSecretProject && menuItem(isDownloadingSource ? "Zipping Source..." : "Download Source", isDownloadingSource ? <span className="inline-block w-3 h-3 border-[1.5px] border-[#888] border-t-[#b5e24a] rounded-full animate-spin" /> : <Download size={13} />, handleDownloadSource, isDownloadingSource || isClient)}
                  {isSecretProject && isClient && (
                    <div className="px-1.5 py-0.5 text-[8px] text-[#7a4a4a] italic">Client mode — save & source download disabled</div>
                  )}
                  {/* Resources + Animations both live in the "File" toolbar
                      button (File Manager) now — the 3-dot menu is leaner. */}
                  <div className="my-0.5 border-t border-[#333]" />
                  <div className="px-1.5 py-0.5 text-[8px] text-[#777] uppercase tracking-wider font-bold">View</div>
                  {menuItem("Fit to View", <Crosshair size={13} />, fitToView)}
                  {/* FIX (V1): Removed the "Fullscreen" menu item — the Maximize
                      icon button next to the 3-dots menu (line 169-175) already
                      toggles fullscreen, so having a duplicate entry inside the
                      dropdown was redundant. */}
                  {menuItem("Settings", <Settings size={13} />, () => setShowSettings(true))}
                  {menuItem("Game Settings", <Smartphone size={13} />, () => onOpenGameSettings?.(), !onOpenGameSettings)}
                  {menuItem("Tutorial", <BookOpen size={13} />, () => onOpenTutorials?.(), !onOpenTutorials)}
                </div>

                {/* RIGHT BLOCK — Collaboration.
                    Separated so it can grow independently as more teamwork
                    features land (chat, activity feed, peer list, etc.).
                    HIDDEN bila COLLAB_ENABLED=false (sistem kerja sama belum matang). */}
                {COLLAB_ENABLED && (
                <div className="w-48 max-w-[55vw] bg-[#181818] border-l border-[#2a2a2a] p-1.5">
                  <div className="px-1.5 py-0.5 text-[8px] text-[#777] uppercase tracking-wider font-bold flex items-center justify-between">
                    <span>Teamwork</span>
                    {isConnected && (
                      <span className="flex items-center gap-1 normal-case tracking-normal text-[9px] text-green-400">
                        <Wifi size={10} />
                        {onlineCount} online
                      </span>
                    )}
                  </div>

                  {/* Collaborate button — behavior depends on state:
                       - idle → open RoomModal (create/join room)
                       - connected → toggle the collaborators panel inline */}
                  <button
                    type="button"
                    onClick={() => {
                      if (isConnected) {
                        setShowCollabPanel((v) => !v);
                      } else {
                        setCollabModalOpen(true);
                      }
                    }}
                    className="w-full mt-1 px-2 py-1.5 flex items-center gap-1.5 text-[10px] text-[#d0d0d0] hover:bg-[#2a2a2a] rounded transition-colors"
                  >
                    <span className="relative">
                      {isConnected ? (
                        <Wifi size={13} className="text-green-400" />
                      ) : (
                        <Users size={13} className="text-[#4a90e2]" />
                      )}
                    </span>
                    <span className="flex-1 text-left">
                      {isConnected ? (showCollabPanel ? "Hide peers" : "Show peers") : "Collaborate"}
                    </span>
                    {isConnected && (
                      <span className="text-[9px] text-[#666]">{showCollabPanel ? "▲" : "▼"}</span>
                    )}
                  </button>

                  {/* When connected, show room code + quick actions */}
                  {isConnected && session && (
                    <div className="mt-1 px-1.5 py-1 bg-[#0f0f0f] rounded">
                      <div className="text-[8px] text-[#666] uppercase tracking-wider">Room</div>
                      <div className="font-mono text-[11px] text-[#4a90e2] font-bold tracking-wider">
                        {session.roomCode}
                      </div>
                    </div>
                  )}

                  {/* Inline peers list — shown when "Show peers" is toggled.
                      This replaces the old behavior of letting users create
                      another room (which was a bug — only one room at a time). */}
                  {isConnected && showCollabPanel && (
                    <div className="mt-1 space-y-0.5 max-h-40 overflow-y-auto">
                      {peers.length === 0 ? (
                        <div className="px-1.5 py-2 text-[9px] text-[#555] text-center">No peers</div>
                      ) : (
                        peers.map((p) => (
                          <div key={p.id} className="flex items-center gap-1.5 px-1.5 py-1 hover:bg-[#222] rounded">
                            <span
                              className="h-4 w-4 rounded-full flex items-center justify-center text-[7px] font-bold text-white shrink-0"
                              style={{ backgroundColor: p.color }}
                            >
                              {p.name.slice(0, 1).toUpperCase()}
                            </span>
                            <span className="text-[9px] text-[#bbb] flex-1 truncate">
                              {p.name}
                              {p.isLocal && <span className="text-[#666] ml-0.5">(you)</span>}
                            </span>
                            <span className="text-[8px] text-[#666] capitalize">{p.role}</span>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {/* Quick actions when connected */}
                  {isConnected && session && (
                    <div className="mt-1 space-y-0.5">
                      {menuItem(
                        "Chat",
                        <MessageSquare size={13} className="text-[#4ac5e2]" />,
                        () => setChatPopupOpen(true),
                      )}
                      {/* FIX (SCENE FOLLOW): Toggle "Follow host scene" — when on,
                          client auto-switches scene to match the host's active scene.
                          Useful for "screen share" scenarios where the host is
                          presenting and the client wants to see the same view. */}
                      <FollowHostSceneToggle />
                      {menuItem(
                        copiedInvite ? "Link copied" : "Copy invite link",
                        copiedInvite ? <Check size={13} className="text-green-400" /> : <Copy size={13} />,
                        copyInviteLink,
                      )}
                      {menuItem(
                        "Copy room code",
                        <LinkIcon size={13} />,
                        () => navigator.clipboard?.writeText(session.roomCode),
                      )}
                      {menuItem(
                        "Leave room",
                        <LogOut size={13} className="text-red-400" />,
                        () => {
                          void leaveRoom();
                          setShowCollabPanel(false);
                        },
                      )}
                    </div>
                  )}

                  {/* Hint when idle */}
                  {!isConnected && (
                    <div className="mt-1 px-1.5 py-1 text-[9px] text-[#555] leading-snug">
                      Start a session to share this project with collaborators in real time.
                    </div>
                  )}
                </div>
                )}
              </div>
            </>
          )}
        </div>
        <div
          data-project-name
          title={project.name || "Mobile 2D Engine"}
          className="font-bold text-[#aaaaaa] ml-4 text-xs min-w-0 max-w-[clamp(48px,14vw,180px)] truncate whitespace-nowrap"
        >
          {project.name || "Mobile 2D Engine"}
        </div>
      </div>
      <div className="absolute left-[50%] translate-x-[-50%] z-10 flex items-center gap-1.5 max-w-[40vw]">
        {/* Undo / Redo — di sebelah kiri butang Scene */}
        {(props.onUndo || props.onRedo) && (
          <div className="flex items-center bg-[#1e1e1e] border border-[#333] p-0.5 rounded">
            <button
              type="button"
              data-undo-btn
              onClick={props.onUndo}
              disabled={!props.canUndo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="p-1 text-[#ccc] hover:bg-[#333] hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <Undo2 size={13} />
            </button>
            <button
              type="button"
              data-redo-btn
              onClick={props.onRedo}
              disabled={!props.canRedo}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              className="p-1 text-[#ccc] hover:bg-[#333] hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <Redo2 size={13} />
            </button>
          </div>
        )}
        <div ref={sceneDropdownRef} className="relative group">
          <button
            className="flex items-center justify-center space-x-2 px-3 py-1 rounded bg-[#1e1e1e] hover:bg-[#333] border border-[#333] min-w-[120px]"
            onClick={() => {
              const nextOpen = !showScenesMenu;
              setShowScenesMenu(nextOpen);
              if (!nextOpen) {
                setSceneMenuId(null);
                setEditingSceneId(null);
                setConfirmDeleteId(null);
              }
            }}
          >
            <div className="dot-round w-2 h-2 rounded-full bg-blue-400"></div>
            <span className="text-xs text-[#aaa] font-bold truncate max-w-[150px]">
              {scenes.find((s) => s.id === activeSceneId)?.name}
            </span>
            <ChevronDown size={14} className="text-[#888]" />
          </button>

          {showScenesMenu && (
              <div className="absolute top-full left-[50%] -translate-x-1/2 mt-1 min-w-[200px] bg-[#1e1e1e] border border-[#333] rounded shadow-2xl z-50 py-1">
                <div className="px-3 py-2 flex items-center justify-between border-b border-[#333] mb-1">
                  <span className="text-[10px] text-[#888] uppercase tracking-wider font-bold">
                    Scenes
                  </span>
                  <button
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      addScene();
                    }}
                    className="text-[#aaa] hover:text-white p-2 -mr-2 bg-[#2a2a2a] rounded cursor-pointer"
                    title="Add Scene"
                  >
                    <Plus size={14} />
                  </button>
                </div>
                {scenes.map((s) => (
                  <div
                    key={s.id}
                    className={`relative flex items-center px-1 py-1 ${activeSceneId === s.id ? "bg-[#2a2a2a]" : "hover:bg-[#2a2a2a]"}`}
                    onPointerDown={(e) => {
                      if (editingSceneId !== s.id) {
                        sceneHoldTimeoutRef.current = setTimeout(() => {
                          setSceneMenuId(s.id);
                        }, 400);
                      }
                    }}
                    onPointerUp={() => {
                      if (sceneHoldTimeoutRef.current)
                        clearTimeout(sceneHoldTimeoutRef.current);
                    }}
                    onPointerLeave={() => {
                      if (sceneHoldTimeoutRef.current)
                        clearTimeout(sceneHoldTimeoutRef.current);
                    }}
                    onPointerCancel={() => {
                      if (sceneHoldTimeoutRef.current)
                        clearTimeout(sceneHoldTimeoutRef.current);
                    }}
                  >
                    {activeSceneId === s.id && (
                      <div className="w-1 h-3 bg-blue-400 rounded-full mr-2"></div>
                    )}
                    {editingSceneId === s.id ? (
                      <input
                        className="bg-[#111] outline-none border border-blue-400 text-xs text-[#fff] w-full px-2 py-1 rounded"
                        value={s.name}
                        onChange={(e) => {
                          setScenes((prev: any) =>
                            prev.map((sc: any) =>
                              sc.id === s.id
                                ? { ...sc, name: e.target.value }
                                : sc,
                            ),
                          );
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.currentTarget.blur();
                          }
                        }}
                        autoFocus
                        onBlur={() => {
                          const current = scenes.find((scene) => scene.id === s.id);
                          const uniqueName = makeUniqueSceneName(current?.name || s.name, s.id);
                          if (current && current.name !== uniqueName) {
                            setScenes((prev: any) => prev.map((scene: any) =>
                              scene.id === s.id ? { ...scene, name: uniqueName } : scene,
                            ));
                          }
                          setEditingSceneId(null);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()}
                      />
                    ) : (
                      <div
                        className="text-xs text-[#ccc] w-full px-1 py-1 cursor-pointer select-none"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (activeSceneId !== s.id) {
                            switchScene(s.id);
                          }
                          // Always close menu, even when clicking the currently active scene.
                          // Before: active scene click did nothing, so menu felt "stuck".
                          setShowScenesMenu(false);
                          setSceneMenuId(null);
                          setEditingSceneId(null);
                          setConfirmDeleteId(null);
                        }}
                      >
                        {s.name}
                      </div>
                    )}

                    {sceneMenuId === s.id && (
                      <div
                        className="absolute top-0 right-0 mt-8 mr-2 w-32 bg-[#222] border border-[#444] rounded shadow-xl z-[60] py-1"
                        onClick={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <button
                          className="w-full text-left px-3 py-2 text-xs hover:bg-[#333] text-[#ddd] flex items-center space-x-2"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingSceneId(s.id);
                            setSceneMenuId(null);
                          }}
                        >
                          <Pencil size={14} /> <span>Rename</span>
                        </button>
                        {scenes.length > 1 &&
                          (confirmDeleteId === s.id ? (
                            <button
                              className="w-full text-left px-3 py-2 text-xs bg-red-600 hover:bg-red-500 text-white flex items-center space-x-2 border-t border-[#444] mt-1 pt-1"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteScene(s.id);
                                setSceneMenuId(null);
                                setConfirmDeleteId(null);
                              }}
                            >
                              <Trash2 size={14} /> <span>Confirm?</span>
                            </button>
                          ) : (
                            <button
                              className="w-full text-left px-3 py-2 text-xs hover:bg-red-500 hover:text-white text-red-500 flex items-center space-x-2 border-t border-[#444] mt-1 pt-1"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteId(s.id);
                              }}
                            >
                              <Trash2 size={14} /> <span>Delete</span>
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
          )}
        </div>
      </div>
      <div className="relative z-20 flex space-x-2 items-center shrink-0">
        <AddObjectButton
          onOpen={onOpenAddObjectMenu}
          open={showAddObjectMenu}
          onClose={() => setShowAddObjectMenu(false)}
          onAddCube={() => { setShowAddObjectMenu(false); addObject(); }}
          onAddSprite={() => {
            setShowAddObjectMenu(false);
            if (onAddSprite) {
              onAddSprite();
            } else {
              setShowAssetSelector({ forNewObject: true });
            }
          }}
          onAddText={() => { setShowAddObjectMenu(false); if (onAddText) onAddText(); }}
          onAddUIControl={(kind) => { setShowAddObjectMenu(false); props.onAddUIControl?.(kind); }}
          onAddScript={() => { setShowAddObjectMenu(false); addScriptObject(); }}
          onAddScriptBlocks={() => { setShowAddObjectMenu(false); if (addScriptBlocksObject) addScriptBlocksObject(); }}
          onAddNode={() => { setShowAddObjectMenu(false); if (onAddNode) onAddNode(); }}
          onAddLocalStorage={() => { setShowAddObjectMenu(false); if (onAddLocalStorage) onAddLocalStorage(); }}
          localStorageExists={localStorageExists}
          onAddClip={() => { setShowAddObjectMenu(false); if (onAddClip) onAddClip(); }}
          onAddScroll={() => { setShowAddObjectMenu(false); if (onAddScroll) onAddScroll(); }}
          onAddGrid={() => { setShowAddObjectMenu(false); if (onAddGrid) onAddGrid(); }}
          onAddParallax={() => { setShowAddObjectMenu(false); if (onAddParallax) onAddParallax(); }}
          onAddTilemap={() => { setShowAddObjectMenu(false); if (onAddTilemap) onAddTilemap(); }}
          onAddJoystick={() => { setShowAddObjectMenu(false); if (onAddJoystick) onAddJoystick(); }}
          onAddBar={() => { setShowAddObjectMenu(false); if (onAddBar) onAddBar(); }}
          onAddHpBar={() => { setShowAddObjectMenu(false); if (onAddHpBar) onAddHpBar(); }}
          onAddSceneInstance={(sceneId) => { setShowAddObjectMenu(false); if (onAddSceneInstance) onAddSceneInstance(sceneId); }}
          sceneInstanceScenes={sceneInstanceScenes}
          destination={addDestination}
          onDestinationChange={setAddDestination}
          childTargetLabel={addChildTargetName}
        />
        {/* TOOLBOX (v1.5.13) — alat bantu (cth. Get Offset Camera). */}
        {props.onOpenTools && <ToolsButton onOpen={props.onOpenTools} />}
        <div className="flex space-x-1 mr-4 bg-[#1e1e1e] p-0.5 rounded">
          <button data-tutorial="run-button"
            onClick={() => handleRun("run")}
            className="px-2 py-0.5 rounded text-[10px] font-bold tracking-wider flex items-center space-x-1 transition-colors hover:bg-[#333] text-[#aaa]"
            title="Play like export — runs the REAL export package (1:1 with Export). ESC or Back to exit."
          >
            <Play size={10} fill="currentColor" />
            <span>RUN</span>
          </button>
          <button
            onClick={() => handleRun("debugrun")}
            className="px-2 py-0.5 rounded text-[10px] font-bold tracking-wider flex items-center space-x-1 transition-colors hover:bg-[#333] text-[#aaa]"
            title="Run in-editor with Debug Console (fast iteration)"
          >
            <BugIcon size={10} />
            <span>DEBUG RUN</span>
          </button>
        </div>
        <button
          onClick={() => setIsPanelOpen(!isPanelOpen)}
          className="p-1 px-3 bg-[#3a3a3a] hover:bg-[#4a4a4a] text-[10px] font-semibold rounded text-[#e0e0e0] border border-[#1a1a1a] active:scale-95 transition-transform"
        >
          {isPanelOpen ? "Hide Panel" : "Show Panel"}
        </button>
      </div>
      {/* Teamwork — RoomModal popup (opened from the "Collaborate" menu
          item inside the 3-dot dropdown). Same popup as before.
          HIDDEN bila COLLAB_ENABLED=false. */}
      {COLLAB_ENABLED && <RoomModal open={collabModalOpen} onOpenChange={setCollabModalOpen} defaultMode="host" />}
      {/* Chat popup — opened from the teamwork dropdown's "Chat" item
          HIDDEN bila COLLAB_ENABLED=false. */}
      {COLLAB_ENABLED && <ChatPopup open={chatPopupOpen} onClose={() => setChatPopupOpen(false)} />}
    </div>
  );
}

const GRID_SNAP_DEFAULT = 10;

/**
 * SnapValueInput — pixel increment input for Grid Snap.
 *
 * Allows an EMPTY field while typing (the user can clear "10" and type a new
 * value without it snapping back). Commits only valid numbers > 0; on blur
 * with empty/invalid text it reverts to the last committed value.
 */
function SnapValueInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [text, setText] = React.useState(String(value));
  const [focused, setFocused] = React.useState(false);

  // Show the user's in-progress text only while focused; otherwise mirror the
  // committed value. No effect needed — this avoids the setState-in-effect lint.
  const display = focused ? text : String(value);

  return (
    <input
      type="text"
      inputMode="numeric"
      value={display}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        const v = Number(raw);
        if (raw !== "" && Number.isFinite(v) && v > 0) onChange(Math.round(v));
      }}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        const v = Number(text);
        if (text === "" || !Number.isFinite(v) || v <= 0) {
          setText(String(value)); // revert empty/invalid to last committed
        } else {
          onChange(Math.round(v));
        }
      }}
      className="w-12 bg-[#1a1a1a] border border-[#3a3a3a] rounded text-[#e0e0e0] text-[11px] px-1.5 py-0.5 focus:outline-none focus:border-[#4a90e2] font-mono"
      title="Snap increment in pixels"
    />
  );
}
