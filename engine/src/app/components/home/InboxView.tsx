"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Loader2, Bell, Check, Trash2, Megaphone, Trophy, WifiOff } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { getServerBase, getAuthHeaders, isLoggedIn } from "@/lib/apiClient";
import { checkServerHealth } from "@/lib/publishStorage";
import { usePollWhileVisible } from "@/lib/usePollWhileVisible";

interface ToolViewProps {
  onBack: () => void;
}

interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  ref_id: string | null;
  is_read: number;
  created_at: number;
}

/**
 * InboxView — shows notifications for the user.
 *
 * Notification types:
 *   - ad_play: "A player played your ad for X. +2T pending."
 *   - campaign_completed: "Your ad campaign for X has completed."
 *   - reward_claimed: future use
 */
export function InboxView({ onBack }: ToolViewProps) {
  useLanguage();
  const [loading, setLoading] = useState(true);
  const [online, setOnline] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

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

      const [listResp, unreadResp] = await Promise.all([
        fetch(`${getServerBase()}/api/me/notifications`, { headers: getAuthHeaders() }),
        fetch(`${getServerBase()}/api/me/notifications/unread`, { headers: getAuthHeaders() }),
      ]);

      if (listResp.ok) {
        const data = await listResp.json();
        setNotifications(data.notifications || []);
      }
      if (unreadResp.ok) {
        const data = await unreadResp.json();
        setUnreadCount(data.unread || 0);
      }
    } catch (e) {
      console.error("InboxView fetch error:", e);
      setOnline(false);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);
  // Refresh every 2 min, only while the tab is visible (was 30s always).
  usePollWhileVisible(fetchData, 120_000);

  const handleMarkRead = async (id: string) => {
    await fetch(`${getServerBase()}/api/me/notifications/${id}/read`, {
      method: 'POST',
      headers: getAuthHeaders(),
    });
    fetchData();
  };

  const handleMarkAllRead = async () => {
    await fetch(`${getServerBase()}/api/me/notifications/read-all`, {
      method: 'POST',
      headers: getAuthHeaders(),
    });
    fetchData();
  };

  const handleDelete = async (id: string) => {
    await fetch(`${getServerBase()}/api/me/notifications/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    fetchData();
  };

  if (!isLoggedIn()) {
    return (
      <div className="flex-1 overflow-y-auto bg-[#1e1e1e] text-[#e0e0e0]">
        <div className="max-w-md mx-auto p-6 text-center">
          <Bell className="w-10 h-10 text-[#666] mx-auto mb-3" />
          <p className="text-xs text-[#999] mb-2">Login required</p>
          <p className="text-[10px] text-[#666]">Sign in to see your notifications.</p>
        </div>
      </div>
    );
  }

  if (!online && !loading) {
    return (
      <div className="flex-1 overflow-y-auto bg-[#1e1e1e] text-[#e0e0e0]">
        <div className="max-w-md mx-auto p-6 text-center">
          <WifiOff className="w-10 h-10 text-[#666] mx-auto mb-3" />
          <p className="text-xs text-[#999] mb-2">Server not reachable</p>
          <button
            onClick={fetchData}
            className="mt-3 px-3 py-1.5 rounded bg-[#333] hover:bg-[#444] text-[#ccc] text-[10px] font-semibold transition-colors"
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
      <div className="max-w-md mx-auto p-4 pb-12">
        {/* Header */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Bell className="w-3.5 h-3.5 text-[#4a90e2]" />
            <h2 className="text-xs font-bold text-white uppercase tracking-wide">Inbox</h2>
            {unreadCount > 0 && (
              <span className="bg-[#ff4444] text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full">
                {unreadCount}
              </span>
            )}
          </div>
          {unreadCount > 0 && (
            <button
              onClick={handleMarkAllRead}
              className="text-[9px] text-[#4a90e2] hover:text-[#7ab4ff] font-semibold"
            >
              Mark all read
            </button>
          )}
        </div>

        {/* Notifications list */}
        {notifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-[#666]">
            <Bell className="w-8 h-8 mb-2 opacity-50" />
            <p className="text-[10px]">No notifications yet.</p>
            <p className="text-[9px] text-[#555] mt-1">
              You'll be notified when players play your ads.
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {notifications.map((n) => (
              <NotifCard
                key={n.id}
                notification={n}
                onMarkRead={() => handleMarkRead(n.id)}
                onDelete={() => handleDelete(n.id)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function NotifCard({
  notification,
  onMarkRead,
  onDelete,
}: {
  notification: Notification;
  onMarkRead: () => void;
  onDelete: () => void;
}) {
  const isUnread = !notification.is_read;
  const icon = notification.type === 'ad_play' ? Megaphone : notification.type === 'campaign_completed' ? Trophy : Bell;

  const Icon = icon;
  const timeAgo = getTimeAgo(notification.created_at);

  return (
    <div
      className={`p-2.5 rounded border transition-colors ${
        isUnread
          ? 'bg-[#262626] border-[#f5a623]/50'
          : 'bg-[#262626] border-[#333]'
      }`}
    >
      <div className="flex items-start gap-2">
        {/* Icon */}
        <div
          className={`w-6 h-6 rounded flex items-center justify-center flex-shrink-0 ${
            isUnread ? 'bg-[#f5a623]/20' : 'bg-[#333]'
          }`}
        >
          <Icon className={`w-3 h-3 ${isUnread ? 'text-[#f5a623]' : 'text-[#888]'}`} />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between mb-0.5">
            <h3 className={`text-[10px] font-semibold truncate ${isUnread ? 'text-white' : 'text-[#aaa]'}`}>
              {notification.title}
            </h3>
            <span className="text-[8px] text-[#555] flex-shrink-0 ml-2">{timeAgo}</span>
          </div>
          <p className="text-[9px] text-[#888] leading-snug mb-1.5">
            {notification.message}
          </p>

          {/* Actions */}
          <div className="flex items-center gap-2">
            {isUnread && (
              <button
                onClick={onMarkRead}
                className="flex items-center gap-1 text-[8px] text-[#4a90e2] hover:text-[#7ab4ff] font-semibold"
              >
                <Check className="w-2.5 h-2.5" />
                Mark read
              </button>
            )}
            <button
              onClick={onDelete}
              className="flex items-center gap-1 text-[8px] text-[#666] hover:text-[#ff6b6b] font-semibold"
            >
              <Trash2 className="w-2.5 h-2.5" />
              Delete
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function getTimeAgo(timestamp: number): string {
  const now = Math.floor(Date.now() / 1000);
  const diff = now - timestamp;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}
