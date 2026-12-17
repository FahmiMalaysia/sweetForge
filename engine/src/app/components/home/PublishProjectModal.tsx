"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Upload,
  X,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  User,
} from "lucide-react";
import type { HomeProject } from "./ProjectHome";
import { getAuthToken, getUsername } from "@/lib/apiClient";

interface PublishProjectModalProps {
  isOpen: boolean;
  project: HomeProject | null;
  /** If provided, the modal opens in "Update" mode and pre-fills all fields
   *  from this previously-published meta. The button says "Update" instead of
   *  "Publish" and the version is auto-incremented on open. */
  publishedMeta?: PublishMetaInput | null;
  onClose: () => void;
  onPublish: (meta: PublishMetaInput, zipBlob: Blob) => Promise<void>;
}

export interface PublishMetaInput {
  title: string;
  tagline: string;
  description: string;
  version: string;
  developer: string;
  headerImage: string;
  heroImage: string;
  screenshots: string[];
  tags: string[];
}

type Phase = "idle" | "uploading" | "success" | "error";

const MAX_IMG_BYTES = 4 * 1024 * 1024; // 4MB per image

/** Bump the patch segment of an "X.Y.Z" version string (1.0.0 → 1.0.1). */
function bumpVersionString(version: string): string {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec((version || "").trim());
  if (!m) return "1.0.0";
  const major = parseInt(m[1], 10);
  const minor = parseInt(m[2], 10);
  const patch = parseInt(m[3], 10);
  return `${major}.${minor}.${patch + 1}`;
}

