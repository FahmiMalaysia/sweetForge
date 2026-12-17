/**
 * Shared created-object step.
 *
 * Drains `state.createdIds` (populated by the `create` builtin) and fires
 * `event_load` on each new object. Drain-and-clear makes this idempotent:
 * the editor's script layer ALSO drains inline after each script batch
 * (`useScriptRunner`), so whichever runs first wins and the other becomes
 * a no-op — event_load can never double-fire.
 */
import type { RuntimeState } from "./types";

export function processCreatedObjectsInState(
  state: RuntimeState,
  fireEvent: (eventType: string, targetObjectId: string | undefined) => void
): void {
  const created = state.createdIds;
  if (!created || created.length === 0) return;
  state.createdIds = [];
  for (const id of created) {
    fireEvent("event_load", id);
  }
}
