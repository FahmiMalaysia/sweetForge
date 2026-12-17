"use client";

import React, { useMemo, useState, useEffect } from "react";
import {
  Plus,
  Settings,
  Search,
  Folder,
  MoreVertical,
  ExternalLink,
  Edit3,
  Trash2,
  Calendar,
  Clock,
  Code2,
  Download,
  LogIn,
  Menu,
  Compass,
  Upload,
  User,
  Play,
  Wrench,
  Bell,
  Smartphone,
} from "lucide-react";
import { t, useLanguage } from "@/lib/i18n";
import { HomeSettingsModal } from "./HomeSettingsModal";
import { NewProjectModal } from "./NewProjectModal";
import { RenameProjectModal } from "./RenameProjectModal";
import { DeleteConfirmModal } from "./DeleteConfirmModal";
import { PublishProjectModal, PublishMetaInput } from "./PublishProjectModal";
import { RoomModal } from "../teamwork/RoomModal";
import { LoadingBar } from "../teamwork/LoadingBar";
import { ExplorerView } from "../explorer/ExplorerView";
import { usePollWhileVisible } from "@/lib/usePollWhileVisible";
import { AccountView } from "./AccountView";
import { ToolView } from "./ToolView";
import { InboxView } from "./InboxView";
import { GiftPopup } from "./GiftPopup";
import { useConnectionState } from "@/lib/teamwork/hooks";
import { COLLAB_ENABLED, HOME_SIDE_MENU_ENABLED, HOME_SIDE_NAV_OTHER_PAGES_ENABLED, GIFT_BUTTON_ENABLED, PUBLISH_UI_ENABLED } from "@/lib/featureFlags";
import { getLocalPublishedMeta } from "@/lib/publishStorage";
import { useServerActive } from "@/lib/useServerActive";
import { getCachedHasClaimable, refreshGiftStatus } from "@/lib/tokenStorage";
import { APP_VERSION } from "@/lib/appVersion";

// Web penukar ZIP export -> APK (cloud). Override dengan env
// NEXT_PUBLIC_APK_CONVERTER_URL bila deploy ke URL lain.
const APK_CONVERTER_URL =
  process.env.NEXT_PUBLIC_APK_CONVERTER_URL || "https://apk-converter.vercel.app/apk";

export interface HomeProject {
  id: string;
  name: string;
  updatedAt?: number;
  createdAt?: number;
  size?: number;
  published?: boolean;
  publishedAt?: number;
}

interface ProjectHomeProps {
  projects: HomeProject[];
  loading?: boolean;
  onCreateProject: (name: string) => Promise<void> | void;
  onOpenProject: (id: string) => void;
  onRenameProject: (id: string, name: string) => Promise<void> | void;
  onDeleteProject: (id: string) => Promise<void> | void;
  onExportPackage?: (id: string) => void;
  onExportWeb?: (id: string) => void;
  onPlayExportInEditor?: (id: string) => void;
  onImportProject?: () => void;
  onPublishProject?: (id: string, meta: PublishMetaInput, zipBlob: Blob) => Promise<void>;
}

/**
 * SweetForge — matches the engine editor palette exactly.
 * #1e1e1e base · #282828 panels · #333 buttons · #4a90e2 accent
 */
