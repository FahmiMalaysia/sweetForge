/**
 * LocalYjsServer — TypeScript bridge to the native LocalYjsServerPlugin.
 *
 * The native plugin (Android only) runs an embedded WebSocket relay server
 * on the host device. This lets the host device act as the "server" for
 * LAN-only P2P collaboration — no internet needed, no third-party server.
 *
 * SCENARIO:
 *   1. Host opens the app, picks "Host LAN Room".
 *   2. Host calls `start()` — the native plugin spins up a WebSocket server
 *      on port 7777, listening on 0.0.0.0.
 *   3. Host gets back its LAN IP (e.g. 192.168.43.1 if it opened a hotspot,
 *      or 192.168.1.x if both phones are on the same Wi-Fi router).
 *   4. Host shares its IP (via QR code or manual entry) with the client.
 *   5. Client connects to `ws://<host-ip>:7777/<roomId>` directly.
 */

import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { isNativeCapacitorRuntime } from "./types";

/** One LAN host discovered via UDP multicast (Minecraft-style discovery). */
export interface DiscoveredLanHost {
  /** Host device IP — the source address the announce arrived from. */
  ip: string;
  /** Room code the host is hosting. */
  room: string;
  /** Host's display name (may be empty). */
  name: string;
  /** Relay port the host is listening on. */
  port: number;
}

/**
 * Shape of the native plugin's TS-facing API.
 * Method names match the @PluginMethod annotations in
 * LocalYjsServerPlugin.java.
 */
export interface LocalYjsLanIpInfo {
  lanIp: string | null;
  /** Native implementations may return either serialized strings or {ip} objects. */
  hostIps?: Array<string | { ip: string }>;
}

export interface LocalYjsServerPlugin {
  /**
   * Start the native relay server. Returns the LAN URL & IP.
   * Passing roomCode + displayName also starts the multicast announce so
   * clients can auto-discover this room (no manual code/IP entry).
   */
  start(opts: { port?: number; roomCode?: string; displayName?: string }): Promise<LocalYjsServerStatus>;
  /** Stop the server and free the port. */
  stop(): Promise<void>;
  /** Read the device's current LAN IP(s). */
  getLanIp(): Promise<LocalYjsLanIpInfo>;
  /** Read the server's current status (running / port / IP / client count). */
  getStatus(): Promise<LocalYjsServerStatus>;
  /** Start listening for LAN announces (client side). */
  startDiscovery(): Promise<{ listening: boolean }>;
  /** Stop the discovery listener. */
  stopDiscovery(): Promise<void>;
  /** Subscribe to the discovered-host list. */
  addListener(
    eventName: "discoveredHosts",
    listenerFunc: (data: { hosts: DiscoveredLanHost[] }) => void,
  ): Promise<PluginListenerHandle>;
}

export interface LocalYjsServerStatus {
  /** True if the WebSocket server is currently listening. */
  running: boolean;
  /** Port the server is bound to. */
  port: number;
  /** Device LAN IP (e.g. "192.168.43.1") — null if no IP available. */
  lanIp: string | null;
  /**
   * ALL detected LAN IPv4 addresses on this device.
   *
   * FIX (BUG: WRONG IP WHEN WIFI + HOTSPOT BOTH ACTIVE):
   *   The old `getLanIp()` returned only the FIRST matching interface
   *   (typically wlan0 = Wi-Fi client IP like 192.168.1.10). When the
   *   host had BOTH Wi-Fi and hotspot on, clients connected to the
   *   hotspot couldn't reach that IP.
   *
   *   Now the native plugin returns ALL detected IPs so the UI can:
   *     1. Show the user "We detected multiple IPs — pick the one the
   *        client can reach".
   *     2. Auto-pick the hotspot interface IP (ap0/swlan0) as the
   *        primary `lanIp` (handled in the Java side).
   *
   * Each entry is a plain string IP address, e.g.:
   *   ["192.168.43.1", "192.168.1.10", "10.0.0.2"]
   */
  hostIps?: Array<string | { ip: string }>;
  /** Number of currently connected clients. */
  clientCount?: number;
  /** The full URL clients should connect to (only meaningful on host). */
  url?: string;
}

