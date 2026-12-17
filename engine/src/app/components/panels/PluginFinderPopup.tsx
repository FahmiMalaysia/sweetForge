/**
 * PluginFinderPopup — popup untuk cari + install plugins.
 *
 * Lists available plugins (built-in yang belum install + sample/imported
 * untuk demo). Bila user tekan "Download" → plugin install ke registry →
 * muncul dalam Plugin tab.
 *
 * "Download" dalam konteks ni bermaksud "install dari catalog" — bukan
 * sebenar-benar download dari internet (untuk sekarang). Bila dah ada
 * server, kita boleh fetch catalog dari URL.
 *
 * Trigger: window event "sweetforge:open-plugin-finder" (dispatch dari
 * PluginTab "Find" button). Buat senang tanpa prop drilling.
 */

"use client";

import React, { useEffect, useState } from "react";
import { X, Download, Search, Package, CheckCircle2, AlertCircle, Globe } from "lucide-react";
import { BUILTIN_PLUGINS } from "@/lib/plugins/builtins";
import { getAllPlugins, installPlugin } from "@/lib/plugins/registry";
import type { Plugin } from "@/lib/plugins/types";

interface CatalogItem {
  manifest: Plugin["manifest"];
  /** Built-in plugin dengan activate function (untuk "download" install). */
  builtinRef?: Plugin;
  /** Sumber — "built-in" atau "online catalog" (future). */
  source: "built-in" | "online";
}

