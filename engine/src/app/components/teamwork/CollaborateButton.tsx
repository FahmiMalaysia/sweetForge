"use client";

/**
 * Teamwork UI — Collaborate button shown in the top toolbar.
 *
 * Three states:
 *   - idle:      Show "👥 Collaborate"
 *   - connected: Show peer count badge (e.g. "👥 3 online")
 *   - connecting/reconnecting: Show spinner
 *
 * Clicking opens the RoomModal when idle, or a small dropdown with
 * invite link / leave options when connected.
 */

import { useState } from "react";
import { Users, Loader2, Copy, Check, LogOut, Link as LinkIcon, Wifi } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import {
  useConnectionState,
  usePeers,
  useRoomSession,
  useCollaborationActions,
} from "@/lib/teamwork/hooks";
import { RoomModal } from "./RoomModal";

export function CollaborateButton() {
  const state = useConnectionState();
  const peers = usePeers();
  const session = useRoomSession();
  const { leaveRoom } = useCollaborationActions();
  const [modalOpen, setModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const onlineCount = peers.length;
  const isConnected = state === "connected" && session !== null;
  const isBusy = state === "connecting" || state === "reconnecting";

  function copyInvite() {
    if (!session) return;
    navigator.clipboard?.writeText(session.inviteLink).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  if (isConnected && session) {
    return (
      <>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 bg-[#1f1f1f] border-0 hover:bg-[#2a2a2a] text-zinc-100"
              style={{ borderRadius: 0 }}
            >
              <Wifi className="h-4 w-4 text-green-400" />
              <span className="hidden sm:inline">{onlineCount} online</span>
              <span className="sm:hidden">{onlineCount}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="w-64 bg-[#0f0f0f] border-0 text-zinc-100 rounded-none shadow-2xl"
            style={{ borderRadius: 0 }}
          >
            <DropdownMenuLabel className="text-zinc-400 text-xs">
              Room {session.roomCode}
            </DropdownMenuLabel>
            <DropdownMenuItem
              onClick={copyInvite}
              className="cursor-pointer hover:bg-[#1f1f1f] rounded-none"
            >
              {copied ? (
                <Check className="h-4 w-4 mr-2 text-green-400" />
              ) : (
                <Copy className="h-4 w-4 mr-2" />
              )}
              {copied ? "Link copied" : "Copy invite link"}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                navigator.clipboard?.writeText(session.roomCode);
              }}
              className="cursor-pointer hover:bg-[#1f1f1f] rounded-none"
            >
              <LinkIcon className="h-4 w-4 mr-2" />
              Copy room code
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => void leaveRoom()}
              className="cursor-pointer text-red-400 hover:bg-red-500/15 focus:text-red-400 rounded-none"
            >
              <LogOut className="h-4 w-4 mr-2" />
              Leave room
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </>
    );
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setModalOpen(true)}
        disabled={isBusy}
        className="h-8 gap-1.5 bg-[#1f1f1f] border-0 hover:bg-[#2a2a2a] text-zinc-100"
        style={{ borderRadius: 0 }}
      >
        {isBusy ? (
          <Loader2 className="h-4 w-4 animate-spin text-[#4a90e2]" />
        ) : (
          <Users className="h-4 w-4 text-[#4a90e2]" />
        )}
        <span className="hidden sm:inline">
          {isBusy ? "Connecting..." : "Collaborate"}
        </span>
      </Button>
      <RoomModal open={modalOpen} onOpenChange={setModalOpen} defaultMode="host" />
    </>
  );
}
