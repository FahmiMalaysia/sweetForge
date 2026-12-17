"use client";

/**
 * SplashSettings (v1.5.14) — tetapan splash dalam Game Settings, ditulis
 * semula (menggantikan "Splash Studio").
 *
 * Kenapa ditulis semula:
 *  - Tempoh dipaparkan pada dial seret sahaja ("1500ms") — di telefon nampak
 *    seperti nilai tetap yang tak boleh disunting. Kini SEMUA nombor ialah
 *    medan yang boleh DITAIP, dengan butang − / +.
 *  - Tiada suis hidup/mati, tiada penjelasan apa maksud "min duration".
 *  - Kawalan bercampur dalam satu grid padat tanpa kumpulan.
 *
 * Susunan ikut enjin lain supaya biasa bagi dev:
 *  - Unity (Player → Splash Image): Show Splash Screen, Preview, Logo
 *    Duration, Animation, Background.
 *  - Godot (application/boot_splash): show_image, image, fullsize, bg_color,
 *    minimum_display_time.
 * Kumpulan di sini: suis → Pratonton → Timing → Logo → Background → Text.
 *
 * Pratonton & butang Preview guna buildSplashBundle — markup/CSS yang SAMA
 * dengan Play, web export dan APK (lib/splashConfig).
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Play, Upload, RotateCcw, Minus, Plus } from "lucide-react";
import { type GameSettings } from "./types";
import { compressImage } from "@/app/lib/imageUtils";
import { ColorPickerButton } from "@/app/components/CustomColorPicker";
import {
  buildSplashBundle,
  normalizeSplashConfig,
  DEFAULT_SPLASH_CONFIG,
  SPLASH_DURATION_MAX_MS,
  SPLASH_FADE_MAX_MS,
  type SplashConfig,
} from "@/lib/splashConfig";

interface SplashSettingsProps {
  settings: GameSettings;
  update: (patch: Partial<GameSettings>) => void;
  /** Orientasi game (dari resolutionMode) — bentuk bingkai pratonton. */
  orientation: "portrait" | "landscape";
}

const labelCls = "text-[10px] text-[#999] w-[84px] shrink-0";
const selectCls = "bg-[#161616] border border-[#2e2e2e] px-1.5 py-1 text-[11px] text-[#ddd] outline-none focus:border-[#555]";
const btnCls = "inline-flex items-center gap-1 px-2 py-1 bg-[#2a2a2a] hover:bg-[#333] border border-[#3a3a3a] text-[#ccc] text-[10px]";
const groupTitleCls = "text-[9px] font-semibold uppercase tracking-wider text-[#777] pt-1";

/**
 * Medan nombor yang boleh DITAIP (+ butang − / +). Nilai disimpan dalam unit
 * asal (cth. ms); `scale` menukar paparan (1000 → saat). Taip bebas; nilai
 * disahkan & dikepit bila keluar medan atau tekan Enter.
 */
function NumField({ value, onChange, min, max, step, scale = 1, decimals = 0, unit, name }: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  /** Langkah butang − / + dalam unit PAPARAN. */
  step: number;
  scale?: number;
  decimals?: number;
  unit?: string;
  name: string;
}) {
  const shown = (v: number) => (v / scale).toFixed(decimals);
  const [text, setText] = useState(shown(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setText(shown(value)); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [value, focused]);
  const clamp = (raw: number) => Math.min(max, Math.max(min, Math.round(raw)));
  const commit = (t: string) => {
    const n = parseFloat(t.replace(",", "."));
    if (Number.isFinite(n)) onChange(clamp(n * scale));
    else setText(shown(value));
  };
  const nudge = (dir: 1 | -1) => onChange(clamp(value + dir * step * scale));
  const stepBtn = "w-6 h-6 flex items-center justify-center bg-[#2a2a2a] hover:bg-[#333] border border-[#3a3a3a] text-[#ccc] disabled:opacity-30";
  return (
    <div className="flex items-center gap-1" data-splash-field={name}>
      <button type="button" className={stepBtn} onClick={() => nudge(-1)} disabled={value <= min} aria-label={`Decrease ${name}`}><Minus size={10} /></button>
      <input
        type="text"
        inputMode="decimal"
        value={text}
        onFocus={(e) => { setFocused(true); e.target.select(); }}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => { setFocused(false); commit(e.target.value); }}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        className="w-12 h-6 bg-[#161616] border border-[#2e2e2e] text-center text-[11px] text-[#eee] outline-none focus:border-[#4a90e2]"
        aria-label={name}
      />
      <button type="button" className={stepBtn} onClick={() => nudge(1)} disabled={value >= max} aria-label={`Increase ${name}`}><Plus size={10} /></button>
      {unit && <span className="text-[10px] text-[#777]">{unit}</span>}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 min-h-[26px]">
      <span className={labelCls}>{label}</span>
      <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">{children}</div>
    </div>
  );
}

