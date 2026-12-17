"use client";
/* eslint-disable */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { X, Plus, Trash2, Play, Pause, Image as ImageIcon, Copy, ChevronLeft, ChevronRight, Scissors, Check } from "lucide-react";
import type { AnimationClip, SheetCutterParams, SpriteSheetFrameRect } from "@/lib/types";
import { SheetFrameView } from "./SheetFrameView";
import { SpriteSheetCutter } from "./SpriteSheetCutter";

type ImageAsset = { id: string; name: string; url: string };

type Props = {
  open: boolean;
  onClose: () => void;
  clips: AnimationClip[];
  setClips: (next: AnimationClip[] | ((prev: AnimationClip[]) => AnimationClip[])) => void;
  assets: ImageAsset[];
  drawAssets?: any[];
  onDeleteClip?: (clipId: string) => void;
};

const makeId = (p = "anim") => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

export function AnimationClipEditor({ open, onClose, clips, setClips, assets, drawAssets = [], onDeleteClip }: Props) {
  const imageAssets = useMemo(
    () => assets.filter((a) => a.url && (a.url.startsWith("data:image") || !a.url.startsWith("data:audio"))),
    [assets],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showFramePicker, setShowFramePicker] = useState(false);
  const [replaceIndex, setReplaceIndex] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [showCutter, setShowCutter] = useState(false);
  const [cutterAssetId, setCutterAssetId] = useState<string | null>(null);
  // Re-cut mode: clip id yang sedang di-edit. Bila set, cutter "Create"
  // akan UPDATE clip ini (bukan buat clip baru) DAN restore settings lama.
  const [recutClipId, setRecutClipId] = useState<string | null>(null);
  const recutClip = recutClipId ? clips.find((c) => c.id === recutClipId) || null : null;
  const timerRef = useRef<any>(null);

  const selected = clips.find((c) => c.id === selectedId) || clips[0] || null;

  // Sprite-sheet mode — frames dipotong dari SATU image (sub-rect rujukan,
  // bukan crop). Bila aktif, frameAssetIds diabaikan.
  const isSheet = !!(selected?.sheetAssetId && (selected?.sheetFrames?.length || 0) > 0);
  const sheetUrl = selected?.sheetAssetId ? imageAssets.find((a) => a.id === selected.sheetAssetId)?.url || "" : "";
  const sheetFrames: SpriteSheetFrameRect[] = selected?.sheetFrames || [];
  const frameCount = isSheet ? sheetFrames.length : selected?.frameAssetIds.length || 0;

  useEffect(() => {
    if (open && !selectedId && clips.length > 0) setSelectedId(clips[0].id);
  }, [open, clips, selectedId]);

  useEffect(() => {
    if (!playing || !selected || frameCount === 0) return;
    const delay = 1000 / Math.max(1, Number(selected.fps || 1));
    timerRef.current = setInterval(() => {
      setPreviewIdx((i) => {
        const next = i + 1;
        if (next >= frameCount) return selected.loop ? 0 : frameCount - 1;
        return next;
      });
    }, delay);
    return () => clearInterval(timerRef.current);
  }, [playing, selected?.id, selected?.fps, selected?.loop, frameCount]);

  useEffect(() => {
    setPreviewIdx(0);
    setPlaying(false);
  }, [selected?.id]);

  if (!open) return null;

  // Re-cut: bina initialCutter dari clip TERKINI. `frames` = senarai PENUH
  // dari cutter (termasuk yang di-exclude) supaya semua frame kelihatan dan
  // boleh select/unselect semula. Frame yang TAK ada dalam sheetFrames semasa
  // (dah di-exclude dalam cutter ATAU dipadam terus dalam editor ini) dikira
  // excluded. Fallback: clip lama tanpa cutter.frames → sheetFrames sahaja.
  const recutInitialCutter: SheetCutterParams | null = recutClip
    ? (() => {
        const full = (recutClip.cutter?.frames?.length ? recutClip.cutter.frames : recutClip.sheetFrames) || [];
        const inClipKeys = new Set((recutClip.sheetFrames || []).map((r) => `${r.x},${r.y},${r.w},${r.h}`));
        const ex = new Set<number>(recutClip.cutter?.excluded || []);
        full.forEach((r, i) => { if (!inClipKeys.has(`${r.x},${r.y},${r.w},${r.h}`)) ex.add(i); });
        return {
          mode: recutClip.cutter?.mode || "auto",
          assetId: recutClip.sheetAssetId || recutClip.cutter?.assetId || "",
          cols: recutClip.cutter?.cols ?? 4,
          rows: recutClip.cutter?.rows ?? 1,
          spacing: recutClip.cutter?.spacing ?? 0,
          offsetX: recutClip.cutter?.offsetX ?? 0,
          offsetY: recutClip.cutter?.offsetY ?? 0,
          count: recutClip.cutter?.count ?? recutClip.sheetFrames?.length ?? 4,
          fps: recutClip.fps,
          loop: recutClip.loop,
          frames: full,
          excluded: Array.from(ex).filter((n) => Number.isInteger(n) && n >= 0 && n < full.length).sort((a, b) => a - b),
        };
      })()
    : null;

  const assetUrl = (assetId: string) => imageAssets.find((a) => a.id === assetId)?.url || "";
  const assetName = (assetId: string) => imageAssets.find((a) => a.id === assetId)?.name || "missing";

  const createClip = () => {
    const now = Date.now();
    const clip: AnimationClip = {
      id: makeId(),
      name: `animation ${clips.length + 1}`,
      frameAssetIds: [],
      fps: 12,
      loop: true,
      createdAt: now,
      updatedAt: now,
    };
    setClips((prev) => [...prev, clip]);
    setSelectedId(clip.id);
  };

  const updateClip = (patch: Partial<AnimationClip>) => {
    if (!selected) return;
    setClips((prev) => prev.map((c) => c.id === selected.id ? { ...c, ...patch, updatedAt: Date.now() } : c));
  };

  const deleteClip = () => {
    if (!selected) return;
    const idx = clips.findIndex((c) => c.id === selected.id);
    const next = clips.filter((c) => c.id !== selected.id);
    onDeleteClip?.(selected.id);
    setClips(next);
    setSelectedId(next[Math.max(0, idx - 1)]?.id || null);
  };

  const duplicateClip = () => {
    if (!selected) return;
    const now = Date.now();
    const copy: AnimationClip = { ...selected, id: makeId(), name: `${selected.name} Copy`, createdAt: now, updatedAt: now };
    setClips((prev) => [...prev, copy]);
    setSelectedId(copy.id);
  };

  const moveFrame = (index: number, dir: -1 | 1) => {
    if (!selected) return;
    const to = index + dir;
    if (isSheet) {
      if (to < 0 || to >= sheetFrames.length) return;
      const arr = [...sheetFrames];
      [arr[index], arr[to]] = [arr[to], arr[index]];
      updateClip({ sheetFrames: arr });
      setPreviewIdx(to);
      return;
    }
    if (to < 0 || to >= selected.frameAssetIds.length) return;
    const frames = [...selected.frameAssetIds];
    [frames[index], frames[to]] = [frames[to], frames[index]];
    updateClip({ frameAssetIds: frames });
    setPreviewIdx(to);
  };

  const removeFrame = (index: number) => {
    if (!selected) return;
    if (isSheet) {
      // Padam KEKAL: keluar dari animation DAN buang dari senarai penuh
      // (cutter.frames). Animation mesti tinggal >= 1 frame.
      if (sheetFrames.length <= 1) return;
      const dropped = sheetFrames[index];
      withCutterSelection(sheetFrames.filter((_, idx) => idx !== index), dropped);
    } else updateClip({ frameAssetIds: selected.frameAssetIds.filter((_, idx) => idx !== index) });
  };

  const rectKey = (r: SpriteSheetFrameRect) => `${r.x},${r.y},${r.w},${r.h}`;

  // === SELECT / UNSELECT FRAME (USER) ===
  // Senarai PENUH frame (cutter.frames; bootstrap = sheetFrames semasa bila
  // clip lama tak ada cutter). Frame yang di-unselect KEKAL dalam senarai
  // penuh — hanya dikeluarkan dari sheetFrames (animation) supaya boleh
  // di-select semula bila-bila, TANPA buka Re-cut.
  const fullFrames: SpriteSheetFrameRect[] = isSheet
    ? (selected?.cutter?.frames?.length ? selected.cutter.frames : sheetFrames)
    : [];

  // Frame yang di-exclude (ada dalam senarai penuh tapi TAK dalam
  // sheetFrames) — dipaparkan dalam row "Excluded" supaya user boleh
  // select semula TANPA buka Re-cut.
  const excludedFrames: Array<{ rect: SpriteSheetFrameRect; fullIdx: number }> = (() => {
    if (!isSheet) return [];
    const inClip = new Set(sheetFrames.map(rectKey));
    return fullFrames
      .map((rect, fullIdx) => ({ rect, fullIdx }))
      .filter((e) => !inClip.has(rectKey(e.rect)));
  })();

  /**
   * Simpan pilihan frame + synchronize cutter (bootstrap cutter.frames bila
   * perlu, kira `excluded` SEMULA dari key supaya sentiasa tepat walaupun
   * user dah re-select berkali-kali). `dropRect` = padam KEKAL dari senarai
   * penuh (buang terus, Re-cut pun tak restore frame tu dari data lama).
   */
  const withCutterSelection = (nextIncluded: SpriteSheetFrameRect[], dropRect?: SpriteSheetFrameRect) => {
    if (!selected) return;
    let full = (selected.cutter?.frames?.length ? selected.cutter.frames : sheetFrames).map((r) => ({ ...r }));
    if (dropRect) full = full.filter((r) => rectKey(r) !== rectKey(dropRect));
    const inNext = new Set(nextIncluded.map(rectKey));
    const excluded = full.map((r, i) => (inNext.has(rectKey(r)) ? -1 : i)).filter((i) => i >= 0);
    const prev = selected.cutter || ({} as Partial<SheetCutterParams>);
    updateClip({
      sheetFrames: nextIncluded,
      cutter: {
        mode: prev.mode || "grid",
        assetId: prev.assetId || selected.sheetAssetId || "",
        cols: prev.cols ?? 4,
        rows: prev.rows ?? 1,
        spacing: prev.spacing ?? 0,
        offsetX: prev.offsetX ?? 0,
        offsetY: prev.offsetY ?? 0,
        count: prev.count ?? full.length,
        fps: selected.fps,
        loop: selected.loop,
        frames: full,
        excluded,
      } as SheetCutterParams,
    });
  };

  /** Kedudukan asal `rect` dalam senarai penuh → index sisip dalam `next`. */
  const insertPosOriginal = (rect: SpriteSheetFrameRect, next: SpriteSheetFrameRect[]): number => {
    const target = fullFrames.findIndex((r) => rectKey(r) === rectKey(rect));
    if (target < 0) return next.length;
    let before = 0;
    for (let i = 0; i < target; i++) {
      if (next.some((r) => rectKey(r) === rectKey(fullFrames[i]))) before++;
    }
    return before;
  };

  // Keluarkan frame dari animation (unselect) — frame kekal dalam senarai
  // penuh & pindah ke row "Excluded". Animation mesti tinggal >= 1 frame.
  const toggleFrameOut = (index: number) => {
    if (!selected || !isSheet) return;
    if (sheetFrames.length <= 1) return;
    const next = sheetFrames.filter((_, idx) => idx !== index);
    withCutterSelection(next);
  };

  // Select semula frame yang di-exclude → masuk balik pada KEDUDUKAN ASAL
  // dalam senarai penuh (bukan sentiasa di akhir).
  const reincludeFrame = (rect: SpriteSheetFrameRect) => {
    if (!selected) return;
    const next = [...sheetFrames];
    next.splice(insertPosOriginal(rect, next), 0, rect);
    withCutterSelection(next);
  };

  // Select SEMUA frame yang di-exclude balik (ikut susunan asal sheet).
  const selectAllFrames = () => {
    if (!selected || !isSheet || excludedFrames.length === 0) return;
    const next = [...sheetFrames];
    for (const e of excludedFrames) next.splice(insertPosOriginal(e.rect, next), 0, e.rect);
    withCutterSelection(next);
  };

  const addOrReplaceFrame = (assetId: string) => {
    if (!selected) return;
    const frames = [...selected.frameAssetIds];
    if (replaceIndex !== null && replaceIndex >= 0) frames[replaceIndex] = assetId;
    else frames.push(assetId);
    updateClip({ frameAssetIds: frames });
    setShowFramePicker(false);
    setReplaceIndex(null);
  };

  // Dari Sprite Sheet Cutter: 1 image -> 1 clip (frames = koordinat, jimat memori).
  // Re-cut mode: UPDATE clip sedia ada (settings lama di-restore oleh cutter).
  const applySheetClip = (data: { name: string; sheetAssetId: string; sheetFrames: SpriteSheetFrameRect[]; fps: number; loop: boolean; cutter?: SheetCutterParams }) => {
    const now = Date.now();
    if (recutClip) {
      setClips((prev) => prev.map((c) =>
        c.id === recutClip.id
          ? { ...c, name: data.name, sheetAssetId: data.sheetAssetId, sheetFrames: data.sheetFrames, fps: data.fps, loop: data.loop, cutter: data.cutter, updatedAt: now }
          : c,
      ));
      setShowCutter(false);
      setRecutClipId(null);
      return;
    }
    const clip: AnimationClip = {
      id: makeId(),
      name: data.name,
      frameAssetIds: [],
      sheetAssetId: data.sheetAssetId,
      sheetFrames: data.sheetFrames,
      cutter: data.cutter,
      fps: data.fps,
      loop: data.loop,
      createdAt: now,
      updatedAt: now,
    };
    setClips((prev) => [...prev, clip]);
    setSelectedId(clip.id);
    setShowCutter(false);
  };

  return (
    <div className="fixed inset-0 z-[220] bg-black/65 flex items-stretch justify-stretch" onClick={onClose}>
      {/* Animation workspace: flat + kemas, tanpa border outline / shadow / card bersudut. */}
      <div className="bg-[#19191c] w-full h-full flex overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="w-48 sm:w-52 bg-[#151518] flex flex-col shrink-0">
          <div className="px-3 py-2 bg-[#1d1d21] flex items-center justify-between">
            <span className="text-[10px] text-[#c5c5cc] font-semibold uppercase tracking-wider">Animations</span>
            <button onClick={createClip} className="p-1 bg-[#29292f] hover:bg-[#34343b] text-[#d0d0d6]" title="Add Animation"><Plus size={13}/></button>
          </div>
          <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
            {clips.map((clip) => (
              <button key={clip.id} onClick={() => setSelectedId(clip.id)} className={`w-full text-left px-2.5 py-2 text-[11px] border-l-2 transition-colors ${selected?.id === clip.id ? "bg-[#25252b] border-[#4a90e2] text-white" : "border-transparent text-[#9a9aa3] hover:bg-[#202025] hover:text-[#ddd]"}`}>
                <div className="font-medium truncate leading-tight">{clip.name}</div>
                <div className="text-[9px] text-[#777] leading-tight mt-0.5">{(clip.sheetAssetId && clip.sheetFrames?.length ? `${clip.sheetFrames.length} frames · sheet` : `${clip.frameAssetIds.length} frames`)} · {clip.fps} fps</div>
              </button>
            ))}
            {clips.length === 0 && <div className="text-[#777] text-[10px] text-center py-4 px-2">No animations yet. Click + to create one.</div>}
          </div>
        </div>

        <div className="flex-1 flex flex-col min-w-0 bg-[#1b1b1f]">
          <div className="h-10 shrink-0 bg-[#202024] flex items-center justify-between px-3">
            <div className="flex items-center gap-2 text-[#ddd] font-semibold text-[11px]">
              Animation Clip Editor
            </div>
            <button onClick={onClose} className="text-[#888] hover:text-white p-1"><X size={15}/></button>
          </div>

          {!selected ? (
            <div className="flex-1 flex items-center justify-center text-[#777] text-sm gap-2">
              <button onClick={createClip} className="px-3 py-1.5 bg-[#d6d6d6] text-[#111] font-semibold text-[11px]">+ Create Animation</button>
              <button onClick={() => { setCutterAssetId(null); setShowCutter(true); }} className="px-3 py-1.5 bg-[#2a2a2f] text-[#ddd] hover:bg-[#34343b] font-medium text-[11px] flex items-center gap-1"><Scissors size={12}/> Cut from Sheet</button>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-[1fr_180px] gap-4">
                <div className="space-y-2">
                  <div>
                    <label className="text-[9px] uppercase text-[#888] font-bold">Name</label>
                    <input value={selected.name} onChange={(e) => updateClip({ name: e.target.value })} className="w-full bg-[#141417] border-0 border-b border-[#3b3b42] px-2 py-1.5 text-[#eee] text-xs outline-none focus:border-[#8c8c96]" />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-[9px] uppercase text-[#888] font-bold">FPS</label>
                      <input type="number" min={1} max={60} value={selected.fps} onChange={(e) => updateClip({ fps: Math.max(1, Number(e.target.value) || 1) })} className="w-full bg-[#141417] border-0 border-b border-[#3b3b42] px-2 py-1.5 text-[#eee] text-xs outline-none focus:border-[#8c8c96]" />
                    </div>
                    <div>
                      <label className="text-[9px] uppercase text-[#888] font-bold">Sec / Frame</label>
                      <div className="bg-[#202024] px-2 py-1.5 text-[#aaa] text-xs">{(1 / Math.max(1, selected.fps)).toFixed(3)}s</div>
                    </div>
                    <div>
                      <label className="text-[9px] uppercase text-[#888] font-bold">Duration</label>
                      <div className="bg-[#202024] px-2 py-1.5 text-[#aaa] text-xs">{(frameCount / Math.max(1, selected.fps)).toFixed(2)}s</div>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-[#ccc]"><input type="checkbox" checked={selected.loop} onChange={(e) => updateClip({ loop: e.target.checked })}/> Loop</label>
                </div>

                <div className="bg-[#202024] p-2.5 flex flex-col items-center justify-center min-h-[150px]">
                  <div className="w-24 h-24 bg-[#0d0d0f] flex items-center justify-center overflow-hidden">
                    {isSheet && sheetUrl && sheetFrames.length > 0 ? (
                      <SheetFrameView url={sheetUrl} rect={sheetFrames[Math.min(previewIdx, sheetFrames.length - 1)]} mode="contain" className="w-full h-full" />
                    ) : !isSheet && selected.frameAssetIds.length > 0 && assetUrl(selected.frameAssetIds[Math.min(previewIdx, selected.frameAssetIds.length - 1)]) ? (
                      <img src={assetUrl(selected.frameAssetIds[Math.min(previewIdx, selected.frameAssetIds.length - 1)])} className="max-w-full max-h-full object-contain" />
                    ) : <ImageIcon size={22} className="text-[#444]" />}
                  </div>
                  <button onClick={() => setPlaying(!playing)} className="mt-2 px-3 py-1 bg-[#2a2a2f] hover:bg-[#38383f] text-[#eee] text-[11px] font-medium flex items-center gap-1">
                    {playing ? <Pause size={11}/> : <Play size={11}/>} {playing ? "Pause" : "Play"}
                  </button>
                  <div className="text-[9px] text-[#777] mt-0.5">Frame {frameCount ? previewIdx + 1 : 0}/{frameCount}</div>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <div className="text-[10px] uppercase tracking-wider text-[#888] font-bold">
                    {isSheet
                      ? <>Frames — {sheetFrames.length} in animation{excludedFrames.length > 0 ? ` · ${excludedFrames.length} excluded` : ""} <span className="normal-case font-normal text-[#777]">(✓ removes from animation, + selects it back)</span></>
                      : "Frames"}
                  </div>
                  <div className="flex items-center gap-2">
                    {isSheet && excludedFrames.length > 0 && (
                      <button onClick={selectAllFrames} title="Select every excluded frame back into the animation" className="px-2 py-1 bg-[#2a2a2f] hover:bg-[#38383f] text-[#ccc] text-[11px]">Select all</button>
                    )}
                    {!isSheet && (
                      <button onClick={() => { setReplaceIndex(null); setShowFramePicker(true); }} className="px-2 py-1 bg-[#2a2a2f] hover:bg-[#38383f] text-[#b7b7c1] text-[11px] flex items-center gap-1"><Plus size={12}/> Add Frame</button>
                    )}
                    {isSheet && (
                      <button onClick={() => { setRecutClipId(selected.id); setCutterAssetId(selected.sheetAssetId || null); setShowCutter(true); }} className="px-2 py-1 bg-[#2a2a2f] hover:bg-[#38383f] text-[#b7b7c1] text-[11px] flex items-center gap-1"><Scissors size={12}/> Re-cut</button>
                    )}
                    <button onClick={() => { setRecutClipId(null); setCutterAssetId(null); setShowCutter(true); }} className="px-2 py-1 bg-[#2a2a2f] hover:bg-[#38383f] text-[#b7b7c1] text-[11px] flex items-center gap-1"><Scissors size={12}/> Cut from Sheet</button>
                  </div>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-1.5">
                  {isSheet && sheetFrames.map((rect, i) => (
                    <div key={`sheet-${i}`} className="relative group bg-[#222226] p-1 h-16 flex items-center justify-center">
                      <div className="absolute top-0 left-0 text-[9px] bg-black/70 text-white px-1 rounded-br">{i+1}</div>
                      {sheetUrl ? <SheetFrameView url={sheetUrl} rect={rect} mode="contain" className="w-full h-full"/> : <span className="text-[9px] text-red-400">missing</span>}
                      {/* Badge select/unselect (USER): ✓ hijau = frame ni main
                          dalam animation. Klik = keluarkan dari animation
                          (pindah ke row Excluded, boleh select balik). */}
                      <button
                        onClick={(e) => { e.stopPropagation(); toggleFrameOut(i); }}
                        disabled={sheetFrames.length <= 1}
                        title={sheetFrames.length <= 1 ? "Animation needs at least one frame" : "Remove this frame from the animation"}
                        className="absolute top-0.5 right-0.5 z-10 w-[18px] h-[18px] flex items-center justify-center rounded-full bg-[#2f8f4e] text-white hover:bg-[#3fae5f] disabled:opacity-40"
                      >
                        <Check size={11}/>
                      </button>
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-1">
                        <button onClick={() => moveFrame(i, -1)} disabled={i===0} className="text-[#ddd] disabled:opacity-30"><ChevronLeft size={13}/></button>
                        <button onClick={() => moveFrame(i, 1)} disabled={i===sheetFrames.length-1} className="text-[#ddd] disabled:opacity-30"><ChevronRight size={13}/></button>
                        <button onClick={() => removeFrame(i)} title="Delete this frame permanently (Re-cut can regenerate it)" className="text-red-300"><Trash2 size={13}/></button>
                      </div>
                      <div className="absolute bottom-0 inset-x-0 text-[8px] text-[#aaa] bg-black/70 px-1 truncate">{`${Math.round(rect.w)}×${Math.round(rect.h)}`}</div>
                    </div>
                  ))}
                  {!isSheet && selected.frameAssetIds.map((id, i) => (
                    <div key={`${id}-${i}`} className="relative group bg-[#222226] p-1 h-16 flex items-center justify-center">
                      <div className="absolute top-0 left-0 text-[9px] bg-black/70 text-white px-1 rounded-br">{i+1}</div>
                      {assetUrl(id) ? <img src={assetUrl(id)} className="max-w-full max-h-full object-contain"/> : <span className="text-[9px] text-red-400">missing</span>}
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-1">
                        <button onClick={() => moveFrame(i, -1)} disabled={i===0} className="text-[#ddd] disabled:opacity-30"><ChevronLeft size={13}/></button>
                        <button onClick={() => { setReplaceIndex(i); setShowFramePicker(true); }} className="text-blue-300 text-[10px] px-1">Edit</button>
                        <button onClick={() => moveFrame(i, 1)} disabled={i===selected.frameAssetIds.length-1} className="text-[#ddd] disabled:opacity-30"><ChevronRight size={13}/></button>
                        <button onClick={() => removeFrame(i)} className="text-red-300"><Trash2 size={13}/></button>
                      </div>
                      <div className="absolute bottom-0 inset-x-0 text-[8px] text-[#aaa] bg-black/70 px-1 truncate">{assetName(id)}</div>
                    </div>
                  ))}
                  {!isSheet && (
                    <button onClick={() => { setReplaceIndex(null); setShowFramePicker(true); }} className="h-16 w-full bg-[#222226] flex items-center justify-center text-[#777] hover:text-[#ddd] hover:bg-[#29292f]" title="Add frame"><Plus size={16}/></button>
                  )}
                </div>
                {isSheet && excludedFrames.length > 0 && (
                  <div className="mt-2">
                    <div className="text-[10px] uppercase tracking-wider text-[#777] font-bold mb-1">
                      Not in animation ({excludedFrames.length}) — tap + to select it back
                    </div>
                    <div className="flex gap-1.5 overflow-x-auto pb-1">
                      {excludedFrames.map((e) => (
                        <div key={`ex-${e.fullIdx}`} className="relative shrink-0 w-12 h-12 rounded border border-[#5a2323] bg-[#050505] overflow-hidden cursor-default">
                          <div className="w-full h-full opacity-35 grayscale">
                            {sheetUrl ? <SheetFrameView url={sheetUrl} rect={e.rect} mode="contain" className="w-full h-full"/> : null}
                          </div>
                          <span className="absolute top-0 left-0 text-[8px] bg-black/70 text-[#999] px-1 rounded-br">{e.fullIdx + 1}</span>
                          <button
                            onClick={() => reincludeFrame(e.rect)}
                            title="Select this frame back into the animation"
                            className="absolute inset-0 m-auto w-[22px] h-[22px] flex items-center justify-center rounded-full bg-[#2f8f4e] text-white hover:bg-[#3fae5f]"
                          >
                            <Plus size={12}/>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-between pt-2 border-t border-[#333]">
                <div className="flex gap-2">
                  <button onClick={duplicateClip} className="px-3 py-1 bg-[#2a2a2f] text-[#ccc] hover:bg-[#38383f] text-[11px] font-medium flex items-center gap-1"><Copy size={12}/> Duplicate</button>
                  <button onClick={deleteClip} className="px-3 py-1 bg-[#2b2021] text-[#d68a8a] hover:bg-[#392627] text-[11px] font-medium">Delete Clip</button>
                </div>
                <button onClick={onClose} className="px-4 py-1 bg-[#d6d6d6] text-[#111] hover:bg-white text-[11px] font-semibold">Done</button>
              </div>
            </div>
          )}
        </div>
      </div>

      {showFramePicker && selected && (
        <div className="fixed inset-0 z-[230] bg-black/65 flex items-center justify-center p-4" onClick={() => setShowFramePicker(false)}>
          <div className="bg-[#19191c] w-full max-w-2xl max-h-[75vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="p-3 bg-[#202024] flex items-center justify-between">
              <span className="text-xs text-[#ddd] font-semibold">Select Frame Image</span>
              <button onClick={() => setShowFramePicker(false)} className="text-[#888] hover:text-white"><X size={16}/></button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
              {imageAssets.map((a) => (
                <button key={a.id} onClick={() => addOrReplaceFrame(a.id)} className="bg-[#222226] hover:bg-[#2b2b31] p-2 h-24 flex flex-col items-center justify-center gap-1">
                  <div className="w-full flex-1 flex items-center justify-center overflow-hidden"><img src={a.url} className="max-w-full max-h-full object-contain"/></div>
                  <div className="text-[9px] text-[#aaa] truncate w-full">{a.name}</div>
                </button>
              ))}
              {imageAssets.length === 0 && <div className="col-span-full text-center text-[#777] text-xs py-8">No image assets. Add sprites/drawings first.</div>}
            </div>
          </div>
        </div>
      )}

      <SpriteSheetCutter
        open={showCutter}
        onClose={() => { setShowCutter(false); setRecutClipId(null); }}
        assets={imageAssets}
        onCreate={applySheetClip}
        initialAssetId={cutterAssetId}
        initialCutter={recutInitialCutter}
        defaultName={recutClip ? recutClip.name : `animation ${clips.length + 1}`}
      />
    </div>
  );
}