/**
 * Singleton plugin handle. Calling `registerPlugin` multiple times returns
 * the same proxy, so this is cheap.
 */
const LocalYjsServer = registerPlugin<LocalYjsServerPlugin>("LocalYjsServer");

export { LocalYjsServer };

/** True only when this native build actually registers the LAN server plugin. */
export function isLanServerPluginAvailable(): boolean {
  return isNativeCapacitorRuntime() && Capacitor.isPluginAvailable("LocalYjsServer");
}

/* ------------------------------------------------------------------ *
 * High-level helpers
 * ------------------------------------------------------------------ */

/**
 * Default port for the LAN relay. Kept in sync with the Java plugin's
 * DEFAULT_PORT constant — change both if you ever need to.
 */
export const LAN_RELAY_PORT = 7777;

/** Validate a dotted-decimal IPv4 address (LAN transport currently uses IPv4). */
export function isValidLanIPv4(value: string): boolean {
  if (typeof value !== "string") return false;
  const parts = value.split(".");
  return parts.length === 4 && parts.every((part) => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255);
}

export function isAdvertisableLanIPv4(ip: string): boolean {
  if (!isValidLanIPv4(ip)) return false;
  const firstOctet = Number(ip.split(".")[0]);
  // Only unicast addresses are useful to advertise. Reject this host's
  // loopback, unspecified, multicast, and reserved high-range addresses.
  return firstOctet > 0 && firstOctet < 224 && firstOctet !== 127;
}

/** Validate a TCP/UDP port number without accepting fractions or coercions. */
export function isValidLanPort(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 65535;
}

/**
 * Resolve which interface address a host should advertise. A user-selected IP
 * wins (the modal presents only addresses detected on this device); otherwise
 * use the plugin's primary address, then the first reachable-looking IPv4.
 */
export function resolveLanHostIp(
  status: Pick<LocalYjsServerStatus, "lanIp" | "hostIps">,
  preferredIp?: string | null,
): string | null {
  const normalize = (value: string | { ip: string }): string => {
    if (typeof value === "string") return value;
    return value && typeof value === "object" && typeof value.ip === "string" ? value.ip : "";
  };
  const candidates = [
    ...(Array.isArray(status.hostIps) ? status.hostIps.map(normalize) : []),
    ...(status.lanIp ? [status.lanIp] : []),
  ].filter((ip, index, list) => list.indexOf(ip) === index);
  if (preferredIp && isAdvertisableLanIPv4(preferredIp)) return preferredIp;
  if (status.lanIp && isAdvertisableLanIPv4(status.lanIp)) return status.lanIp;
  return candidates.find(isAdvertisableLanIPv4) ?? null;
}

/**
 * Start the LAN relay server on the host device.
 *
 * Returns the URL the host should advertise to clients, plus its LAN IP.
 * When `announce` is provided, the native plugin also broadcasts the room
 * over UDP multicast so clients auto-discover it (Minecraft-style — no
 * manual room code / IP entry needed).
 *
 * Throws on non-native (web) runtimes — callers should check
 * `isNativeCapacitorRuntime()` first.
 */
export async function startLanRelayServer(
  port: number = LAN_RELAY_PORT,
  announce?: { roomCode: string; displayName?: string },
): Promise<LocalYjsServerStatus> {
  if (!isNativeCapacitorRuntime()) {
    throw new Error(
      "LAN host is only available in the Android app (APK) — web browsers can't run a local server. " +
        "Build the APK and test there; LAN mode does NOT need internet.",
    );
  }
  if (!Capacitor.isPluginAvailable("LocalYjsServer")) {
    throw new Error("This native build does not include the LocalYjsServer plugin required for LAN hosting.");
  }
  return await LocalYjsServer.start({
    port,
    roomCode: announce?.roomCode,
    displayName: announce?.displayName,
  });
}

