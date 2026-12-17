"use client";

import React, { useEffect, useState } from "react";
import { parseGamePackageZip } from "@/lib/gamePackageZip";
import { parseGamePackage } from "@/lib/gamePackage";
import { decryptGamePackage, encryptGamePackage, isLikelyEncrypted } from "@/lib/gameCrypto";
import { getInstalledGame, saveInstalledGame } from "@/lib/installStorage";
import { resolvePlayPackage } from "@/lib/playPackageResolver";
import GameEngineApp from "@/app/components/GameEngineApp";

// FIX (REACT #310): Previously used next/dynamic with { ssr: false } which
// caused hooks violation — first render showed Loading (no hooks from
// GameEngineApp), then dynamic import resolved and GameEngineApp's 100+ hooks
// appeared. React saw different hook count = error #310.
// Now: direct import. GameEngineApp is always loaded. Loading state is handled
// by a conditional return BEFORE rendering GameEngineApp (same hook count
// every render).

const STORAGE_SERVER = "/storage";
const STORAGE_USER = "default-user";
const PKG_CACHE = "sf-play-packages-v1";

// ---------------------------------------------------------------------------
// Package resolution — CURRENT-PUBLISH-FIRST with offline fallback.
//
// Online Play first fetches fresh publish metadata, then uses an encrypted
// cache entry keyed to that exact token or downloads the current package.
// Older installed/mismatched copies are only offline fallbacks, so they cannot
// shadow Update.
// Local Play Export (?local=blob) bypasses this path and remains fully offline.
// ---------------------------------------------------------------------------

async function unwrapPackage(blob: Blob): Promise<Blob> {
  if (isLikelyEncrypted(blob)) {
    return new Blob([await decryptGamePackage(blob)]);
  }
  return blob;
}

function pkgCacheUrl(gameId: string, version: string): string {
  return `/__sf-package/${encodeURIComponent(gameId)}@${encodeURIComponent(version)}`;
}

async function readPlayCache(gameId: string, version: string | null): Promise<Blob | null> {
  try {
    if (typeof caches === "undefined") return null;
    const cache = await caches.open(PKG_CACHE);
    if (version) {
      const hit = await cache.match(pkgCacheUrl(gameId, version));
      if (hit) return await hit.blob();
      return null;
    }
    // Offline and we don't know the version: take any cached copy of this game.
    const keys = await cache.keys();
    const prefix = `/__sf-package/${encodeURIComponent(gameId)}@`;
    const found = keys.find((k) => new URL(k.url).pathname.startsWith(prefix));
    if (!found) return null;
    const hit = await cache.match(found);
    return hit ? await hit.blob() : null;
  } catch {
    return null;
  }
}

async function writePlayCache(gameId: string, version: string, encrypted: Blob): Promise<void> {
  try {
    if (typeof caches === "undefined") return;
    const cache = await caches.open(PKG_CACHE);
    // Drop older versions of this game so the cache doesn't grow per publish.
    const prefix = `/__sf-package/${encodeURIComponent(gameId)}@`;
    for (const k of await cache.keys()) {
      if (new URL(k.url).pathname.startsWith(prefix)) await cache.delete(k);
    }
    await cache.put(
      pkgCacheUrl(gameId, version),
      new Response(encrypted, { headers: { "Content-Type": "application/octet-stream" } }),
    );
  } catch {
    // best-effort
  }
}

