"use client";

import React, { useState, useEffect, useCallback } from "react";
import { X, Loader2, CheckCircle2, Lock, Trophy, LogIn, WifiOff, AlertCircle } from "lucide-react";
import { t, useLanguage } from "@/lib/i18n";
import {
  getProgress,
  claimReward,
  refreshGiftStatus,
  type ProgressItem,
} from "@/lib/tokenStorage";
import { isLoggedIn } from "@/lib/apiClient";
import { checkServerHealth } from "@/lib/publishStorage";

interface GiftPopupProps {
  open: boolean;
  onClose: () => void;
}

/**
 * GiftPopup — modal showing all rewards/progress + claim buttons.
 *
 * UI: compact cards (no circles), larger progress bars, rounded corners.
 */
export function GiftPopup({ open, onClose }: GiftPopupProps) {
  useLanguage();
  const [progress, setProgress] = useState<ProgressItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimResult, setClaimResult] = useState<{ rewardId: string; tokens: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchProgress = useCallback(async () => {
    setLoading(true);
    const items = await getProgress();
    setProgress(items);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (open) {
      fetchProgress();
      setClaimResult(null);
    }
  }, [open, fetchProgress]);

  const handleClaim = async (rewardId: string) => {
    // Claim requires login + online (server-side work)
    if (!isLoggedIn()) {
      setError("Login required to claim rewards.");
      return;
    }
    const online = await checkServerHealth();
    if (!online) {
      setError("Server not reachable. Connect to claim rewards.");
      return;
    }
    setError(null);
    setClaimingId(rewardId);
    const result = await claimReward(rewardId);
    if (result?.claimed) {
      setClaimResult({ rewardId, tokens: result.tokensAwarded });
      await fetchProgress();
      await refreshGiftStatus();
    }
    setClaimingId(null);
  };

  if (!open) return null;

  // Sort: claimable first, then completed-not-claimed, then locked
  const sorted = [...progress].sort((a, b) => {
    if (a.claimable && !b.claimable) return -1;
    if (!a.claimable && b.claimable) return 1;
    if (a.completed && !b.completed) return -1;
    if (!a.completed && b.completed) return 1;
    return 0;
  });

  const claimableCount = progress.filter((p) => p.claimable).length;

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/70 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#1e1e1e] border border-[#333] rounded-xl max-w-md w-full max-h-[85vh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header — compact */}
        <div className="flex items-center justify-between px-3 py-2.5 border-b border-[#333]">
          <div>
            <h2 className="text-xs font-bold text-white">{t("gift.title")}</h2>
            {claimableCount > 0 && (
              <p className="text-[9px] text-[#2da04a] font-semibold">
                {claimableCount} {t("gift.claimable_now")}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="w-6 h-6 rounded hover:bg-[#333] flex items-center justify-center text-[#999] transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Claim success toast */}
        {claimResult && (
          <div className="mx-3 mt-2 p-2 bg-[#1a2a1a] border border-[#2da04a] rounded flex items-center gap-2">
            <div className="w-5 h-5 rounded bg-[#333] flex items-center justify-center flex-shrink-0">
              <span className="text-[10px] font-bold text-white">T</span>
            </div>
            <p className="text-[10px] text-[#2da04a] font-semibold flex-1">
              +{claimResult.tokens} {t("token.name")}
            </p>
            <CheckCircle2 className="w-3.5 h-3.5 text-[#2da04a]" />
          </div>
        )}

        {/* Error message (login/online required) */}
        {error && (
          <div className="mx-3 mt-2 p-2 bg-[#3a1d1d] border border-[#5a2d2d] rounded flex items-center gap-2">
            <AlertCircle className="w-3 h-3 text-[#ff6b6b] flex-shrink-0" />
            <span className="text-[10px] text-[#ff9999]">{error}</span>
          </div>
        )}

        {/* Progress list — compact, no circles */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {loading ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="w-4 h-4 animate-spin text-[#666]" />
            </div>
          ) : sorted.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-6 text-[#666]">
              <Trophy className="w-6 h-6 mb-1.5 opacity-50" />
              <p className="text-[10px]">{t("gift.no_claimable")}</p>
            </div>
          ) : (
            sorted.map((item) => (
              <RewardCard
                key={item.id}
                item={item}
                claiming={claimingId === item.id}
                onClaim={() => handleClaim(item.id)}
              />
            ))
          )}
        </div>

        {/* Footer hint — compact */}
        <div className="px-3 py-2 border-t border-[#333] bg-[#1a1a1a]">
          <p className="text-[9px] text-[#666] text-center">
            Setiap ganjaran = 1 Token
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Single reward card — compact, no circle around icon.
 * Larger progress bar (h-2 instead of h-1), rounded corners.
 */
function RewardCard({
  item,
  claiming,
  onClaim,
}: {
  item: ProgressItem;
  claiming: boolean;
  onClaim: () => void;
}) {
  const titleKey = (() => {
    const map: Record<string, string> = {
      publish_first_game: "gift.reward_publish_first",
      publish_3_games: "gift.reward_publish_3",
      publish_5_games: "gift.reward_publish_5",
      play_2_games: "gift.reward_play_2",
      play_5_games: "gift.reward_play_5",
      play_10_games: "gift.reward_play_10",
      install_first_game: "gift.reward_install_first",
      comment_first: "gift.reward_comment_first",
      vote_first: "gift.reward_vote_first",
      daily_login: "gift.reward_daily_login",
    };
    return map[item.id] || "";
  })();

  const descKey = titleKey + "_desc";
  const title = titleKey ? t(titleKey as any) : item.title;
  const description = titleKey ? t(descKey as any) : item.description;

  const pct = item.target > 0 ? Math.min(100, (item.current / item.target) * 100) : 0;

  return (
    <div
      className={`p-2 rounded border transition-colors ${
        item.claimable
          ? "bg-[#262626] border-[#f5a623]/60"
          : item.claimed
          ? "bg-[#1a2a1a] border-[#2da04a]/30"
          : item.completed
          ? "bg-[#262626] border-[#444]"
          : "bg-[#262626] border-[#333]"
      }`}
    >
      {/* Title row */}
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-1.5 min-w-0">
          {/* Status icon — no circle, just icon */}
          {item.claimed ? (
            <CheckCircle2 className="w-3 h-3 text-[#2da04a] flex-shrink-0" />
          ) : item.claimable ? (
            <span className="text-[10px] font-bold text-[#f5a623] flex-shrink-0">★</span>
          ) : (
            <Lock className="w-3 h-3 text-[#666] flex-shrink-0" />
          )}
          <h3 className="text-[11px] font-semibold text-white truncate">
            {title}
          </h3>
        </div>
        <span className="text-[9px] text-[#f5a623] font-bold flex-shrink-0 ml-2">
          +{item.tokens} T
        </span>
      </div>

      {/* Description */}
      <p className="text-[9px] text-[#888] mb-1.5 leading-snug">
        {description}
      </p>

      {/* Progress bar — larger (h-2), rounded corners */}
      <div className="flex items-center gap-2 mb-1">
        <div className="flex-1 h-2 bg-[#1a1a1a] rounded overflow-hidden">
          <div
            className={`h-full rounded transition-all ${
              item.claimed
                ? "bg-[#2da04a]"
                : item.claimable
                ? "bg-[#f5a623]"
                : "bg-[#4a90e2]"
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="text-[9px] text-[#666] font-mono flex-shrink-0">
          {item.current}/{item.target}
        </span>
      </div>

      {/* Claim button */}
      {item.claimable && !item.claimed && (
        <button
          type="button"
          onClick={onClaim}
          disabled={claiming}
          className="mt-1.5 w-full py-1 rounded bg-[#f5a623] hover:bg-[#e89510] disabled:opacity-50 text-white text-[10px] font-bold flex items-center justify-center gap-1 transition-all"
        >
          {claiming ? (
            <>
              <Loader2 className="w-2.5 h-2.5 animate-spin" />
              {t("gift.claim")}...
            </>
          ) : (
            t("gift.claim")
          )}
        </button>
      )}

      {item.claimed && (
        <div className="mt-1 text-center">
          <span className="text-[9px] text-[#2da04a] font-semibold">
            ✓ {t("gift.claimed")}
          </span>
        </div>
      )}
    </div>
  );
}
