/**
 * @runtime-core — shell-agnostic engine kernel
 *
 * Public surface. Both the editor's `GameEngineApp` and the standalone
 * web export (`entry.ts`) consume from here after Phase-1 of the
 * refactor completes.
 *
 * See `export-system-analysis.md` sections 11-13 for the motivation,
 * and `real-publish-pipeline.test.ts` for end-to-end parity coverage.
 */
export * from "./helpers";
export * from "./types";
export * from "./programCache";
export * from "./context";
export * from "./sceneController";
export * from "./eventDispatcher";
export * from "./loop";
export * from "./state";
export * from "./animations";
export * from "./typewriters";
export * from "./collisionEvents";
export * from "./physicsStep";
export * from "./streamQueue";
export * from "./createdObjects";
export {
  RuntimeCore,
  type RuntimeCoreOptions,
} from "./RuntimeCore";
