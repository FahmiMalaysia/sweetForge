"use client";

/**
 * GameSettingsModal — Configure app-level settings for APK export.
 *
 * Modal ni centralized SEMUA app settings di satu tempat:
 * - App Information: name, package, version
 * - Visual Assets: app icon + Splash Studio
 * - Startup Behavior: which scene loads first
 * - AdMob: ad unit IDs
 *
 * Gaya UI ikut panel inspector engine (label senyap, kawalan padat, panel
 * #232323 + border halus) — bukan kartu biru generik.
 *
 * Data disimpan dalam `project.gameSettings`; parent (GameEngineUI) persist
 * ke IndexedDB via normal project save. Semua label guna i18n.t().
 */
import React, { useState, useRef } from "react";
import { X, Upload, Smartphone, Check } from "lucide-react";
import { t, useLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { type GameSettings, validatePackageName, validateVersion } from "./types";
import { SplashSettings } from "./SplashSettings";
import { compressImage } from "@/app/lib/imageUtils";

interface GameSettingsModalProps {
  visible: boolean;
  onClose: () => void;
  settings: GameSettings;
  onChange: (settings: GameSettings) => void;
  /** Scenes list untuk startup scene picker. */
  scenes: { id: string; name: string }[];
  /** Orientasi game semasa (resolutionMode) — bingkai pratonton splash
   *  ikut bentuk sebenar Run/APK (permintaan user v1.4.0). */
  orientation: "portrait" | "landscape";
  // NOTE: Display Orientation & Display Mode live in Engine Settings now
  // (user request: buang butang orientasi di Game Settings). The device
  // rotation lock resolves through project.resolutionMode — see
  // resolveExportOrientationLock() in lib/gameResolution.ts.
}

// v1.4.0 (permintaan user: "buang semua line kecil"): TIADA lagi border
// nipis pada panel/section — kumpulan dikenali melalui header + latar
// berbeza sahaja. Fokus input neutral (bukan biru).
const panelCls = "bg-[#232323] rounded px-2 py-2 space-y-1.5";
const headerCls = "text-[10px] font-bold text-[#777] uppercase tracking-wider";
const labelCls = "text-[10px] text-[#888] block";
const inputCls = "w-full bg-[#161616] border border-[#2e2e2e] rounded px-2 py-1 text-xs text-[#ddd] outline-none focus:border-[#555]";
const uploadBtnCls = "inline-flex items-center gap-1 px-2 py-1 bg-[#2a2a2a] hover:bg-[#333] border border-[#3a3a3a] text-[#bbb] rounded text-[10px]";

export function GameSettingsModal({ visible, onClose, settings, onChange, scenes, orientation }: GameSettingsModalProps) {
  // Subscribe to language changes.
  useLanguage();
  const [showSaved, setShowSaved] = useState(false);
  const iconInputRef = useRef<HTMLInputElement>(null);

  const update = (patch: Partial<GameSettings>) => {
    onChange({ ...settings, ...patch });
    setShowSaved(false);
  };

  if (!visible) return null;

  const handleIconUpload = async (file: File) => {
    try {
      // Compress to max 100KB, keep aspect ratio. 512x512 recommended for Android.
      const dataUrl = await compressImage(file, 100000);
      update({ appIcon: dataUrl });
    } catch (err) {
      console.error("Icon upload failed:", err);
    }
  };

  const pkgValidation = validatePackageName(settings.packageName);
  const verValidation = validateVersion(settings.version);

  const handleSave = () => {
    setShowSaved(true);
    setTimeout(() => setShowSaved(false), 2000);
    // Parent sudah auto-save via onChange. Just visual feedback.
  };

  return (
    <div className="flat-outline-ui fixed inset-0 z-[400] bg-black/70 flex items-start justify-center px-3 pt-2">
      {/* v1.4.4 (user: "popup rapat ke atas + rapatkan space Y"): modal
          melekat di ATAS (items-start pt-2), tinggi penuh hampir ke bawah —
          tiada lagi modal terapung di tengah dengan ruang mati atas/bawah. */}
      <div className="bg-[#1e1e1e] border border-[#2e2e2e] rounded-lg w-full max-w-2xl h-[calc(100vh-1rem)] flex flex-col shadow-2xl">
        {/* Header — tanpa garis bawah (user: buang semua line kecil) */}
        <div className="px-3 py-1.5 flex items-center justify-between bg-[#232323]">
          <div className="flex items-center gap-2">
            <Smartphone size={14} className="text-[#888]" />
            <span className="text-sm font-bold text-[#ddd]">{t("game_settings.title")}</span>
          </div>
          <button onClick={onClose} className="text-[#888] hover:text-white p-1">
            <X size={16} />
          </button>
        </div>

        {/* Body — scrollable */}
        <div className="flex-1 overflow-y-auto px-2.5 py-2 space-y-2">

          {/* === APP INFORMATION === */}
          <section>
            <div className={cn(headerCls, "mb-1")}>{t("game_settings.app_info")}</div>
            <div className={panelCls}>
              {/* App Name */}
              <div>
                <label className={labelCls}>{t("game_settings.app_name")}</label>
                <input
                  type="text"
                  value={settings.appName}
                  onChange={e => update({ appName: e.target.value })}
                  placeholder={t("game_settings.app_name_placeholder")}
                  className={inputCls}
                />
              </div>

              {/* Package Name */}
              <div>
                <label className={labelCls}>{t("game_settings.package_name")}</label>
                <input
                  type="text"
                  value={settings.packageName}
                  onChange={e => update({ packageName: e.target.value.toLowerCase() })}
                  placeholder={t("game_settings.package_name_placeholder")}
                  className={cn(
                    inputCls,
                    "font-mono",
                    pkgValidation.valid ? "focus:border-[#555]" : "border-red-500/50 focus:border-red-500"
                  )}
                />
                {!pkgValidation.valid && (
                  <p className="text-[9px] mt-0.5 text-red-400">{pkgValidation.error}</p>
                )}
              </div>

              {/* Version */}
              <div>
                <label className={labelCls}>{t("game_settings.version")}</label>
                <input
                  type="text"
                  value={settings.version}
                  onChange={e => update({ version: e.target.value })}
                  placeholder={t("game_settings.version_placeholder")}
                  className={cn(
                    inputCls,
                    "font-mono",
                    verValidation.valid ? "focus:border-[#555]" : "border-red-500/50 focus:border-red-500"
                  )}
                />
                {!verValidation.valid && (
                  <p className="text-[9px] mt-0.5 text-red-400">{verValidation.error}</p>
                )}
              </div>

              {/* Author / Description — DIBUANG (permintaan user: tak guna).
                  Fields kekal dalam GameSettings type untuk keserasian projek
                  lama, tiada lagi UI. */}
            </div>
          </section>

          {/* === VISUAL ASSETS === */}
          <section>
            <div className={cn(headerCls, "mb-1")}>Visual Assets</div>
            <div className={panelCls}>
              {/* App Icon */}
              <div>
                <label className={labelCls}>{t("game_settings.app_icon")}</label>
                <div className="flex items-center gap-2">
                  <div className="w-12 h-12 rounded border border-[#3a3a3a] overflow-hidden bg-[#161616] flex items-center justify-center shrink-0">
                    {settings.appIcon ? (
                      <img src={settings.appIcon} alt="App Icon" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-[9px] text-[#555]">—</span>
                    )}
                  </div>
                  <div className="flex-1">
                    <input
                      ref={iconInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={e => {
                        const f = e.target.files?.[0];
                        if (f) handleIconUpload(f);
                        e.target.value = "";
                      }}
                    />
                    <button onClick={() => iconInputRef.current?.click()} className={uploadBtnCls}>
                      <Upload size={10} />
                      {settings.appIcon ? t("game_settings.app_icon_upload") : "Upload"}
                    </button>
                    {settings.appIcon && (
                      <button
                        onClick={() => update({ appIcon: undefined })}
                        className="ml-2 text-[10px] text-[#888] hover:text-red-400"
                      >
                        Remove
                      </button>
                    )}
                    <p className="text-[9px] text-[#666] mt-1">512×512 px</p>
                  </div>
                </div>
              </div>

            </div>
          </section>

          {/* === SPLASH SCREEN (v1.5.14) — seksyen sendiri, UI ditulis semula
              (SplashSettings). Satu sumber dengan Play / web export / APK. */}
          <section>
            <div className={cn(headerCls, "mb-1")}>Splash Screen</div>
            <div className={panelCls}>
              <SplashSettings settings={settings} update={update} orientation={orientation} />
            </div>
          </section>

          {/* === STARTUP BEHAVIOR === */}
          <section>
            <div className={cn(headerCls, "mb-1")}>Startup Behavior</div>
            <div className={panelCls}>
              {/* Startup Scene */}
              <div>
                <label className={labelCls}>{t("game_settings.startup_scene")}</label>
                {/* Startup scene WAJIB satu scene — tiada pilihan kosong.
                    Value fallback = scenes[0], sama dengan fallback export
                    runtime (settings.startupSceneId || scenes[0]?.id). */}
                <select
                  value={scenes.some(s => s.id === settings.startupSceneId) ? settings.startupSceneId : (scenes[0]?.id || "")}
                  onChange={e => update({ startupSceneId: e.target.value })}
                  className={inputCls}
                >
                  {scenes.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* === THEME — DIBUANG (permintaan user: "memang tak guna").
              themeColor kekal dalam GameSettings type sebagai nilai lalai
              untuk background splash/status bar export; tiada lagi UI. */}

          {/* AdMob — ad unit IDs for the exported APK. */}
          <section>
            <div className={cn(headerCls, "mb-1")}>AdMob</div>
            <div className={panelCls}>
              <div>
                <label className={labelCls}>App ID</label>
                <input
                  type="text"
                  value={settings.admobAppId || ""}
                  onChange={e => update({ admobAppId: e.target.value })}
                  placeholder="ca-app-pub-XXXXXXXXXXXXXXXX~XXXXXXXXXX"
                  className={cn(inputCls, "font-mono")}
                />
              </div>
              <div>
                <label className={labelCls}>Banner Ad Unit ID</label>
                <input
                  type="text"
                  value={settings.admobBannerAdUnitId || ""}
                  onChange={e => update({ admobBannerAdUnitId: e.target.value })}
                  placeholder="ca-app-pub-XXXXXXXXXXXXXXXX/XXXXXXXXXX"
                  className={cn(inputCls, "font-mono")}
                />
              </div>
              <div>
                <label className={labelCls}>Interstitial Ad Unit ID</label>
                <input
                  type="text"
                  value={settings.admobInterstitialAdUnitId || ""}
                  onChange={e => update({ admobInterstitialAdUnitId: e.target.value })}
                  placeholder="ca-app-pub-XXXXXXXXXXXXXXXX/XXXXXXXXXX"
                  className={cn(inputCls, "font-mono")}
                />
              </div>
              <p className="text-[9px] text-[#666]">
                Get your IDs from <a href="https://admob.google.com" target="_blank" rel="noreferrer" className="underline hover:text-[#999]">admob.google.com</a>. Empty unit IDs use Google&apos;s test ads.
              </p>
            </div>
          </section>

          {/* Export info hint — export actions are on the homepage project card menu */}
          <p className="text-[9px] text-[#666] leading-relaxed">{t("game_settings.export_info")}</p>
        </div>

        {/* Footer — tanpa garis atas (user: buang semua line kecil). Butang
            Save neutral (bukan biru — user: biru = AI slop). */}
        <div className="px-2.5 py-1.5 bg-[#232323] flex justify-between items-center">
          <span className="text-[10px] text-[#888]">
            {showSaved && (
              <span className="text-[#888] flex items-center gap-1">
                <Check size={11} /> {t("game_settings.saved")}
              </span>
            )}
          </span>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="px-3 py-1.5 bg-[#2a2a2a] hover:bg-[#333] border border-[#3a3a3a] text-[#ccc] rounded text-[11px]"
            >
              {t("common.close")}
            </button>
            <button
              onClick={handleSave}
              disabled={!pkgValidation.valid || !verValidation.valid}
              className={cn(
                "px-4 py-1.5 rounded text-[11px] font-bold",
                pkgValidation.valid && verValidation.valid
                  ? "bg-[#d6d6d6] hover:bg-[#e6e6e6] text-[#111]"
                  : "bg-[#2a2a2a] text-[#555] cursor-not-allowed"
              )}
            >
              {t("common.save")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
