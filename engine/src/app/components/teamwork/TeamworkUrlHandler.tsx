"use client";

/**
 * Teamwork UI — URL room auto-join helper.
 *
 * Two entry points trigger the join modal:
 *
 * 1. URL query param `?room=XXX-XXX` — set when the web app is opened
 *    via `https://sweetforge.app/?room=XXX-XXX` (e.g. user pasted an
 *    invite link into a browser without the APK installed).
 *
 * 2. Native integration hook `window.__handleNativeDeepLink(room)` —
 *    a native build may call this after registering a deep-link scheme.
 *    No Android/iOS native project is included here, so that registration
 *    and forwarding path are unverified. The hook opens the modal in client
 *    mode so the user can confirm + pick a name.
 *
 * Does NOT auto-join without user confirmation — they still have to
 * click "Join as client" so we get their consent + display name.
 *
 * Mounted once at the app root.
 */

import { useCallback, useEffect, useState } from "react";

import { RoomModal } from "./RoomModal";

/** Room code regex: 3 alphanumeric + optional dash + 3 alphanumeric. */
const ROOM_CODE_RE = /^[A-Za-z0-9]{3}-?[A-Za-z0-9]{3}$/;

function normalizeRoom(raw: string): string | null {
  const trimmed = raw.trim().toUpperCase();
  if (!ROOM_CODE_RE.test(trimmed)) return null;
  // Always normalize to XXX-XXX format (insert dash if missing).
  return trimmed.includes("-")
    ? trimmed
    : `${trimmed.slice(0, 3)}-${trimmed.slice(3)}`;
}

export function TeamworkUrlHandler() {
  const [open, setOpen] = useState(false);

  const openRoomModal = useCallback((room: string) => {
    // Persist the room code into the URL so other components that read
    // window.location (e.g. RoomModal's useEffect that auto-fills the
    // join code field) see it. Replace-state, not push-state, so we
    // don't pollute the history stack with invite URLs.
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("room", room);
      window.history.replaceState(null, "", url.toString());
    } catch {
      // window.location.href might be a non-standard origin in some
      // WebView environments — ignore, the modal will still open.
    }
    setOpen(true);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // 1. Register the hook FIRST so an integrated native deep-link bridge
    //    can call it as early as possible. The bridge and scheme registration
    //    are outside this source checkout.
    // A native bridge that only places ?room=XXX on the initial URL is
    // handled by the query-param check below; this hook is for warm-starts.
    (window as unknown as { __handleNativeDeepLink?: (room: string) => void }).__handleNativeDeepLink = (
      room: string,
    ) => {
      const normalized = normalizeRoom(room);
      if (normalized) openRoomModal(normalized);
    };

    // 2. Check URL query param on first mount (web invite link flow).
    //    If ?room=XXX is already in the URL (user pasted an invite link
    //    into their browser), open the modal after a short delay so the
    //    rest of the UI can mount first.
    const url = new URL(window.location.href);
    const roomFromUrl = url.searchParams.get("room");
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    if (roomFromUrl) {
      const normalized = normalizeRoom(roomFromUrl);
      if (normalized) {
        timeoutId = setTimeout(() => openRoomModal(normalized), 500);
      }
    }

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      // Clean up the handler on unmount.
      delete (window as unknown as { __handleNativeDeepLink?: unknown }).__handleNativeDeepLink;
    };
  }, [openRoomModal]);

  // Join links always open in CLIENT mode — the invitee joins the host's room
  // as a viewer. Hosting happens only inside the editor.
  return <RoomModal open={open} onOpenChange={setOpen} defaultMode="client" />;
}
