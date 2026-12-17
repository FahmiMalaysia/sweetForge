"use client";

/**
 * ChatPopup — a simple, custom popup for the teamwork chat.
 *
 * Opened by clicking a Chat button (while connected to a room). Rendered as a
 * centred modal so it doesn't fight for space with the editor layout. The
 * message area scrolls independently, so long threads never push the composer
 * off-screen or "sink" text below the fold.
 *
 * Messages come from the shared Yjs chat array via useChat(), so every peer
 * sees the same history. @mentions of known peers are highlighted.
 */

import { useEffect, useRef, useState } from "react";
import { Send, X, MessageSquare } from "lucide-react";

import { useChat, useCollaborationActions, usePeers } from "@/lib/teamwork/hooks";
import type { ChatMessage } from "@/lib/teamwork/types";

interface ChatPopupProps {
  open: boolean;
  onClose: () => void;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function ChatPopup({ open, onClose }: ChatPopupProps) {
  const messages = useChat();
  const peers = usePeers();
  const { sendChat } = useCollaborationActions();
  const [text, setText] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Reset composer + focus input each time the popup opens.
  useEffect(() => {
    if (open) {
      setText("");
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  // Auto-scroll to the newest message.
  useEffect(() => {
    if (!open) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, open]);

  // Close on Escape.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    sendChat(text);
    setText("");
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="w-full max-w-sm bg-[#1e1e1e] border border-[#3a3a3a] rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Chat"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2.5 border-b border-[#2a2a2a] bg-[#181818]">
          <div className="flex items-center gap-2 text-[#e0e0e0]">
            <MessageSquare size={15} className="text-[#4ac5e2]" />
            <span className="text-xs font-bold uppercase tracking-wider">Chat</span>
            <span className="text-[9px] text-[#666]">({messages.length})</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-[#2a2a2a] text-[#888] hover:text-white transition-colors"
            aria-label="Close chat"
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable message area */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5 min-h-[160px] max-h-[55vh] no-scrollbar"
        >
          {messages.length === 0 ? (
            <div className="text-xs text-[#666] text-center py-8">
              No messages yet. Say hi 👋
            </div>
          ) : (
            messages.map((m) => <ChatBubble key={m.id} message={m} peers={peers} />)
          )}
        </div>

        {/* Composer */}
        <form onSubmit={handleSubmit} className="p-2.5 border-t border-[#2a2a2a] bg-[#181818] flex gap-1.5">
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type a message..."
            maxLength={1000}
            className="flex-1 h-9 bg-[#141414] border border-[#3a3a3a] rounded-lg px-3 text-sm text-[#e0e0e0] placeholder:text-[#666] outline-none focus:border-[#4ac5e2]"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            className="h-9 w-9 shrink-0 flex items-center justify-center rounded-lg bg-[#4ac5e2] hover:bg-[#3aa8c2] text-[#0f0f0f] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            aria-label="Send message"
          >
            <Send size={15} />
          </button>
        </form>
      </div>
    </div>
  );
}

function ChatBubble({ message, peers }: { message: ChatMessage; peers: { id: number; name: string }[] }) {
  if (message.system) {
    return (
      <div className="text-center py-1">
        <span className="text-[10px] text-[#777] italic">{message.text}</span>
      </div>
    );
  }

  return (
    <div className="flex gap-2 items-start">
      <div
        className="h-6 w-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0 mt-0.5"
        style={{ backgroundColor: message.peerColor }}
      >
        {initialsFor(message.peerName)}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-1.5">
          <span className="text-xs font-medium truncate" style={{ color: message.peerColor }}>
            {message.peerName}
          </span>
          <span className="text-[10px] text-[#666] shrink-0">{formatTime(message.ts)}</span>
        </div>
        <div className="text-[13px] text-[#d0d0d0] break-words leading-snug whitespace-pre-wrap">
          {renderMentions(message.text, peers)}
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
        <span key={i} className="bg-[#4ac5e2]/20 text-[#7dd9ef] px-1 rounded">
          {part}
        </span>
      );
    }
    return <span key={i}>{part}</span>;
  });
}
