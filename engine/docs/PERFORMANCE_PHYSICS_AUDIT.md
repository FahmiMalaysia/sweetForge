# Execute / Frame Pacing / Physics Audit

Date: 2026-10-03

## Verdict

The old Execute loop was not presenting motion at a stable visual cadence. The largest confirmed issue was deterministic: physics/scripts advanced around 60 Hz, but `setRunObjects` published a React frame only every second simulation frame, forcing visible movement to 30 Hz.

Timing and force integration also mixed fixed and real time. This made motion vary with refresh rate and dropped frames.

## Confirmed root causes

1. **Forced 30 Hz visual output**
   - `GameEngineApp.tsx` used `renderEveryNth = 2`.
   - Result: one held visual frame followed by one position jump, even when physics was healthy.

2. **60 Hz threshold divided 90 Hz displays to 45 Hz**
   - The old requestAnimationFrame gate was based on a 16.67 ms threshold.
   - 90 Hz callbacks arrive about every 11.11 ms, so every other callback was discarded.
   - 144 Hz produced uneven cadence.

3. **Physics used hard-coded `1/60` rather than elapsed time**
   - Missed frames caused simulation slow-motion instead of time-correct movement.
   - Script `delta` and physics integration used different time bases.

4. **`apply_force` and `apply_torque` contained a hard-coded `1/60`**
   - These functions execute once per tick, so force depended on tick frequency.
   - The same force produced different acceleration at 45, 60, 90, 120, or 144 Hz.

5. **Dynamic-vs-dynamic collisions were solved twice**
   - Pair A/B was processed as A→B and B→A.
   - This doubled correction/impulses and could make velocity feel springy or mathematically wrong.

6. **Collision broad-phase visited non-collider nodes**
   - The nested loop scanned text, script, and container objects even when they had no collider.

7. **Standalone/runtime-core root integration inconsistency**
   - The recursive helper was child-oriented.
   - Standalone hosts could skip root integration or pass a flattened tree that caused incorrect descendant handling.

## Fixes applied

- Publish Run preview visuals every advanced frame; removed forced 30 Hz rendering.
- Normal mode now supports native 60/90/120 Hz cadence with a 120 Hz safety ceiling.
- Low quality mode remains intentionally capped near 30 Hz.
- Physics receives measured, clamped elapsed delta.
- First frame no longer inherits process/page uptime and receives no artificial 66.7 ms kick.
- `apply_force` and `apply_torque` now integrate using `g.delta`.
- Dynamic collision pairs are solved once.
- Collision iteration now uses dynamic-collider and collidable index lists.
- Root/descendant integration behavior is explicit for editor versus standalone runtime.
- Editor, export runtime, and runtime-core ordering was aligned to integrate before resolving collisions.

## Validation

- Production build: passed.
- Main regression suite after timing updates: 501 existing tests passed; the temporary new regression test was corrected and then passed.
- New regression coverage verifies:
  - force scales with actual delta;
  - a dynamic collision pair emits/solves once;
  - normal mode advances at high-refresh cadence;
  - low-quality 30 Hz pacing remains intentional;
  - measured delta reaches physics.

## Remaining architectural ceiling

RunPreview still uses React/DOM for per-frame game rendering. For very large scenes, the next major optimization should be a renderer that updates transform styles through a retained render layer (or Canvas/WebGL) rather than reconciling the full React object tree each frame. This was not required to remove the confirmed 30 Hz stutter and timing errors, but it is the likely next bottleneck for hundreds of visible objects.