export function PublishProjectModal({
  isOpen,
  project,
  publishedMeta,
  onClose,
  onPublish,
}: PublishProjectModalProps) {
  const [title, setTitle] = useState("");
  const [tagline, setTagline] = useState("");
  const [description, setDescription] = useState("");
  const [version, setVersion] = useState("1.0.0");
  // Developer name — auto-filled from the logged-in account username.
  // Read-only: users can't rename themselves from here.
  const [developer, setDeveloper] = useState("Anonymous");
  const [tags, setTags] = useState("");
  // True auth check: only show the "login required" gate if there is no JWT token.
  const [needsLogin, setNeedsLogin] = useState(false);
  const [accountUsername, setAccountUsername] = useState<string | null>(null);

  // Single image slot (was 4 — grid took too much space and required scrolling).
  const [image, setImage] = useState<string>("");
  const [imgError, setImgError] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0); // 0..100
  const [errorMsg, setErrorMsg] = useState("");

  // True when this is a re-publish of an already-published project.
  const isUpdateMode = !!publishedMeta;

  // Resolve auth state on open. We use the JWT token (sweetforge:token) plus
  // the saved username (sweetforge:username) — NOT the legacy
  // `sweetforge:account` key, which is only written by the old local-storage
  // account flow and is empty for users who logged in via the server.
  // This was the root cause of the "account required to publish" bug: even
  // after a successful server login the modal would still show the gate
  // because it polled the wrong localStorage key.
  useEffect(() => {
    if (!isOpen || !project) return;
    const token = getAuthToken();
    const username = getUsername();
    setAccountUsername(username);
    setNeedsLogin(!token);
    if (!token) {
      setDeveloper("Anonymous");
    } else {
      setDeveloper(username || "Anonymous");
    }

    if (publishedMeta) {
      setTitle(publishedMeta.title || project.name || "");
      setTagline(publishedMeta.tagline || "");
      setDescription(publishedMeta.description || "");
      // Developer = saved account username, never the previously-published name.
      setDeveloper(username || publishedMeta.developer || "Anonymous");
      // Single image: reuse headerImage if present, otherwise first screenshot.
      const firstImage =
        publishedMeta.headerImage ||
        publishedMeta.heroImage ||
        (publishedMeta.screenshots?.[0] ?? "");
      setImage(firstImage);
      setImgError("");
      setTags((publishedMeta.tags || []).join(", "));
      setVersion(bumpVersionString(publishedMeta.version || "1.0.0"));
    } else {
      setTitle(project.name || "");
      setTagline("");
      setDescription("");
      setVersion("1.0.0");
      setDeveloper(username || "Anonymous");
      setTags("");
      setImage("");
      setImgError("");
    }
    setPhase("idle");
    setProgress(0);
    setErrorMsg("");
  }, [isOpen, project, publishedMeta]);

  if (!isOpen || !project) return null;

  // Validation: title + tagline + description + version + image + login.
  const canPublish =
    !needsLogin &&
    !!accountUsername &&
    title.trim().length > 0 &&
    tagline.trim().length > 0 &&
    description.trim().length > 0 &&
    /^\d+\.\d+\.\d+$/.test(version.trim()) &&
    image.length > 0 &&
    phase !== "uploading";

  function readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  async function handleImageSelect(file: File) {
    if (!file.type.startsWith("image/")) {
      setImgError("Must be an image file");
      return;
    }
    if (file.size > MAX_IMG_BYTES) {
      setImgError("Max 4MB");
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setImage(dataUrl);
      setImgError("");
    } catch {
      setImgError("Could not read file");
    }
  }

  function clearImage() {
    setImage("");
    setImgError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handlePublishClick() {
    if (!canPublish) return;
    setPhase("uploading");
    setProgress(0);
    setErrorMsg("");
    try {
      const { buildGamePackageZip } = await import("@/lib/gamePackageZip");
      const { blob } = await buildGamePackageZip(project as any);
      const meta: PublishMetaInput = {
        title: title.trim(),
        tagline: tagline.trim(),
        description: description.trim(),
        version: version.trim(),
        developer: developer.trim() || accountUsername || "Anonymous",
        // Backend still expects headerImage + heroImage + screenshots[].
        // Single-image UI → fill all three slots from the one image so the
        // published card always has artwork on every surface that reads it.
        headerImage: image,
        heroImage: image,
        screenshots: [],
        tags: tags.split(",").map((s) => s.trim()).filter(Boolean),
      };
      await onPublish(meta, blob);
      setPhase("success");
      setTimeout(() => {
        setPhase("idle");
        onClose();
      }, 1500);
    } catch (e) {
      setPhase("error");
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  }

  function handleClose() {
    if (phase === "uploading") return;
    setPhase("idle");
    setProgress(0);
    setErrorMsg("");
    onClose();
  }

  const progressPct = Math.round(progress * 100);

  return (
    <>
      {/* Top status bar — does NOT block the screen. */}
      {phase === "uploading" && (
        <div className="fixed top-0 left-0 right-0 z-[100] bg-[#1a4a2a] text-white text-[11px] font-semibold flex items-center gap-2 px-4 py-2 shadow-lg">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>{isUpdateMode ? "Updating" : "Publishing"} &quot;{title}&quot; — uploading zip ({progressPct}%)…</span>
          <div className="flex-1" />
          <div className="w-32 h-1.5 bg-white/20 overflow-hidden">
            <div
              className="h-full bg-white transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}
      {phase === "success" && (
        <div className="fixed top-0 left-0 right-0 z-[100] bg-[#2a6a3a] text-white text-[11px] font-semibold flex items-center gap-2 px-4 py-2 shadow-lg">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{isUpdateMode ? "Updated successfully!" : "Published successfully!"}</span>
        </div>
      )}
      {phase === "error" && (
        <div className="fixed top-0 left-0 right-0 z-[100] bg-[#6a2a2a] text-white text-[11px] font-semibold flex items-center gap-2 px-4 py-2 shadow-lg">
          <AlertCircle className="w-3.5 h-3.5" />
          <span>{isUpdateMode ? "Update failed" : "Publish failed"}: {errorMsg}</span>
        </div>
      )}

      {/* Modal — single screen, no internal scroll, low corner radius (1-2px). */}
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
        <div className="w-full max-w-md bg-[#1f1f1f] border border-[#3a3a3a] shadow-2xl flex flex-col max-h-[94vh]">
          {/* Header */}
          <div className="flex items-center justify-between px-3 py-2 border-b border-[#2a2a2a] shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              {isUpdateMode ? (
                <RefreshCw className="w-3.5 h-3.5 text-[#4a90e2] shrink-0" />
              ) : (
                <Upload className="w-3.5 h-3.5 text-[#4a90e2] shrink-0" />
              )}
              <h2 className="text-[11px] font-bold text-[#e0e0e0] uppercase tracking-wider truncate">
                {isUpdateMode ? "Update" : "Publish"} · {project.name}
              </h2>
              {isUpdateMode && (
                <span className="ml-1 text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 bg-[#4a90e2]/15 text-[#4a90e2]">
                  Update
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleClose}
              disabled={phase === "uploading"}
              className="p-1 hover:bg-[#333] text-[#666] hover:text-[#ccc] transition-colors disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
              aria-label="Close"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Body — single column, no scroll, compact spacing. */}
          <div className="p-3 space-y-2.5 flex-1 overflow-hidden">
            {/* Login gate — only shows when no JWT token. */}
            {needsLogin && (
              <div className="bg-[#2a1a1a] border border-[#4a2a2a] p-2 flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] text-red-300 font-semibold">Login required</p>
                  <p className="text-[10px] text-[#8a6a6a]">Sign in from Menu → Account first</p>
                </div>
              </div>
            )}

            {/* Image + title row — saves vertical space. */}
            <div className="flex gap-2.5">
              {/* Single image picker (was 4-grid). */}
              <div className="shrink-0">
                <input
                  ref={(el) => { fileInputRef.current = el; }}
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleImageSelect(file);
                  }}
                  className="hidden"
                />
                {image ? (
                  <div className="relative w-[80px] h-[80px] border border-[#444] overflow-hidden group">
                    <img src={image} alt="Cover" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={clearImage}
                      className="absolute top-0.5 right-0.5 p-0.5 bg-black/70 text-white hover:bg-black/90"
                      title="Remove"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                    <div className="absolute bottom-0 left-0 right-0 bg-black/70 text-white text-[8px] font-semibold uppercase tracking-wide text-center py-0.5">
                      Cover
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={`w-[80px] h-[80px] border-2 border-dashed flex flex-col items-center justify-center text-[#666] hover:text-[#999] hover:border-[#555] transition-colors ${
                      imgError ? "border-red-500/60" : "border-[#444]"
                    }`}
                  >
                    <ImageIcon className="w-3.5 h-3.5 mb-0.5" />
                    <span className="text-[9px]">Cover *</span>
                  </button>
                )}
              </div>

              {/* Title (right of image) */}
              <div className="flex-1 min-w-0 flex flex-col">
                <label className="block text-[9px] font-semibold text-[#888] uppercase tracking-wider mb-1">
                  Game Title *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="My Awesome Game"
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  className="w-full px-2 py-1.5 bg-[#262626] border border-[#3a3a3a] text-[11px] text-[#ddd] placeholder-[#666] focus:outline-none focus:border-[#4a90e2] transition-colors"
                />
                {imgError && (
                  <p className="text-[9px] text-red-400 mt-1">{imgError}</p>
                )}
              </div>
            </div>

            {/* Tagline */}
            <div>
              <label className="block text-[9px] font-semibold text-[#888] uppercase tracking-wider mb-1">
                Tagline * <span className="text-[#555] normal-case">(one-liner shown on cards)</span>
              </label>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="A short tagline shown under the title"
                maxLength={120}
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                className="w-full px-2 py-1.5 bg-[#262626] border border-[#3a3a3a] text-[11px] text-[#ddd] placeholder-[#666] focus:outline-none focus:border-[#4a90e2] transition-colors"
              />
            </div>

            {/* Description — short textarea (3 rows keeps modal compact). */}
            <div>
              <label className="block text-[9px] font-semibold text-[#888] uppercase tracking-wider mb-1">
                Description *
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What the game is about, features, controls."
                rows={3}
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                className="w-full px-2 py-1.5 bg-[#262626] border border-[#3a3a3a] text-[11px] text-[#ddd] placeholder-[#666] focus:outline-none focus:border-[#4a90e2] transition-colors resize-none"
              />
            </div>

            {/* Version + Developer (compact) */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[9px] font-semibold text-[#888] uppercase tracking-wider mb-1">
                  Version *
                </label>
                <input
                  type="text"
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  placeholder="1.0.0"
                  className="w-full px-2 py-1.5 bg-[#262626] border border-[#3a3a3a] text-[11px] text-[#ddd] placeholder-[#666] focus:outline-none focus:border-[#4a90e2] transition-colors"
                />
                {!/^\d+\.\d+\.\d+$/.test(version.trim()) && (
                  <p className="text-[9px] text-[#888] mt-0.5">Format: X.Y.Z</p>
                )}
              </div>
              <div>
                <label className="block text-[9px] font-semibold text-[#888] uppercase tracking-wider mb-1">
                  Developer
                </label>
                <div className="flex items-center gap-1 px-2 py-1.5 bg-[#1a1a1a] border border-[#3a3a3a] text-[11px] text-[#bbb] cursor-not-allowed">
                  <User className="w-3 h-3 text-[#4a90e2] shrink-0" />
                  <span className="truncate">{developer || "—"}</span>
                </div>
                <p className="text-[9px] text-[#555] mt-0.5">From your account</p>
              </div>
            </div>

            {/* Tags */}
            <div>
              <label className="block text-[9px] font-semibold text-[#888] uppercase tracking-wider mb-1">
                Tags <span className="text-[#555] normal-case">(comma-separated)</span>
              </label>
              <input
                type="text"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="action, retro, pixel"
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                className="w-full px-2 py-1.5 bg-[#262626] border border-[#3a3a3a] text-[11px] text-[#ddd] placeholder-[#666] focus:outline-none focus:border-[#4a90e2] transition-colors"
              />
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-3 px-3 py-2 border-t border-[#2a2a2a] shrink-0">
            <p className="text-[10px] text-[#666] truncate">
              {canPublish
                ? (isUpdateMode ? "Ready to update — version becomes a new release" : "Ready to publish")
                : "Fill required fields to enable " + (isUpdateMode ? "Update" : "Publish")}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleClose}
                disabled={phase === "uploading"}
                className="px-3 py-1.5 bg-[#333] hover:bg-[#444] text-[#ccc] text-[10px] font-semibold transition-colors disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handlePublishClick}
                disabled={!canPublish}
                className="px-4 py-1.5 bg-[#2a8a3a] hover:bg-[#34a044] text-white text-[10px] font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:bg-[#2a8a3a]"
              >
                {phase === "uploading" ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading…
                  </>
                ) : phase === "success" ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" /> {isUpdateMode ? "Updated" : "Published"}
                  </>
                ) : isUpdateMode ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" /> Update
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" /> Publish
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
