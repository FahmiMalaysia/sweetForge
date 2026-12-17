"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Loader2,
  AlertCircle,
  Megaphone,
  CheckCircle2,
  Clock,
  Play,
  Wifi,
  WifiOff,
  Code2,
} from "lucide-react";
import { t, useLanguage } from "@/lib/i18n";
import {
  AD_BATCH_VIEWS, AD_COST_PER_BATCH, AD_HOST_PAYOUT_PER_BATCH,
  AD_PLATFORM_FEE_PER_BATCH, AD_MAX_BATCHES, AD_DURATION_SEC, AD_HOST_PAYOUT_EVERY,
} from "@/lib/adsConfig";
import { getServerBase, getAuthHeaders, isLoggedIn, getUserId } from "@/lib/apiClient";
import { listPublishedGames, type PublishMeta } from "@/lib/publishStorage";
import { getUserState, refreshGiftStatus } from "@/lib/tokenStorage";
import { checkServerHealth } from "@/lib/publishStorage";
import { usePollWhileVisible } from "@/lib/usePollWhileVisible";
import { sanitizeCreative } from "@/lib/adCreative";
import { AdCreativeView } from "@/app/components/game/AdCreativeView";
import { ScriptingGuidePopup } from "@/app/components/ScriptingGuidePopup";

interface ToolViewProps {
  onBack: () => void;
}

interface AdCampaign {
  id: string;
  game_id: string;
  game_title: string;
  clicks_purchased: number;
  clicks_served: number;
  tokens_paid: number;
  tokens_earned: number;
  status: string;
  created_at: number;
  completed_at: number | null;
}


/**
 * ToolView — Ads / Marketing tool for developers.
 *
 * Cost model:
 *   - Dev pays 4 tokens per click (upfront, non-refundable)
 *   - Each click = 1 ad play shown to a player (5-sec code-based display)
 *   - When a player plays the ad, the OTHER dev (whose game is advertised) earns 2T
 *
 * Requirements:
 *   - Must be logged in
 *   - Must be online (server reachable)
 *
 * UI design rules (per project policy):
 *   - Corner radius: 0-2px only (rounded-none / rounded-[2px])
 *   - Minimal vertical space (no scroll for the main create form)
 *   - Only essential info — verbose explanations moved to the in-game scripting guide
 */
