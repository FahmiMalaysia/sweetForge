"use client";

/**
 * Teamwork UI — Onboarding tutorial (first-time only).
 *
 * Three-slide carousel shown the first time a user opens the
 * Collaborate modal. Skipped thereafter (localStorage flag).
 *
 * Designed to be embedded inside RoomModal above the create/join
 * tabs, or rendered standalone when a room is first joined.
 */

import { useState } from "react";
import { ChevronRight, X, Users, MousePointer2, History } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "teamwork.onboardingSeen";

const STEPS = [
  {
    icon: Users,
    title: "Create a room & share the link",
    body:
      "Click \"Create Room\" to get a code like X4F-9K2. Share the invite link with your teammate — they paste it into their browser and instantly join your project.",
    accent: "#F97316",
  },
  {
    icon: MousePointer2,
    title: "See everyone's cursor in real-time",
    body:
      "Each collaborator gets a colored cursor and selection outline. Watch what they're editing live — no refresh, no merge conflicts.",
    accent: "#3B82F6",
  },
  {
    icon: History,
    title: "Auto-sync, no save button",
    body:
      "Every change — object moves, script edits, scene adds — syncs to all peers via CRDTs. If someone disconnects, the rest keep working.",
    accent: "#22C55E",
  },
] as const;

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  // Bail if user already saw it (read once on mount).
  if (typeof window !== "undefined") {
    try {
      if (localStorage.getItem(STORAGE_KEY) && !dismissed) {
        return null;
      }
    } catch {
      /* ignore */
    }
  }

  if (dismissed) return null;

  const current = STEPS[step];
  const isLast = step === STEPS.length - 1;

  function next() {
    if (isLast) {
      try {
        localStorage.setItem(STORAGE_KEY, "1");
      } catch {
        /* ignore */
      }
      setDismissed(true);
    } else {
      setStep((s) => s + 1);
    }
  }

  function skip() {
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      /* ignore */
    }
    setDismissed(true);
  }

  const Icon = current.icon;

  return (
    <div className="relative rounded-lg border border-zinc-800 bg-zinc-950 p-4 mb-4">
      <button
        onClick={skip}
        aria-label="Skip tutorial"
        className="absolute top-2 right-2 text-zinc-500 hover:text-zinc-300"
      >
        <X className="h-3.5 w-3.5" />
      </button>

      <div className="flex items-start gap-3">
        <div
          className="h-9 w-9 rounded-lg flex items-center justify-center shrink-0"
          style={{ backgroundColor: `${current.accent}22`, color: current.accent }}
        >
          <Icon className="h-4 w-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-xs uppercase tracking-wide text-zinc-500 mb-0.5">
            Quick start · {step + 1}/{STEPS.length}
          </div>
          <div className="text-sm font-semibold text-zinc-100 mb-1">
            {current.title}
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            {current.body}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between mt-3">
        <div className="flex gap-1.5">
          {STEPS.map((_, i) => (
            <span
              key={i}
              className={cn(
                "h-1.5 rounded-full transition-all",
                i === step ? "w-4 bg-orange-500" : "w-1.5 bg-zinc-700",
              )}
            />
          ))}
        </div>
        <div className="flex gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={skip}
            className="h-7 text-xs text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
          >
            Skip
          </Button>
          <Button
            size="sm"
            onClick={next}
            className="h-7 text-xs bg-orange-500 hover:bg-orange-600 text-white"
          >
            {isLast ? "Got it" : "Next"}
            <ChevronRight className="h-3.5 w-3.5 ml-1" />
          </Button>
        </div>
      </div>
    </div>
  );
}
