"use client";
/**
 * ResourcesPanel — File Manager UI for the project's resources.
 *
 * Layout macam file manager: sidebar folder khas di kiri, senarai fail kanan.
 * Setiap folder HANYA terima format tertentu (upload di-validate):
 *   - Images  → image/*  (png/jpg/webp/gif/svg)
 *   - Music   → audio/*  (mp3/wav/ogg/m4a)
 *   - Fonts   → .ttf/.otf/.woff/.woff2
 *
 * SCOPE: resources are GAME-level (project), NOT scene-level. They live in
 * `project.assets` / `project.fonts` (top-level snapshot), while scenes only
 * hold `objects` + `variables`. Deleting a scene never deletes a resource, and
 * every scene can reference the same image/sound/font.
 */
import React, { useMemo, useState } from "react";
import { X, Upload, Trash2, Image as ImageIcon, Music, Download, Folder, ChevronRight } from "lucide-react";
import { AnimationIcon, FontIcon } from "../Icons";
import { compressImage } from "@/app/lib/imageUtils";
import { SimpleAudioPlayer } from "../SimpleAudioPlayer";

export type ResourceFont = {
  id: string;
  name: string;
  family: string;
  url: string;
  format: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  assets: { id: string; name: string; url: string }[];
  onAddAssets: (newAssets: { id: string; name: string; url: string }[]) => void;
  onDeleteAsset: (id: string) => void;
  fonts: ResourceFont[];
  onAddFonts: (newFonts: ResourceFont[]) => void;
  onDeleteFont: (id: string) => void;
  /** Optional — bila user click image, pass url (e.g. untuk jadi sprite). */
  onSelectImage?: (url: string) => void;
  /** Optional — buka editor Animations dari sidebar (dipindah dari menu titik 3). */
  onOpenAnimations?: () => void;
};

type FolderId = "images" | "music" | "fonts";

const FONT_EXTENSIONS = [".ttf", ".otf", ".woff", ".woff2"];

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function getFontFormat(filename: string): string {
  const ext = filename.toLowerCase().split(".").pop() || "";
  switch (ext) {
    case "ttf": return "truetype";
    case "otf": return "opentype";
    case "woff": return "woff";
    case "woff2": return "woff2";
    default: return "truetype";
  }
}