export function ToolView({ onBack }: ToolViewProps) {
  useLanguage();
  const [loading, setLoading] = useState(true);
  const [online, setOnline] = useState(false);
  const [games, setGames] = useState<PublishMeta[]>([]);
  const [campaigns, setCampaigns] = useState<AdCampaign[]>([]);
  const [tokenBalance, setTokenBalance] = useState(0);
  const [pendingTokens, setPendingTokens] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);
  // Open the scripting guide at the "ads" chapter — surfaces the previously-hidden
  // syntax popup so developers can copy play_ad / has_ads code directly.
  const [guideOpen, setGuideOpen] = useState(false);

  // Form state
  const [selectedGameId, setSelectedGameId] = useState("");
  const [clickCount, setClickCount] = useState("1");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // UX/QUOTA FIX: no setLoading(true) here. The first load shows the spinner
  // (initial state is true); background refreshes are silent so the screen no
  // longer flashes "loading" every poll.
  const fetchData = useCallback(async () => {
    try {
      const isOnline = await checkServerHealth();
      setOnline(isOnline);
      if (!isOnline) {
        setLoading(false);
        return;
      }

      const [gamesList, state, campaignsResp] = await Promise.all([
        listPublishedGames(),
        getUserState(),
        fetch(`${getServerBase()}/api/ads/campaigns`, { headers: getAuthHeaders() }),
      ]);
      setGames(gamesList);
      setTokenBalance(state?.tokens || 0);

      if (campaignsResp.ok) {
        const data = await campaignsResp.json();
        setCampaigns(data.campaigns || []);
      }

      const pendingResp = await fetch(`${getServerBase()}/api/ads/pending-tokens`, {
        headers: getAuthHeaders(),
      });
      if (pendingResp.ok) {
        const pData = await pendingResp.json();
        setPendingTokens(pData.pendingTokens || 0);
      }
    } catch (e) {
      console.error("ToolView fetch error:", e);
      setOnline(false);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);
  // Refresh every 2 min, only while the tab is visible (was 30s always).
  usePollWhileVisible(fetchData, 120_000);

  const selectedGame = games.find((g) => g.gameId === selectedGameId);
  // The input is in BATCHES of AD_BATCH_VIEWS views (1 batch = 100 views).
  const batches = parseInt(clickCount, 10) || 0;
  const clicks = batches * AD_BATCH_VIEWS; // views sent to the server
  const totalCost = batches * AD_COST_PER_BATCH;

  const handleCreateCampaign = async () => {
    if (!isLoggedIn()) {
      setError("Login required.");
      return;
    }
    if (!online) {
      setError("Server not reachable. Check your connection.");
      return;
    }
    if (!selectedGameId || batches < 1 || batches > AD_MAX_BATCHES) return;
    if (tokenBalance < totalCost) {
      setError(`Insufficient tokens. Need ${totalCost}, have ${tokenBalance}.`);
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const resp = await fetch(`${getServerBase()}/api/ads/campaign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          gameId: selectedGameId,
          gameTitle: selectedGame?.title || selectedGameId,
          tagline: selectedGame?.tagline || "",
          // Cached game image path. The viewer downloads it once per version, then reuses it.
          imageUrl: selectedGame?.headerImage && selectedGame.publishedAt
            ? `/api/games/${getUserId() || ""}/${selectedGame.gameId}/header?v=${selectedGame.publishedAt}`
            : null,
          clicks,
        }),
      });

      const data = await resp.json();
      if (!resp.ok) {
        setError(data.error || 'Failed to create campaign');
      } else {
        setSuccess(`Campaign created! ${clicks} views queued for "${selectedGame?.title}".`);
        setTokenBalance(data.newBalance);
        setSelectedGameId("");
        setClickCount("1");
        await fetchData();
        await refreshGiftStatus();
      }
    } catch (e: any) {
      setError(e.message || 'Network error');
    }
    setSubmitting(false);
  };

  // === Not logged in ===
  if (!isLoggedIn()) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#1e1e1e] text-[#e0e0e0] p-6 text-center">
        <div>
          <Megaphone className="w-8 h-8 text-[#666] mx-auto mb-2" />
          <p className="text-xs text-[#999] mb-1">Login required</p>
          <p className="text-[10px] text-[#666]">Sign in from the Account page to create ad campaigns.</p>
        </div>
      </div>
    );
  }

  // === Offline ===
  if (!online && !loading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#1e1e1e] text-[#e0e0e0] p-6 text-center">
        <div>
          <WifiOff className="w-8 h-8 text-[#666] mx-auto mb-2" />
          <p className="text-xs text-[#999] mb-1">Server not reachable</p>
          <p className="text-[10px] text-[#666] mb-3">Tool requires an online connection.</p>
          <button
            onClick={fetchData}
            className="px-3 py-1.5 bg-[#333] hover:bg-[#444] text-[#ccc] text-[10px] font-semibold transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <Loader2 className="w-5 h-5 animate-spin text-[#666]" />
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-[#1e1e1e] text-[#e0e0e0]">
      {/* Preview overlay + Syntax guide popup */}
      {previewOpen && (
        <AdPreview
          onClose={() => setPreviewOpen(false)}
          gameId={selectedGame?.gameId || "preview"}
          gameTitle={selectedGame?.title || "Your game title"}
          tagline={selectedGame?.tagline || ""}
          imageSrc={selectedGame?.headerImage || null}
        />
      )}
      <ScriptingGuidePopup
        visible={guideOpen}
        onClose={() => setGuideOpen(false)}
        initialChapterId="ads"
      />

      <div className="max-w-md mx-auto p-3 pb-12 space-y-3">
        {/* Header row — title + ad syntax guide button (compact, single line). */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Megaphone className="w-3.5 h-3.5 text-[#4a90e2]" />
            <h2 className="text-[11px] font-bold text-white uppercase tracking-wide">Promote Your Game</h2>
          </div>
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="px-2 py-1 bg-[#2a2a1a] hover:bg-[#3a3a2a] border border-[#4a4a2a] text-[#4a90e2] text-[9px] font-semibold flex items-center gap-1 transition-colors"
            title="Show the ad code syntax (has_ads / play_ad)"
          >
            <Code2 className="w-2.5 h-2.5" />
            Ad Syntax
          </button>
        </div>

        {/* Balance + pending — single compact row, no big card. */}
        <div className="flex items-center justify-between px-2.5 py-2 bg-[#262626] border border-[#333]">
          <div className="flex items-center gap-2">
            <div className="w-5 h-5 bg-[#333] flex items-center justify-center">
              <span className="text-[9px] font-bold text-white">T</span>
            </div>
            <div>
              <p className="text-[8px] text-[#888] uppercase leading-none mb-0.5">Balance</p>
              <p className="text-[12px] font-bold text-white leading-none">{tokenBalance}</p>
            </div>
          </div>
          {pendingTokens > 0 ? (
            <div className="text-right">
              <p className="text-[8px] text-[#888] flex items-center gap-1 justify-end leading-none mb-0.5">
                <Clock className="w-2.5 h-2.5" /> Pending
              </p>
              <p className="text-[11px] font-bold text-[#2da04a] leading-none">+{pendingTokens}</p>
            </div>
          ) : (
            <div className="flex items-center gap-1 text-[9px] text-[#2da04a]">
              <Wifi className="w-2.5 h-2.5" />
              <span>Online</span>
            </div>
          )}
        </div>

        {/* Create-campaign form — minimal, no scroll. */}
        <div className="bg-[#262626] border border-[#333] p-2.5 space-y-2">
          {/* Game selector + click count side-by-side to save vertical space. */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[9px] text-[#888] mb-1 uppercase tracking-wide">Game</label>
              {games.length === 0 ? (
                <p className="text-[10px] text-[#666] italic py-1">Publish a game first</p>
              ) : (
                <select
                  value={selectedGameId}
                  onChange={(e) => setSelectedGameId(e.target.value)}
                  className="w-full px-2 py-1.5 bg-[#1e1e1e] border border-[#333] text-[11px] text-white focus:outline-none focus:border-[#4a90e2]"
                  disabled={submitting}
                >
                  <option value="">— Pick —</option>
                  {games.map((g) => (
                    <option key={g.gameId} value={g.gameId}>{g.title}</option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <label className="block text-[9px] text-[#888] mb-1 uppercase tracking-wide">Batches (×{AD_BATCH_VIEWS} views)</label>
              <input
                type="number"
                min="1"
                max={AD_MAX_BATCHES}
                value={clickCount}
                onChange={(e) => setClickCount(e.target.value)}
                className="w-full px-2 py-1.5 bg-[#1e1e1e] border border-[#333] text-[11px] text-white focus:outline-none focus:border-[#4a90e2]"
                disabled={submitting}
              />
            </div>
          </div>

          {/* Single-line cost summary (replaces the verbose breakdown). */}
          {batches > 0 && (
            <div className="px-2 py-1.5 bg-[#1e1e1e] border border-[#2a2a2a] text-[10px] space-y-0.5">
              <div className="flex items-center justify-between">
                <span className="text-[#888]">{clicks} views · {batches} × {AD_COST_PER_BATCH}T</span>
                <span className="text-[#ff6b6b] font-mono font-bold">−{totalCost} T</span>
              </div>
              <div className="flex items-center justify-between text-[9px] text-[#666]">
                <span>Developer whose game shows your ad receives {batches * AD_HOST_PAYOUT_PER_BATCH}T (1T every {AD_HOST_PAYOUT_EVERY} views)</span>
                <span>Platform fee {batches * AD_PLATFORM_FEE_PER_BATCH}T</span>
              </div>
            </div>
          )}

          {/* Inline error/success — slim, no extra padding. */}
          {error && (
            <div className="flex items-start gap-1.5 px-2 py-1.5 bg-[#3a1d1d] border border-[#5a2d2d]">
              <AlertCircle className="w-3 h-3 text-[#ff6b6b] mt-0.5 shrink-0" />
              <span className="text-[10px] text-[#ff9999]">{error}</span>
            </div>
          )}
          {success && (
            <div className="flex items-start gap-1.5 px-2 py-1.5 bg-[#1a2a1a] border border-[#2da04a]">
              <CheckCircle2 className="w-3 h-3 text-[#2da04a] mt-0.5 shrink-0" />
              <span className="text-[10px] text-[#9ad19a]">{success}</span>
            </div>
          )}

          {/* Action buttons — Preview (compact) + Launch (primary). */}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="px-2.5 py-1.5 bg-[#333] hover:bg-[#444] text-[#ccc] text-[10px] font-semibold flex items-center justify-center gap-1 transition-colors"
            >
              <Play className="w-2.5 h-2.5" />
              Preview
            </button>
            <button
              type="button"
              onClick={handleCreateCampaign}
              disabled={submitting || !selectedGameId || batches < 1 || batches > AD_MAX_BATCHES || tokenBalance < totalCost}
              className="flex-1 py-1.5 bg-[#4a90e2] hover:bg-[#3a7fd2] disabled:bg-[#2a3a4a] disabled:cursor-not-allowed text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Creating...
                </>
              ) : (
                `Pay ${totalCost}T & Launch`
              )}
            </button>
          </div>
        </div>

        {/* Active campaigns — one compact row per campaign. */}
        <div className="flex items-center gap-1.5">
          <Clock className="w-3 h-3 text-[#4a90e2]" />
          <h3 className="text-[10px] font-bold text-white uppercase tracking-wide">Your Campaigns</h3>
          <span className="text-[9px] text-[#666] ml-auto">{campaigns.length} total</span>
        </div>

        {campaigns.length === 0 ? (
          <p className="text-[10px] text-[#666] italic text-center py-2">No campaigns yet.</p>
        ) : (
          <div className="space-y-1.5">
            {campaigns.map((c) => (
              <CampaignRow key={c.id} campaign={c} />
            ))}
          </div>
        )}

        {/* One-line summary replacing the verbose "How it works" list. */}
        <p className="text-[9px] text-[#555] text-center leading-relaxed pt-1">
          Pay {AD_COST_PER_BATCH}T per {AD_BATCH_VIEWS} views ({AD_DURATION_SEC}s each). Players see your ad in games that call{" "}
          <code className="text-[#f5a623]">play_ad</code>.{" "}
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="underline hover:text-[#4a90e2] text-[#888]"
          >
            View syntax →
          </button>
        </p>
      </div>
    </div>
  );
}

/**
 * AdPreview — the SAME ad component viewers see (AdCreativeView), filled with
 * the selected game's real title and its publish tagline. Preview is not
 * counted: the footer button is shown but does nothing here.
 */
function AdPreview({ onClose, gameId, gameTitle, tagline, imageSrc }: {
  onClose: () => void;
  gameId: string;
  gameTitle: string;
  tagline: string;
  imageSrc: string | null;
}) {
  // Preview runs locally, so the game's own image (data URL) can be used directly.
  // Viewers get the cached URL instead (see imageUrl when the campaign is created).
  const creative = {
    ...sanitizeCreative({ title: gameTitle, tagline: tagline || "Play it on Sweet", features: [] }, gameTitle, gameId),
    imageUrl: imageSrc,
  };
  return (
    <>
      <AdCreativeView
        creative={creative}
        gameTitle={gameTitle}
        durationSec={AD_DURATION_SEC}
        footer={
          <button type="button" className="inline-flex items-center gap-2 border border-white/40 text-white text-[13px] font-medium px-5 py-2 rounded-full">
            Remind me <span aria-hidden="true">→</span>
          </button>
        }
      />
      <button
        type="button"
        onClick={onClose}
        className="fixed top-3 left-3 z-[210] bg-black/60 hover:bg-black/80 text-white px-2 py-1 text-[10px] rounded"
      >
        ✕ Close
      </button>
      <div className="fixed top-3 right-3 z-[210] bg-black/60 text-white text-[10px] px-2 py-1 rounded">
        Preview · not counted
      </div>
    </>
  );
}

/**
 * CampaignRow — single-line campaign summary (was a 3-row card).
 * Corner radius: 0. All the same info, packed into one line.
 */
function CampaignRow({ campaign }: { campaign: AdCampaign }) {
  const pct = campaign.clicks_purchased > 0
    ? Math.min(100, (campaign.clicks_served / campaign.clicks_purchased) * 100)
    : 0;
  const isCompleted = campaign.status === 'completed';

  return (
    <div className={`px-2 py-1.5 border ${isCompleted ? 'bg-[#1a2a1a] border-[#2da04a]/30' : 'bg-[#262626] border-[#333]'}`}>
      {/* Row 1 — title + status badge */}
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] font-semibold text-white truncate flex-1">
          {campaign.game_title}
        </span>
        {isCompleted ? (
          <span className="text-[8px] text-[#2da04a] font-bold uppercase">Done</span>
        ) : (
          <span className="text-[8px] text-[#f5a623] font-bold uppercase">Active</span>
        )}
      </div>
      {/* Row 2 — progress bar + count, slim */}
      <div className="flex items-center gap-2">
        <div className="flex-1 h-1 bg-[#1a1a1a] overflow-hidden">
          <div
            className={`h-full ${isCompleted ? 'bg-[#2da04a]' : 'bg-[#f5a623]'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="text-[8px] text-[#666] font-mono shrink-0">
          {campaign.clicks_served}/{campaign.clicks_purchased}
        </span>
      </div>
      {/* Row 3 — paid/earned, tiny text */}
      <div className="flex justify-between text-[8px] mt-1">
        <span className="text-[#888]">Paid: {campaign.tokens_paid}T</span>
        <span className="text-[#2da04a]">Earned: {campaign.tokens_earned}T</span>
      </div>
    </div>
  );
}
