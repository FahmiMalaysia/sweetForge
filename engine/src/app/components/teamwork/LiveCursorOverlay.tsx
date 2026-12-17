"use client";

/**
 * Teamwork UI — Live cursors overlay.
 *
 * Renders a colored cursor with a name label for each remote peer that
 * has broadcast its pointer position through awareness.
 *
 * The overlay is absolutely positioned and pointer-events-none — it
 * floats above the canvas (or any parent with `position: relative`).
 *
 * Cursors auto-expire after 5s (handled in the snapshot) so stale
 * entries don't linger.
 */

import { motion, AnimatePresence } from "framer-motion";
import { MousePointer2 } from "lucide-react";

import { useRemoteCursors } from "@/lib/teamwork/hooks";
import type { RemoteCursor } from "@/lib/teamwork/types";

interface LiveCursorOverlayProps {
  /** Offset to add to peer cursor coordinates (useful if the overlay
   *  parent isn't the same as the tracked element). */
  offsetX?: number;
  offsetY?: number;
  className?: string;
}

export function LiveCursorOverlay({
  offsetX = 0,
  offsetY = 0,
  className,
}: LiveCursorOverlayProps) {
  const cursors = useRemoteCursors();

  if (cursors.length === 0) return null;

  return (
    <div
      className={`pointer-events-none absolute inset-0 z-40 overflow-hidden ${className ?? ""}`}
      aria-hidden
    >
      <AnimatePresence>
        {cursors.map((c) => (
          <CursorView key={c.peerId} cursor={c} offsetX={offsetX} offsetY={offsetY} />
        ))}
      </AnimatePresence>
    </div>
  );
}

function CursorView({
  cursor,
  offsetX,
  offsetY,
}: {
  cursor: RemoteCursor;
  offsetX: number;
  offsetY: number;
}) {
  const x = cursor.x + offsetX;
  const y = cursor.y + offsetY;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.5 }}
      animate={{ opacity: 1, scale: 1, x, y }}
      exit={{ opacity: 0, scale: 0.5 }}
      transition={{ type: "spring", stiffness: 500, damping: 40, mass: 0.3 }}
      className="absolute left-0 top-0 will-change-transform"
      style={{ color: cursor.color }}
    >
      <MousePointer2
        className="h-5 w-5 fill-current drop-shadow-md"
        style={{ color: cursor.color }}
      />
      <div
        className="absolute left-4 top-4 px-1.5 py-0.5 rounded-md text-[10px] font-medium text-white whitespace-nowrap shadow-md"
        style={{ backgroundColor: cursor.color }}
      >
        {cursor.name}
        {cursor.label && (
          <span className="ml-1 opacity-80">— {cursor.label}</span>
        )}
      </div>
    </motion.div>
  );
}
