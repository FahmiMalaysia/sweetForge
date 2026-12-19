"use client";

import { useCallback, useEffect } from "react";
import { saveProjectDB } from "@/app/lib/db";
import type { GlobalVariable, RenderObject } from "@/lib/types";

export interface PersistedScene {
  id: string;
  name: string;
  objects: RenderObject[];
  variables: GlobalVariable[];
}

export interface ProjectPersistenceState {
  project: any;
  scenes: PersistedScene[];
  activeSceneId: string;
  objects: RenderObject[];
  variables: GlobalVariable[];
  assets: any[];
  fonts: any[];
  drawAssets: any[];
  animationClips: any[];
  gameSettings: any;
  resolutionMode: string;
  devicePreview: string;
  displayMode: string;
  joysticks: any[];
  /** Editor preferences persisted with the project so settings survive reload. */
  editorGrid?: boolean;
  gridSnap?: boolean;
  gridSnapValue?: number;
  graphicsQuality?: string;
  /**
   * Copy/paste & duplicate naming. true (default) = copies get " copy" /
   * " (Copy)" suffixes and unique sibling names. false = copied objects keep
   * the EXACT original name — the system never renames them.
   */
  renameCopiedObjects?: boolean;
  /** Whether duplicate actions shift the new object by the default 20px. */
  offsetDuplicatedObjects?: boolean;
  /**
   * When true, both auto-save and explicit save calls are disabled. Used by
   * the /play route and temporary collaboration clients so those sessions do
   * not pollute or overwrite the user's local project list.
   */
  disabled?: boolean;
}

/**
 * One persistence boundary for the editor. Runtime code must never call this;
 * only explicit editor state is serialized to IndexedDB.
 */
export function useProjectPersistence(state: ProjectPersistenceState) {
  const buildProjectSnapshot = useCallback((sceneList = state.scenes) => {
    const nextScenes = [...sceneList];
    const activeIndex = nextScenes.findIndex((scene) => scene.id === state.activeSceneId);
    if (activeIndex !== -1) {
      nextScenes[activeIndex] = {
        ...nextScenes[activeIndex],
        objects: state.objects,
        variables: state.variables,
      };
    }
    const snapshot: any = {
      ...state.project,
      scenes: nextScenes,
      assets: state.assets,
      fonts: state.fonts,
      drawAssets: state.drawAssets,
      animationClips: state.animationClips,
      gameSettings: state.gameSettings,
      resolutionMode: state.resolutionMode,
      devicePreview: state.devicePreview,
      displayMode: state.displayMode,
      joysticks: state.joysticks,
      editorGrid: state.editorGrid,
      gridSnap: state.gridSnap,
      gridSnapValue: state.gridSnapValue,
      graphicsQuality: state.graphicsQuality,
      renameCopiedObjects: state.renameCopiedObjects,
      offsetDuplicatedObjects: state.offsetDuplicatedObjects,
      updatedAt: Date.now(),
    };
    // LATENCY FIX: removed `snapshot.size = JSON.stringify(snapshot).length`.
    // It stringified the ENTIRE project (including megabytes of base64 assets)
    // on every buildProjectSnapshot() — i.e. on every publish — blocking the
    // main thread during gizmo drags/property edits, even though nothing read
    // `size` here (the homepage recomputes it in normalizeAndPersistProject).
    return snapshot;
  }, [state]);

  const saveProjectNow = useCallback(() => {
    if (state.disabled) return; // temporary/non-owning session — never persist to IndexedDB
    saveProjectDB(buildProjectSnapshot()).catch((error) => console.error(error));
  }, [buildProjectSnapshot, state.disabled]);

  useEffect(() => {
    if (state.disabled) return; // no auto-save, no local project-list pollution
    const timeoutId = window.setTimeout(() => {
      saveProjectDB(buildProjectSnapshot()).catch((error) => console.error(error));
    }, 1000);
    return () => window.clearTimeout(timeoutId);
  }, [buildProjectSnapshot, state.disabled]);

  return { buildProjectSnapshot, saveProjectNow };
}
