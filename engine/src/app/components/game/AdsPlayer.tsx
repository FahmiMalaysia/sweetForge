"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { getServerBase, getAuthHeaders } from "@/lib/apiClient";
import { AD_DURATION_SEC } from "@/lib/adsConfig";
import {
  AdCreative,
  CachedAd,
  PendingPlay,
  enqueuePendingPlay,
  readPendingPlays,
  readRecentIds,
  rememberRecentId,
  readAdCache,
  writeAdCache,
  writePendingPlays,
  sanitizeCreative,
} from "@/lib/adCreative";
import { AdCreativeView } from "./AdCreativeView";

/**
 * AdsPlayer — shows a 10-second ad drawn by the engine (no video, no HTML).
 *
 * Flow:
 * 1. Game script calls play_ad → showAdNow(adType) opens the overlay.
 * 2. Ask the server for the next ad (tiny JSON). If that fails because we are
 *    offline, use the last ad cached on this device.
 * 3. The ad plays for AD_DURATION_SEC, then the view is reported. If the report
 *    fails (offline) it is queued and sent again when the connection returns.
 * 4. "Remind me" saves a reminder to the player's Inbox. It is not a view.
 *
 * Ad types: "interstitial" (full screen, default) and "banner" (bottom bar).
 * Returns true if an ad will be shown, false if none is available.
 */

type ShowAdFn = (adType?: string) => Promise<boolean>;
let adsPlayerShowFn: ShowAdFn | null = null;

export async function showAdNow(adType: string = "interstitial"): Promise<boolean> {
  if (adsPlayerShowFn) return adsPlayerShowFn(adType);
  return false;
}

interface AdsPlayerProps {
  onComplete?: (played: boolean) => void;
}

/** The game being played (set by GameEngineApp). The developer of this game is paid. */
/** Relative image paths (/api/...) are resolved against the server, like every other API call. */
function withAbsoluteImage(c: AdCreative): AdCreative {
  if (!c.imageUrl || !c.imageUrl.startsWith("/")) return c;
  return { ...c, imageUrl: `${getServerBase()}${c.imageUrl}` };
}

function readHostGameId(): string | null {
  if (typeof window === "undefined") return null;
  const v = (window as unknown as { __sweetforgeAdHostGameId?: string | null }).__sweetforgeAdHostGameId;
  return v || null;
}

/**
 * Send one view report. Returns true when the server answered (any status:
 * the view is then either counted or rejected for good), false when the
 * request never reached the server (offline) and the report must be kept.
 */
async function postPlay(item: { campaignId: string; hostGameId: string | null }): Promise<boolean> {
  try {
    await fetch(`${getServerBase()}/api/ads/play`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...getAuthHeaders() },
      body: JSON.stringify({ campaignId: item.campaignId, hostGameId: item.hostGameId }),
    });
    return true;
  } catch {
    return false;
  }
}