/** Fetch a fresh publish token; bypass both browser and server catalog caches. */
async function fetchVersion(gameId: string): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const r = await fetch(
      `${STORAGE_SERVER}/v1/users/${STORAGE_USER}/objects/games/${encodeURIComponent(gameId)}.meta.json?fresh=1`,
      { headers: { "X-User-Id": STORAGE_USER }, signal: ctrl.signal, cache: "no-store" },
    );
    if (!r.ok) return null;
    const m = (await r.json()) as { publishedAt?: number; version?: string };
    return `${m.publishedAt ?? 0}-${m.version ?? "0"}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function resolvePackageBlob(
  gameId: string,
  setStage: (s: string) => void,
): Promise<Blob> {
  setStage("Checking game...");
  const installedRecordRef: { current: Awaited<ReturnType<typeof getInstalledGame>> } = { current: null };
  const resolved = await resolvePlayPackage({
    fetchVersion: () => fetchVersion(gameId),
    readVersionedCache: (version) => readPlayCache(gameId, version),
    readAnyCache: () => readPlayCache(gameId, null),
    readInstalled: async () => {
      installedRecordRef.current = await getInstalledGame(gameId);
      return installedRecordRef.current?.zipBlob instanceof Blob ? installedRecordRef.current.zipBlob : null;
    },
    downloadLatest: async (version) => {
      setStage("Downloading game package...");
      // Include the publish token in the URL as well as using no-store. This
      // protects against stale intermediaries that ignore stable-URL updates.
      const cacheBust = version || String(Date.now());
      const resp = await fetch(
        `${STORAGE_SERVER}/v1/users/${STORAGE_USER}/objects/games/${encodeURIComponent(gameId)}.aegame.zip?v=${encodeURIComponent(cacheBust)}`,
        { headers: { "X-User-Id": STORAGE_USER }, cache: "no-store" },
      );
      if (!resp.ok) {
        throw new Error(
          resp.status === 404 || resp.status === 502 || resp.status === 503
            ? `Game package unavailable (${resp.status}). Install the game while online to play offline.`
            : `Download failed: ${resp.status}`,
        );
      }
      const raw = await resp.blob();
      if (version) {
        try {
          const encrypted = await encryptGamePackage(raw);
          await writePlayCache(gameId, version, encrypted);
        } catch {
          // caching is best-effort — the play itself must not fail because of it
        }
      }
      return raw;
    },
  });

  const raw = await unwrapPackage(resolved.blob);
  const installedRecord = installedRecordRef.current;
  if (resolved.source === "installed" && installedRecord && !isLikelyEncrypted(resolved.blob)) {
    // Older GameHub builds stored installed packages unencrypted. Upgrade at
    // rest without delaying playback; this remains only an offline fallback.
    void saveInstalledGame({ ...installedRecord, zipBlob: raw }).catch(() => {});
  }
  return raw;
}

export default function PlayPage() {
  const [project, setProject] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadStage, setLoadStage] = useState<string>("Loading game...");

  // ESC EXIT (PLAYER PAGE): Catch Escape during loading/parsing; both the C++
  // host and the legacy GameEngineApp host use the same parent exit message.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      try {
        if (window.parent !== window) {
          parent.postMessage({ type: "applet-exit", source: "applet-player" }, "*");
        } else {
          window.history.back();
        }
      } catch {}
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadGame() {
      try {
        const params = new URLSearchParams(window.location.search);
        // PHASE-2 (ONE ENGINE): there is exactly ONE runtime — GameEngineApp
        // (playOnly) on the shared runtime-core kernel with Box2D C++ (WASM)
        // physics. The legacy `?engine=cpp` C++ runner host was REMOVED
        // (its physics was never migrated); the param is ignored so old
        // links still play instead of erroring.
        const gameId = params.get("game");
        const localMode = params.get("local"); // "1" = IndexedDB, "blob" = sessionStorage blob URL

        // LOCAL BLOB MODE: project package is passed directly from editor (no server needed).
        // Runtime selection happens below: C++/WASM by default, legacy TS via ?engine=ts.
        if (localMode === "blob") {
          if (!cancelled) setLoadStage("Loading local project...");
          const blobUrl = sessionStorage.getItem('applet:local-play-blob');
          if (!blobUrl) {
            if (!cancelled) { setError("Local project blob not found. Please try again."); setLoading(false); }
            return;
          }
          const resp = await fetch(blobUrl);
          if (!resp.ok) {
            if (!cancelled) { setError(`Failed to load local project: ${resp.status}`); setLoading(false); }
            return;
          }
          const zipBlob = await resp.blob();
          if (!cancelled) setLoadStage("Parsing game package...");
          const parsed = await parseGamePackageZip(zipBlob);
          if (!parsed.ok) {
            if (!cancelled) { setError(`Parse failed: ${parsed.error}`); setLoading(false); }
            return;
          }
          if (!cancelled) { setProject(parsed.package.project); setLoading(false); }
          return;
        }

        if (!gameId) {
          if (!cancelled) { setError("No game ID"); setLoading(false); }
          return;
        }
        const realId = gameId.startsWith("pub-") ? gameId.slice(4) : gameId;

        // localMode "1" no longer lets an older install shadow a republish;
        // published Play stays current-first and uses local data as offline fallback.
        void localMode;
        const zipBlob = await resolvePackageBlob(realId, (st) => {
          if (!cancelled) setLoadStage(st);
        });

        if (!cancelled) setLoadStage("Parsing game package...");
        const parsed = await parseGamePackageZip(zipBlob);
        if (!parsed.ok) {
          if (!cancelled) { setError(`Parse failed: ${parsed.error}`); setLoading(false); }
          return;
        }
        if (!cancelled) { setProject(parsed.package.project); setLoading(false); }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        // RECOVERY (laporan keselamatan): pakej yang dipasang dengan kunci lama
        // (device fingerprint) tak boleh didecrypt selepas kunci ditukar kepada
        // kunci build stabil. Beri arahan pemulihan yang jelas.
        if (/Decryption failed/i.test(msg)) {
          if (!cancelled) {
            setError(
              "Game package cannot be opened (encrypted with an older app key). " +
              "Please uninstall and re-download / re-install this game to fix it."
            );
            setLoading(false);
          }
          return;
        }
        if (!cancelled) { setError(`Error: ${msg}`); setLoading(false); }
      }
    }
    loadGame();
    return () => { cancelled = true; };
  }, []);

  if (loading) {
    return (
      <div style={{
        position: "fixed", inset: 0, background: "#000", color: "#fff",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontFamily: "system-ui, sans-serif",
      }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 14, opacity: 0.7, marginBottom: 8 }}>{loadStage}</div>
          <div style={{
            width: 120, height: 3, background: "rgba(255,255,255,0.15)",
            borderRadius: 2, overflow: "hidden", margin: "0 auto",
          }}>
            <div style={{
              width: "40%", height: "100%", background: "#66c0f4",
              borderRadius: 2,
              animation: "playLoadingSlide 1.2s ease-in-out infinite",
            }} />
          </div>
          <style>{`
            @keyframes playLoadingSlide {
              0% { transform: translateX(-100%); }
              100% { transform: translateX(350%); }
            }
          `}</style>
        </div>
      </div>
    );
  }

  if (error || !project) {
    return (
      <div style={{
        position: "fixed", inset: 0, background: "#000", color: "#fecaca",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontFamily: "system-ui, sans-serif", padding: 20,
      }}>
        <div style={{ textAlign: "center", maxWidth: 400 }}>
          <div style={{ fontSize: 16, fontWeight: "bold", marginBottom: 8 }}>Failed to load</div>
          <div style={{ fontSize: 12, opacity: 0.7 }}>{error || "Unknown error"}</div>
        </div>
      </div>
    );
  }

  const onBack = () => {
    try { parent.postMessage({ type: "applet-exit", source: "applet-player" }, "*"); } catch {}
  };

  // PHASE-2 (ONE ENGINE): single runtime for play — GameEngineApp playOnly
  // on the shared runtime-core kernel (Box2D C++ WASM physics). The legacy
  // CppStandaloneHost (`?engine=cpp`) was removed.
  return <GameEngineApp project={project} playOnly={true} onBack={onBack} />;
}
