"use client";

import React, { useState, useEffect } from "react";
import { X, AlertTriangle } from "lucide-react";
import type { HomeProject } from "./ProjectHome";

interface DeleteConfirmModalProps {
  isOpen: boolean;
  project: HomeProject | null;
  onClose: () => void;
  onConfirm: (id: string) => Promise<void> | void;
}

export function DeleteConfirmModal({ isOpen, project, onClose, onConfirm }: DeleteConfirmModalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { if (isOpen) { setBusy(false); setError(""); } }, [isOpen]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape" && isOpen) onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [isOpen, onClose]);

  if (!isOpen || !project) return null;

  const handleDelete = async () => {
    setBusy(true); setError("");
    try { await onConfirm(project.id); onClose(); }
    catch (r) { setError(r instanceof Error ? r.message : "Could not delete."); }
    finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-[500] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-sm rounded bg-[#2c2c2c] border border-[#2a2a2a] p-4 text-[#ccc]">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-500" />
            <h2 className="text-xs font-bold text-[#e0e0e0] uppercase tracking-wider">Delete</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded text-[#888] hover:text-white hover:bg-[#333] transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-xs text-[#ccc]">
            Delete <span className="font-bold text-white">&ldquo;{project.name}&rdquo;</span>?
          </p>
          <div className="p-2 rounded bg-[#262626] border border-red-900/30 text-[10px] text-red-400/80">
            Cannot be undone. All project data will be removed.
          </div>
          {error && <p className="text-[10px] text-red-400">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-1.5 mt-4 pt-3 border-t border-[#2a2a2a]">
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded bg-[#3a3a3a] hover:bg-[#4a4a4a] text-[10px] text-[#ccc] font-semibold transition-colors">
            Cancel
          </button>
          <button type="button" onClick={handleDelete} disabled={busy} className="px-3 py-1.5 rounded bg-red-600 hover:bg-red-500 text-[10px] text-white font-semibold transition-colors disabled:opacity-50">
            {busy ? "Deleting…" : "Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}
