"use client";

import React, { useEffect, useState } from "react";
import { Globe, Settings, X, Server } from "lucide-react";
import {
  getAvailableEditorLanguages,
  setLanguage,
  useLanguage,
  t,
} from "@/lib/i18n";
import { SERVER_URL_SETTINGS_ENABLED } from "@/lib/featureFlags";

interface HomeSettingsModalProps {
  open: boolean;
  onClose: () => void;
}

/** Global preferences — editor palette. */
export function HomeSettingsModal({ open, onClose }: HomeSettingsModalProps) {
  const activeLanguage = useLanguage();
  const languages = getAvailableEditorLanguages();
  const [serverUrl, setServerUrl] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape" && open) onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);

  // Load saved server URL
  useEffect(() => {
    if (!open) return;
    try {
      const saved = (window as any).__PUBLISH_SERVER_URL__ || localStorage.getItem("sweetforge:server-url") || "";
      setServerUrl(saved);
    } catch {}
  }, [open]);

  const handleSaveUrl = () => {
    try {
      if (serverUrl.trim()) {
        (window as any).__PUBLISH_SERVER_URL__ = serverUrl.trim();
        localStorage.setItem("sweetforge:server-url", serverUrl.trim());
      } else {
        delete (window as any).__PUBLISH_SERVER_URL__;
        localStorage.removeItem("sweetforge:server-url");
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {}
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[500] flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-sm rounded bg-[#2c2c2c] border border-[#2a2a2a] p-4 text-[#ccc]">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#888]" />
            <h2 className="text-xs font-bold text-[#e0e0e0] uppercase tracking-wider">{t("settings.title")}</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded text-[#888] hover:text-white hover:bg-[#333] transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          {/* Language */}
          <section className="space-y-2">
            <div className="flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[#4a90e2]" />
              <h3 className="text-[10px] font-bold text-[#aaa] uppercase tracking-wider">{t("settings.language")}</h3>
            </div>
            <select
              value={activeLanguage}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded bg-[#262626] border border-[#3a3a3a] text-xs text-[#ccc] focus:outline-none focus:border-[#4a90e2] transition-colors cursor-pointer"
            >
              {languages.map((lang) => (
                <option key={lang.locale} value={lang.locale} className="bg-[#262626]">
                  {lang.name}{lang.builtIn ? "" : " · imported"}
                </option>
              ))}
            </select>
            <p className="text-[10px] text-[#666]">{t("settings.language_description")}</p>
          </section>

          {/* Server URL — for APK (file://) mode. Web mode uses same-origin.
              HIDDEN sebab user belum ada server — bila dah ada, tukar
              SERVER_URL_SETTINGS_ENABLED ke true di featureFlags.ts. */}
          {SERVER_URL_SETTINGS_ENABLED && (
          <section className="space-y-2">
            <div className="flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-[#2da04a]" />
              <h3 className="text-[10px] font-bold text-[#aaa] uppercase tracking-wider">Server URL</h3>
            </div>
            <input
              type="text"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="https://your-app.vercel.app"
              className="w-full px-2.5 py-1.5 rounded bg-[#262626] border border-[#3a3a3a] text-xs text-[#ccc] focus:outline-none focus:border-[#4a90e2] font-mono"
            />
            <p className="text-[10px] text-[#666]">
              Vercel deploy URL. Required for APK (offline mode). Leave empty for web (uses same-origin).
            </p>
            {saved && (
              <p className="text-[10px] text-[#2da04a] font-semibold">✓ Saved!</p>
            )}
          </section>
          )}
        </div>

        <div className="flex items-center justify-end mt-4 pt-3 border-t border-[#2a2a2a] gap-2">
          {SERVER_URL_SETTINGS_ENABLED && serverUrl && (
            <button
              type="button"
              onClick={handleSaveUrl}
              className="px-3 py-1.5 rounded bg-[#2da04a] hover:bg-[#249040] text-[10px] text-white font-semibold transition-colors"
            >
              Save URL
            </button>
          )}
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded bg-[#4a90e2] hover:bg-[#357abd] text-[10px] text-white font-semibold transition-colors">
            {t("common.close")}
          </button>
        </div>
      </div>
    </div>
  );
}
