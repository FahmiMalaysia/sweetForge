/* eslint-disable */
import React, { useState, useRef, useCallback, useEffect } from "react";
import { JoystickSetting } from "../../lib/types";

/**
 * JoystickOverlay — touch/mouse virtual joystick.
 *
 * ROBUST TOUCH HANDLING:
 *  - Uses BOTH a React ref AND React state for `active`.
 *    The ref is updated SYNCHRONOUSLY inside pointerdown so that
 *    window-level pointermove listeners (added via useEffect) see
 *    `active === true` IMMEDIATELY — no stale-closure problem.
 *  - Attaches pointermove/pointerup to `window` when active, so the
 *    knob keeps tracking the finger even if the finger drifts
 *    outside the small joystick div (this is the #1 cause of "joystick
 *    diam je" on touch screens — pointer capture silently dies when
 *    the finger leaves the element).
 *  - Does NOT call stopPropagation — the wrapper still gets
 *    event_screen_touch for Python widget scripts.
 *  - Does NOT rely solely on setPointerCapture (fragile on mobile
 *    Chrome/Safari); uses it only as a hint + window listeners as the
 *    authoritative source of move/up events.
 */
export const JoystickOverlay = ({ joystick, globals, executeScripts }: { joystick: JoystickSetting, globals: any, executeScripts?: (type: any) => void }) => {
  const joyKey = String(joystick.name || joystick.id || "joy").replace(/[^a-zA-Z0-9_]/g, "_");
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  // Synchronous refs (avoid stale-closure bug with React state).
  const activeRef = useRef(false);
  const baseRef = useRef<HTMLDivElement | null>(null);
  // Store latest props in refs so window listeners always see fresh values.
  const joyRef = useRef(joystick);
  const joyKeyRef = useRef(joyKey);
  const globalsRef = useRef(globals);
  const executeScriptsRef = useRef(executeScripts);
  useEffect(() => { joyRef.current = joystick; }, [joystick]);
  useEffect(() => { joyKeyRef.current = joyKey; }, [joyKey]);
  useEffect(() => { globalsRef.current = globals; }, [globals]);
  useEffect(() => { executeScriptsRef.current = executeScripts; }, [executeScripts]);

  const writeGlobals = useCallback((nx: number, ny: number, ang: number, val: number) => {
    const g = globalsRef.current;
    if (!g) return;
    const jk = joyKeyRef.current;
    const j = joyRef.current;
    const rawName = j.name;
    // Stable public variables for Python custom script.
    g[`joystick_${jk}_x`] = nx;
    g[`joystick_${jk}_y`] = ny;
    g[`joystick_${jk}_ang`] = ang;
    g[`joystick_${jk}_val`] = val;
    // Backward compatibility for raw name.
    g[`joystick_${rawName}_x`] = nx;
    g[`joystick_${rawName}_y`] = ny;
    g[`joystick_${rawName}_ang`] = ang;
    g[`joystick_${rawName}_val`] = val;
    // Last joystick event context.
    g._lastJoystickName = jk;
    g._lastJoystickRawName = rawName;
    g._lastJoystickX = nx;
    g._lastJoystickY = ny;
    g._lastJoystickAng = ang;
    g._lastJoystickVal = val;
  }, []);

  const fireJoystickEvent = useCallback(() => {
    const fn = executeScriptsRef.current;
    if (fn) fn("event_joystick");
  }, []);

  /**
   * Compute new position from a pointer's clientX/clientY.
   * Reads the joystick base rect live so resize / scroll is handled.
   */
  const computePos = useCallback((clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    // Guard against zero-size rect (element not laid out yet).
    if (rect.width <= 0 || rect.height <= 0) return null;
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    let dx = clientX - centerX;
    let dy = clientY - centerY;
    const screenMaxDist = rect.width / 2;
    if (screenMaxDist <= 0) return null;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > screenMaxDist) {
      dx = (dx / dist) * screenMaxDist;
      dy = (dy / dist) * screenMaxDist;
    }
    const nx = dx / screenMaxDist;
    const ny = dy / screenMaxDist;
    const ang = Math.atan2(ny, nx) * (180 / Math.PI);
    const val = Math.min(dist / screenMaxDist, 1.0);
    return { dx, dy, nx, ny, ang, val };
  }, []);

  // Window-level move/up handlers (added when active).
  const onWindowPointerMove = useCallback((e: PointerEvent) => {
    if (!activeRef.current) return;
    // Prevent scrolling/refresh while dragging the joystick.
    e.preventDefault();
    const r = computePos(e.clientX, e.clientY);
    if (!r) return;
    setPos({ x: r.dx, y: r.dy });
    writeGlobals(r.nx, r.ny, r.ang, r.val);
    fireJoystickEvent();
  }, [computePos, writeGlobals, fireJoystickEvent]);

  const onWindowPointerUp = useCallback((e: PointerEvent) => {
    if (!activeRef.current) return;
    e.preventDefault();
    activeRef.current = false;
    setActive(false);
    setPos({ x: 0, y: 0 });
    writeGlobals(0, 0, 0, 0);
    fireJoystickEvent();
    // Listeners are removed by the useEffect cleanup when `active` flips false.
  }, [writeGlobals, fireJoystickEvent]);

  // Attach/detach window listeners based on `active`.
  useEffect(() => {
    if (!active) return;
    const opts: AddEventListenerOptions = { passive: false };
    window.addEventListener("pointermove", onWindowPointerMove, opts);
    window.addEventListener("pointerup", onWindowPointerUp, opts);
    window.addEventListener("pointercancel", onWindowPointerUp, opts);
    return () => {
      window.removeEventListener("pointermove", onWindowPointerMove);
      window.removeEventListener("pointerup", onWindowPointerUp);
      window.removeEventListener("pointercancel", onWindowPointerUp);
    };
  }, [active, onWindowPointerMove, onWindowPointerUp]);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    // Only respond to primary button / touch / pen contact.
    if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
    // DO NOT stopPropagation — the wrapper needs the event for event_screen_touch.
    // Hint pointer capture (best-effort) so the browser knows this is a drag.
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
    activeRef.current = true;
    setActive(true);
    const r = computePos(e.clientX, e.clientY);
    if (r) {
      setPos({ x: r.dx, y: r.dy });
      writeGlobals(r.nx, r.ny, r.ang, r.val);
      fireJoystickEvent();
    }
  }, [computePos, writeGlobals, fireJoystickEvent]);

  // The div-level onPointerMove is a FALLBACK only — window listener
  // above is the authoritative source. Keeping it for resilience.
  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!activeRef.current) return;
    const r = computePos(e.clientX, e.clientY);
    if (r) {
      setPos({ x: r.dx, y: r.dy });
      writeGlobals(r.nx, r.ny, r.ang, r.val);
      fireJoystickEvent();
    }
  }, [computePos, writeGlobals, fireJoystickEvent]);

  const handlePointerUp = useCallback((e: React.PointerEvent) => {
    if (!activeRef.current) return;
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch {}
    activeRef.current = false;
    setActive(false);
    setPos({ x: 0, y: 0 });
    writeGlobals(0, 0, 0, 0);
    fireJoystickEvent();
  }, [writeGlobals, fireJoystickEvent]);

  return (
    <div
      ref={baseRef}
      className="absolute rounded-full border-2 border-white/30 bg-black/20 touch-none select-none"
      style={{
        left: joystick.x - joystick.size / 2,
        top: joystick.y - joystick.size / 2,
        width: joystick.size,
        height: joystick.size,
        // Slightly higher z so it stays above canvas overlays & is hit first.
        zIndex: active ? 60 : 50,
        // Visual cue when active.
        borderColor: active ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.3)",
        cursor: "pointer",
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <div
        className="absolute rounded-full bg-white/50 border border-white/80 pointer-events-none"
        style={{
          width: joystick.knobSize,
          height: joystick.knobSize,
          left: joystick.size / 2 - joystick.knobSize / 2,
          top: joystick.size / 2 - joystick.knobSize / 2,
          transform: `translate(${pos.x}px, ${pos.y}px)`,
          transition: active ? "none" : "transform 0.12s ease-out",
        }}
      />
    </div>
  );
};
