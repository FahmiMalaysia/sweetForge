"use client";

import React, { useEffect, useState } from "react";
import { ArchiveRestore, Clock3, LoaderCircle, RotateCcw, X } from "lucide-react";
import { getProjectBackupsDB, type ProjectBackup } from "@/app/lib/db";
import { useModalClose } from "./useModalClose";

interface ProjectBackupsModalProps {
  open: boolean;
  projectId: string;
  onClose: () => void;
  /** Caller persists and re-mounts the restored project. */
  onRestore: (project: any) => void | Promise<void>;
}

function formatDate(timestamp: number) {
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "medium" }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toLocaleString();
  }
}

/** Restore point UI for automatic schema-migration backups. */
export function ProjectBackupsModal({ open, projectId, onClose, onRestore }: ProjectBackupsModalProps) {
  const { backdropClose, stopProp } = useModalClose(open, onClose);
  const [backups, setBackups] = useState<ProjectBackup[]>([]);
  const [loading, setLoading] = useState(false);
  const [restoreId, setRestoreId] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || !projectId) return;
    let active = true;
    // Defer the async load kickoff so opening the modal does not synchronously
    // cascade a render from inside this effect.
    queueMicrotask(() => {
      if (!active) return;
      setLoading(true);
      setError("");
      getProjectBackupsDB(projectId)
        .then((entries) => { if (active) setBackups(entries); })
        .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : String(reason)); })
        .finally(() => { if (active) setLoading(false); });
    });
    return () => { active = false; };
  }, [open, projectId]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[450] flex items-center justify-center bg-black/70 p-4" onClick={backdropClose}>
      <div className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-xl border border-[#333] bg-[#1e1e1e] shadow-2xl" onClick={stopProp}>
        <div className="flex items-center justify-between border-b border-[#333] bg-[#252525] px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <ArchiveRestore size={16} className="text-[#4a90e2]" /> Project Backups
          </div>
          <button onClick={onClose} className="rounded p-1 text-[#888] hover:text-white" aria-label="Close backups">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <p className="mb-3 text-[10px] leading-relaxed text-[#888]">
            Automatic backups are created before schema migrations. Restoring one replaces the current project after a fresh save.
          </p>
          {loading && <div className="flex items-center justify-center gap-2 py-8 text-xs text-[#888]"><LoaderCircle size={15} className="animate-spin" /> Loading backups…</div>}
          {error && <div className="rounded border border-red-500/30 bg-red-500/10 p-2 text-[10px] text-red-300">{error}</div>}
          {!loading && !error && backups.length === 0 && <div className="py-8 text-center text-xs text-[#666]">No migration backups yet.</div>}
          <div className="space-y-2">
            {backups.map((backup) => (
              <div key={backup.id} className="rounded border border-[#333] bg-[#181818] p-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 text-[10px] font-bold text-[#ddd]"><Clock3 size={11} className="text-[#4a90e2]" /> {formatDate(backup.createdAt)}</div>
                    <div className="mt-1 truncate text-[9px] text-[#777]">{backup.reason}</div>
                  </div>
                  {restoreId === backup.id ? (
                    <div className="flex gap-1">
                      <button
                        onClick={async () => { await onRestore(backup.project); }}
                        className="rounded bg-red-500 px-2 py-1 text-[9px] font-bold text-white hover:bg-red-400"
                      >Confirm restore</button>
                      <button onClick={() => setRestoreId(null)} className="rounded bg-[#333] px-2 py-1 text-[9px] text-white hover:bg-[#444]">Cancel</button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setRestoreId(backup.id)}
                      className="inline-flex items-center gap-1 rounded border border-[#4a90e2]/35 bg-[#4a90e2]/10 px-2 py-1 text-[9px] font-bold text-[#c4b5fd] hover:bg-[#4a90e2]/20"
                    ><RotateCcw size={11} /> Restore</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