export function ResourcesPanel({
  open,
  onClose,
  assets,
  onAddAssets,
  onDeleteAsset,
  fonts,
  onAddFonts,
  onDeleteFont,
  onSelectImage,
  onOpenAnimations,
}: Props) {
  const [folder, setFolder] = useState<FolderId>("images");

  const images = useMemo(() => assets.filter((a) => a.url.startsWith("data:image")), [assets]);
  const music = useMemo(() => assets.filter((a) => a.url.startsWith("data:audio")), [assets]);

  if (!open) return null;

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (folder === "images") {
      const list: { id: string; name: string; url: string }[] = [];
      for (const file of Array.from(files)) {
        if (!file.type.startsWith("image/")) continue; // folder validation
        const url = await compressImage(file, 700000);
        list.push({ id: Math.random().toString(36).slice(2, 10), name: file.name, url });
      }
      if (list.length) onAddAssets(list);
    } else if (folder === "music") {
      const list: { id: string; name: string; url: string }[] = [];
      for (const file of Array.from(files)) {
        if (!file.type.startsWith("audio/")) continue; // folder validation
        const url = await fileToDataUrl(file);
        list.push({ id: Math.random().toString(36).slice(2, 10), name: file.name, url });
      }
      if (list.length) onAddAssets(list);
    } else if (folder === "fonts") {
      const list: ResourceFont[] = [];
      for (const file of Array.from(files)) {
        const name = file.name.toLowerCase();
        if (!FONT_EXTENSIONS.some((ext) => name.endsWith(ext))) continue; // folder validation
        const url = await fileToDataUrl(file);
        const family = file.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, " ");
        list.push({
          id: Math.random().toString(36).slice(2, 10),
          name: file.name,
          family,
          url,
          format: getFontFormat(file.name),
        });
      }
      if (list.length) onAddFonts(list);
    }
  };

  const acceptFor = (f: FolderId): string =>
    f === "images" ? "image/*" : f === "music" ? "audio/*" : ".ttf,.otf,.woff,.woff2";

  const folders: { id: FolderId; label: string; icon: React.ReactNode; count: number; hint: string }[] = [
    { id: "images", label: "Images", icon: <ImageIcon size={12} />, count: images.length, hint: "png / jpg / webp / gif / svg" },
    { id: "music", label: "Music", icon: <Music size={12} />, count: music.length, hint: "mp3 / wav / ogg / m4a" },
    { id: "fonts", label: "Fonts", icon: <FontIcon size={12} />, count: fonts.length, hint: ".ttf / .otf / .woff / .woff2" },
  ];
  const activeFolder = folders.find((f) => f.id === folder)!;

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-[#1e1e1e] border border-[#333] shadow-2xl w-full max-w-2xl h-[75vh] rounded-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex justify-between items-center px-4 py-2.5 border-b border-[#2a2a2a]">
          <div className="flex items-center gap-2">
            <Folder size={15} className="text-[#8a8a8a]" />
            <span className="text-xs font-bold uppercase tracking-widest text-white">Resources</span>
          </div>
          <button onClick={onClose} className="text-[#888] hover:text-white p-1" aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="flex flex-1 min-h-0">
          {/* Sidebar — folder list */}
          <div className="w-40 shrink-0 border-r border-[#2a2a2a] flex flex-col bg-[#191919]">
            {folders.map((f) => (
              <button
                key={f.id}
                onClick={() => setFolder(f.id)}
                className={`flex items-center gap-2 px-3 py-2 text-left text-[11px] transition-colors ${
                  folder === f.id ? "bg-[#4a90e2]/15 text-white border-l-2 border-[#4a90e2]" : "text-[#aaa] hover:bg-[#252525] hover:text-white border-l-2 border-transparent"
                }`}
              >
                <span className={folder === f.id ? "text-[#4a90e2]" : "text-[#777]"}>{f.icon}</span>
                <span className="flex-1 truncate">{f.label}</span>
                <span className="text-[9px] text-[#666]">{f.count}</span>
              </button>
            ))}
            {/* Animations — tool entry, bukan folder. Dipindah dari menu
                titik 3 (Resources section) ke dalam File Manager ni. */}
            <button
              onClick={() => { onClose(); onOpenAnimations?.(); }}
              className="mt-auto flex items-center gap-2 px-3 py-2 text-left text-[11px] text-[#aaa] hover:bg-[#252525] hover:text-white border-t border-[#2a2a2a] transition-colors"
            >
              <span className="text-[#777]"><AnimationIcon size={12} /></span>
              <span className="flex-1 truncate">Animations</span>
              <ChevronRight size={12} className="text-[#555]" />
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 flex flex-col min-w-0">
            <div className="flex justify-between items-center px-3 py-2 border-b border-[#222]">
              <div>
                <div className="text-[11px] font-bold text-[#e0e0e0]">{activeFolder.label}</div>
                <div className="text-[9px] text-[#666]">Only {activeFolder.hint} allowed here</div>
              </div>
              <label className="px-3 py-1.5 bg-[#4a90e2]/20 hover:bg-[#4a90e2]/40 border border-[#4a90e2]/50 text-[#4a90e2] rounded flex items-center text-[10px] font-bold uppercase cursor-pointer">
                <Upload size={12} className="mr-1" /> Upload
                <input
                  type="file"
                  accept={acceptFor(folder)}
                  multiple
                  className="hidden"
                  onChange={(e) => { void handleFiles(e.target.files); e.target.value = ""; }}
                />
              </label>
            </div>

            {/* File list */}
            <div className="flex-1 overflow-y-auto bg-[#111] p-2">
              {folder === "images" && (
                images.length === 0 ? (
                  <EmptyState icon={<ImageIcon size={28} />} text="No images yet — drag or upload image files." />
                ) : (
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                    {images.map((a) => (
                      <div key={a.id} className="group relative">
                        <button
                          onClick={() => onSelectImage?.(a.url)}
                          className="w-full aspect-square bg-[#1a1a1a] border border-[#333] rounded flex items-center justify-center overflow-hidden hover:border-[#4a90e2] transition-colors"
                          title={a.name}
                        >
                          <img src={a.url} alt={a.name} className="w-full h-full object-cover" draggable={false} />
                        </button>
                        <button
                          onClick={() => onDeleteAsset(a.id)}
                          className="absolute top-0.5 right-0.5 p-0.5 bg-black/70 rounded text-red-400 opacity-0 group-hover:opacity-100 hover:text-red-300"
                          title="Delete"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                )
              )}

              {folder === "music" && (
                music.length === 0 ? (
                  <EmptyState icon={<Music size={28} />} text="No music yet — upload audio files here." />
                ) : (
                  <div className="space-y-1">
                    {music.map((a) => (
                      <div key={a.id} className="flex items-center justify-between bg-[#1a1a1a] border border-[#333] rounded px-2 py-1.5">
                        <span className="text-[11px] text-[#ccc] truncate max-w-[50%]" title={a.name}>{a.name}</span>
                        <div className="flex items-center gap-2">
                          <SimpleAudioPlayer url={a.url} />
                          <a href={a.url} download={a.name} className="text-[#888] hover:text-white p-1" title="Download">
                            <Download size={13} />
                          </a>
                          <button onClick={() => onDeleteAsset(a.id)} className="text-red-400 hover:text-red-300 p-1" title="Delete">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}

              {folder === "fonts" && (
                fonts.length === 0 ? (
                  <EmptyState icon={<FontIcon size={28} />} text="No fonts yet — upload .ttf / .otf / .woff here." />
                ) : (
                  <div className="space-y-1">
                    {fonts.map((f) => (
                      <div key={f.id} className="flex items-center justify-between bg-[#1a1a1a] border border-[#333] rounded px-2 py-1.5">
                        <div className="min-w-0">
                          <div className="text-[11px] text-[#ccc] truncate">{f.name}</div>
                          <div className="text-[9px] text-[#666]" style={{ fontFamily: f.family }}>The quick brown fox</div>
                        </div>
                        <button onClick={() => onDeleteFont(f.id)} className="text-red-400 hover:text-red-300 p-1 shrink-0" title="Delete">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function EmptyState({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center h-full text-[#666]">
      <span className="mb-2 opacity-20">{icon}</span>
      <p className="text-xs text-center px-4">{text}</p>
    </div>
  );
}
