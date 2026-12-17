"use client";

import React, { useEffect, useState } from "react";
import { ArrowLeft, RefreshCw, AlertCircle, Loader2, Globe } from "lucide-react";
import { listPublishedGames, PublishMeta, checkServerHealth } from "@/lib/publishStorage";
import { getServerBase } from "@/lib/apiClient";

interface PublishedViewProps {
  onBack: () => void;
}

export function PublishedView({ onBack }: PublishedViewProps) {
  const [games, setGames] = useState<PublishMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [serverOk, setServerOk] = useState<boolean | null>(null);

  async function refresh() {
    setLoading(true);
    setError(null);
    try {
      const ok = await checkServerHealth();
      setServerOk(ok);
      if (!ok) {
        setError(`Server unreachable at ${getServerBase() || window.location.origin}`);
        setGames([]);
      } else {
        const list = await listPublishedGames();
        setGames(list);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  return (
    <div className="fixed inset-0 z-50 bg-[#0b0b0b] flex flex-col">
      {/* Floating back button — top-left */}
      <button
        type="button"
        onClick={onBack}
        className="absolute top-3 left-3 z-10 p-2 rounded-full bg-black/55 hover:bg-black/75 text-white backdrop-blur-sm transition-colors shadow-lg"
        title="Back"
        aria-label="Back"
      >
        <ArrowLeft className="w-5 h-5" />
      </button>

      <div className="flex-1 overflow-y-auto pt-16 pb-8 px-4 sm:px-6 max-w-5xl w-full mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6 pb-3 border-b border-[#1a1a1a]">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#4a90e2]" />
            <h1 className="text-xs font-bold text-[#e0e0e0] uppercase tracking-wider">
              Published Games
            </h1>
          </div>
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="px-2.5 py-1 rounded bg-[#333] hover:bg-[#444] text-[#999] hover:text-[#ccc] text-[10px] font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-40"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {loading && (
          <div className="flex flex-col items-center justify-center py-12 text-[#999]">
            <Loader2 className="w-6 h-6 animate-spin mb-2" />
            <p className="text-[11px]">Loading published games…</p>
          </div>
        )}

        {!loading && error && (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <AlertCircle className="w-6 h-6 text-red-400 mb-2" />
            <p className="text-xs font-semibold text-[#ccc] mb-1">Unable to load published games</p>
            <p className="text-[10px] text-[#666] max-w-sm">{error}</p>
          </div>
        )}

        {!loading && !error && games.length === 0 && (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Globe className="w-6 h-6 text-[#444] mb-2" />
            <p className="text-xs font-semibold text-[#ccc] mb-1">No published games yet</p>
            <p className="text-[10px] text-[#666] max-w-sm">
              Publish a project from the Create tab using the 3-dot menu → Publish.
            </p>
          </div>
        )}

        {!loading && !error && games.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {games.map((g) => (
              <div
                key={g.gameId}
                className="rounded bg-[#1f1f1f] border border-[#2a2a2a] overflow-hidden hover:border-[#4a4a4a] transition-colors flex flex-col"
              >
                {/* Cover image */}
                {g.headerImage && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={g.headerImage}
                    alt={g.title}
                    className="w-full aspect-video object-cover bg-[#0b0b0b]"
                  />
                )}
                <div className="p-3 flex flex-col gap-1.5 flex-1">
                  <h3 className="text-xs font-bold text-[#e0e0e0] truncate" title={g.title}>
                    {g.title}
                  </h3>
                  <p className="text-[10px] text-[#888] line-clamp-2 leading-tight">{g.tagline}</p>
                  <div className="flex items-center gap-2 mt-1 text-[9px] text-[#555]">
                    <span>v{g.version}</span>
                    <span>·</span>
                    <span>{g.developer}</span>
                  </div>
                  {g.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {g.tags.slice(0, 3).map((t) => (
                        <span key={t} className="px-1.5 py-0.5 rounded bg-[#2a2a2a] text-[#888] text-[9px]">
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="text-[9px] text-[#555] mt-1">
                    Published {new Date(g.publishedAt).toLocaleDateString()}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Server status footer */}
        <div className="mt-8 pt-3 border-t border-[#1a1a1a] flex items-center gap-2 text-[10px] text-[#555]">
          <span
            className={`inline-block w-2 h-2 rounded-full ${
              serverOk === null ? "bg-[#555]" : serverOk ? "bg-[#2a8a3a]" : "bg-red-500"
            }`}
          />
          <span>
            Server: {serverOk === null ? "checking…" : serverOk ? "online" : "offline"} ({getServerBase() || "same-origin"})
          </span>
        </div>
      </div>
    </div>
  );
}
