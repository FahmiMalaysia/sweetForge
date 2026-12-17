"use client";

/**
 * Teamwork UI — Collaborators sidebar.
 *
 * Lists every peer currently in the room with their avatar (colored
 * initials), name, role, latency, and current activity hint.
 *
 * Host users get a "Manage" affordance to change peer roles. There is no
 * transport-level kick/disconnect operation in the current relay protocol.
 */

import { useMemo } from "react";
import { Crown, Eye, Pencil, Wifi, WifiOff, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import {
  PEER_COLORS,
  type Peer,
  type PeerRole,
  qualityFromLatency,
} from "@/lib/teamwork/types";
import { can, describeRole } from "@/lib/teamwork/permissions";
import {
  useCollaborationActions,
  useLocalPeer,
  usePeers,
} from "@/lib/teamwork/hooks";

interface CollaboratorsPanelProps {
  className?: string;
}

export function CollaboratorsPanel({ className }: CollaboratorsPanelProps) {
  const peers = usePeers();
  const localPeer = useLocalPeer();
  const { setRole } = useCollaborationActions();

  const sortedPeers = useMemo(() => {
    const roleOrder: Record<PeerRole, number> = { host: 0, editor: 1, viewer: 2 };
    return [...peers].sort((a, b) => {
      const ro = roleOrder[a.role] - roleOrder[b.role];
      if (ro !== 0) return ro;
      return a.id - b.id;
    });
  }, [peers]);

  const canManage = localPeer ? can(localPeer.role, "manage.permissions") : false;

  if (peers.length === 0) {
    return null;
  }

  return (
    <div className={cn("flex flex-col bg-transparent text-zinc-100 w-full", className)}>
      <div className="px-2 py-1 border-b border-[#2a2a2a] flex items-center justify-between shrink-0">
        <div className="text-[9px] font-semibold uppercase text-zinc-400">Collaborators</div>
        <span className="text-[9px] text-zinc-500">{peers.length}</span>
      </div>
      {/* FIX: Buang flex-1 + overflow-y-auto. Parent dah handle scroll. */}
      <div className="py-0.5">
        {sortedPeers.map((p) => (
          <PeerRow key={p.id} peer={p} canManage={canManage} onSetRole={(role) => setRole(p.id, role)} />
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

interface PeerRowProps {
  peer: Peer;
  canManage: boolean;
  onSetRole: (role: PeerRole) => void;
}

function PeerRow({ peer, canManage, onSetRole }: PeerRowProps) {
  const quality = qualityFromLatency(peer.latency);

  const roleIcon = {
    host: <Crown className="h-2.5 w-2.5 text-yellow-400" />,
    editor: <Pencil className="h-2.5 w-2.5 text-zinc-400" />,
    viewer: <Eye className="h-2.5 w-2.5 text-zinc-500" />,
  }[peer.role];

  const initials = peer.name
    .split(/[\s-_]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

  return (
    // FIX (COMPACT UI): Row compact — px-2.5 py-1, avatar h-6 w-6 (dari h-8 w-8)
    <div className="flex items-center gap-1.5 px-2.5 py-1 hover:bg-zinc-900/50 group">
      <div
        className="relative h-6 w-6 rounded-full flex items-center justify-center text-[9px] font-bold text-white shrink-0"
        style={{ backgroundColor: peer.color }}
      >
        {initials || "?"}
        {peer.isLocal && (
          <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-zinc-950 border-2 border-zinc-950 flex items-center justify-center">
            <span className="h-1 w-1 rounded-full bg-green-500" />
          </span>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1">
          <span className="text-[11px] font-medium truncate">
            {peer.name}
            {peer.isLocal && <span className="text-zinc-500 text-[9px] ml-0.5">(you)</span>}
          </span>
          {roleIcon}
        </div>
        <div className="flex items-center gap-1 text-[9px] text-zinc-500">
          {quality === "offline" ? (
            <WifiOff className="h-2.5 w-2.5" />
          ) : (
            <Wifi className={cn("h-2.5 w-2.5", qualityColorClass(quality))} />
          )}
          <span className="capitalize">{peer.role}</span>
          {peer.latency > 0 && <span>· {peer.latency}ms</span>}
        </div>
      </div>

      {canManage && !peer.isLocal && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-5 w-5 p-0 opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
            >
              …
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="bg-[#0f0f0f] border-0 text-zinc-100 rounded-none shadow-2xl"
            style={{ borderRadius: 0 }}
          >
            <DropdownMenuLabel className="text-xs text-zinc-500">Set role</DropdownMenuLabel>
            <DropdownMenuSeparator className="bg-zinc-800" />
            {(["host", "editor", "viewer"] as PeerRole[]).map((r) => (
              <DropdownMenuItem
                key={r}
                onClick={() => onSetRole(r)}
                className={cn("cursor-pointer hover:bg-zinc-800", peer.role === r && "bg-zinc-800")}
                disabled={r === "host" && peer.role === "host"}
              >
                <span className="capitalize">{r}</span>
                {peer.role === r && <span className="ml-auto text-xs text-orange-400">●</span>}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator className="bg-zinc-800" />
            <DropdownMenuItem
              className="cursor-pointer text-red-400 hover:bg-red-500/10 focus:text-red-400"
              onClick={() => {
                onSetRole("viewer");
              }}
            >
              <X className="h-4 w-4 mr-2" />
              Restrict to viewer
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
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

/* ------------------------------------------------------------------ */
/* Standalone color legend — used in settings tooltips                */
/* ------------------------------------------------------------------ */

export function ColorLegend() {
  return (
    <div className="flex gap-1.5">
      {PEER_COLORS.map((c) => (
        <span
          key={c}
          className="h-4 w-4 rounded-full border border-zinc-700"
          style={{ backgroundColor: c }}
        />
      ))}
    </div>
  );
}

/* Unused export kept for tree-shaking friendliness */
export const _roleDescriptions = {
  host: describeRole("host"),
  editor: describeRole("editor"),
  viewer: describeRole("viewer"),
} as const;
