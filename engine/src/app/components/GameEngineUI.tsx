"use client";

/**
 * Compatibility entry point.
 *
 * The active editor host lives in `GameEngineApp.tsx` and is being
 * decomposed into focused production modules under `engine/`.
 * (The old `GameEngineUI.txt` / `GameEngineApp.reference.txt` backups were
 * removed — they were stale copies containing outdated styling.)
 */
export { default } from "./GameEngineApp";
