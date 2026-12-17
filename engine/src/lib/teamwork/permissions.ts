/**
 * Teamwork module — permissions.
 *
 * Pure functions for role checks. Kept separate so they can be unit-tested
 * without spinning up Yjs.
 */

import type { PeerRole } from "./types";

/** Capabilities a peer may exercise in a room. */
export type Capability =
  | "edit.scenes"
  | "edit.objects"
  | "edit.scripts"
  | "edit.assets"
  | "edit.settings"
  | "run.preview"
  | "manage.permissions";

const HOST_CAPS: Capability[] = [
  "edit.scenes",
  "edit.objects",
  "edit.scripts",
  "edit.assets",
  "edit.settings",
  "run.preview",
  "manage.permissions",
];

const EDITOR_CAPS: Capability[] = [
  "edit.scenes",
  "edit.objects",
  "edit.scripts",
  "edit.assets",
  "edit.settings",
  "run.preview",
];

const VIEWER_CAPS: Capability[] = ["run.preview"];

const CAP_MATRIX: Record<PeerRole, Capability[]> = {
  host: HOST_CAPS,
  editor: EDITOR_CAPS,
  viewer: VIEWER_CAPS,
};

/** Check whether a role grants the given capability. */
export function can(role: PeerRole, cap: Capability): boolean {
  return CAP_MATRIX[role].includes(cap);
}

/** Return the full capability list for a role. */
export function capabilitiesFor(role: PeerRole): Capability[] {
  return [...CAP_MATRIX[role]];
}

/** Human-readable description for a role, used in UI. */
export function describeRole(role: PeerRole): string {
  switch (role) {
    case "host":
      return "Host — can edit, run previews, and manage peer roles";
    case "editor":
      return "Editor — can edit scenes, objects, scripts, assets, settings";
    case "viewer":
      return "Viewer — can run previews; local edits are not synchronized";
  }
}

/**
 * Validate whether a permission transition is allowed.
 * Returns null if allowed, otherwise a human-readable reason.
 */
export function validateRoleTransition(
  actorRole: PeerRole,
  fromRole: PeerRole,
  toRole: PeerRole,
): string | null {
  if (!can(actorRole, "manage.permissions")) {
    return "You do not have permission to manage roles";
  }
  if (fromRole === "host" && toRole !== "host") {
    if (actorRole !== "host") return "Only the host can transfer the host role";
    if (toRole !== "editor") {
      return "Transfer host control to an editor; do not demote the last host to viewer";
    }
  }
  // Promoting a peer to host is allowed only after this check; the manager
  // performs the actual one-host-at-a-time migration in the shared Y.Map.
  return null;
}
