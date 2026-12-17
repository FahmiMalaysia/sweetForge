"use client";

/**
 * Teamwork UI — Chat panel.
 *
 * Slides out from the right side of the editor when toggled.
 * Supports plain text messages and @mentions (which highlight the
 * mentioned peer's name).
 *
 * Messages are stored in the shared Yjs chat array, so every peer
 * sees the same history.
 */

import { useEffect, useRef, useState } from "react";
import { Send, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useChat, useCollaborationActions, usePeers } from "@/lib/teamwork/hooks";
import type { ChatMessage } from "@/lib/teamwork/types";

interface ChatPanelProps {
  open: boolean;
  onClose: () => void;
  className?: string;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function ChatPanel({ open, onClose, className }: ChatPanelProps) {
  const messages = useChat();
  const peers = usePeers();
  const { sendChat } = useCollaborationActions();
  const [text, setText] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new message.
  useEffect(() => {
    if (!open) return;
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, open]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    sendChat(text);
    setText("");
  }

  if (!open) return null;

  return (
    <div className={cn("flex flex-col bg-transparent text-zinc-100 w-full h-full", className)}>
      <div className="px-2 py-1 border-b border-[#2a2a2a] flex items-center justify-between shrink-0">
        <div className="text-[9px] font-semibold uppercase text-zinc-400">Chat</div>
        <Button variant="ghost" size="sm" onClick={onClose} className="h-4 w-4 p-0 text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800">
          <X className="h-2.5 w-2.5" />
        </Button>
      </div>

      {/* Messages — flex-1 + overflow-y-auto. Parent (TeamworkShell) dah ada fixed height. */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-2 py-1 space-y-1 min-h-0">
        {messages.length === 0 ? (
          <div className="text-[9px] text-zinc-500 text-center py-3">No messages.</div>
        ) : (
          messages.map((m) => <ChatRow key={m.id} message={m} peers={peers} />)
        )}
      </div>

      <form onSubmit={handleSubmit} className="p-1 border-t border-[#2a2a2a] flex gap-1 shrink-0">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type..."
          maxLength={1000}
          className="h-6 bg-[#0d0d0d] border-[#3a3a3a] text-zinc-100 placeholder:text-zinc-600 text-[10px]"
        />
        <Button type="submit" size="sm" disabled={!text.trim()} className="h-6 w-6 p-0 bg-orange-500 hover:bg-orange-600 text-white shrink-0">
          <Send className="h-2.5 w-2.5" />
        </Button>
      </form>
    </div>
  );
}

function ChatRow({ message, peers }: { message: ChatMessage; peers: { id: number; name: string }[] }) {
  if (message.system) {
    return (
      <div className="text-center py-0.5">
        <span className="text-[9px] text-zinc-500 italic">{message.text}</span>
      </div>
    );
  }

  const rendered = renderMentions(message.text, peers);

  return (
    // FIX (COMPACT UI): Row compact — avatar h-5 w-5 (dari h-6 w-6), text-[10px]
    <div className="flex gap-1.5">
      <div
        className="h-5 w-5 rounded-full flex items-center justify-center text-[8px] font-bold text-white shrink-0 mt-0.5"
        style={{ backgroundColor: message.peerColor }}
      >
        {initialsFor(message.peerName)}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-1">
          <span
            className="text-[10px] font-medium truncate"
            style={{ color: message.peerColor }}
          >
            {message.peerName}
          </span>
          <span className="text-[9px] text-zinc-600 shrink-0">
            {formatTime(message.ts)}
          </span>
        </div>
        <div className="text-[10px] text-zinc-200 break-words leading-snug">
          {rendered}
        </div>
      </div>
    </div>
  );
}

function initialsFor(name: string): string {
  return name
    .split(/[\s-_]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

function renderMentions(text: string, peers: { id: number; name: string }[]) {
  if (peers.length === 0) return text;
  const names = peers.map((p) => p.name).filter(Boolean).sort((a, b) => b.length - a.length);
  if (names.length === 0) return text;
  const pattern = new RegExp(`(@${names.join("|@")})\\b`, "g");
  const parts = text.split(pattern);
  return parts.map((part, i) => {
    if (part.startsWith("@") && names.includes(part.slice(1))) {
      return (
        <span
          key={i}
          className="bg-orange-500/20 text-orange-300 px-1 rounded"
        >
          {part}
        </span>
      );
    }
    return <span key={i}>{part}</span>;
  });
}