/** Stop the LAN relay server (e.g. when host leaves the room). */
export async function stopLanRelayServer(): Promise<void> {
  if (!isNativeCapacitorRuntime()) return;
  try {
    await LocalYjsServer.stop();
  } catch (err) {
    console.warn("[lan-server] stop() failed", err);
  }
}

/**
 * Read the device's current LAN IP.
 *
 * Useful for the host UI to display its IP prominently so the user can
 * share it with clients. Returns null on web or if no IP is available.
 */
export async function getDeviceLanIp(): Promise<string | null> {
  if (!isNativeCapacitorRuntime()) return null;
  try {
    const { lanIp } = await LocalYjsServer.getLanIp();
    return lanIp && isAdvertisableLanIPv4(lanIp) ? lanIp : null;
  } catch (err) {
    console.warn("[lan-server] getLanIp() failed", err);
    return null;
  }
}

/**
 * Read ALL detected LAN IPs on this device.
 *
 * FIX (BUG): When the host has BOTH Wi-Fi and hotspot active, there are
 * multiple IPs and the auto-picked one might be wrong. This function
 * returns all of them so the UI can show a picker.
 *
 * Returns an empty array on web or if no IP is available.
 */
export async function getDeviceLanIps(): Promise<string[]> {
  if (!isNativeCapacitorRuntime()) return [];
  try {
    const status = await LocalYjsServer.getLanIp();
    const raw = status.hostIps;
    if (Array.isArray(raw)) {
      const ips = [...new Set(raw
        .map((value) => typeof value === "string" ? value : value?.ip)
        .filter((ip): ip is string => typeof ip === "string" && isAdvertisableLanIPv4(ip)))];
      if (ips.length) return ips;
    }
    // Fallback only to a valid, non-loopback address; never advertise a
    // malformed, wildcard, or localhost address to other devices.
    return status.lanIp && isAdvertisableLanIPv4(status.lanIp) ? [status.lanIp] : [];
  } catch (err) {
    console.warn("[lan-server] getLanIps() failed", err);
    return [];
  }
}

/**
 * Start the Minecraft-style LAN discovery listener (client side).
 * Discovered hosts arrive via onDiscoveredLanHosts().
 */
export async function startLanDiscovery(): Promise<boolean> {
  if (!isNativeCapacitorRuntime()) return false;
  try {
    await LocalYjsServer.startDiscovery();
    return true;
  } catch (err) {
    console.warn("[lan-server] startDiscovery() failed", err);
    return false;
  }
}

/** Stop the LAN discovery listener. */
export async function stopLanDiscovery(): Promise<void> {
  if (!isNativeCapacitorRuntime()) return;
  try {
    await LocalYjsServer.stopDiscovery();
  } catch (err) {
    console.warn("[lan-server] stopDiscovery() failed", err);
  }
}

/**
 * Subscribe to the discovered-host list. The callback receives the current
 * list of non-expired hosts every time it changes (new host, host gone).
 * Returns the plugin listener handle (call .remove() to unsubscribe).
 */
export async function onDiscoveredLanHosts(
  cb: (hosts: DiscoveredLanHost[]) => void,
): Promise<PluginListenerHandle | null> {
  if (!isNativeCapacitorRuntime()) return null;
  try {
    return await LocalYjsServer.addListener("discoveredHosts", (data) => {
      cb(Array.isArray(data?.hosts) ? data.hosts : []);
    });
  } catch (err) {
    console.warn("[lan-server] addListener(discoveredHosts) failed", err);
    return null;
  }
}

/**
 * Read the relay server's current status.
 */
export async function getLanRelayStatus(): Promise<LocalYjsServerStatus | null> {
  if (!isNativeCapacitorRuntime()) return null;
  try {
    return await LocalYjsServer.getStatus();
  } catch (err) {
    console.warn("[lan-server] getStatus() failed", err);
    return null;
  }
}

