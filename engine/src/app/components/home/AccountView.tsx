"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { usePollWhileVisible } from "@/lib/usePollWhileVisible";
import {
  User,
  Camera,
  LogOut,
  Loader2,
  CheckCircle2,
  AlertCircle,
  HardDrive,
  Coins,
} from "lucide-react";
import { t, useLanguage } from "@/lib/i18n";
import {
  signupWithEmail,
  loginWithCredentials,
  getCaptchaChallenge,
  solveCaptchaChallenge,
  clearAuthSession,
  isLoggedIn,
} from "@/lib/apiClient";
import {
  getUserState,
  formatBytes,
  type UserState,
} from "@/lib/tokenStorage";
import { getServerBase, getAuthHeaders } from "@/lib/apiClient";

interface AccountViewProps {
  onBack: () => void;
}

/**
 * AccountView — full-screen account management view.
 *
 * Features:
 * - Register: email + username + password + server-issued PoW captcha (SHA-256 4-digit)
 * - Login: email/username + password
 * - Profile mode: avatar, username, storage usage, token balance
 * - Server-backed: JWT token saved in localStorage for persistent login
 * - Multi-language: all strings use i18n keys
 */
export function AccountView({ onBack }: AccountViewProps) {
  useLanguage(); // re-render on language change
  const [loggedIn, setLoggedIn] = useState(false);
  const [userState, setUserState] = useState<UserState | null>(null);
  const [pendingTokens, setPendingTokens] = useState(0);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"login" | "register">("register");

  // Form fields
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [captchaSolving, setCaptchaSolving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // On mount: check if already logged in (persistent session)
  useEffect(() => {
    if (isLoggedIn()) {
      setLoggedIn(true);
      // Fetch user state + pending tokens from server
      Promise.all([
        getUserState(),
        fetch(`${getServerBase()}/api/ads/pending-tokens`, { headers: getAuthHeaders() })
          .then(r => r.ok ? r.json() : null).catch(() => null),
      ]).then(([state, pending]) => {
        setUserState(state);
        setPendingTokens(pending?.pendingTokens || 0);
        setLoading(false);
      });
    } else {
      setLoading(false);
    }
  }, []);

  // Pending-token poll: every 2 min, visible tab only (was 30s always).
  const refreshPending = useCallback(async () => {
    if (!isLoggedIn()) return;
    try {
      const r = await fetch(`${getServerBase()}/api/ads/pending-tokens`, { headers: getAuthHeaders() });
      if (r.ok) {
        const d = await r.json();
        setPendingTokens(d.pendingTokens || 0);
      }
    } catch {}
  }, []);
  usePollWhileVisible(refreshPending, 120_000, loggedIn);

  const handleRegister = async () => {
    if (!email.trim() || !username.trim() || !password.trim()) return;
    setSubmitting(true);
    setError(null);
    setCaptchaSolving(true);

    try {
      // 1. Get captcha challenge from server
      const challenge = await getCaptchaChallenge();
      if (!challenge) {
        setError(t("account.captcha_failed"));
        setCaptchaSolving(false);
        setSubmitting(false);
        return;
      }

      // 2. Solve PoW (SHA-256 starts with "0000") — runs on device, ~0.5-2s
      const nonce = await solveCaptchaChallenge(challenge.challenge, challenge.difficulty);
      setCaptchaSolving(false);

      if (nonce < 0) {
        setError(t("account.captcha_failed"));
        setSubmitting(false);
        return;
      }

      // 3. Submit signup with solved captcha
      const result = await signupWithEmail(
        email.trim(),
        username.trim(),
        password,
        challenge.challenge,
        nonce
      );

      if (result.ok) {
        setLoggedIn(true);
        const state = await getUserState();
        setUserState(state);
        setEmail("");
        setUsername("");
        setPassword("");
      } else {
        setError(result.error || t("account.signup_failed"));
      }
    } catch (e: any) {
      setError(e.message || t("account.signup_failed"));
    }
    setSubmitting(false);
  };

  const handleLogin = async () => {
    if (!username.trim() || !password.trim()) return;
    setSubmitting(true);
    setError(null);

    try {
      const result = await loginWithCredentials(username.trim(), password);
      if (result.ok) {
        setLoggedIn(true);
        const state = await getUserState();
        setUserState(state);
        setUsername("");
        setPassword("");
      } else {
        setError(result.error || t("account.login_failed"));
      }
    } catch (e: any) {
      setError(e.message || t("account.login_failed"));
    }
    setSubmitting(false);
  };

  const handleSignOut = () => {
    clearAuthSession();
    setLoggedIn(false);
    setUserState(null);
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-[#666]" />
      </div>
    );
  }

  // ============================================================
  // LOGGED-IN PROFILE VIEW
  // ============================================================
  if (loggedIn && userState) {
    const u = userState.user;
    const s = userState.storage;
    const storagePct = s.quota > 0 ? Math.min(100, (s.used / s.quota) * 100) : 0;

    return (
      <div className="flex-1 overflow-y-auto bg-[#1e1e1e] text-[#e0e0e0]">
        <div className="max-w-md mx-auto p-6 pb-12">
          {/* Avatar + Username */}
          <div className="flex flex-col items-center mb-6">
            <div className="w-20 h-20 rounded-full bg-[#333] flex items-center justify-center mb-3">
              <span className="text-2xl font-bold text-white uppercase">
                {u.displayName.charAt(0)}
              </span>
            </div>
            <h2 className="text-lg font-semibold text-white">{u.displayName}</h2>
            <p className="text-[10px] text-[#888]">@{u.username}</p>
            {!u.isAnonymous && (
              <div className="flex items-center gap-1 mt-1.5 px-2 py-0.5 rounded-full bg-[#2da04a]/20 border border-[#2da04a]/40">
                <CheckCircle2 className="w-2.5 h-2.5 text-[#2da04a]" />
                <span className="text-[9px] text-[#2da04a] font-semibold">
                  {t("account.verified")}
                </span>
              </div>
            )}
            {u.isAnonymous && (
              <p className="text-[9px] text-[#888] mt-1 italic">
                {t("account.guest_mode")}
              </p>
            )}
          </div>

          {/* Storage Usage Card */}
          <div className="bg-[#262626] rounded-lg p-4 mb-3 border border-[#333]">
            <div className="flex items-center gap-2 mb-3">
              <HardDrive className="w-3.5 h-3.5 text-[#4a90e2]" />
              <span className="text-[11px] font-semibold text-[#ccc] uppercase tracking-wide">
                {t("account.storage_used")}
              </span>
            </div>
            <div className="flex items-baseline justify-between mb-2">
              <span className="text-lg font-bold text-white">
                {formatBytes(s.used)}
              </span>
              <span className="text-[10px] text-[#888]">
                / {formatBytes(s.quota)}
              </span>
            </div>
            <div className="h-1.5 bg-[#1e1e1e] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#4a90e2] rounded-full transition-all"
                style={{ width: `${storagePct}%` }}
              />
            </div>
            <p className="text-[9px] text-[#666] mt-1.5">
              {storagePct.toFixed(1)}% • {formatBytes(s.free)} free
            </p>
          </div>

          {/* Token Balance Card — with pending tokens (1min) */}
          <div className="bg-[#262626] rounded-lg p-4 mb-3 border border-[#333]">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded bg-[#333] flex items-center justify-center">
                  <span className="text-xs font-bold text-white">T</span>
                </div>
                <div>
                  <p className="text-[9px] text-[#888] uppercase tracking-wide">
                    {t("token.balance")}
                  </p>
                  <p className="text-base font-bold text-white">
                    {userState.tokens}
                  </p>
                </div>
              </div>
              <Coins className="w-4 h-4 text-[#666]" />
            </div>
            {/* Pending tokens (from ad plays in last 1 min) */}
            {pendingTokens > 0 && (
              <div className="mt-2 pt-2 border-t border-[#333] flex items-center justify-between">
                <span className="text-[9px] text-[#888] flex items-center gap-1">
                  <span className="w-1.5 h-1.5 bg-[#f5a623] rounded-full" />
                  Pending (1min)
                </span>
                <span className="text-[10px] text-[#2da04a] font-bold">
                  +{pendingTokens}
                </span>
              </div>
            )}
          </div>

          {/* Member info */}
          <div className="bg-[#262626] rounded-lg p-3 mb-4 border border-[#333]">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-[#888]">{t("account.member_since")}</span>
              <span className="text-[#ccc]">
                {new Date(u.createdAt * 1000).toLocaleDateString()}
              </span>
            </div>
            {!u.isAnonymous && u.email && (
              <div className="flex items-center justify-between text-[10px] mt-1.5">
                <span className="text-[#888]">{t("account.email")}</span>
                <span className="text-[#ccc] truncate ml-2">{u.email}</span>
              </div>
            )}
          </div>

          {/* Sign Out Button */}
          {!u.isAnonymous && (
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full py-2.5 rounded-lg bg-[#3a1d1d] hover:bg-[#4a2424] border border-[#5a2d2d] text-[#ff6b6b] text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              {t("account.sign_out")}
            </button>
          )}
        </div>
      </div>
    );
  }

  // ============================================================
  // LOGIN / REGISTER FORM
  // ============================================================
  return (
    <div className="flex-1 overflow-y-auto bg-[#1e1e1e] text-[#e0e0e0]">
      <div className="max-w-md mx-auto p-6 pb-12">
        {/* Tab Toggle */}
        <div className="flex bg-[#262626] rounded-lg p-1 mb-6 border border-[#333]">
          <button
            type="button"
            onClick={() => { setMode("register"); setError(null); }}
            className={`flex-1 py-2 rounded-md text-xs font-semibold transition-colors ${
              mode === "register"
                ? "bg-[#4a90e2] text-white"
                : "text-[#888] hover:text-[#ccc]"
            }`}
          >
            {t("account.create_account")}
          </button>
          <button
            type="button"
            onClick={() => { setMode("login"); setError(null); }}
            className={`flex-1 py-2 rounded-md text-xs font-semibold transition-colors ${
              mode === "login"
                ? "bg-[#4a90e2] text-white"
                : "text-[#888] hover:text-[#ccc]"
            }`}
          >
            {t("account.sign_in")}
          </button>
        </div>

        {/* Form */}
        <div className="space-y-3">
          {mode === "register" && (
            <div>
              <label className="block text-[10px] text-[#888] mb-1 uppercase tracking-wide">
                {t("account.email")}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3 py-2 bg-[#262626] border border-[#333] rounded-lg text-xs text-white placeholder-[#555] focus:outline-none focus:border-[#4a90e2]"
                disabled={submitting}
              />
            </div>
          )}

          <div>
            <label className="block text-[10px] text-[#888] mb-1 uppercase tracking-wide">
              {mode === "login" ? `${t("account.username")} / ${t("account.email")}` : t("account.username")}
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={mode === "login" ? "username atau email" : "3-30 chars, a-z 0-9 _"}
              className="w-full px-3 py-2 bg-[#262626] border border-[#333] rounded-lg text-xs text-white placeholder-[#555] focus:outline-none focus:border-[#4a90e2]"
              disabled={submitting}
              autoCapitalize="none"
              autoCorrect="off"
            />
          </div>

          <div>
            <label className="block text-[10px] text-[#888] mb-1 uppercase tracking-wide">
              {t("account.password")}
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "register" ? "min 8 chars" : ""}
              className="w-full px-3 py-2 bg-[#262626] border border-[#333] rounded-lg text-xs text-white placeholder-[#555] focus:outline-none focus:border-[#4a90e2]"
              disabled={submitting}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  if (mode === "register") handleRegister();
                  else handleLogin();
                }
              }}
            />
          </div>

          {/* Captcha solving indicator (register mode only) */}
          {mode === "register" && captchaSolving && (
            <div className="flex items-center gap-2 p-2 bg-[#2a2a1a] border border-[#444430] rounded-lg">
              <Loader2 className="w-3 h-3 animate-spin text-[#888]" />
              <span className="text-[10px] text-[#ccc]">
                {t("account.captcha_solving")}
              </span>
            </div>
          )}

          {/* Error message */}
          {error && (
            <div className="flex items-start gap-2 p-2 bg-[#3a1d1d] border border-[#5a2d2d] rounded-lg">
              <AlertCircle className="w-3 h-3 text-[#ff6b6b] mt-0.5 flex-shrink-0" />
              <span className="text-[10px] text-[#ff9999]">{error}</span>
            </div>
          )}

          {/* Submit button */}
          <button
            type="button"
            onClick={mode === "register" ? handleRegister : handleLogin}
            disabled={
              submitting ||
              !username.trim() ||
              !password.trim() ||
              (mode === "register" && !email.trim())
            }
            className="w-full py-2.5 rounded-lg bg-[#4a90e2] hover:bg-[#3a7fd2] disabled:bg-[#2a3a4a] disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            {submitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {mode === "register" ? t("account.captcha_required") : "..."}
              </>
            ) : (
              mode === "register" ? t("account.create_account") : t("account.sign_in")
            )}
          </button>
        </div>

        {/* Info note for register mode */}
        {mode === "register" && (
          <p className="text-[9px] text-[#666] mt-4 text-center leading-relaxed">
            Captcha proof-of-work (~65536 hash iterations) melindungi server dari bot spam.
            Proses mengambil ~1-2 saat pada peranti anda.
          </p>
        )}
      </div>
    </div>
  );
}
