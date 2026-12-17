"use client";

/**
 * Teamwork UI — Activity feed.
 *
 * Append-only list of "what just happened" entries: who joined, who
 * added/deleted objects, who edited scripts, etc.
 *
 * Latest entry appears at the top. Past entries are dimmed slightly
 * so the most recent activity stands out.
 */

import { useMemo } from "react";
import {
  LogIn,
  LogOut,
  PlusCircle,
  Trash2,
  Move,
  Code2,
  Image as ImageIcon,
  MessageSquare,
  Crown,
  Settings2,
  Layers,
  Home,
} from "lucide-react";

import { cn } from "@/lib/utils";
import type { ActivityEntry, ActivityType } from "@/lib/teamwork/types";
import { useActivityLog } from "@/lib/teamwork/hooks";

const ICONS: Partial<Record<ActivityType, React.ComponentType<{ className?: string }>>> = {
  join: LogIn,
  leave: LogOut,
  "scene.add": Layers,
  "scene.delete": Trash2,
  "scene.rename": Settings2,
  "object.add": PlusCircle,
  "object.delete": Trash2,
  "object.move": Move,
  "script.edit": Code2,
  "asset.add": ImageIcon,
  chat: MessageSquare,
  "permission.change": Crown,
  "room.create": Home,
  "room.close": LogOut,
};

function formatTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

interface ActivityFeedProps {
  className?: string;
  limit?: number;
}

export function ActivityFeed({ className, limit = 50 }: ActivityFeedProps) {
  const log = useActivityLog(limit);

  const entries = useMemo(() => log.slice(0, limit), [log, limit]);

  if (entries.length === 0) {
    return (
      <div className={cn("px-2.5 py-3 text-[10px] text-zinc-500 text-center", className)}>
        No activity yet.
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-0.5 overflow-y-auto", className)}>
      {entries.map((entry, i) => (
        <ActivityRow key={entry.id} entry={entry} dimmed={i > 5} />
      ))}
    </div>
  );
}

function ActivityRow({ entry, dimmed }: { entry: ActivityEntry; dimmed: boolean }) {
  const Icon = ICONS[entry.type] ?? MessageSquare;
  return (
    // FIX (COMPACT UI): Row compact — px-2.5 py-1, icon h-4 w-4 (dari h-5 w-5)
    <div
      className={cn(
        "flex items-start gap-1.5 px-2.5 py-1 hover:bg-zinc-900/40 rounded-sm",
        dimmed && "opacity-60",
      )}
    >
      <div
        className="h-4 w-4 rounded-full flex items-center justify-center shrink-0 mt-0.5"
        style={{ backgroundColor: `${entry.peerColor}22`, color: entry.peerColor }}
      >
        <Icon className="h-2.5 w-2.5" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-[10px] text-zinc-200 leading-tight">
          <span className="font-medium" style={{ color: entry.peerColor }}>
            {entry.peerName}
          </span>
          <span className="text-zinc-400"> {entry.message}</span>
        </div>
        <div className="text-[9px] text-zinc-600 mt-0.5">{formatTime(entry.ts)}</div>
      </div>
    </div>
  );
}
