"use client";

import React, { useState, useEffect, useRef } from "react";
import { X, Edit3 } from "lucide-react";
import type { HomeProject } from "./ProjectHome";

interface RenameProjectModalProps {
  isOpen: boolean;
  project: HomeProject | null;
  onClose: () => void;
  onRename: (id: string, newName: string) => Promise<void> | void;
}

export function RenameProjectModal({ isOpen, project, onClose, onRename }: RenameProjectModalProps) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && project) { setName(project.name); setError(""); setBusy(false); setTimeout(() => { inputRef.current?.focus(); inputRef.current?.select(); }, 50); }
  }, [isOpen, project]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape" && isOpen) onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [isOpen, onClose]);

  if (!isOpen || !project) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) { setError("Name is required."); return; }
    setBusy(true); setError("");
    try { await onRename(project.id, trimmed); onClose(); }
    catch (r) { setError(r instanceof Error ? r.message : "Could not rename."); }
    finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-[500] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-sm rounded bg-[#2c2c2c] border border-[#2a2a2a] p-4 text-[#ccc]">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Edit3 className="w-4 h-4 text-[#4a90e2]" />
            <h2 className="text-xs font-bold text-[#e0e0e0] uppercase tracking-wider">Rename</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded text-[#888] hover:text-white hover:bg-[#333] transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="rename-project-input" className="block text-[10px] text-[#888] mb-1 uppercase tracking-wider font-bold">New name</label>
            <input
              ref={inputRef}
              id="rename-project-input"
              type="text"
              value={name}
              onChange={(e) => { setName(e.target.value); if (error) setError(""); }}
              className={`w-full px-2.5 py-1.5 rounded bg-[#262626] border text-xs text-[#ccc] placeholder-[#666] focus:outline-none transition-colors ${
                error ? "border-red-500" : "border-[#3a3a3a] focus:border-[#4a90e2]"
              }`}
              maxLength={80}
              autoComplete="off"
            />
            {error && <p className="mt-1 text-[10px] text-red-400">{error}</p>}
          </div>

          <div className="flex items-center justify-end gap-1.5 pt-3 border-t border-[#2a2a2a]">
            <button type="button" onClick={onClose} className="px-3 py-1.5 rounded bg-[#3a3a3a] hover:bg-[#4a4a4a] text-[10px] text-[#ccc] font-semibold transition-colors">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="px-3 py-1.5 rounded bg-[#4a90e2] hover:bg-[#357abd] text-[10px] text-white font-semibold transition-colors disabled:opacity-50">
              {busy ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
