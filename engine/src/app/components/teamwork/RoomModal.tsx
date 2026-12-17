"use client";

/**
 * Teamwork UI — Room create/join modal.
 *
 * Minimal styling:
 *   - Sharp corners (rounded-none everywhere)
 *   - No borders, no dividers
 *   - Dark bg, simple typography
 *   - Three tabs collapsed into a single mode picker (host / client)
 *
 * Used by:
 *   - TopToolbar "Collaborate" button (default = host)
 *   - Homepage "Join as Client" button (default = client)
 *   - URL ?room=XXX handler (default = client)
 */

/* eslint-disable react-hooks/set-state-in-effect -- seeding form defaults from localStorage on modal open requires synchronous setState in effect */

import { useEffect, useRef, useState } from "react";
import { Users, Copy, Check, X, Wifi, Laptop } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  PEER_COLORS,
  buildPublicInviteLink,
  generateGuestName,
  generateRoomCode,
  pickLeastUsedColor,
  isNativeCapacitorRuntime,
  type ConnectionMode,
  type RoomSession,
} from "@/lib/teamwork/types";
import { useCollaborationActions, useConnectionDiagnostics, usePeers } from "@/lib/teamwork/hooks";
import { getCollaborationManager } from "@/lib/teamwork";
import {
  getDeviceLanIp,
  getDeviceLanIps,
  isLanServerPluginAvailable,
  buildLanShareToken,
  parseLanShareToken,
  isAdvertisableLanIPv4,
  isValidLanPort,
  LAN_RELAY_PORT,
  startLanDiscovery,
  stopLanDiscovery,
  onDiscoveredLanHosts,
  type DiscoveredLanHost,
} from "@/lib/teamwork/lan-server-plugin";

interface RoomModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onJoined?: (session: RoomSession) => void;
  /** Default mode for the modal. "host" = create room; "client" = join as viewer. */
  defaultMode?: "host" | "client";
  /** Fired whenever the busy state changes (true during connection attempt). */
  onBusyChange?: (busy: boolean) => void;
}

const NAME_KEY = "teamwork.displayName";
const COLOR_KEY = "teamwork.color";

function loadStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storeValue(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

function normalizeLanRoomCode(value: string): string | null {
  const withoutPrefix = value.trim().replace(/^applet-engine:/i, "").toUpperCase();
  const candidate = /^[A-Z0-9]{6}$/.test(withoutPrefix)
    ? `${withoutPrefix.slice(0, 3)}-${withoutPrefix.slice(3)}`
    : withoutPrefix;
  return /^[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(candidate) ? candidate : null;
}

export function RoomModal({ open, onOpenChange, onJoined, defaultMode = "host", onBusyChange }: RoomModalProps) {
  const { createRoom, joinRoom } = useCollaborationActions();
  const peers = usePeers();
  // Live diagnostics — shown in a panel during connection attempt so the
  // user can see WHAT is failing instead of staring at a spinner.
  const diagnostics = useConnectionDiagnostics();

  const [mode, setMode] = useState<"host" | "client">(defaultMode);
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(PEER_COLORS[0]);
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [generatedCode, setGeneratedCode] = useState<string>("");
  // LAN mode state
  const [transport, setTransport] = useState<ConnectionMode>("p2p");
  // P2P (serverless) state — host keeps the modal open to approve cross-device
  // join codes; the client falls back to the code exchange when no host tab
  // answers in the same browser.
  const [p2pHostLive, setP2pHostLive] = useState(false);
  const [p2pRequestInput, setP2pRequestInput] = useState("");
  const [p2pApprovalCode, setP2pApprovalCode] = useState("");
  const [p2pApproving, setP2pApproving] = useState(false);
  const [p2pManualOpen, setP2pManualOpen] = useState(false);
  const [p2pRequestCode, setP2pRequestCode] = useState("");
  const [p2pApprovalInput, setP2pApprovalInput] = useState("");
  const [p2pCopied, setP2pCopied] = useState(false);
  // Manual cross-device code exchange — DISEMBUNYIKAN by default supaya
  // host baru tak keliru dengan input text selepas create room.
  const [p2pAdvancedOpen, setP2pAdvancedOpen] = useState(false);
  const [lanHostIp, setLanHostIp] = useState<string>("");
  const [lanPort, setLanPort] = useState<number>(LAN_RELAY_PORT);
  const [detectedLanIp, setDetectedLanIp] = useState<string | null>(null);
  // FIX (WRONG IP BUG): All detected LAN IPs, so the user can pick the
  // right one when both Wi-Fi and hotspot are active.
  const [allLanIps, setAllLanIps] = useState<string[]>([]);
  const [lanIpChecked, setLanIpChecked] = useState(false);
  // Minecraft-style LAN discovery: hosts found via UDP multicast.
  const [lanHosts, setLanHosts] = useState<DiscoveredLanHost[]>([]);
  const [lanScanning, setLanScanning] = useState(false);
  const busyRef = useRef(false);

  // Notify parent of busy state changes (used to show loading overlay).
  useEffect(() => {
    if (busyRef.current !== busy) {
      busyRef.current = busy;
      onBusyChange?.(busy);
    }
  }, [busy, onBusyChange]);

  useEffect(() => {
    if (!open) return;
    const storedName = loadStored(NAME_KEY) || generateGuestName();
    const storedColor = loadStored(COLOR_KEY) || pickLeastUsedColor([]);
    setName(storedName);
    setColor(storedColor);
    setGeneratedCode(generateRoomCode());
    setMode(defaultMode);
    setTransport("p2p");
    setLanHostIp("");
    setLanPort(LAN_RELAY_PORT);
    setError(null);
    setCopied(false);
    setP2pHostLive(false);
    setP2pRequestInput("");
    setP2pApprovalCode("");
    setP2pApproving(false);
    setP2pManualOpen(false);
    setP2pRequestCode("");
    setP2pApprovalInput("");
    setP2pCopied(false);
    setP2pAdvancedOpen(false);

    // Reopening the modal while a P2P host room is still live shows the
    // approval panel again instead of a second "Create room" form.
    const mgr = getCollaborationManager();
    if (
      defaultMode === "host"
      && mgr.getState() === "connected"
      && mgr.getAccessMode() === "host"
      && mgr.getP2pProvider()
    ) {
      setP2pHostLive(true);
      setGeneratedCode(mgr.getRoomCode() ?? generateRoomCode());
    }

    const url = new URL(window.location.href);
    const room = url.searchParams.get("room");
    if (room) {
      setJoinCode(room.toUpperCase());
      setMode("client");
    }

    // Detect device LAN IP only when the native server plugin is actually present.
    if (isLanServerPluginAvailable()) {
      // Fetch both the auto-picked "best" IP AND all candidate IPs.
      // The user may need to pick a different IP if both Wi-Fi and hotspot
      // are active and the auto-pick chose the wrong one.
      Promise.all([
        getDeviceLanIp(),
        getDeviceLanIps(),
      ])
        .then(([ip, allIps]) => {
          setDetectedLanIp(ip ?? allIps[0] ?? null);
          setAllLanIps(allIps);
          setLanIpChecked(true);
        })
        .catch(() => setLanIpChecked(true));
    } else {
      setLanIpChecked(true);
    }
  }, [open, defaultMode]);

  // Minecraft-style LAN discovery: while in LAN + client mode, keep scanning
  // for hosts and auto-list them. No manual IP / room code needed — tap a host
  // and it joins. Cleanup stops the native listener when the modal closes or
  // the user switches transport/mode.
  useEffect(() => {
    const active = open && transport === "lan" && mode === "client" && isLanServerPluginAvailable();
    if (!active) {
      setLanHosts([]);
      setLanScanning(false);
      return;
    }
    let handle: { remove: () => Promise<void> } | null = null;
    let cancelled = false;
    setLanScanning(true);
    // Subscribe first so an immediate discovery announcement cannot be lost.
    onDiscoveredLanHosts((hosts) => {
      if (!cancelled) setLanHosts(hosts);
    })
      .then(async (h) => {
        handle = h;
        if (!h) return false;
        if (cancelled) {
          await h?.remove().catch(() => {});
          return false;
        }
        return await startLanDiscovery();
      })
      .then((ok) => {
        if (!ok || cancelled) setLanScanning(false);
      })
      .catch(() => setLanScanning(false));
    return () => {
      cancelled = true;
      setLanScanning(false);
      if (handle) handle.remove().catch(() => {});
      stopLanDiscovery().catch(() => {});
    };
  }, [open, transport, mode]);

  async function handleCreate() {
    setBusy(true);
    setError(null);
    try {
      const code = generatedCode || generateRoomCode();
      const result = await createRoom({
        roomCode: code,
        displayName: name.trim() || generateGuestName(),
        color,
        asHost: true,
        accessMode: "host",
        mode: transport,
        // Pass the selected device interface so the relay advertises the same
        // address shown in LanHostInfo (the plugin's default may pick Wi-Fi
        // even when clients need the hotspot interface).
        lan: transport === "lan"
          ? { isHost: true, hostIp: detectedLanIp || undefined }
          : undefined,
      });
      if (result.ok) {
        storeValue(NAME_KEY, name);
        storeValue(COLOR_KEY, color);
        onJoined?.(result.session);
        // P2P host: the tab IS the server — keep the modal open so the host
        // can approve cross-device connection codes before closing it.
        if (result.session.mode === "p2p" && result.session.accessMode === "host") {
          setP2pHostLive(true);
        } else {
          onOpenChange(false);
        }
      } else {
        setError(result.error);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      // Always clear busy so the button re-enables even if join threw.
      setBusy(false);
    }
  }

  function updateLanHostInput(value: string) {
    setLanHostIp(value);
    const parsed = parseLanShareToken(value);
    if (!parsed) return;
    setLanPort(parsed.port);
    const tokenRoom = normalizeLanRoomCode(parsed.roomId);
    if (tokenRoom) setJoinCode(tokenRoom);
  }

  async function handleJoinAsClient() {
    setBusy(true);
    setError(null);
    try {
      let code = joinCode.trim().toUpperCase();
      let lanHostIpToUse = lanHostIp.trim();
      let lanPortToUse = lanPort;
      if (transport === "lan") {
        // A full lan:// token or raw ws:// URL carries all three pieces of
        // join data. Use it instead of silently discarding its room/port.
        const parsed = parseLanShareToken(lanHostIpToUse);
        if (parsed) {
          lanHostIpToUse = parsed.hostIp;
          lanPortToUse = parsed.port;
          const tokenRoom = normalizeLanRoomCode(parsed.roomId);
          if (tokenRoom) code = tokenRoom;
        }
        if (!lanHostIpToUse || !isAdvertisableLanIPv4(lanHostIpToUse)) {
          setError("Enter a valid host LAN IP (for example, 192.168.43.1)");
          return;
        }
      }

      if (!/^[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(code) && !/^[A-Z0-9]{6}$/.test(code)) {
        setError("Room code must be like X4F-9K2");
        return;
      }
      const normalized = code.includes("-") ? code : `${code.slice(0, 3)}-${code.slice(3)}`;

      // P2P cross-device joins wait for the user to paste the host's approval
      // code — give the exchange minutes instead of seconds. If no same-browser
      // host answers within ~4.5s, surface the manual code panel.
      let manualTimer: ReturnType<typeof setTimeout> | null = null;
      if (transport === "p2p") {
        manualTimer = setTimeout(() => {
          if (busyRef.current) {
            setP2pManualOpen(true);
            void generateP2pRequestCode();
          }
        }, 4500);
      }

      const result = await joinRoom({
        roomCode: normalized,
        displayName: name.trim() || generateGuestName(),
        color,
        asHost: false,
        accessMode: "client",
        connectTimeoutMs: transport === "p2p" ? 300000 : 15000,
        mode: transport,
        lan:
          transport === "lan"
            ? { isHost: false, hostIp: lanHostIpToUse, port: lanPortToUse }
            : undefined,
      });
      if (manualTimer) clearTimeout(manualTimer);
      if (result.ok) {
        storeValue(NAME_KEY, name);
        storeValue(COLOR_KEY, color);
        onJoined?.(result.session);
        onOpenChange(false);
      } else {
        setError(result.error);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  /** Join a host discovered via LAN multicast — no manual IP/room entry. */
  async function joinLanHost(host: DiscoveredLanHost) {
    setBusy(true);
    setError(null);
    try {
      if (!isAdvertisableLanIPv4(host.ip) || !isValidLanPort(host.port)) {
        throw new Error("The discovered LAN host supplied an invalid IP address or port.");
      }
      const roomCode = normalizeLanRoomCode(host.room);
      if (!roomCode) throw new Error("The discovered LAN host supplied an invalid room code.");
      const result = await joinRoom({
        roomCode,
        displayName: name.trim() || generateGuestName(),
        color,
        asHost: false,
        accessMode: "client",
        connectTimeoutMs: 15000,
        mode: "lan",
        lan: { isHost: false, hostIp: host.ip, port: host.port },
      });
      if (result.ok) {
        storeValue(NAME_KEY, name);
        storeValue(COLOR_KEY, color);
        onJoined?.(result.session);
        onOpenChange(false);
      } else {
        setError(result.error);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function copyInvite() {
    if (!generatedCode) return;
    // Never derive the share URL from window.location: Android WebViews use
    // a local origin, and the invite handler is mounted on the app's root route.
    const link = buildPublicInviteLink(generatedCode);
    navigator.clipboard?.writeText(link).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  /* ---------------- P2P (serverless) helpers ---------------- */

  /** CLIENT: build the request code for cross-device joins. */
  async function generateP2pRequestCode() {
    try {
      const code = await getCollaborationManager().createP2pRequestCode();
      setP2pRequestCode(code);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  /** CLIENT: apply the host's approval code — the pending join then completes. */
  async function applyP2pApproval() {
    setError(null);
    try {
      await getCollaborationManager().applyP2pApprovalCode(p2pApprovalInput.trim());
      setP2pApprovalInput("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  /** HOST: answer a pasted request code with an approval code. */
  async function approveP2pRequest() {
    setP2pApproving(true);
    setError(null);
    try {
      const approval = await getCollaborationManager().answerP2pRequestCode(p2pRequestInput.trim());
      setP2pApprovalCode(approval);
      setP2pRequestInput("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setP2pApproving(false);
    }
  }

  function copyP2pText(text: string) {
    navigator.clipboard?.writeText(text).then(() => {
      setP2pCopied(true);
      setTimeout(() => setP2pCopied(false), 2000);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Sharp corners, no border, no shadow ring.
          MAX-H (dvh): kekal dalam viewport walaupun keyboard fon buka —
          vh lama 'tenggelam' dalam landskap sebab 100vh > tinggi nampak.
          overflow-y-auto on body lets the form scroll if needed while
          header + close button + CTA stay accessible. */}
      <DialogContent
        showCloseButton={true}
        className="sm:max-w-[340px] landscape:max-w-[320px] max-h-[88dvh] bg-[#0f0f0f] rounded-none border-0 shadow-2xl text-zinc-100 p-0 overflow-y-auto flex flex-col"
        style={{ borderRadius: 0 }}
      >
        <DialogTitle className="sr-only">Collaborate</DialogTitle>

        {/* Header strip — compact, sticky on top so X button stays reachable */}
        <div className="px-4 py-1.5 landscape:px-3 landscape:py-1 bg-[#4a90e2] text-white sticky top-0 z-10">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider pr-6">
            <Users className="h-3 w-3" />
            {mode === "host" ? "Host a session" : "Join as client"}
          </div>
        </div>

        <div className="p-3 landscape:p-2.5 space-y-2 flex-1">
          {/* Mode is LOCKED by where the modal was opened: homepage = client
              (join only), editor = host (create room only). The Host/Client
              picker is intentionally removed so the user can't switch. */}

          {/* TRANSPORT MODE PICKER — P2P (default, serverless) / Internet
              (needs a relay server) / LAN (offline, hotspot-only). */}
          <div className="space-y-1">
            <div className="text-[10px] text-zinc-500 uppercase tracking-wider">Connection</div>
            <div className="grid grid-cols-3 gap-1">
              <ModeButton
                active={transport === "p2p"}
                onClick={() => setTransport("p2p")}
                icon={<Laptop className="h-3.5 w-3.5" />}
                label="P2P"
              />
              <ModeButton
                active={transport === "internet"}
                onClick={() => setTransport("internet")}
                icon={<Users className="h-3.5 w-3.5" />}
                label="Internet"
              />
              <ModeButton
                active={transport === "lan"}
                onClick={() => setTransport("lan")}
                icon={<Wifi className="h-3.5 w-3.5" />}
                label="LAN"
              />
            </div>
            {transport === "lan" && (
              /* LAN — buang perenggan explain panjang. Kekalkan AMARAN
                 actionable sahaja (host/client tak boleh relay). */
              (!isNativeCapacitorRuntime() || !isLanServerPluginAvailable()) && (
                <div className="px-2.5 py-1.5 bg-[#2a2010] text-[#e0a040] text-[10px] leading-tight border-l-2 border-[#a07820]">
                  {!isNativeCapacitorRuntime() && mode === "host" && (
                    <div className="mt-0.5 text-[#e04040]">⚠ A browser cannot host the relay; hosting requires a native Android build with the LAN server plugin.</div>
                  )}
                  {!isNativeCapacitorRuntime() && mode === "client" && (
                    <div className="mt-0.5 text-[#e04040]">⚠ The HTTPS web client cannot connect to an insecure ws:// LAN host; use Internet mode or the native Android app.</div>
                  )}
                  {isNativeCapacitorRuntime() && !isLanServerPluginAvailable() && (
                    <div className="mt-0.5 text-[#e04040]">⚠ This native build has not registered LocalYjsServer; LAN hosting and discovery are unavailable.</div>
                  )}
                </div>
              )
            )}
          </div>

          {mode === "host" && p2pHostLive && transport === "p2p" ? (
            /* P2P HOST LIVE PANEL — room dah hidup, tab ni ialah "server".
               Paparan ASAS: status wifi + kod room + salin link SAHAJA —
               tiada input text supaya host baru tak keliru. Penukaran kod
               manual untuk peranti lain (request/approval) disembunyikan
               di belakang toggle "kod manual". */
            <div className="space-y-2">
              <div className="bg-[#1a2a1a] border-l-2 border-[#4a8a4a] p-2.5">
                <div className="flex items-center gap-1.5">
                  <Wifi className="h-3.5 w-3.5 text-green-400 animate-pulse" />
                  <span className="text-[10px] text-[#7ab47a] uppercase tracking-wider font-semibold">Room aktif — anda host</span>
                </div>
                <div className="font-mono text-xl font-bold tracking-wider text-[#4a90e2] mt-1">{generatedCode}</div>
              </div>

              <button
                type="button"
                onClick={copyInvite}
                className="w-full py-1.5 bg-[#2a2a2a] hover:bg-[#333] text-zinc-200 hover:text-white text-[11px] font-semibold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
                style={{ borderRadius: 0 }}
              >
                {copied ? <Check className="h-3.5 w-3.5 text-green-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Link jemputan disalin" : "Salin link jemputan"}
              </button>

              {p2pAdvancedOpen ? (
                <div className="space-y-1 border-l-2 border-[#3a4a3a] pl-2">
                  <div className="text-[10px] text-zinc-400 uppercase tracking-wider font-semibold">Sambung peranti lain — kod manual</div>
                  <label className="text-[10px] text-zinc-500 uppercase tracking-wider">Kod sambungan rakan (tampal)</label>
                  <Input
                    value={p2pRequestInput}
                    onChange={(e) => setP2pRequestInput(e.target.value)}
                    placeholder="SWP1Z..."
                    className="font-mono text-[10px] bg-[#1a1a1a] border-0 rounded-none text-zinc-100 placeholder:text-zinc-600 focus-visible:ring-0 focus-visible:ring-offset-0 py-1"
                    style={{ borderRadius: 0 }}
                  />
                  <button
                    type="button"
                    onClick={approveP2pRequest}
                    disabled={!p2pRequestInput.trim() || p2pApproving}
                    className="w-full py-1.5 bg-[#2f7d43] hover:bg-[#3a9453] disabled:opacity-50 text-white text-[11px] font-semibold uppercase tracking-wider transition-colors"
                    style={{ borderRadius: 0 }}
                  >
                    {p2pApproving ? "Generating..." : "Jana kod kelulusan"}
                  </button>
                  {p2pApprovalCode && (
                    <div className="space-y-1 bg-[#1a2a1a] p-2">
                      <div className="text-[10px] text-[#7ab47a] uppercase tracking-wider font-semibold">Kod kelulusan — hantar balik kepada rakan</div>
                      <div className="bg-[#0a0a0a] p-1.5 max-h-20 overflow-y-auto break-all font-mono text-[9px] text-zinc-300">{p2pApprovalCode}</div>
                      <button
                        type="button"
                        onClick={() => copyP2pText(p2pApprovalCode)}
                        className="px-2.5 py-1.5 bg-[#2a2a2a] hover:bg-[#333] text-zinc-300 hover:text-white text-[10px] uppercase tracking-wider flex items-center gap-1.5 transition-colors"
                        style={{ borderRadius: 0 }}
                      >
                        {p2pCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {p2pCopied ? "Disalin" : "Salin kod kelulusan"}
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setP2pAdvancedOpen(false)}
                    className="w-full py-1 text-[10px] text-zinc-500 hover:text-zinc-300 uppercase tracking-wider transition-colors"
                    style={{ borderRadius: 0 }}
                  >
                    ‹ Tutup
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setP2pAdvancedOpen(true)}
                  className="w-full py-1 text-[10px] text-zinc-500 hover:text-zinc-300 uppercase tracking-wider transition-colors"
                  style={{ borderRadius: 0 }}
                >
                  Sambung peranti lain (kod manual) ›
                </button>
              )}

              {error && <ErrorNote>{error}</ErrorNote>}

              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="w-full py-1.5 bg-[#4a90e2] hover:bg-[#357abd] text-white text-[11px] font-semibold uppercase tracking-wider transition-colors"
                style={{ borderRadius: 0 }}
              >
                Selesai — room kekal aktif
              </button>
            </div>
          ) : mode === "host" ? (
            <div className="space-y-2">
              <div className="bg-[#1a1a1a] p-2.5 flex items-center justify-between rounded-none">
                <div>
                  <div className="text-[10px] text-zinc-500 uppercase tracking-wider">Room code</div>
                  <div className="font-mono text-xl font-bold tracking-wider text-[#4a90e2]">
                    {generatedCode}
                  </div>
                </div>
                {transport === "internet" && (
                  <button
                    type="button"
                    onClick={copyInvite}
                    className="px-2.5 py-1.5 bg-[#2a2a2a] hover:bg-[#333] text-zinc-300 hover:text-white text-[10px] uppercase tracking-wider flex items-center gap-1.5 transition-colors"
                  >
                    {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copied ? "Copied" : "Link"}
                  </button>
                )}
              </div>

              {transport === "lan" && (
                <LanHostInfo
                  detectedIp={detectedLanIp}
                  allIps={allLanIps}
                  onPickIp={(ip) => setDetectedLanIp(ip)}
                  ready={lanIpChecked}
                  roomCode={generatedCode}
                />
              )}

              <IdentityFields name={name} onName={setName} color={color} onColor={setColor} usedColors={peers.map((p) => p.color)} />

              {busy && diagnostics.stage !== "idle" && diagnostics.stage !== "connected" && (
                <DiagnosticPanel diagnostics={diagnostics} mode="host" />
              )}
              {error && <ErrorNote>{error}</ErrorNote>}

              <button
                type="button"
                onClick={handleCreate}
                disabled={busy || (transport === "lan" && !isLanServerPluginAvailable())}
                className="w-full py-1.5 bg-[#4a90e2] hover:bg-[#357abd] disabled:opacity-50 text-white text-[11px] font-semibold uppercase tracking-wider transition-colors"
              >
                {busy ? "Creating..." : transport === "lan" ? "Create LAN room" : "Create room"}
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="space-y-1">
                <label className="text-[10px] text-zinc-500 uppercase tracking-wider">Room code</label>
                <Input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="X4F-9K2"
                  maxLength={7}
                  className="font-mono text-sm tracking-widest bg-[#1a1a1a] border-0 rounded-none text-zinc-100 placeholder:text-zinc-600 uppercase focus-visible:ring-0 focus-visible:ring-offset-0 py-1"
                  style={{ borderRadius: 0 }}
                />
              </div>

              {transport === "lan" && (
                <div className="space-y-1.5">
                  {/* Minecraft-style: auto-discovered hosts — tap to join. */}
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] text-zinc-500 uppercase tracking-wider">Hosts on LAN</label>
                    <span className="text-[10px] text-zinc-500">
                      {lanScanning ? "Scanning…" : `${lanHosts.length} found`}
                    </span>
                  </div>
                  {lanHosts.length > 0 ? (
                    <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                      {lanHosts.map((h) => (
                        <button
                          key={h.ip + ":" + h.room}
                          type="button"
                          onClick={() => joinLanHost(h)}
                          disabled={busy}
                          className="w-full flex items-center justify-between px-2 py-1 bg-[#1a2a1a] hover:bg-[#223222] disabled:opacity-50 text-left transition-colors"
                        >
                          <span className="text-[11px] text-zinc-100 truncate">
                            {h.name || "Game host"}
                          </span>
                          <span className="text-[10px] font-mono text-[#7ab47a] shrink-0 ml-2">{h.ip}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="px-2 py-1.5 bg-[#1a1a1a] text-zinc-500 text-[10px] leading-tight">
                      {lanScanning
                        ? "Waiting for hosts to appear… (host must be on the same Wi-Fi/hotspot)"
                        : "No hosts found yet. Make sure the host has created a LAN room."}
                    </div>
                  )}

                  {/* Manual fallback: enter the host IP / paste a lan:// token. */}
                  <label className="text-[10px] text-zinc-500 uppercase tracking-wider">Or enter host IP</label>
                  <Input
                    value={lanHostIp}
                    onChange={(e) => updateLanHostInput(e.target.value)}
                    placeholder="192.168.43.1"
                    className="font-mono text-sm tracking-wider bg-[#1a1a1a] border-0 rounded-none text-zinc-100 placeholder:text-zinc-600 focus-visible:ring-0 focus-visible:ring-offset-0 py-1"
                    style={{ borderRadius: 0 }}
                  />
                  <p className="text-[10px] text-zinc-500 leading-snug">
                    Paste the full <code className="text-zinc-400">lan://...</code> token if the host shared one.
                  </p>
                </div>
              )}

              <IdentityFields name={name} onName={setName} color={color} onColor={setColor} usedColors={peers.map((p) => p.color)} />

              {error && <ErrorNote>{error}</ErrorNote>}

              {/* LIVE DIAGNOSTICS PANEL — shown during/after a connection attempt.
                  Tells the user WHAT is failing so they can fix it, instead of
                  staring at a generic "Connecting..." spinner for 30 seconds. */}
              {busy && diagnostics.stage !== "idle" && diagnostics.stage !== "connected" && (
                <DiagnosticPanel diagnostics={diagnostics} mode="client" />
              )}

              {/* P2P MANUAL EXCHANGE — shown when no same-browser host answered:
                  the client generates a request code, the host returns an
                  approval code. 100% serverless (WebRTC + public STUN). */}
              {transport === "p2p" && p2pManualOpen && (
                <div className="space-y-1.5 bg-[#141a14] border-l-2 border-[#4a8a4a] p-2">
                  <div className="text-[10px] text-[#7ab47a] font-semibold uppercase tracking-wider">Sambung peranti lain</div>
                  {p2pRequestCode ? (
                    <>
                      <p className="text-[10px] text-zinc-400 leading-tight">1. Hantar kod ni ke host:</p>
                      <div className="bg-[#0a0a0a] p-1.5 max-h-16 overflow-y-auto break-all font-mono text-[9px] text-zinc-400">{p2pRequestCode}</div>
                      <button
                        type="button"
                        onClick={() => copyP2pText(p2pRequestCode)}
                        className="px-2.5 py-1.5 bg-[#2a2a2a] hover:bg-[#333] text-zinc-300 hover:text-white text-[10px] uppercase tracking-wider flex items-center gap-1.5 transition-colors"
                        style={{ borderRadius: 0 }}
                      >
                        {p2pCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {p2pCopied ? "Disalin" : "Salin kod sambungan"}
                      </button>
                      <p className="text-[10px] text-zinc-400 leading-tight">2. Tampal kod kelulusan host:</p>
                      <Input
                        value={p2pApprovalInput}
                        onChange={(e) => setP2pApprovalInput(e.target.value)}
                        placeholder="SWP1Z..."
                        className="font-mono text-[10px] bg-[#1a1a1a] border-0 rounded-none text-zinc-100 placeholder:text-zinc-600 focus-visible:ring-0 focus-visible:ring-offset-0 py-1"
                        style={{ borderRadius: 0 }}
                      />
                      <button
                        type="button"
                        onClick={applyP2pApproval}
                        disabled={!p2pApprovalInput.trim()}
                        className="w-full py-1.5 bg-[#2f7d43] hover:bg-[#3a9453] disabled:opacity-50 text-white text-[11px] font-semibold uppercase tracking-wider transition-colors"
                        style={{ borderRadius: 0 }}
                      >
                        Sambung sekarang
                      </button>
                    </>
                  ) : (
                    <div className="text-[10px] text-zinc-500">Menjana kod sambungan…</div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleJoinAsClient}
                disabled={busy || joinCode.trim().length < 6 || (transport === "lan" && (!isLanServerPluginAvailable() || !lanHostIp.trim()))}
                className="w-full py-1.5 bg-[#4a90e2] hover:bg-[#357abd] disabled:opacity-50 disabled:cursor-not-allowed text-white text-[11px] font-semibold uppercase tracking-wider transition-colors"
              >
                {busy ? "Connecting..." : transport === "lan" ? "Join LAN room" : "Join as client"}
              </button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */

function ModeButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`py-1.5 flex items-center justify-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
        active ? "bg-[#4a90e2] text-white" : "bg-[#1a1a1a] text-zinc-400 hover:text-zinc-200 hover:bg-[#222]"
      }`}
      style={{ borderRadius: 0 }}
    >
      {icon}
      {label}
    </button>
  );
}

function IdentityFields({ name, onName, color, onColor, usedColors }: { name: string; onName: (v: string) => void; color: string; onColor: (v: string) => void; usedColors: string[] }) {
  return (
    <div className="space-y-1.5">
      <div className="space-y-0.5">
        <label className="text-[10px] text-zinc-500 uppercase tracking-wider">Display name</label>
        <Input
          value={name}
          onChange={(e) => onName(e.target.value)}
          placeholder="Your name"
          maxLength={32}
          className="bg-[#1a1a1a] border-0 rounded-none text-zinc-100 placeholder:text-zinc-600 focus-visible:ring-0 focus-visible:ring-offset-0 py-1 text-xs"
          style={{ borderRadius: 0 }}
        />
      </div>
      <div className="space-y-0.5">
        <label className="text-[10px] text-zinc-500 uppercase tracking-wider">Color</label>
        <div className="flex gap-1 flex-wrap">
          {PEER_COLORS.map((c) => {
            const used = usedColors.filter((u) => u === c).length;
            return (
              <button
                key={c}
                type="button"
                onClick={() => onColor(c)}
                className={`h-5 w-5 transition-transform relative ${color === c ? "ring-2 ring-white ring-offset-1 ring-offset-[#0f0f0f] scale-110" : "hover:scale-105"}`}
                style={{ backgroundColor: c, borderRadius: 0 }}
                title={used > 0 ? `${c} (${used} in use)` : c}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-2.5 py-1.5 bg-red-500/15 text-red-300 text-[11px] flex items-start gap-2" style={{ borderRadius: 0 }}>
      <X className="h-3 w-3 mt-0.5 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

/** Live diagnostics for the relay-based transport. */
function DiagnosticPanel({ diagnostics, mode }: {
  diagnostics: import("@/lib/teamwork/types").ConnectionDiagnostics;
  mode: "host" | "client";
}) {
  const seconds = Math.floor(diagnostics.elapsedMs / 1000);
  const tenths = Math.floor((diagnostics.elapsedMs % 1000) / 100);
  const relayStatus: Status = diagnostics.relayConnected
    ? "done"
    : diagnostics.stage === "relay"
      ? "active"
      : diagnostics.stage === "failed"
        ? "failed"
        : "pending";
  const peerStatus: Status = diagnostics.peersDiscovered > 0
    ? "done"
    : diagnostics.relayConnected
      ? diagnostics.stage === "failed" ? "failed" : "active"
      : "pending";

  return (
    <div className="bg-[#0a0a0a] border-l-2 border-[#4a90e2] p-2 space-y-1">
      <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-500">
        <span>{diagnostics.transport === "lan" ? "LAN connection" : diagnostics.transport === "p2p" ? "P2P connection (no server)" : "Internet connection"}</span>
        <span className="font-mono text-zinc-400">{seconds}.{tenths}s</span>
      </div>
      <DiagnosticRow
        label={diagnostics.transport === "p2p" ? "P2P channel" : "WebSocket relay"}
        status={relayStatus}
        detail={diagnostics.relayConnected ? "connected" : relayStatus === "failed" ? "unreachable" : "connecting..."}
      />
      <DiagnosticRow
        label="Room peer"
        status={peerStatus}
        detail={diagnostics.peersDiscovered > 0
          ? `${diagnostics.peersDiscovered} peer(s) visible`
          : peerStatus === "active"
            ? mode === "host" ? "waiting for collaborators" : "waiting for host/editor"
            : peerStatus === "failed" ? "none found" : "pending"}
      />
      <div className="pt-1 text-[10px] text-zinc-500 leading-snug">
        {diagnostics.transport === "p2p"
          ? mode === "host"
            ? "This tab is the hub — no relay server exists. Same-browser tabs join instantly; other devices exchange connection codes."
            : "No server exists. Same-browser hosts join instantly; for other devices finish the connection-code exchange below."
          : diagnostics.transport === "lan"
            ? mode === "host"
              ? "The Android host runs the LAN relay; peers must share its reachable Wi-Fi/hotspot."
              : "LAN requires the Android host's native relay and devices on the same Wi-Fi/hotspot."
            : mode === "host"
              ? "Internet mode uses an external WebSocket relay; this host device is not the relay."
              : "Internet mode requires a reachable WebSocket relay; the host device is not the relay."}
      </div>
    </div>
  );
}

type Status = "done" | "active" | "pending" | "failed";

function DiagnosticRow({ label, status, detail }: { label: string; status: Status; detail: string }) {
  const icon = status === "done" ? "✓"
    : status === "active" ? "⋯"
    : status === "failed" ? "✗"
    : "·";
  const color = status === "done" ? "text-green-400"
    : status === "active" ? "text-[#4a90e2]"
    : status === "failed" ? "text-red-400"
    : "text-zinc-600";
  return (
    <div className="flex items-center gap-2 text-[11px]">
      <span className={`font-mono w-3 text-center ${color}`}>{icon}</span>
      <span className="text-zinc-300 flex-1">{label}</span>
      <span className="text-zinc-500 text-[10px]">{detail}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* LAN mode helpers                                                    */
/* ------------------------------------------------------------------ */

/**
 * LanHostInfo — shown on the host's "Create LAN room" screen.
 *
 * Displays:
 *   - The host's detected LAN IP (so they can read it to the client)
 *   - ALL detected IPs as a clickable list (so the user can pick a
 *     different one if the auto-detected IP is wrong — e.g. when both
 *     Wi-Fi and hotspot are active)
 *   - The port the relay will run on (7777)
 *   - A "Copy" button that copies the share token (lan://join?...) for
 *     sending to the client via any chat app
 *
 * FIX (WRONG IP BUG): Previously only showed ONE auto-detected IP. When
 * the host had both Wi-Fi (wlan0 = 192.168.1.10) and hotspot (ap0 =
 * 192.168.43.1) active, the auto-picker sometimes chose the Wi-Fi IP,
 * which clients connected to the hotspot couldn't reach. Now we show
 * ALL detected IPs and let the user click to pick.
 */
function LanHostInfo({
  detectedIp,
  allIps,
  onPickIp,
  ready,
  roomCode,
}: {
  detectedIp: string | null;
  allIps: string[];
  onPickIp: (ip: string) => void;
  ready: boolean;
  roomCode: string;
}) {
  const [copiedToken, setCopiedToken] = useState(false);

  function copyToken() {
    if (!detectedIp) return;
    const token = buildLanShareToken({
      hostIp: detectedIp,
      port: LAN_RELAY_PORT,
      roomId: roomCode,
    });
    navigator.clipboard?.writeText(token).then(() => {
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
    });
  }

  if (!ready) {
    return (
      <div className="bg-[#1a1a1a] p-2.5 text-[11px] text-zinc-400">
        Detecting LAN IP...
      </div>
    );
  }

  if (!detectedIp) {
    return (
      <div className="bg-[#2a1010] p-2.5 text-[11px] text-red-300 border-l-2 border-red-700 leading-tight">
        Couldn't detect a LAN IP. Make sure your Wi-Fi hotspot is turned on, then re-open this dialog.
      </div>
    );
  }

  return (
    <div className="bg-[#1a1a1a] p-2.5 space-y-1.5">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[10px] text-zinc-500 uppercase tracking-wider">Your LAN IP</div>
          <div className="font-mono text-sm font-bold tracking-wider text-[#4a90e2]">
            {detectedIp}
          </div>
          <div className="text-[10px] text-zinc-500 mt-0.5">Port 7777 · Room {roomCode}</div>
        </div>
        <button
          type="button"
          onClick={copyToken}
          className="px-2.5 py-1.5 bg-[#2a2a2a] hover:bg-[#333] text-zinc-300 hover:text-white text-[10px] uppercase tracking-wider flex items-center gap-1.5 transition-colors"
        >
          {copiedToken ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          {copiedToken ? "Copied" : "Token"}
        </button>
      </div>

      {/* Show all detected IPs if more than one — let the user pick. */}
      {allIps.length > 1 && (
        <div className="pt-1 border-t border-[#2a2a2a]">
          <div className="text-[10px] text-zinc-500 uppercase tracking-wider mb-0.5">
            Multiple IPs detected — pick the one clients can reach:
          </div>
          <div className="flex flex-wrap gap-1">
            {allIps.map((ip) => (
              <button
                key={ip}
                type="button"
                onClick={() => onPickIp(ip)}
                className={`px-2 py-0.5 font-mono text-[10px] transition-colors ${
                  ip === detectedIp
                    ? "bg-[#4a90e2] text-white"
                    : "bg-[#2a2a2a] text-zinc-300 hover:bg-[#333] hover:text-white"
                }`}
                style={{ borderRadius: 0 }}
                title={ip === detectedIp ? "Currently selected" : "Click to use this IP"}
              >
                {ip}
              </button>
            ))}
          </div>
          <p className="mt-0.5 text-[10px] text-[#a07820] leading-tight">
            If clients can't connect, try the other IP. Hotspot is usually <code>192.168.43.1</code> or <code>192.168.49.1</code>; Wi-Fi router is <code>192.168.1.x</code>.
          </p>
        </div>
      )}

      <p className="text-[10px] text-zinc-500 leading-tight">
        Tell the client your IP, or share the token. They'll enter it in the Join LAN Room screen.
      </p>
    </div>
  );
}
