"use client";
 
/**
 * AssetSelector v2 — fullscreen + hold untuk menu (edit/duplicate/rename/delete).
 *
 * Hold detection: long-press 500ms pada asset → popup menu.
 * Click biasa → select asset.
 * Context menu Chrome di-disable (preventDefault) supaya tak ganggu.
 */

import React, { useRef, useState, useEffect } from "react";
import { X, Image as ImageIcon, Upload, Pencil, Copy, Trash2, Plus, Wrench } from "lucide-react";
import { compressImage } from "@/app/lib/imageUtils";

type Asset = { id: string; name: string; url: string };

type Props = {
  assets: Asset[];
  onAddAssets: (newAssets: Asset[]) => void;
  onSelect: (url: string) => void;
  onClose: () => void;
  onCreate?: () => void;
  drawAssets?: any[];
  onEditDrawAsset?: (asset: any) => void;
  // New callbacks untuk hold menu
  onEditAsset?: (asset: Asset) => void;
  onDuplicateAsset?: (asset: Asset) => void;
  onRenameAsset?: (asset: Asset, newName: string) => void;
  onDeleteAsset?: (asset: Asset) => void;
};

type HoldMenu = { asset: Asset; x: number; y: number } | null;

export default function AssetSelector({
  assets,
  onAddAssets,
  onSelect,
  onClose,
  onCreate,
  drawAssets = [],
  onEditDrawAsset,
  onEditAsset,
  onDuplicateAsset,
  onRenameAsset,
  onDeleteAsset,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [holdMenu, setHoldMenu] = useState<HoldMenu>(null);
  const [renaming, setRenaming] = useState<{ asset: Asset; value: string } | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdStartRef = useRef<{ x: number; y: number } | null>(null);
  const justClosedRef = useRef(false); // flag supaya click selepas menu tutup tak trigger select

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const newAssets: Asset[] = [];
      for (const file of Array.from(e.target.files)) {
        const url = await compressImage(file, 700000);
        newAssets.push({
          id: Math.random().toString(36).substr(2, 9),
          name: file.name,
          url,
        });
      }
      onAddAssets(newAssets);
    }
  };

  // Hold detection — long press 500ms
  const handlePointerDown = (e: React.PointerEvent, asset: Asset) => {
    holdStartRef.current = { x: e.clientX, y: e.clientY };
    holdTimerRef.current = setTimeout(() => {
      // Pastikan user tak gerak sikit
      if (holdStartRef.current) {
        setHoldMenu({ asset, x: e.clientX, y: e.clientY });
        // Haptic feedback jika ada
        if (navigator.vibrate) navigator.vibrate(30);
      }
    }, 500);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!holdStartRef.current) return;
    const dx = Math.abs(e.clientX - holdStartRef.current.x);
    const dy = Math.abs(e.clientY - holdStartRef.current.y);
    // If gerak > 10px, cancel hold
    if (dx > 10 || dy > 10) {
      if (holdTimerRef.current) {
        clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      holdStartRef.current = null;
    }
  };

  const handlePointerUp = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdStartRef.current = null;
  };

  // Click handler — only fire kalau TAK hold & TAK baru tutup menu
  const handleClick = (asset: Asset) => {
    // If hold menu still open or baru tutup, jangan trigger select
    if (holdMenu) return;
    if (justClosedRef.current) {
      justClosedRef.current = false;
      return;
    }
    onSelect(asset.url);
  };

  // Tutup hold menu bila click/touch luar — guna ref check supaya click pada menu tak tutup dia sendiri
  useEffect(() => {
    if (!holdMenu) return;
    const handle = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      // Jangan tutup kalau click pada menu itself
      if (menuRef.current && menuRef.current.contains(target)) return;
      // Jangan tutup kalau click pada renaming dialog
      setHoldMenu(null);
      justClosedRef.current = true;
      // Reset flag selepas 200ms supaya click biasa lepas tu still berfungsi
      setTimeout(() => { justClosedRef.current = false; }, 200);
    };
    document.addEventListener("mousedown", handle);
    document.addEventListener("touchstart", handle, { passive: true });
    return () => {
      document.removeEventListener("mousedown", handle);
      document.removeEventListener("touchstart", handle);
    };
  }, [holdMenu]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    };
  }, []);

  // Hold menu actions
  const handleEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!holdMenu) return;
    const asset = holdMenu.asset;
    setHoldMenu(null);
    justClosedRef.current = true;
    setTimeout(() => { justClosedRef.current = false; }, 300);
    // Untuk drawAssets — buka drawing editor
    const drawAsset = drawAssets.find(d => d.id === asset.id);
    if (drawAsset && onEditDrawAsset) {
      onEditDrawAsset(drawAsset);
    } else if (onEditAsset) {
      onEditAsset(asset);
    }
  };

  const handleDuplicate = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!holdMenu || !onDuplicateAsset) { setHoldMenu(null); return; }
    onDuplicateAsset(holdMenu.asset);
    setHoldMenu(null);
    justClosedRef.current = true;
    setTimeout(() => { justClosedRef.current = false; }, 300);
  };

  const handleRename = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!holdMenu) return;
    setRenaming({ asset: holdMenu.asset, value: holdMenu.asset.name });
    setHoldMenu(null);
    justClosedRef.current = true;
    setTimeout(() => { justClosedRef.current = false; }, 300);
  };

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!holdMenu || !onDeleteAsset) { setHoldMenu(null); return; }
    onDeleteAsset(holdMenu.asset);
    setHoldMenu(null);
    justClosedRef.current = true;
    setTimeout(() => { justClosedRef.current = false; }, 300);
  };

  const submitRename = () => {
    if (!renaming) return;
    const newName = renaming.value.trim();
    if (newName && onRenameAsset) {
      onRenameAsset(renaming.asset, newName);
    }
    setRenaming(null);
  };

  return (
    <div className="fixed inset-0 bg-[#1a1a1a] z-[100] flex flex-col select-none">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-[#252525] border-b border-[#333] shrink-0">
        <span className="text-xs font-bold uppercase tracking-widest text-white">
          Select Asset
        </span>
        <button onClick={onClose} className="text-[#888] hover:text-white p-1">
          <X size={18} />
        </button>
      </div>

      {/* Action bar */}
      <div className="flex items-center justify-between px-4 py-2 bg-[#1e1e1e] border-b border-[#333] shrink-0">
        <p className="text-[10px] text-[#666]">
          Tap to select • Hold for options
        </p>
        <div className="flex gap-2">
          {onCreate && (
            <button
              onClick={onCreate}
              className="px-3 py-1.5 bg-[#4a90e2]/20 hover:bg-[#4a90e2]/40 border border-[#4a90e2]/50 text-[#4a90e2] rounded flex items-center text-[10px] font-bold uppercase"
            >
              <Plus size={12} className="mr-1" /> Create
            </button>
          )}
          <button
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 bg-[#4a90e2]/20 hover:bg-[#4a90e2]/40 border border-[#4a90e2]/50 text-[#4a90e2] rounded flex items-center text-[10px] font-bold uppercase"
          >
            <Upload size={12} className="mr-1" /> Upload
          </button>
        </div>
        <input
          type="file"
          multiple
          accept="image/*"
          style={{ display: "none" }}
          ref={fileInputRef}
          onChange={handleFileChange}
        />
      </div>

      {/* Grid — fullscreen */}
      <div className="flex-1 overflow-y-auto p-3 bg-[#111]">
        {assets.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-[#666]">
            <ImageIcon size={48} className="mb-3 opacity-20" />
            <p className="text-xs">No assets uploaded yet.</p>
            <p className="text-[10px] text-[#555] mt-1">Upload or Create to get started.</p>
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 max-w-3xl mx-auto">
            {assets.map((a) => {
              const drawAsset = drawAssets.find(d => d.id === a.id);
              return (
                <div
                  key={a.id}
                  className="relative bg-[#2a2a2a] border border-[#3a3a3a] hover:border-[#4a90e2] rounded-lg overflow-hidden flex flex-col items-center transition-colors"
                  onContextMenu={(e) => e.preventDefault()} // OFF context menu Chrome
                >
                  <button
                    onClick={() => handleClick(a)}
                    onPointerDown={(e) => handlePointerDown(e, a)}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    onPointerLeave={handlePointerUp}
                    className="w-full flex flex-col items-center touch-none focus:outline-none"
                    style={{ WebkitTouchCallout: "none" } as any}
                  >
                    <div className="h-24 w-full bg-[#111] flex items-center justify-center relative overflow-hidden">
                      <img
                        src={a.url}
                        alt={a.name}
                        className="object-contain w-full h-full"
                        draggable={false}
                        style={{ imageRendering: "pixelated" }}
                      />
                      {drawAsset && (
                        <div className="absolute top-1 left-1 bg-[#4a90e2]/80 text-white text-[7px] px-1 py-0.5 rounded font-bold uppercase">
                          Draw
                        </div>
                      )}
                    </div>
                    <div className="p-1.5 w-full text-center">
                      <p className="text-[9px] text-[#aaa] truncate font-mono" title={a.name}>{a.name}</p>
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Hold menu popup */}
      {holdMenu && (
        <div
          ref={menuRef}
          className="fixed z-[110] bg-[#2a2a2a] border border-[#444] rounded-lg shadow-2xl py-1 w-36"
          style={{
            top: Math.min(holdMenu.y, window.innerHeight - 200),
            left: Math.min(holdMenu.x, window.innerWidth - 150),
          }}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            onClick={handleEdit}
            className="w-full px-3 py-2 text-left text-[10px] text-[#ccc] hover:bg-[#333] flex items-center gap-2"
          >
            <Wrench size={12} /> Edit
          </button>
          {onDuplicateAsset && (
            <button
              onClick={handleDuplicate}
              className="w-full px-3 py-2 text-left text-[10px] text-[#ccc] hover:bg-[#333] flex items-center gap-2"
            >
              <Copy size={12} /> Duplicate
            </button>
          )}
          {onRenameAsset && (
            <button
              onClick={handleRename}
              className="w-full px-3 py-2 text-left text-[10px] text-[#ccc] hover:bg-[#333] flex items-center gap-2"
            >
              <Pencil size={12} /> Rename
            </button>
          )}
          {onDeleteAsset && (
            <>
              <div className="border-t border-[#444] my-1" />
              <button
                onClick={handleDelete}
                className="w-full px-3 py-2 text-left text-[10px] text-red-400 hover:bg-[#333] flex items-center gap-2"
              >
                <Trash2 size={12} /> Delete
              </button>
            </>
          )}
        </div>
      )}

      {/* Rename dialog */}
      {renaming && (
        <div
          className="fixed inset-0 z-[120] bg-black/70 flex items-center justify-center"
          onClick={submitRename}
        >
          <div
            className="bg-[#2a2a2a] border border-[#444] rounded-lg p-4 w-72"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-xs text-white font-bold uppercase mb-2">Rename Asset</div>
            <input
              type="text"
              value={renaming.value}
              autoFocus
              onChange={(e) => setRenaming({ ...renaming, value: e.target.value })}
              onKeyDown={(e) => { if (e.key === "Enter") submitRename(); }}
              className="bg-[#1a1a1a] border border-[#444] text-[#ccc] text-xs rounded px-2 py-1.5 w-full outline-none focus:border-[#4a90e2]"
            />
            <div className="flex gap-2 mt-3 justify-end">
              <button
                onClick={() => setRenaming(null)}
                className="px-3 py-1 text-[10px] text-[#888] hover:text-white uppercase"
              >Cancel</button>
              <button
                onClick={submitRename}
                className="px-3 py-1 bg-[#4a90e2] text-white text-[10px] uppercase font-bold rounded"
              >Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
