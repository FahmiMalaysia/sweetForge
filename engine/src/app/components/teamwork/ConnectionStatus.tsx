"use client";

/**
 * Teamwork UI — Connection status indicator (bottom bar).
 *
 * Shows current peer count, average latency, and a color-coded quality
 * dot. Clicking opens a small popover with the peer list and per-peer
 * latency.
 */

import { useState } from "react";
import { Users, Wifi, WifiOff } from "lucide-react";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  useConnectionState,
  usePeers,
  useRoomSession,
} from "@/lib/teamwork/hooks";
import { qualityFromLatency } from "@/lib/teamwork/types";

export function ConnectionStatus() {
  const state = useConnectionState();
  const peers = usePeers();
  const session = useRoomSession();
  const [open, setOpen] = useState(false);

  if (state === "idle" || !session) return null;

  const onlineCount = peers.length;
  const avgLatency =
    peers.length > 0
      ? Math.round(peers.reduce((s, p) => s + p.latency, 0) / peers.length)
      : 0;
  const quality = state === "connected" ? qualityFromLatency(avgLatency || 0) : "offline";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className="flex items-center gap-1.5 px-1.5 py-0.5 rounded-md text-[10px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-colors"
          aria-label="Connection status"
        >
          {quality === "offline" || state !== "connected" ? (
            <WifiOff className="h-3 w-3 text-red-400" />
          ) : (
            <Wifi className={cn("h-3 w-3", qualityColorClass(quality))} />
          )}
          <span className="flex items-center gap-0.5">
            <Users className="h-3 w-3" />
            {onlineCount}
          </span>
          {state === "connected" && avgLatency > 0 && (
            <span className={qualityColorClass(quality)}>{avgLatency}ms</span>
          )}
          {state === "reconnecting" && (
            <span className="text-yellow-400">reconnect</span>
          )}
          {state === "connecting" && <span className="text-zinc-500">...</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        side="top"
        className="w-56 bg-[#0f0f0f] border-0 text-zinc-100 p-0 rounded-none shadow-2xl"
        style={{ borderRadius: 0 }}
      >
        <div className="px-2.5 py-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
            Room {session.roomCode}
          </div>
          <div className="text-[9px] text-zinc-500 mt-0.5">
            {state === "connected" ? "Connected" : state}
          </div>
        </div>
        {/* FIX (COMPACT UI): Peer list dalam popover — scrollable, compact rows */}
        <div className="py-0.5 max-h-40 overflow-y-auto">
          {peers.length === 0 ? (
            <div className="px-2.5 py-2 text-[10px] text-zinc-500 text-center">
              No peers connected
            </div>
          ) : (
            peers.map((p) => {
              const q = qualityFromLatency(p.latency);
              return (
                <div
                  key={p.id}
                  className="flex items-center gap-1.5 px-2.5 py-1 hover:bg-[#1f1f1f]"
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: p.color }}
                  />
                  <span className="text-[10px] flex-1 truncate">
                    {p.name}
                    {p.isLocal && <span className="text-zinc-500 ml-0.5">(you)</span>}
                  </span>
                  <span className="text-[9px] text-zinc-500 capitalize">{p.role}</span>
                  {p.latency > 0 && (
                    <span className={cn("text-[9px]", qualityColorClass(q))}>
                      {p.latency}ms
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function qualityColorClass(q: "good" | "fair" | "poor" | "offline"): string {
  switch (q) {
    case "good":
      return "text-green-400";
    case "fair":
      return "text-yellow-400";
    case "poor":
      return "text-red-400";
    case "offline":
      return "text-zinc-500";
  }
}