/**
 * Build the WebSocket URL that clients should connect to.
 *
 * @param hostIp  The host device's LAN IP (e.g. "192.168.43.1")
 * @param roomId  The room ID (becomes the URL path)
 * @param port    The relay port (default 7777)
 */
export function buildLanWebSocketUrl(
  hostIp: string,
  roomId: string,
  port: number = LAN_RELAY_PORT,
): string {
  // The host's local WebSocket client connects through loopback, while
  // externally advertised/client addresses must be reachable LAN unicast IPs.
  if (!isValidLanIPv4(hostIp) || (hostIp !== "127.0.0.1" && !isAdvertisableLanIPv4(hostIp))) {
    throw new Error("LAN host must be a reachable IPv4 address or 127.0.0.1 for local hosting");
  }
  if (!isValidLanPort(port)) {
    throw new Error("LAN port must be an integer from 1 to 65535");
  }
  // Strip any leading slash from roomId — it becomes a clean path segment.
  const cleanRoomId = roomId.replace(/^\/+/, "");
  return `ws://${hostIp}:${port}/${encodeURIComponent(cleanRoomId)}`;
}

/**
 * Build a compact "lan://" deep link for sharing via QR code or chat.
 *
 * Format: `lan://join?host=192.168.43.1&port=7777&room=ABC-DEF`
 *
 * No Android manifest is present in this checkout, so scheme registration
 * cannot be verified. In the current UI this token is parsed when pasted
 * into the join-LAN-room input; QR support is not implemented.
 */
export function buildLanShareToken(opts: {
  hostIp: string;
  port?: number;
  roomId: string;
}): string {
  const port = opts.port ?? LAN_RELAY_PORT;
  if (!isAdvertisableLanIPv4(opts.hostIp)) {
    throw new Error("LAN host must be a reachable IPv4 address");
  }
  if (!isValidLanPort(port)) {
    throw new Error("LAN port must be an integer from 1 to 65535");
  }
  const params = new URLSearchParams({
    host: opts.hostIp,
    port: String(port),
    room: opts.roomId,
  });
  return `lan://join?${params.toString()}`;
}

/**
 * Parse a `lan://join?...` token (or a raw `ws://host:port/room` URL)
 * back into its components. Secure `wss://` URLs are not LAN relay tokens.
 * Returns null if the input isn't recognized.
 */
export function parseLanShareToken(
  input: string,
): { hostIp: string; port: number; roomId: string } | null {
  const trimmed = input.trim();

  // Form 1: lan://join?host=X&port=Y&room=Z
  if (/^lan:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const hostValues = url.searchParams.getAll("host");
      const hostIp = hostValues[0];
      const portValues = url.searchParams.getAll("port");
      const portStr = portValues[0];
      const roomValues = url.searchParams.getAll("room");
      const roomId = roomValues[0];
      if (
        hostValues.length !== 1 ||
        roomValues.length !== 1 ||
        !hostIp ||
        !roomId ||
        !isAdvertisableLanIPv4(hostIp) ||
        portValues.length > 1 ||
        (portStr !== undefined && !/^\d+$/.test(portStr))
      ) return null;
      const port = portStr !== undefined ? Number(portStr) : LAN_RELAY_PORT;
      if (!isValidLanPort(port)) return null;
      return { hostIp, port, roomId };
    } catch {
      return null;
    }
  }

  // Form 2: ws://host:port/room or ws://host:port/room/anything
  if (/^ws:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const hostIp = url.hostname;
      const port = url.port ? Number(url.port) : LAN_RELAY_PORT;
      // Path is "/<roomId>" — strip leading slash and any URL-encoding.
      const path = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
      if (!isAdvertisableLanIPv4(hostIp) || !isValidLanPort(port) || !path) return null;
      // If path has multiple segments, treat the first as roomId.
      const roomId = path.split("/")[0];
      if (!roomId) return null;
      return { hostIp, port, roomId };
    } catch {
      return null;
    }
  }

  return null;
}