export function ProjectHome({
  projects,
  loading = false,
  onCreateProject,
  onOpenProject,
  onRenameProject,
  onDeleteProject,
  onExportPackage,
  onExportWeb,
  onPlayExportInEditor,
  onImportProject,
  onPublishProject,
}: ProjectHomeProps) {
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [projectToRename, setProjectToRename] = useState<HomeProject | null>(null);
  const [projectToDelete, setProjectToDelete] = useState<HomeProject | null>(null);
  const [projectToPublish, setProjectToPublish] = useState<HomeProject | null>(null);
  /** Last-published meta for projectToPublish (loaded from localStorage when
   *  the publish modal opens). When non-null, PublishProjectModal opens in
   *  "Update" mode and pre-fills all fields + auto-increments the version. */
  const [publishExistingMeta, setPublishExistingMeta] = useState<PublishMetaInput | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"updated" | "name" | "created">("updated");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  // APK Converter (web) — buka DALAM app (fullscreen iframe view), bukan tab baharu.
  const [apkConverterOpen, setApkConverterOpen] = useState(false);
  const [showCreateMenu, setShowCreateMenu] = useState(false);

  // Side panel: hamburger menu with Create/Explore tabs.
  const [sidePanelOpen, setSidePanelOpen] = useState(false);
  // "explore" = show ExplorerView full-screen web viewer.
  // "account" = show AccountView full-screen.
  const [activeSection, setActiveSection] = useState<"create" | "explore" | "account" | "tool" | "inbox">("create");

  // Teamwork modal — client modal opens from the header button (client-only:
  // hosting happens inside the editor, never from the homepage).
  const [clientModalOpen, setClientModalOpen] = useState(false);
  // True when the user has clicked "Join as client" and we're waiting
  // for the host to appear. Cleared automatically when connState transitions
  // out of "connecting".
  const [clientJoinInitiated, setClientJoinInitiated] = useState(false);

  // Gift popup + red dot indicator state
  const [giftPopupOpen, setGiftPopupOpen] = useState(false);
  const [hasClaimableGift, setHasClaimableGift] = useState(false);

  // Force re-render on language change
  useLanguage();

  // On mount: load cached gift status + refresh from server
  useEffect(() => {
    // Load cached value first (instant)
    setHasClaimableGift(getCachedHasClaimable());
    // Then poll server for fresh status
    refreshGiftStatus().then(setHasClaimableGift);
  }, []);

  // Gift red-dot: refresh every 5 min, only while the tab is visible (was 60s always).
  usePollWhileVisible(async () => {
    setHasClaimableGift(await refreshGiftStatus());
  }, 300_000);

  // After closing gift popup, refresh status (red dot may disappear if all claimed)
  const handleGiftPopupClose = () => {
    setGiftPopupOpen(false);
    refreshGiftStatus().then(setHasClaimableGift);
  };

  const connState = useConnectionState();
  // Derive "are we currently showing the loading overlay?" purely from
  // observable state — no setState-in-effect needed.
  const clientConnecting = clientJoinInitiated && connState === "connecting";

  // Server-active gate: drives visibility of the hamburger menu (top-left)
  // and the Publish entry inside each project's 3-dot dropdown. The result
  // is cached in localStorage for 24h, so opening the app on a new day
  // does NOT trigger a network check.
  const { active: serverActive } = useServerActive();

  const filteredAndSortedProjects = useMemo(() => {
    return projects
      .filter((p) => p.name.toLowerCase().includes(searchQuery.toLowerCase().trim()))
      .sort((a, b) => {
        if (sortBy === "name") return a.name.localeCompare(b.name);
        if (sortBy === "created") {
          return (new Date(b.createdAt || 0).getTime() || 0) - (new Date(a.createdAt || 0).getTime() || 0);
        }
        return (new Date(b.updatedAt || 0).getTime() || 0) - (new Date(a.updatedAt || 0).getTime() || 0);
      });
  }, [projects, searchQuery, sortBy]);

  const formatDate = (dateVal?: string | number) => {
    if (!dateVal) return "—";
    try {
      const date = new Date(dateVal);
      if (isNaN(date.getTime())) return String(dateVal);
      return new Intl.DateTimeFormat("en-US", {
        month: "short", day: "numeric", year: "numeric",
        hour: "2-digit", minute: "2-digit",
      }).format(date);
    } catch { return String(dateVal); }
  };

  /** Open the publish modal. If the project has been published before (locally
   *  recorded in localStorage), pre-load the previous meta so the modal opens
   *  in "Update" mode with all fields pre-filled and version auto-incremented. */
  const openPublishModal = (project: HomeProject) => {
    const existing = getLocalPublishedMeta(project.id);
    if (existing) {
      // Convert PublishMeta → PublishMetaInput shape (they overlap exactly).
      setPublishExistingMeta({
        title: existing.title,
        tagline: existing.tagline,
        description: existing.description,
        version: existing.version,
        developer: existing.developer,
        headerImage: existing.headerImage,
        heroImage: existing.heroImage,
        screenshots: existing.screenshots,
        tags: existing.tags,
      });
    } else {
      setPublishExistingMeta(null);
    }
    setProjectToPublish(project);
  };

  return (
    <div className="relative min-h-screen bg-[#222] text-[#ccc] flex flex-col font-sans text-[11px] overflow-x-hidden">
      {/* Header — flat, no gradient, no shadow, sharp corners */}
      <header className="relative z-30 sticky top-0 border-b border-[#3a3a3a] bg-[#262626] px-4 sm:px-6 py-2">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            {/* Hamburger menu — three horizontal lines on the left.
                HIDDEN: disabled via HOME_SIDE_MENU_ENABLED feature flag
                (juga gate pada serverActive bila di-enable semula).
                Bila hidden, tiada placeholder, tiada disabled state. */}
            {HOME_SIDE_MENU_ENABLED && (
              <button
                type="button"
                onClick={() => setSidePanelOpen(!sidePanelOpen)}
                className="p-1.5 hover:bg-[#333] text-[#999] hover:text-[#ccc] transition-colors"
                title="Menu"
              >
                <Menu className="w-4 h-4" />
              </button>
            )}
            {/* Brand: Sweet / SweetPancake — logo app + flat color, no glow */}
            <img
              src="/sweetforge-logo.png"
              alt=""
              className="w-7 h-7 object-contain"
            />
            <h1 className="text-xs font-bold text-white tracking-tight uppercase flex items-center gap-1.5">
              Sweet
              <span className="text-[#444]">/</span>
              <span className="text-[10px] font-normal text-[#888] normal-case tracking-wide" style={{ fontFamily: "var(--font-montserrat)" }}>SweetPancake</span>
            </h1>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Settings — icon-only ghost button (tertiary) */}
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="p-1.5 hover:bg-[#333] text-[#777] hover:text-[#ccc] transition-colors"
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>

            {/* Gift button — image icon, no text. Red dot if claimable rewards.
                HIDDEN sebab user belum ada server — bila dah ada, tukar
                GIFT_BUTTON_ENABLED ke true di featureFlags.ts. */}
            {GIFT_BUTTON_ENABLED && (
            <button
              type="button"
              onClick={() => setGiftPopupOpen(true)}
              className="relative p-1.5 hover:bg-[#333] transition-colors"
              title="Rewards"
            >
              <img
                src="/gift-icon.png"
                alt=""
                className="w-5 h-5 object-contain"
                style={{ filter: "brightness(0.95)" }}
              />
              {hasClaimableGift && (
                <span
                  className="absolute top-0.5 right-0.5 w-2 h-2 bg-[#ff4444] rounded-full border border-[#1e1e1e]"
                />
              )}
            </button>
            )}

            {/* Join as Client — flat outline button, sharp corners
                HIDDEN bila COLLAB_ENABLED=false (sistem kerja sama belum matang). */}
            {COLLAB_ENABLED && (
            <button
              type="button"
              onClick={() => setClientModalOpen(true)}
              className="px-2.5 py-1 border border-[#3a3a3a] hover:border-[#4a90e2] hover:bg-[#1a2a3a] text-[#888] hover:text-[#7ab4ff] text-[10px] font-semibold flex items-center gap-1.5 transition-colors"
              title="Join a shared project as a client (preview only)"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Join as Client</span>
              <span className="sm:hidden">Client</span>
            </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowCreateMenu(!showCreateMenu)}
                className="px-3 py-1 bg-[#4a90e2] hover:bg-[#5ba0f2] text-white text-[10px] font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New</span>
              </button>
              {showCreateMenu && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setShowCreateMenu(false)} />
                  <div className="absolute right-0 top-7 z-20 w-32 bg-[#1f1f1f] border border-[#3a3a3a] py-0.5 text-[10px] text-[#d0d0d0]">
                    <button type="button" onClick={() => { setShowCreateMenu(false); setIsNewModalOpen(true); }}
                      className="w-full text-left px-2 py-1.5 hover:bg-[#333] flex items-center gap-1.5">
                      <Plus className="w-3 h-3 text-[#888]" /> {t("home.create_new")}
                    </button>
                    {onImportProject && (
                      <button type="button" onClick={() => { setShowCreateMenu(false); onImportProject(); }}
                        className="w-full text-left px-2 py-1.5 hover:bg-[#333] flex items-center gap-1.5">
                        <Download className="w-3 h-3 text-[#888]" /> {t("home.import")}
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 flex flex-col">
        {projects.length > 0 && (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-[#1a1a1a]">
            <div className="relative flex-1 max-w-md">
              <Search className="w-3.5 h-3.5 text-[#666] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search projects…"
                className="w-full pl-7 pr-3 py-1.5 bg-[#262626] border border-[#3a3a3a] text-[11px] text-[#ccc] placeholder-[#666] focus:outline-none focus:border-[#4a90e2] transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-[#666] hover:text-[#ccc]"
                >
                  clear
                </button>
              )}
            </div>

            {/* Sort (Modified/Name/Created) and Grid/List view toggles REMOVED
                (user request) — projects stay sorted by last modified, grid
                view is the default. Search is the only toolbar control. */}
          </div>
        )}

        {loading ? (
          <div className="flex h-48 items-center justify-center text-[10px] text-[#666]">Loading…</div>
        ) : filteredAndSortedProjects.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-10 my-6 bg-[#1a1a1a] text-center max-w-md mx-auto w-full border border-[#3a3a3a] relative">
            <div className="relative z-10">
              {searchQuery ? (
                <>
                  <Folder className="w-10 h-10 text-[#555] mb-3 mx-auto" />
                  <h3 className="text-sm font-bold text-[#aaa]">No matching projects</h3>
                  <p className="text-[10px] text-[#666] mt-1 mb-4 max-w-xs leading-relaxed">
                    Nothing matched "{searchQuery}".
                  </p>
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="px-4 py-2 bg-[#333] hover:bg-[#444] text-[11px] text-[#ccc] transition-colors"
                  >
                    Clear filter
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsNewModalOpen(true)}
                  className="px-5 py-2 bg-[#4a90e2] hover:bg-[#5ba0f2] text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  New project
                </button>
              )}
            </div>
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            {filteredAndSortedProjects.map((project) => (
              <div
                key={project.id}
                className={`group bg-[#2c2c2c] border border-[#3a3a3a] hover:border-[#555] transition-colors p-3.5 flex flex-col justify-between relative ${
                  activeMenuId === project.id ? "z-30" : "z-0"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Code2 className="w-3.5 h-3.5 text-[#666] shrink-0" />
                      <h2
                        onClick={() => onOpenProject(project.id)}
                        className="text-xs font-bold text-[#e0e0e0] hover:text-[#4a90e2] cursor-pointer truncate transition-colors"
                        title={project.name}
                      >
                        {project.name}
                      </h2>
                    </div>

                    <div className="relative shrink-0">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setActiveMenuId(activeMenuId === project.id ? null : project.id); }}
                        className="p-1 text-[#666] hover:text-[#ccc] hover:bg-[#333] transition-colors"
                        aria-label="Actions"
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>

                      {activeMenuId === project.id && (
                        <>
                          <div className="fixed inset-0 z-30" onClick={() => setActiveMenuId(null)} />
                          <div className="absolute right-0 top-6 z-40 w-32 bg-[#1f1f1f] border border-[#3a3a3a] py-0.5 text-[10px] text-[#d0d0d0]">
                            <button type="button" onClick={() => { setActiveMenuId(null); onPlayExportInEditor?.(project.id); }}
                              className="w-full text-left px-2 py-1.5 hover:bg-[#333] flex items-center gap-1.5 text-[#4a90e2]">
                              <Play size={12} fill="currentColor" /> Play (Export)
                            </button>
                            <div className="my-0.5 border-t border-[#333]" />
                            <button type="button" onClick={() => { setActiveMenuId(null); setProjectToRename(project); }}
                              className="w-full text-left px-2 py-1.5 hover:bg-[#333] flex items-center gap-1.5">
                              <Edit3 className="w-3 h-3 text-[#888]" /> Rename
                            </button>
                            <div className="my-0.5 border-t border-[#333]" />
                            <button type="button" onClick={() => { setActiveMenuId(null); onExportPackage?.(project.id); }}
                              className="w-full text-left px-2 py-1.5 hover:bg-[#333] flex items-center gap-1.5">
                              <Download className="w-3 h-3 text-[#888]" /> {t("home.export_package")}
                            </button>
                            <button type="button" onClick={() => { setActiveMenuId(null); onExportWeb?.(project.id); }}
                              className="w-full text-left px-2 py-1.5 hover:bg-[#333] flex items-center gap-1.5">
                              <Download className="w-3 h-3 text-[#888]" /> {t("home.export_web")}
                            </button>
                            <button type="button" onClick={() => { setActiveMenuId(null); setApkConverterOpen(true); }}
                              className="w-full text-left px-2 py-1.5 hover:bg-[#333] flex items-center gap-1.5">
                              <Smartphone className="w-3 h-3 text-[#888]" /> {t("home.convert_apk")}
                            </button>
                            {/* Publish entry — visible bila server storage aktif. */}
                            {PUBLISH_UI_ENABLED && serverActive && (
                              <button type="button" onClick={() => { setActiveMenuId(null); openPublishModal(project); }}
                                className="w-full text-left px-2 py-1.5 hover:bg-[#333] flex items-center gap-1.5 text-[#2da04a]">
                                <Upload className="w-3 h-3" /> {project.published ? "Update" : "Publish"}
                              </button>
                            )}
                            <div className="my-0.5 border-t border-[#333]" />
                            <button type="button" onClick={() => { setActiveMenuId(null); setProjectToDelete(project); }}
                              className="w-full text-left px-2 py-1.5 hover:bg-red-500/20 text-red-400 flex items-center gap-1.5">
                              <Trash2 className="w-3 h-3" /> Delete
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="space-y-0.5 mt-1">
                    <div className="flex items-center gap-1.5 text-[10px] text-[#666]">
                      <Clock className="w-3 h-3" /> {formatDate(project.updatedAt)}
                    </div>
                    {project.createdAt && (
                      <div className="flex items-center gap-1.5 text-[10px] text-[#555]">
                        <Calendar className="w-3 h-3" /> {formatDate(project.createdAt)}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-3 pt-2 flex items-center justify-end border-t border-[#1a1a1a]">
                  <button type="button" onClick={() => onOpenProject(project.id)}
                    className="px-2 py-1 bg-[#3a3a3a] hover:bg-[#4a4a4a] text-[#ccc] text-[10px] font-semibold inline-flex items-center gap-1 transition-colors">
                    Open <ExternalLink className="w-2.5 h-2.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-[#2c2c2c] border border-[#3a3a3a]">
            {filteredAndSortedProjects.map((project, i) => (
              <div
                key={project.id}
                className={`p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 hover:bg-[#333]/30 transition-colors ${i > 0 ? "border-t border-[#1a1a1a]" : ""}`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Code2 className="w-3.5 h-3.5 text-[#666] shrink-0" />
                  <div className="min-w-0">
                    <h2 onClick={() => onOpenProject(project.id)}
                      className="text-xs font-bold text-[#e0e0e0] hover:text-[#4a90e2] cursor-pointer truncate transition-colors"
                      title={project.name}>
                      {project.name}
                    </h2>
                    <div className="flex items-center gap-2 text-[10px] text-[#666] mt-0.5">
                      <span>{formatDate(project.updatedAt)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 self-end sm:self-auto shrink-0">
                  <button type="button" onClick={() => onOpenProject(project.id)}
                    className="px-2 py-1 bg-[#3a3a3a] hover:bg-[#4a4a4a] text-[#ccc] text-[10px] font-semibold inline-flex items-center gap-1 transition-colors">
                    Open <ExternalLink className="w-2.5 h-2.5" />
                  </button>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setActiveMenuId(activeMenuId === project.id ? null : project.id); }}
                      className="p-1 text-[#666] hover:text-[#ccc] hover:bg-[#333] transition-colors"
                      aria-label="Actions"
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>

                    {activeMenuId === project.id && (
                      <>
                        <div className="fixed inset-0 z-30" onClick={() => setActiveMenuId(null)} />
                        <div className="absolute right-0 top-6 z-40 w-32 bg-[#1f1f1f] border border-[#3a3a3a] py-0.5 text-[10px] text-[#d0d0d0]">
                          <button type="button" onClick={() => { setActiveMenuId(null); setProjectToRename(project); }}
                            className="w-full text-left px-2 py-1.5 hover:bg-[#333] flex items-center gap-1.5">
                            <Edit3 className="w-3 h-3 text-[#888]" /> Rename
                          </button>
                          <div className="my-0.5 border-t border-[#333]" />
                          <button type="button" onClick={() => { setActiveMenuId(null); onExportPackage?.(project.id); }}
                            className="w-full text-left px-2 py-1.5 hover:bg-[#333] flex items-center gap-1.5">
                            <Download className="w-3 h-3 text-[#888]" /> {t("home.export_package")}
                          </button>
                          <button type="button" onClick={() => { setActiveMenuId(null); onExportWeb?.(project.id); }}
                            className="w-full text-left px-2 py-1.5 hover:bg-[#333] flex items-center gap-1.5">
                            <Download className="w-3 h-3 text-[#888]" /> {t("home.export_web")}
                          </button>
                          <button type="button" onClick={() => { setActiveMenuId(null); setApkConverterOpen(true); }}
                            className="w-full text-left px-2 py-1.5 hover:bg-[#333] flex items-center gap-1.5">
                            <Smartphone className="w-3 h-3 text-[#888]" /> {t("home.convert_apk")}
                          </button>
                          {/* Publish entry — visible bila server storage aktif. */}
                          {PUBLISH_UI_ENABLED && serverActive && (
                            <button type="button" onClick={() => { setActiveMenuId(null); openPublishModal(project); }}
                              className="w-full text-left px-2 py-1.5 hover:bg-[#333] flex items-center gap-1.5 text-[#2da04a]">
                              <Upload className="w-3 h-3" /> {project.published ? "Update" : "Publish"}
                            </button>
                          )}
                          <div className="my-0.5 border-t border-[#333]" />
                          <button type="button" onClick={() => { setActiveMenuId(null); setProjectToDelete(project); }}
                            className="w-full text-left px-2 py-1.5 hover:bg-red-500/20 text-red-400 flex items-center gap-1.5">
                            <Trash2 className="w-3 h-3" /> Delete
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <NewProjectModal isOpen={isNewModalOpen} onClose={() => setIsNewModalOpen(false)} onCreate={onCreateProject} />
      <RenameProjectModal isOpen={!!projectToRename} project={projectToRename} onClose={() => setProjectToRename(null)} onRename={onRenameProject} />
      <DeleteConfirmModal isOpen={!!projectToDelete} project={projectToDelete} onClose={() => setProjectToDelete(null)} onConfirm={onDeleteProject} />
      <HomeSettingsModal open={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
      <PublishProjectModal
        isOpen={!!projectToPublish}
        project={projectToPublish}
        publishedMeta={publishExistingMeta}
        onClose={() => {
          setProjectToPublish(null);
          setPublishExistingMeta(null);
        }}
        onPublish={async (meta, zipBlob) => {
          if (!projectToPublish) return;
          if (onPublishProject) {
            await onPublishProject(projectToPublish.id, meta, zipBlob);
          }
        }}
      />

      {/* Side Panel — hamburger menu drawer with Create/Explore */}
      {sidePanelOpen && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-40 bg-black/60 transition-opacity"
            onClick={() => setSidePanelOpen(false)}
          />
          {/* Drawer */}
          <div className="fixed left-0 top-0 bottom-0 z-50 w-64 bg-[#1a1a1a] border-r border-[#2a2a2a] flex flex-col shadow-2xl animate-in slide-in-from-left duration-200">
            {/* Drawer header — no close button (backdrop click or selecting a tab closes) */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#2a2a2a]">
              <h2 className="text-xs font-bold text-[#e0e0e0] uppercase tracking-wider">Sweet</h2>
            </div>

            {/* Navigation items */}
            <nav className="flex-1 py-2">
              {/* Create */}
              <button
                type="button"
                onClick={() => { setActiveSection("create"); setSidePanelOpen(false); }}
                className={`w-full flex items-center gap-3 px-4 py-3 text-[11px] font-semibold transition-colors ${
                  activeSection === "create"
                    ? "bg-[#4a90e2]/15 text-[#4a90e2] border-r-2 border-[#4a90e2]"
                    : "text-[#aaa] hover:bg-[#262626] hover:text-[#ccc]"
                }`}
              >
                <Code2 className="w-4 h-4" />
                <span>Create</span>
              </button>

              {/* Explore */}
              {HOME_SIDE_NAV_OTHER_PAGES_ENABLED && (
              <button
                type="button"
                onClick={() => { setActiveSection("explore"); setSidePanelOpen(false); }}
                className={`w-full flex items-center gap-3 px-4 py-3 text-[11px] font-semibold transition-colors ${
                  activeSection === "explore"
                    ? "bg-[#4a90e2]/15 text-[#4a90e2] border-r-2 border-[#4a90e2]"
                    : "text-[#aaa] hover:bg-[#262626] hover:text-[#ccc]"
                }`}
              >
                <Compass className="w-4 h-4" />
                <span>Explore</span>
              </button>
              )}

              {/* Account */}
              {HOME_SIDE_NAV_OTHER_PAGES_ENABLED && (
              <button
                type="button"
                onClick={() => { setActiveSection("account"); setSidePanelOpen(false); }}
                className={`w-full flex items-center gap-3 px-4 py-3 text-[11px] font-semibold transition-colors ${
                  activeSection === "account"
                    ? "bg-[#4a90e2]/15 text-[#4a90e2] border-r-2 border-[#4a90e2]"
                    : "text-[#aaa] hover:bg-[#262626] hover:text-[#ccc]"
                }`}
              >
                <User className="w-4 h-4" />
                <span>Account</span>
              </button>
              )}

              {/* Tool — Ads/Marketing tool for developers */}
              {HOME_SIDE_NAV_OTHER_PAGES_ENABLED && (
              <button
                type="button"
                onClick={() => { setActiveSection("tool"); setSidePanelOpen(false); }}
                className={`w-full flex items-center gap-3 px-4 py-3 text-[11px] font-semibold transition-colors ${
                  activeSection === "tool"
                    ? "bg-[#4a90e2]/15 text-[#4a90e2] border-r-2 border-[#4a90e2]"
                    : "text-[#aaa] hover:bg-[#262626] hover:text-[#ccc]"
                }`}
              >
                <Wrench className="w-4 h-4" />
                <span>Tool</span>
              </button>
              )}

              {/* Inbox — Notifications */}
              {HOME_SIDE_NAV_OTHER_PAGES_ENABLED && (
              <button
                type="button"
                onClick={() => { setActiveSection("inbox"); setSidePanelOpen(false); }}
                className={`w-full flex items-center gap-3 px-4 py-3 text-[11px] font-semibold transition-colors ${
                  activeSection === "inbox"
                    ? "bg-[#4a90e2]/15 text-[#4a90e2] border-r-2 border-[#4a90e2]"
                    : "text-[#aaa] hover:bg-[#262626] hover:text-[#ccc]"
                }`}
              >
                <Bell className="w-4 h-4" />
                <span>Inbox</span>
              </button>
              )}
            </nav>

            {/* Drawer footer */}
            <div className="px-4 py-3 border-t border-[#2a2a2a] text-[9px] text-[#555]">
              <p>Explore: Community &amp; Templates</p>
              <p className="mt-0.5">Server-based content</p>
            </div>
          </div>
        </>
      )}

      {/* Explorer — native full-screen game browser (offline-first, fetches list when online) */}
      {activeSection === "explore" && (
        <ExplorerView onBack={() => setActiveSection("create")} />
      )}

      {/* Account — native full-screen account management */}
      {activeSection === "account" && (
        <div className="fixed inset-0 z-50 bg-[#1e1e1e] flex flex-col">
          <div className="flex items-center gap-3 px-4 py-3 border-b border-[#2a2a2a] bg-[#262626]">
            <button
              onClick={() => setActiveSection("create")}
              className="p-1.5 rounded hover:bg-[#333] text-[#999] hover:text-[#ccc] transition-colors"
              title="Back"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
            </button>
            <h2 className="text-xs font-bold text-[#e0e0e0] uppercase tracking-wider flex items-center gap-1.5">
              <User className="w-3.5 h-3.5" /> Account
            </h2>
          </div>
          <AccountView onBack={() => setActiveSection("create")} />
        </div>
      )}

      {/* Tool — native Ads/Marketing tool */}
      {activeSection === "tool" && (
        <div className="fixed inset-0 z-50 bg-[#1e1e1e] flex flex-col">
          <div className="flex items-center gap-3 px-4 py-3 border-b border-[#2a2a2a] bg-[#262626]">
            <button
              onClick={() => setActiveSection("create")}
              className="p-1.5 rounded hover:bg-[#333] text-[#999] hover:text-[#ccc] transition-colors"
              title="Back"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
            </button>
            <h2 className="text-xs font-bold text-[#e0e0e0] uppercase tracking-wider flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5" /> Tool
            </h2>
          </div>
          <ToolView onBack={() => setActiveSection("create")} />
        </div>
      )}

      {/* Inbox — native Notifications */}
      {activeSection === "inbox" && (
        <div className="fixed inset-0 z-50 bg-[#1e1e1e] flex flex-col">
          <div className="flex items-center gap-3 px-4 py-3 border-b border-[#2a2a2a] bg-[#262626]">
            <button
              onClick={() => setActiveSection("create")}
              className="p-1.5 rounded hover:bg-[#333] text-[#999] hover:text-[#ccc] transition-colors"
              title="Back"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
            </button>
            <h2 className="text-xs font-bold text-[#e0e0e0] uppercase tracking-wider flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5" /> Inbox
            </h2>
          </div>
          <InboxView onBack={() => setActiveSection("create")} />
        </div>
      )}

      {/* APK Converter (web) — dibuka DALAM app sebagai fullscreen in-app
          view dengan iframe (tiada tab baharu). Susun atur header sama
          dengan AccountView / ToolView / InboxView. */}
      {apkConverterOpen && (
        <div className="fixed inset-0 z-50 bg-[#1e1e1e] flex flex-col">
          <div className="flex items-center gap-3 px-4 py-3 border-b border-[#2a2a2a] bg-[#262626]">
            <button
              onClick={() => setApkConverterOpen(false)}
              className="p-1.5 rounded hover:bg-[#333] text-[#999] hover:text-[#ccc] transition-colors"
              title="Back"
              aria-label="Back"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
            </button>
            <h2 className="text-xs font-bold text-[#e0e0e0] uppercase tracking-wider flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5" /> {t("home.convert_apk")}
            </h2>
            <a
              href={APK_CONVERTER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-auto p-1.5 rounded hover:bg-[#333] text-[#999] hover:text-[#ccc] transition-colors"
              title="Open in new tab (fallback)"
              aria-label="Open in new tab"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
          <iframe
            src={APK_CONVERTER_URL}
            title="APK Converter"
            className="flex-1 w-full border-0 bg-white"
          />
        </div>
      )}


      {/* Teamwork — Client modal (opened from header button). Homepage is
          client-only: hosting happens inside the editor.
          HIDDEN bila COLLAB_ENABLED=false. */}
      {COLLAB_ENABLED && (
      <RoomModal
        open={clientModalOpen}
        onOpenChange={setClientModalOpen}
        defaultMode="client"
        onBusyChange={(b) => setClientJoinInitiated(b)}
      />
      )}

      {/* Loading overlay during client-mode connection attempt.
          Simple bar + "Loading" text. Sharp corners, no border.
          Auto-dismissed when connState becomes connected/error/idle. */}
      {COLLAB_ENABLED && clientConnecting && (
        <LoadingBar
          hint="Looking for host..."
          onCancel={() => {
            setClientModalOpen(false);
            setClientJoinInitiated(false);
            void import("@/lib/teamwork").then((m) => {
              m.getCollaborationManager().leaveRoom();
            });
          }}
        />
      )}

      {/* Gift popup — progress list + claim buttons.
          Red dot indicator driven by hasClaimableGift state. */}
      <GiftPopup open={giftPopupOpen} onClose={handleGiftPopupClose} />

      {/* Versi engine — text kecil kelabu, bawah kanan main menu.
          Nombor versi sahaja, format "(v1.2.3)", tiada teks lain.
          pointer-events-none supaya tak menggagu klik langsung. */}
      <div
        className="fixed bottom-1 right-2 z-[15] pointer-events-none select-none text-[9px] leading-none text-[#5a5a5a]"
        aria-hidden="true"
      >
        (v{APP_VERSION})
      </div>
    </div>
  );
}
