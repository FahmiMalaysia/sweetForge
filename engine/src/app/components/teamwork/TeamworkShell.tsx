"use client";

/**
 * Teamwork UI — Minimal floating panel.
 *
 * FIX: Panel sekarang sangat minimal — buang header "Team", buang footer,
 * tabs jadi icon-only, height dikurangkan ke 40vh supaya tak tenggelam
 * pada landscape phone.
 */

import { useState, useEffect } from "react";
import { MessageSquare, Activity as ActivityIcon, Users, X, Wifi, WifiOff } from "lucide-react";

import { cn } from "@/lib/utils";

import { useConnectionState, useRoomSession, usePeers } from "@/lib/teamwork/hooks";
import { CollaboratorsPanel } from "./CollaboratorsPanel";
import { ActivityFeed } from "./ActivityFeed";
import { ChatPanel } from "./ChatPanel";
import { LiveCursorOverlay } from "./LiveCursorOverlay";

export function TeamworkSidebar({ className }: { className?: string }) {
  const state = useConnectionState();
  const session = useRoomSession();
  const peers = usePeers();
  const [panelOpen, setPanelOpen] = useState(false);
  const [tab, setTab] = useState<"collaborators" | "activity">("collaborators");
  const [chatOpen, setChatOpen] = useState(false);

  useEffect(() => {
    if (state === "idle" || !session) {
      setPanelOpen(false);
      setChatOpen(false);
    }
  }, [state, session]);

  if (state === "idle" || !session) return null;

  const onlineCount = peers.length;
  const connected = state === "connected";

  return (
    <>
      {/* Toggle button — kecil, tunjuk peer count */}
      <button
        onClick={() => setPanelOpen((v) => !v)}
        className={cn(
          "fixed top-11 right-1.5 z-[200] flex items-center justify-center gap-0.5",
          "h-6 px-1.5 rounded bg-[#1e1e1e] border border-[#3a3a3a] text-zinc-300",
          "hover:bg-[#2a2a2a] transition-colors shadow-lg",
          panelOpen && "bg-[#4a90e2] text-white border-[#4a90e2]",
        )}
        title={panelOpen ? "Close" : "Collaboration"}
        aria-label="Toggle collaboration"
      >
        {connected ? (
          <Wifi className="h-3 w-3 text-green-400" />
        ) : (
          <WifiOff className="h-3 w-3 text-yellow-400" />
        )}
        <span className="text-[9px] font-bold">{onlineCount}</span>
      </button>

      {panelOpen && (
        <>
          {/* Backdrop — transparent, just untuk click-outside close */}
          <div
            className="fixed inset-0 z-[180]"
            onClick={() => setPanelOpen(false)}
          />

          {/* Panel — MINIMAL. w-40 (160px), h-[40vh]. Tiada header/footer membazir. */}
          <div
            className={cn(
              "fixed top-9 right-1.5 z-[200] flex flex-col",
              "bg-[#1a1a1a] border border-[#3a3a3a] shadow-2xl",
              "w-40 h-[40vh]",
              className,
            )}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Tab bar — icon only, sangat nipis */}
            <div className="flex border-b border-[#2a2a2a] shrink-0">
              <TabIcon active={tab === "collaborators"} onClick={() => setTab("collaborators")} icon={<Users className="h-3 w-3" />} />
              <TabIcon active={tab === "activity"} onClick={() => setTab("activity")} icon={<ActivityIcon className="h-3 w-3" />} />
              <TabIcon active={chatOpen} onClick={() => setChatOpen((v) => !v)} icon={<MessageSquare className="h-3 w-3" />} />
              <button
                onClick={() => setPanelOpen(false)}
                className="px-1.5 text-zinc-500 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>

            {/* Content — scrollable */}
            <div className="flex-1 overflow-y-auto min-h-0">
              {tab === "collaborators" ? (
                <CollaboratorsPanel className="bg-transparent" />
              ) : (
                <ActivityFeed />
              )}
            </div>
          </div>

          {/* Chat panel — minimal juga */}
          {chatOpen && (
            <div
              className={cn(
                "fixed top-9 right-[168px] z-[200] flex flex-col",
                "bg-[#1a1a1a] border border-[#3a3a3a] shadow-2xl",
                "w-40 h-[40vh]",
              )}
              onClick={(e) => e.stopPropagation()}
            >
              <ChatPanel open={true} onClose={() => setChatOpen(false)} className="bg-transparent border-0 w-full" />
            </div>
          )}
        </>
      )}
    </>
  );
}

function TabIcon({ active, onClick, icon }: { active: boolean; onClick: () => void; icon: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex-1 flex items-center justify-center py-1 border-b-2",
        active ? "border-orange-500 text-orange-400 bg-orange-500/10" : "border-transparent text-zinc-400 hover:text-zinc-200"
      )}
    >
      {icon}
    </button>
  );
}

export function TeamworkOverlay({ className }: { className?: string }) {
  return <LiveCursorOverlay className={className} />;
}

export function TeamworkStatusPill() {
  return null;
}

export function CollapsibleActivityFeed() {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-zinc-800">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center px-2 py-1 text-[9px] text-zinc-400 hover:text-zinc-200"
      >
        <ActivityIcon className="h-2.5 w-2.5 mr-1" />
        Activity
      </button>
      {open && <ActivityFeed />}
    </div>
  );
}

export default function TeamworkShell({ className }: { className?: string }) {
  return <TeamworkSidebar className={className} />;
}
