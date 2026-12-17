/**
 * PluginTab — UI untuk tab "Plugin" dalam HierarchyPanel.
 *
 * Layout:
 *   ┌─────────────────────────────────────────┐
 *   │ Plugins  2           [Find] [Import ⬆]  │  ← Header
 *   ├─────────────────────────────────────────┤
 *   │ ┌─────────────────────────────────────┐ │
 *   │ │ 🔌 No Code          [Enabled ON]   │ │  ← Plugin card
 *   │ │ Demo plugin — lifecycle...          │ │
 *   │ │ v1.0.0 · built-in                  │ │
 *   │ └─────────────────────────────────────┘ │
 *   │ ┌─────────────────────────────────────┐ │
 *   │ │ 📦 My Plugin        [Enabled OFF]  │ │  ← Imported
 *   │ │ Custom plugin...                    │ │
 *   │ │ v0.1.0 · imported · [Uninstall]    │ │
 *   │ └─────────────────────────────────────┘ │
 *   └─────────────────────────────────────────┘
 */

"use client";

import React, { useEffect, useState, useRef } from "react";
import {
  Upload,
  Search,
  Package,
  Trash2,
  Power,
  Code2,
  Film,
  Wrench,
  Sparkles,
  AlertCircle,
} from "lucide-react";
import { SceneIcon } from "@/app/components/Icons";
import {
  addPluginChangeListener,
  disablePlugin,
  enablePlugin,
  getAllPlugins,
  installPlugin,
  uninstallPlugin,
} from "@/lib/plugins/registry";
import { parsePlgnZip, isPluginFile } from "@/lib/plugins/import";
import type { Plugin, PluginCategory } from "@/lib/plugins/types";

interface PluginTabProps {
  /** Notify parent (HierarchyPanel) bila tab perlu re-render (optional). */
  onPluginCountChange?: (count: number) => void;
}

const CATEGORY_ICON: Record<PluginCategory, React.ReactNode> = {
  scene: <SceneIcon size={11} />,
  ui: <Sparkles size={11} />,
  script: <Code2 size={11} />,
  animation: <Film size={11} />,
  object: <Package size={11} />,
  tool: <Wrench size={11} />,
  misc: <Package size={11} />,
};