export function AdsPlayer({ onComplete }: AdsPlayerProps) {
  const [visible, setVisible] = useState(false);
  const [ad, setAd] = useState<CachedAd | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [adType, setAdType] = useState<string>("interstitial");
  const [remindState, setRemindState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const campaignIdRef = useRef<string | null>(null);
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  });

  const showAd = useCallback(async (type: string = "interstitial"): Promise<boolean> => {
    setAdType(type);
    setRemindState("idle");

    let chosen: CachedAd | null = null;
    try {
      const exclude = encodeURIComponent(readRecentIds().join(","));
      const resp = await fetch(`${getServerBase()}/api/ads/next?exclude=${exclude}`, {
        headers: getAuthHeaders(),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data?.hasAd && data.campaign?.campaignId) {
          const title = String(data.campaign.gameTitle || "");
          chosen = {
            campaignId: String(data.campaign.campaignId),
            gameTitle: title,
            creative: withAbsoluteImage(sanitizeCreative(data.campaign.creative, title, data.campaign.gameId)),
          };
          writeAdCache(chosen);
        }
      }
    } catch {
      // Offline: fall back to the last ad seen on this device.
      chosen = readAdCache();
    }

    if (!chosen) {
      onCompleteRef.current?.(false);
      return false;
    }

    campaignIdRef.current = chosen.campaignId;
    rememberRecentId(chosen.campaignId);
    setAd(chosen);
    setCountdown(AD_DURATION_SEC);
    setVisible(true);
    return true;
  }, []);

  // Register as the global instance (same names as before, so scripts still work).
  useEffect(() => {
    adsPlayerShowFn = showAd;
    if (typeof window !== "undefined") {
      (window as unknown as { __sweetforgeShowAd?: ShowAdFn }).__sweetforgeShowAd = showAd;
    }
    return () => {
      if (adsPlayerShowFn === showAd) adsPlayerShowFn = null;
      if (typeof window !== "undefined" &&
          (window as unknown as { __sweetforgeShowAd?: ShowAdFn }).__sweetforgeShowAd === showAd) {
        delete (window as unknown as { __sweetforgeShowAd?: ShowAdFn }).__sweetforgeShowAd;
      }
    };
  }, [showAd]);

  // Send views that could not be reported earlier (offline). Runs on load and when back online.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const flush = async () => {
      const queue = readPendingPlays();
      if (queue.length === 0) return;
      const sent = new Set<PendingPlay["at"]>();
      for (const item of queue) {
        const ok = await postPlay(item);
        if (ok) sent.add(item.at);
      }
      // Re-read so reports queued while we were sending are kept.
      writePendingPlays(readPendingPlays().filter((p) => !sent.has(p.at)));
    };
    void flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, []);

  const handleClose = useCallback(async () => {
    const campaignId = campaignIdRef.current;
    campaignIdRef.current = null;
    if (campaignId) {
      const item = { campaignId, hostGameId: readHostGameId() };
      const reached = await postPlay(item);
      if (!reached) enqueuePendingPlay(item);
    }
    setVisible(false);
    setAd(null);
    onCompleteRef.current?.(true);
  }, []);

  const remindMe = useCallback(async () => {
    const campaignId = campaignIdRef.current;
    const gameTitle = ad?.gameTitle;
    if (!campaignId || !gameTitle) return;
    setRemindState("saving");
    try {
      const resp = await fetch(`${getServerBase()}/api/ads/remind`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify({ campaignId, gameTitle }),
      });
      setRemindState(resp.ok ? "saved" : "failed");
    } catch {
      setRemindState("failed");
    }
  }, [ad]);

  // Countdown timer
  useEffect(() => {
    if (!visible) return;
    if (countdown <= 0) {
      handleClose();
      return;
    }
    const t = setTimeout(() => setCountdown(countdown - 1), 1000);
    return () => clearTimeout(t);
  }, [visible, countdown, handleClose]);

  if (!visible || !ad) return null;

  const remindLabel =
    remindState === "saving" ? "Saving..." : remindState === "saved" ? "Reminder saved" : "Remind me";
  const remindDisabled = remindState === "saving" || remindState === "saved";
  const remindMessage =
    remindState === "saved" ? "Reminder saved. You can find it in your Inbox."
    : remindState === "failed" ? "Could not save reminder. Check your connection."
    : null;

  const remindButton = (
    <>
      <button
        type="button"
        onClick={remindMe}
        disabled={remindDisabled}
        className="bg-[#4a90e2] disabled:bg-[#333] text-white text-[11px] font-bold px-4 py-1.5 rounded"
      >
        {remindLabel}
      </button>
      {remindMessage && <p className="text-[10px] text-[#ddd]">{remindMessage}</p>}
    </>
  );

  if (adType === "banner") {
    return (
      <AdCreativeView
        compact
        creative={ad.creative}
        gameTitle={ad.gameTitle}
        durationSec={AD_DURATION_SEC}
        footer={
          <button
            type="button"
            onClick={remindMe}
            disabled={remindDisabled}
            className="bg-[#4a90e2] disabled:bg-[#333] text-white text-[9px] font-bold px-2 py-1 rounded"
          >
            {remindLabel}
          </button>
        }
      />
    );
  }

  return (
    <>
      <AdCreativeView
        creative={ad.creative}
        gameTitle={ad.gameTitle}
        durationSec={AD_DURATION_SEC}
        footer={remindButton}
      />
      {/* Countdown badge and close button (close only after the ad has finished). */}
      <div className="fixed top-3 right-3 z-[210] bg-[#222] text-white text-[10px] font-bold px-2 py-1 rounded">
        {countdown}s
      </div>
      {countdown <= 0 && (
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close ad"
          className="fixed top-3 left-3 z-[210] bg-[#222] hover:bg-[#333] text-white px-2 py-1 rounded text-[10px] font-bold"
        >
          Close
        </button>
      )}
    </>
  );
}
