// @ts-nocheck
/**
 * SoundManagerModal — Extract dari GameEngineUI.tsx
 *
 * Modal "Sound Manager" yang muncul bila user klik butang Sound.
 * User boleh upload audio files (music/SFX), preview, download, dan delete.
 */
import React from "react";
import { X, Upload, Download, Trash2, Music } from "lucide-react";
import { SimpleAudioPlayer } from "../SimpleAudioPlayer";
import { compressImage } from "../../lib/imageUtils";
import { useModalClose } from "./useModalClose";

interface SoundAsset {
  id: string;
  name: string;
  url: string;
}

interface SoundManagerModalProps {
  showSoundManager: boolean;
  setShowSoundManager: (v: boolean) => void;
  assets: SoundAsset[];
  setAssets: (updater: (prev: SoundAsset[]) => SoundAsset[]) => void;
}

export function SoundManagerModal({
  showSoundManager,
  setShowSoundManager,
  assets,
  setAssets,
}: SoundManagerModalProps) {
  const { backdropClose, stopProp } = useModalClose(showSoundManager, () => setShowSoundManager(false));
  if (!showSoundManager) return null;

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={backdropClose}>
      <div
        className="bg-[#1e1e1e] border border-[#333] shadow-2xl p-4 w-full max-w-lg rounded-xl flex flex-col h-[70vh]"
        onClick={stopProp}
      >
        <div className="flex justify-between items-center mb-4 text-[#888]">
          <span className="text-xs font-bold uppercase tracking-widest text-white">
            Sound Manager
          </span>
          <button
            onClick={() => setShowSoundManager(false)}
            className="hover:text-white p-1.5 -m-1.5 rounded-full active:bg-white/10"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        <div className="flex justify-between items-center mb-4">
          <p className="text-xs text-[#aaa]">
            Upload music or sound effects.
          </p>
          <label className="px-3 py-1.5 bg-[#b5e24a]/20 hover:bg-[#b5e24a]/40 border border-[#b5e24a]/50 text-[#b5e24a] rounded flex items-center text-xs font-bold uppercase cursor-pointer">
            <Upload size={14} className="mr-1" /> Upload
            <input
              type="file"
              accept="audio/*"
              multiple
              className="hidden"
              onChange={async (e) => {
                const files = e.target.files;
                if (files && files.length > 0) {
                  const newAssets: SoundAsset[] = [];
                  for (const file of Array.from(files)) {
                    const url = await compressImage(file, 700000);
                    newAssets.push({
                      id: Math.random().toString(36).substr(2, 9),
                      name: file.name,
                      url,
                    });
                  }
                  setAssets((prev) => [...prev, ...newAssets]);
                }
              }}
            />
          </label>
        </div>
        <div className="flex-1 overflow-y-auto bg-[#111] border border-[#222] rounded p-2">
          {assets.filter((a) => a.url.startsWith("data:audio")).length ===
          0 ? (
            <div className="flex flex-col items-center justify-center h-full text-[#666]">
              <Music size={32} className="mb-2 opacity-20" />
              <p className="text-xs">No sounds uploaded yet.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2">
              {assets
                .filter((a) => a.url.startsWith("data:audio"))
                .map((a) => (
                  <div
                    key={a.id}
                    className="bg-[#2a2a2a] border border-[#3a3a3a] p-2 rounded flex items-center justify-between"
                  >
                    <span
                      className="text-xs text-white truncate max-w-[200px]"
                      title={a.name}
                    >
                      {a.name}
                    </span>
                    <div className="flex items-center space-x-2">
                      <SimpleAudioPlayer url={a.url} />
                      <button
                        onClick={() => {
                          const link = document.createElement("a");
                          link.href = a.url;
                          link.download = a.name;
                          link.click();
                        }}
                        className="text-[#888] hover:text-white p-1"
                        title="Download Music"
                      >
                        <Download size={14} />
                      </button>
                      <button
                        onClick={() => {
                          setAssets((prev) =>
                            prev.filter((x) => x.id !== a.id),
                          );
                        }}
                        className="text-red-400 hover:text-red-300 p-1"
                        title="Delete Music"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
