"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { buildSplashBundle, splashRemainingMs, SPLASH_READY_FLAG, SPLASH_SAFETY_MS } from "@/lib/splashConfig";

/**
 * Overlay splash untuk mod playOnly (/play + RUN "play like export"). Guna
 * buildSplashBundle(gameSettings) — bundle yang SAMA dengan templat export
 * (buildStandaloneIndexHtml) dan pratonton dalam Game Settings: satu sumber
 * markup + CSS, jadi paparan Play = web export = APK.
 *
 * Tempoh (v1.5.14) — peraturan SAMA dengan skrip splash export:
 * splash hilang pada max(tempoh dev, runtime sedia), dikira dari saat ia
 * muncul. "Sedia" = event "applet:ready" ATAU bendera SPLASH_READY_FLAG
 * (event mungkin sudah dihantar sebelum efek ini mendaftar). Jaring
 * keselamatan SPLASH_SAFETY_MS hanya untuk boot yang gagal — dahulu
 * fallback 3s di sini yang diam-diam menentukan tempoh.
 */
export default function SplashOverlay({
  gameSettings,
  onDone,
}: {
  gameSettings: any;
  onDone: () => void;
}) {
  const bundle = useMemo(() => buildSplashBundle(gameSettings), [gameSettings]);
  const [fading, setFading] = useState(false);
  const [gone, setGone] = useState(false);
  const doneRef = useRef(false);
  // Splash tiada/dimatikan → terus selesai (jangan biar pemanggil menunggu).
  useEffect(() => {
    if (!bundle) onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bundle]);

  useEffect(() => {
    if (!bundle) return;
    const startedAt = Date.now();
    const MIN_MS = bundle.minDurationMs;
    const FADE_MS = bundle.fadeOutMs;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const finish = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      timers.push(setTimeout(() => {
        setFading(true);
        timers.push(setTimeout(() => {
          setGone(true);
          onDone();
        }, FADE_MS + 60));
      }, splashRemainingMs(MIN_MS, Date.now() - startedAt)));
    };
    window.addEventListener("applet:ready", finish);
    if ((window as any)[SPLASH_READY_FLAG]) finish();
    timers.push(setTimeout(finish, SPLASH_SAFETY_MS));
    return () => {
      window.removeEventListener("applet:ready", finish);
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bundle]);

  if (!bundle || gone) return null;
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: bundle.css }} />
      {/*
        FIX (SPLASH TAK NAMPAK DI PLAY-EXPORT): RunPreview root ialah
        fixed z-[99999] — ia menutup splash lama (z 9999) sepenuhnya, jadi
        dev nampak skrin hitam/kelabu tanpa splash walaupun overlay dirender.
        Pembalut ini mengangkat splash KE ATAS RunPreview (z 100000) dan
        pointer-events-none supaya splash tidak sesatkan sentuhan semasa
        runtime boot di sebaliknya.
      */}
      <div className="fixed inset-0 z-[100000] pointer-events-none">
        <div
          id="splash"
          className="sf-splash"
          style={{
            background: bundle.bgCss,
            opacity: fading ? 0 : 1,
          }}
          dangerouslySetInnerHTML={{ __html: bundle.innerHtml }}
        />
      </div>
    </>
  );
}