/** Bingkai pratonton — NISBAH SEBENAR canvas game (16:9 / 9:16). */
function previewBox(orientation: "portrait" | "landscape"): { width: number; height: number } {
  return orientation === "portrait" ? { width: 108, height: 192 } : { width: 240, height: 135 };
}

/** Pratonton penuh skrin dengan masa SEBENAR: masuk → tempoh → fade → tutup.
 *  Ketik untuk tutup awal. */
function SplashPlayback({ settings, onClose }: { settings: GameSettings; onClose: () => void }) {
  const bundle = useMemo(() => buildSplashBundle(settings), [settings]);
  const [fading, setFading] = useState(false);
  useEffect(() => {
    if (!bundle) { onClose(); return; }
    const t1 = setTimeout(() => setFading(true), bundle.minDurationMs);
    const t2 = setTimeout(onClose, bundle.minDurationMs + bundle.fadeOutMs + 60);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [bundle, onClose]);
  if (!bundle) return null;
  return (
    <div className="fixed inset-0 z-[600]" onClick={onClose} data-splash-playback>
      <style dangerouslySetInnerHTML={{ __html: bundle.css }} />
      <div
        className="sf-splash"
        style={{ background: bundle.bgCss, opacity: fading ? 0 : 1 }}
        dangerouslySetInnerHTML={{ __html: bundle.innerHtml }}
      />
    </div>
  );
}

export function SplashSettings({ settings, update, orientation }: SplashSettingsProps) {
  const cfg: SplashConfig = normalizeSplashConfig(settings.splashConfig);
  const [playing, setPlaying] = useState(false);
  const [showTextPos, setShowTextPos] = useState(
    cfg.captionOffsetXPct !== 0 || cfg.captionOffsetYPct !== 0 || cfg.captionScalePct !== 100,
  );
  const logoInputRef = useRef<HTMLInputElement>(null);
  const bgInputRef = useRef<HTMLInputElement>(null);
  const box = previewBox(orientation);

  const patch = (p: Partial<SplashConfig>) => update({ splashConfig: { ...cfg, ...p } });

  const bundle = useMemo(() => buildSplashBundle(settings), [settings]);
  const previewKey = JSON.stringify(cfg) + "|" + (settings.splashScreen || "").length + "|" + (settings.splashBgImage || "").length + "|" + (settings.appIcon || "").length + "|" + (settings.appName || "");

  const upload = async (file: File, target: "logo" | "bg" | "icon") => {
    try {
      const maxBytes = target === "bg" ? 300000 : target === "logo" ? 200000 : 100000;
      const dataUrl = await compressImage(file, maxBytes);
      if (target === "logo") update({ splashScreen: dataUrl });
      else if (target === "bg") update({ splashBgImage: dataUrl });
      else update({ appIcon: dataUrl });
    } catch (err) {
      console.error("Splash upload failed:", err);
    }
  };

  const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
  const hasText = cfg.showAppName || cfg.tagline.trim().length > 0;

  return (
    <div className="bg-[#1e1e1e] px-2 py-2 space-y-2" data-splash-settings>
      {/* Suis utama */}
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <div className="text-[11px] text-[#e6e6e6]">Show splash screen</div>
          <div className="text-[9px] text-[#777]">Shown first when the game starts, while it loads.</div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={cfg.enabled}
          data-splash-enabled={cfg.enabled ? "on" : "off"}
          onClick={() => patch({ enabled: !cfg.enabled })}
          className={`toggle-pill relative w-8 h-[18px] rounded-full transition-colors ${cfg.enabled ? "bg-[#4a90e2]" : "bg-[#3a3a3a]"}`}
        >
          <span className={`toggle-thumb absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white transition-all ${cfg.enabled ? "left-[16px]" : "left-[2px]"}`} />
        </button>
      </div>

      {cfg.enabled && (
        <>
          {/* Pratonton */}
          <div className="flex items-end gap-2">
            <div
              className="relative overflow-hidden bg-[#141414] border border-[#3a3a3a] shrink-0"
              style={{ width: box.width, height: box.height }}
            >
              {bundle ? (
                <>
                  <style dangerouslySetInnerHTML={{ __html: bundle.css }} />
                  <div
                    key={previewKey}
                    className="sf-splash"
                    // zIndex 0 + absolute: CSS .sf-splash ialah fixed z-9999
                    // global — tanpa ini pratonton kecil melimpah ke atas modal.
                    style={{ position: "absolute", zIndex: 0, background: bundle.bgCss, transition: "none" }}
                    dangerouslySetInnerHTML={{ __html: bundle.innerHtml }}
                  />
                </>
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[9px] text-[#666] text-center px-2">
                  Nothing to show — add a game name or pick another logo type.
                </div>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <button type="button" data-splash-preview onClick={() => setPlaying(true)} disabled={!bundle} className={btnCls + " disabled:opacity-40 disabled:cursor-not-allowed"}>
                <Play size={10} /> Preview
              </button>
              <button
                type="button"
                onClick={() => update({ splashConfig: { ...DEFAULT_SPLASH_CONFIG }, splashScreen: undefined, splashBgImage: undefined })}
                className={btnCls}
                title="Back to the default splash (engine logo on black)"
              >
                <RotateCcw size={10} /> Reset
              </button>
            </div>
          </div>

          {/* TIMING */}
          <div className={groupTitleCls}>Timing</div>
          <Row label="Duration">
            <NumField name="duration" value={cfg.minDurationMs} onChange={(v) => patch({ minDurationMs: v })}
              min={0} max={SPLASH_DURATION_MAX_MS} step={0.5} scale={1000} decimals={1} unit="s" />
          </Row>
          <Row label="Fade out">
            <NumField name="fade" value={cfg.fadeOutMs} onChange={(v) => patch({ fadeOutMs: v })}
              min={0} max={SPLASH_FADE_MAX_MS} step={0.1} scale={1000} decimals={1} unit="s" />
          </Row>
          <Row label="Entrance">
            <select value={cfg.enterAnim} onChange={(e) => patch({ enterAnim: e.target.value as SplashConfig["enterAnim"] })} className={selectCls}>
              <option value="fade">Fade in</option>
              <option value="zoom">Zoom in</option>
              <option value="slide">Slide up</option>
              <option value="none">None</option>
            </select>
          </Row>
          <p className="text-[9px] leading-snug text-[#777]" data-splash-timing-note>
            {cfg.minDurationMs === 0
              ? "Disappears as soon as the game has loaded."
              : `Stays for ${seconds(cfg.minDurationMs)}. If the game needs longer to load, it waits until the game is ready.`}
            {" "}Same in Play, web export and the Android APK.
          </p>

          {/* LOGO */}
          <div className={groupTitleCls}>Logo</div>
          <Row label="Show">
            <select value={cfg.mode} onChange={(e) => patch({ mode: e.target.value as SplashConfig["mode"] })} className={selectCls}>
              <option value="image">Image</option>
              <option value="icon">App icon</option>
              <option value="text">Game name (text)</option>
              <option value="none">Nothing</option>
            </select>
            {cfg.mode === "image" && (
              <>
                <input ref={logoInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f, "logo"); e.target.value = ""; }} />
                <button type="button" onClick={() => logoInputRef.current?.click()} className={btnCls}>
                  <Upload size={10} /> {settings.splashScreen ? "Replace" : "Upload"}
                </button>
                {settings.splashScreen
                  ? <button type="button" onClick={() => update({ splashScreen: undefined })} className="text-[10px] text-[#888] hover:text-red-400">Remove</button>
                  : <span className="text-[9px] text-[#666]">using engine logo</span>}
              </>
            )}
            {cfg.mode === "icon" && !settings.appIcon && <span className="text-[9px] text-[#666]">no app icon yet — using engine logo</span>}
            {cfg.mode === "text" && <span className="text-[10px] text-[#aaa] truncate">{settings.appName || "set the app name above"}</span>}
          </Row>
          {cfg.mode !== "none" && (
            <Row label="Size">
              <NumField name="size" value={cfg.logoScalePct} onChange={(v) => patch({ logoScalePct: v })} min={5} max={100} step={5} unit="% of screen width" />
            </Row>
          )}
          <Row label="Position">
            <select value={cfg.logoPosition} onChange={(e) => patch({ logoPosition: e.target.value as SplashConfig["logoPosition"] })} className={selectCls}>
              <option value="center">Centre</option>
              <option value="lower">Lower</option>
            </select>
          </Row>
          {(cfg.mode === "image" || cfg.mode === "icon") && (
            <Row label="Round corners">
              <NumField name="corners" value={cfg.cornerRadius} onChange={(v) => patch({ cornerRadius: v })} min={0} max={48} step={2} unit="px" />
            </Row>
          )}

          {/* BACKGROUND */}
          <div className={groupTitleCls}>Background</div>
          <Row label="Fill">
            <select value={cfg.bg} onChange={(e) => patch({ bg: e.target.value as SplashConfig["bg"] })} className={selectCls}>
              <option value="color">Colour</option>
              <option value="gradient">Gradient</option>
              <option value="image">Image</option>
            </select>
            {cfg.bg === "color" && (
              <ColorPickerButton color={cfg.bgColor} onChange={(hex) => patch({ bgColor: hex })} label={cfg.bgColor} />
            )}
            {cfg.bg === "gradient" && (
              <>
                <ColorPickerButton color={cfg.gradientFrom} onChange={(hex) => patch({ gradientFrom: hex })} label="From" />
                <ColorPickerButton color={cfg.gradientTo} onChange={(hex) => patch({ gradientTo: hex })} label="To" />
              </>
            )}
            {cfg.bg === "image" && (
              <>
                <input ref={bgInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f, "bg"); e.target.value = ""; }} />
                <button type="button" onClick={() => bgInputRef.current?.click()} className={btnCls}>
                  <Upload size={10} /> {settings.splashBgImage ? "Replace" : "Upload"}
                </button>
                {settings.splashBgImage && (
                  <select value={cfg.bgFit} onChange={(e) => patch({ bgFit: e.target.value as SplashConfig["bgFit"] })} className={selectCls} title="How the image fills the screen">
                    <option value="cover">Fill screen</option>
                    <option value="contain">Fit inside</option>
                  </select>
                )}
              </>
            )}
          </Row>
          {cfg.bg === "gradient" && (
            <Row label="Angle">
              <NumField name="angle" value={cfg.gradientAngle} onChange={(v) => patch({ gradientAngle: v })} min={0} max={360} step={15} unit="°" />
            </Row>
          )}
          {cfg.bg === "image" && !settings.splashBgImage && (
            <Row label="Until uploaded">
              <ColorPickerButton color={cfg.bgColor} onChange={(hex) => patch({ bgColor: hex })} label={cfg.bgColor} />
            </Row>
          )}

          {/* TEXT */}
          <div className={groupTitleCls}>Text under the logo</div>
          <Row label="Game name">
            <label className="flex items-center gap-1.5 text-[10px] text-[#ccc] cursor-pointer">
              <input type="checkbox" checked={cfg.showAppName} onChange={(e) => patch({ showAppName: e.target.checked })} />
              Show
            </label>
          </Row>
          <Row label="Tagline">
            <input
              type="text"
              value={cfg.tagline}
              onChange={(e) => patch({ tagline: e.target.value })}
              placeholder="optional"
              maxLength={120}
              className="flex-1 min-w-[90px] bg-[#161616] border border-[#2e2e2e] px-2 py-1 text-[11px] text-[#ddd] outline-none focus:border-[#555]"
            />
          </Row>
          {(hasText || cfg.mode === "text") && (
            <Row label="Colour">
              <ColorPickerButton color={cfg.textColor} onChange={(hex) => patch({ textColor: hex })} label={cfg.textColor} />
              {hasText && (
                <button type="button" onClick={() => setShowTextPos((v) => !v)} className="text-[10px] text-[#8ab4f8] hover:underline">
                  {showTextPos ? "Hide size & position" : "Size & position…"}
                </button>
              )}
            </Row>
          )}
          {hasText && showTextPos && (
            <>
              <Row label="Text size">
                <NumField name="text-size" value={cfg.captionScalePct} onChange={(v) => patch({ captionScalePct: v })} min={30} max={200} step={10} unit="%" />
              </Row>
              <Row label="Move right">
                <NumField name="text-x" value={cfg.captionOffsetXPct} onChange={(v) => patch({ captionOffsetXPct: v })} min={-40} max={40} step={1} unit="% of width" />
              </Row>
              <Row label="Move down">
                <NumField name="text-y" value={cfg.captionOffsetYPct} onChange={(v) => patch({ captionOffsetYPct: v })} min={-40} max={40} step={1} unit="% of height" />
              </Row>
            </>
          )}
        </>
      )}

      {playing && <SplashPlayback settings={settings} onClose={() => setPlaying(false)} />}
    </div>
  );
}