export function PluginTab({ onPluginCountChange }: PluginTabProps) {
  const [plugins, setPlugins] = useState<Plugin[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Refresh plugin list bila ada perubahan dari registry
  const refresh = React.useCallback(() => {
    const all = getAllPlugins();
    setPlugins([...all]);
    onPluginCountChange?.(all.length);
  }, [onPluginCountChange]);

  useEffect(() => {
    refresh();
    const unsub = addPluginChangeListener(refresh);
    return unsub;
  }, [refresh]);

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // reset for next time
    if (!file) return;

    setError(null);
    setImporting(true);
    try {
      if (!isPluginFile(file.name)) {
        throw new Error("File mesti .sweet.plgn atau .zip");
      }
      const plugin = await parsePlgnZip(file);
      const result = installPlugin(plugin);
      if (!result.ok) {
        throw new Error(result.error || "Install gagal");
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setImporting(false);
    }
  };

  const handleToggle = (pluginId: string, currentlyEnabled: boolean) => {
    setError(null);
    const result = currentlyEnabled ? disablePlugin(pluginId) : enablePlugin(pluginId);
    if (!result.ok) {
      setError(result.error || "Operation gagal");
    }
  };

  const handleUninstall = (pluginId: string) => {
    setError(null);
    const result = uninstallPlugin(pluginId);
    if (!result.ok) {
      setError(result.error || "Uninstall gagal");
    }
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
      {/* Sub-header — title + count + actions */}
      <div className="px-2 py-1.5 border-b border-[#1a1a1a] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5 text-[#888] text-[9px] uppercase tracking-widest">
          <span className="font-semibold">Plugins</span>
          <span className="text-[#444]">·</span>
          <span className="text-[#555] normal-case tracking-normal">{plugins.length}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              // Trigger custom event untuk buka PluginFinderPopup
              window.dispatchEvent(new CustomEvent("sweetforge:open-plugin-finder"));
            }}
            className="px-1.5 py-1 text-[8px] uppercase tracking-wide text-[#4a90e2] hover:text-[#5b9cf2] hover:bg-[#1a2a3a] transition-colors flex items-center gap-1"
            title="Find plugins"
          >
            <Search size={10} />
            Find
          </button>
          <button
            onClick={handleImportClick}
            disabled={importing}
            className="px-1.5 py-1 text-[8px] uppercase tracking-wide text-[#2da04a] hover:text-[#3fc05a] hover:bg-[#1a2a1a] transition-colors flex items-center gap-1 disabled:opacity-50"
            title="Import .sweet.plgn file"
          >
            <Upload size={10} />
            {importing ? "..." : "Import"}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".sweet.plgn,.plgn,.zip"
            onChange={handleFileSelected}
            className="hidden"
          />
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div className="px-2 py-1.5 bg-red-500/10 border-b border-red-500/20 flex items-start gap-1.5 text-[9px] text-red-300">
          <AlertCircle size={11} className="mt-0.5 shrink-0" />
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} className="text-red-400 hover:text-red-300">×</button>
        </div>
      )}

      {/* Plugin list */}
      <div className="flex-1 overflow-y-auto p-1 scrollbar-thin scrollbar-thumb-[#3a3a3a] min-h-0">
        {plugins.length === 0 ? (
          <div className="w-full py-6 text-center text-[#666] flex flex-col items-center">
            <Package size={18} className="mb-1 opacity-30" />
            <p className="text-[9px]">No plugins installed</p>
            <p className="text-[8px] text-[#555] mt-0.5">Click "Find" to browse or "Import" .sweet.plgn</p>
          </div>
        ) : (
          <div className="space-y-1">
            {plugins.map((plugin) => (
              <PluginCard
                key={plugin.id}
                plugin={plugin}
                onToggle={() => handleToggle(plugin.id, plugin.enabled)}
                onUninstall={() => handleUninstall(plugin.id)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * PluginCard — satu row untuk satu plugin
 * ============================================================================ */
interface PluginCardProps {
  plugin: Plugin;
  onToggle: () => void;
  onUninstall: () => void;
}

function PluginCard({ plugin, onToggle, onUninstall }: PluginCardProps) {
  const m = plugin.manifest;
  const icon = CATEGORY_ICON[m.category || "misc"];
  const enabledBadge = plugin.enabled
    ? "bg-[#2da04a]/20 text-[#2da04a] border-[#2da04a]/30"
    : "bg-[#3a3a3a]/40 text-[#666] border-[#3a3a3a]";

  return (
    <div className="bg-[#2c2c2c] border border-[#3a3a3a] hover:border-[#555] transition-colors p-2 rounded-sm">
      {/* Title row */}
      <div className="flex items-start justify-between gap-2 mb-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[#888] shrink-0">{icon}</span>
          <h3 className="text-[10px] font-bold text-[#e0e0e0] truncate">{m.name}</h3>
          {plugin.source === "builtin" && (
            <span className="text-[7px] uppercase tracking-wider bg-[#4a90e2]/20 text-[#4a90e2] px-1 py-0.5 rounded shrink-0">
              Built-in
            </span>
          )}
        </div>
        <span className={`text-[7px] uppercase tracking-wider px-1 py-0.5 rounded border shrink-0 ${enabledBadge}`}>
          {plugin.enabled ? "On" : "Off"}
        </span>
      </div>

      {/* Description */}
      {m.description && (
        <p className="text-[8px] text-[#888] leading-snug mb-1 line-clamp-2">{m.description}</p>
      )}

      {/* Metadata row */}
      <div className="flex items-center gap-1.5 text-[7px] text-[#555] mb-1.5">
        <span>v{m.version}</span>
        <span className="text-[#444]">·</span>
        <span>{plugin.source === "builtin" ? "engine" : "imported"}</span>
        {m.author && (
          <>
            <span className="text-[#444]">·</span>
            <span className="truncate">{m.author}</span>
          </>
        )}
      </div>

      {/* Actions row */}
      <div className="flex items-center gap-1">
        <button
          onClick={onToggle}
          className={`flex-1 px-1.5 py-1 text-[8px] font-semibold uppercase tracking-wide rounded transition-colors flex items-center justify-center gap-1 ${
            plugin.enabled
              ? "bg-[#3a3a3a] hover:bg-[#4a4a4a] text-[#ccc]"
              : "bg-[#2da04a]/20 hover:bg-[#2da04a]/30 text-[#2da04a]"
          }`}
        >
          <Power size={10} />
          {plugin.enabled ? "Disable" : "Enable"}
        </button>
        {!plugin.locked && (
          <button
            onClick={onUninstall}
            className="px-1.5 py-1 text-[8px] uppercase tracking-wide text-red-400 hover:bg-red-500/10 rounded transition-colors"
            title="Uninstall"
          >
            <Trash2 size={10} />
          </button>
        )}
      </div>
    </div>
  );
}
