/**
 * Teamwork module — public entry point.
 *
 * Re-exports the public API of the collaboration layer (active transport is a WebSocket relay). UI components
 * should import from here, not from individual files, so internal
 * restructuring doesn't break consumers.
 */

export * from "./types";
export * from "./permissions";
export {
  CollaborationManager,
  getCollaborationManager,
  resetCollaborationManager,
  type CollaborationEvents,
} from "./collaboration";
export {
  AssetSync,
  hashBlob,
  putAsset,
  getAsset,
  type AssetManifestEntry,
} from "./asset-sync";
export * from "./hooks";