export function PluginFinderPopup() {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [installStatus, setInstallStatus] = useState<Record<string, "ok" | "error" | "loading">>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Listen for open event dari PluginTab "Find" button
  useEffect(() => {
    const handler = () => setOpen(true);
    window.addEventListener("sweetforge:open-plugin-finder", handler);
    return () => window.removeEventListener("sweetforge:open-plugin-finder", handler);
  }, []);

  // ESC to close
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open]);

  if (!open) return null;

  // Cari plugins yang AVAILABLE tapi belum install.
  // Built-in: semua available sebagai "installable" (sebenarnya mereka dah ada
  // dalam BUILTIN_PLUGINS dan muncul dalam Plugin tab, jadi "download" bermaksud
  // "enable"). Tapi untuk UX consistency, kita tunjuk kat sini juga.
  // Imported (yang dah install): tak show.
  const installedIds = new Set(getAllPlugins().map((p) => p.id));
  const catalog: CatalogItem[] = BUILTIN_PLUGINS.map((p) => ({
    manifest: p.manifest,
    builtinRef: p,
    source: "built-in" as const,
  }));

  // Filter by search
  const filtered = catalog.filter((item) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.manifest.name.toLowerCase().includes(q) ||
      item.manifest.id.toLowerCase().includes(q) ||
      (item.manifest.description || "").toLowerCase().includes(q)
    );
  });

  const handleDownload = (item: CatalogItem) => {
    if (!item.builtinRef) return;
    const pluginId = item.manifest.id;
    setInstallStatus((s) => ({ ...s, [pluginId]: "loading" }));

    // Bina plugin dari catalog item
    const plugin: Plugin = {
      ...item.builtinRef,
      enabled: false,
      installedAt: Date.now(),
    };

    const result = installPlugin(plugin);
    if (result.ok) {
      setInstallStatus((s) => ({ ...s, [pluginId]: "ok" }));
    } else {
      setInstallStatus((s) => ({ ...s, [pluginId]: "error" }));
      setErrors((e) => ({ ...e, [pluginId]: result.error || "Install gagal" }));
    }
    setTimeout(() => {
      setInstallStatus((s) => {
        const { [pluginId]: _omit, ...rest } = s;
        return rest;
      });
      setErrors((e) => {
        const { [pluginId]: _omit, ...rest } = e;
        return rest;
      });
    }, 2500);
  };

  return (
    <div
      className="fixed inset-0 z-[400] flex items-center justify-center bg-black/70 p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-md max-h-[80vh] bg-[#222] border border-[#3a3a3a] rounded-sm flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-3 py-2.5 border-b border-[#2a2a2a] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#4a90e2]" />
            <h2 className="text-[11px] font-bold text-[#e0e0e0] uppercase tracking-wider">Plugin Catalog</h2>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="p-1 text-[#888] hover:text-[#ccc] hover:bg-[#333] rounded transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Search */}
        <div className="p-2 border-b border-[#2a2a2a] shrink-0">
          <div className="relative">
            <Search className="w-3 h-3 text-[#666] absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search plugins…"
              className="w-full pl-6 pr-2 py-1.5 bg-[#1a1a1a] border border-[#3a3a3a] text-[10px] text-[#ccc] placeholder-[#666] focus:outline-none focus:border-[#4a90e2] rounded-sm"
            />
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto scrollbar-thin scrollbar-thumb-[#3a3a3a] min-h-0">
          {filtered.length === 0 ? (
            <div className="py-6 text-center text-[#666] flex flex-col items-center">
              <Package size={18} className="mb-1 opacity-30" />
              <p className="text-[9px]">No plugins found</p>
              <p className="text-[8px] text-[#555] mt-0.5">Try a different search</p>
            </div>
          ) : (
            <div className="divide-y divide-[#2a2a2a]">
              {filtered.map((item) => {
                const m = item.manifest;
                const isInstalled = installedIds.has(m.id);
                const status = installStatus[m.id];
                const err = errors[m.id];

                return (
                  <div key={m.id} className="p-2.5 flex items-start gap-2.5 hover:bg-[#2a2a2a]/40 transition-colors">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <h3 className="text-[11px] font-bold text-[#e0e0e0] truncate">{m.name}</h3>
                        <span className="text-[7px] uppercase tracking-wider text-[#666] bg-[#333] px-1 py-0.5 rounded">
                          v{m.version}
                        </span>
                      </div>
                      {m.description && (
                        <p className="text-[9px] text-[#999] leading-snug mb-0.5 line-clamp-2">{m.description}</p>
                      )}
                      <div className="flex items-center gap-1.5 text-[7px] text-[#555]">
                        <span>{item.source === "built-in" ? "Built-in" : "Online"}</span>
                        {m.author && (
                          <>
                            <span className="text-[#444]">·</span>
                            <span>{m.author}</span>
                          </>
                        )}
                        {m.category && (
                          <>
                            <span className="text-[#444]">·</span>
                            <span className="uppercase tracking-wider">{m.category}</span>
                          </>
                        )}
                      </div>
                      {err && (
                        <p className="text-[8px] text-red-400 mt-1 flex items-center gap-1">
                          <AlertCircle size={10} />
                          {err}
                        </p>
                      )}
                    </div>

                    {/* Download button */}
                    <div className="shrink-0">
                      {status === "ok" ? (
                        <div className="px-2 py-1 bg-[#2da04a]/20 text-[#2da04a] text-[8px] font-semibold uppercase tracking-wide rounded flex items-center gap-1">
                          <CheckCircle2 size={10} />
                          Installed
                        </div>
                      ) : status === "loading" ? (
                        <div className="px-2 py-1 bg-[#3a3a3a] text-[#888] text-[8px] uppercase tracking-wide rounded flex items-center gap-1">
                          <span className="inline-block w-2 h-2 border border-[#888] border-t-[#4a90e2] rounded-full animate-spin" />
                          ...
                        </div>
                      ) : (
                        <button
                          onClick={() => handleDownload(item)}
                          disabled={isInstalled}
                          className="px-2 py-1 bg-[#4a90e2] hover:bg-[#5b9cf2] disabled:bg-[#3a3a3a] disabled:cursor-not-allowed text-white text-[8px] font-semibold uppercase tracking-wide rounded flex items-center gap-1 transition-colors"
                          title={isInstalled ? "Sudah install" : "Download & install"}
                        >
                          <Download size={10} />
                          {isInstalled ? "Installed" : "Download"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer hint */}
        <div className="px-3 py-1.5 border-t border-[#2a2a2a] text-[8px] text-[#555] text-center shrink-0">
          Plugin catalog masa kini limited kepada built-in sahaja (no server).
          Bila dah ada server, plugin dari internet akan muncul sini.
        </div>
      </div>
    </div>
  );
}
