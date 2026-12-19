// @ts-nocheck
/**
 * useScriptRunner — Extract dari GameEngineUI.tsx
 *
 * Hook ini mengandungi logic execution script (visual node mode + Python code mode).
 * Dipisah supaya senang nak debug & upgrade scriptEngine.ts tanpa mengganggu UI.
 *
 * Returns:
 *   { runNode, executeScripts }
 *
 * runNode(nodeId, objId, script, ctx) — execute satu node visual script.
 * executeScripts(eventType, targetObjId?, condition?) — trigger semua script
 *   yang match event tersebut (untuk semua objects, atau satu object sahaja).
 */
import { useRef, MutableRefObject } from "react";
import { evalExpr } from "./evalUtils";
import { generateId, genUniqueId } from "./utils";
import { BLOCK_DEFS } from "./engine_constants";
import { runEvent, execBuiltinCall, type Program } from "./scriptEngine";
import { runBytecode, type BytecodeYield } from "./bytecode";
import { suggestFix } from "./scriptDiagnostics";
import {
  normalizeGameLocalization,
  resolveGameLocale,
  translateGameText,
  type GameLocalizationSettings,
} from "./gameI18n";
import {
  instantiateRuntimeScene as instantiateRuntimeSceneState,
  resolveRuntimeSceneReference,
} from "./runtimeSceneController";
import type {
  RenderObject,
  GlobalVariable,
  ScriptComponent,
} from "./types";
import {
  executeEventDispatch,
  flatten,
  getOrCompileProgramById,
  applyPendingScene as coreApplyPendingScene,
  resumeScriptTasks,
  processStreamQueueInState,
  type RuntimeServices,
} from "./runtime-core";

export interface RunState {
  globals: Record<string, any>;
  globalRAM: Record<string, any>;
  locals: Record<string, Record<string, any>>;
  objects: RenderObject[];
  /** Searchable LocalStorage templates, excluded from runtime dispatch/ticks. */
  inactiveObjects: RenderObject[];
  velocities: { id: string; vx: number; vy: number; vrot?: number }[];
  camera: { x: number; y: number; targetId: string | null; smooth: number };
  /** Immutable-at-run-start scene registry. Keeps Play mode isolated from editor state. */
  runtimeScenes?: ScriptRunnerScene[];
  /** Active scene in the running game; intentionally separate from editor activeSceneId. */
  activeSceneId?: string;
  /** One deferred scene request is applied after the current script event batch. */
  pendingSceneLoad?: { target: string; requestedBy?: string } | null;
  isChangingScene?: boolean;
  /** Game-facing i18n state copied from Game Settings at Run start. */
  localization?: GameLocalizationSettings;
  activeLocale?: string;
  /** Namespaces persistent saves per game/package instead of sharing `game_*`. */
  storagePrefix?: string;
  /** Identifies one Play session so stale async preloads cannot leak into the next. */
  streamSessionId?: string;
  /** Runtime loop remains mounted while paused; scripts/physics are suspended. */
  isPaused?: boolean;
  isStopped: boolean;
  runningScripts: Set<string>;
}

export interface ScriptRunnerScene {
  id: string;
  name: string;
  objects: RenderObject[];
  variables: GlobalVariable[];
}

export interface ScriptRunnerAsset {
  id: string;
  name: string;
  url: string;
}

export interface UseScriptRunnerDeps {
  runStateRef: MutableRefObject<RunState>;
  objects: RenderObject[];
  scenes: ScriptRunnerScene[];
  assets: ScriptRunnerAsset[];
  animationClips?: any[];
  /** Project localization snapshot; copied to RunState when Play starts. */
  localization?: GameLocalizationSettings;
  setRunObjects: (updater: RenderObject[] | ((prev: RenderObject[]) => RenderObject[])) => void;
  setDebugLogs: (updater: (prev: any[]) => any[]) => void;
  setResolutionMode?: (mode: "landscape" | "portrait") => void;
}

export function useScriptRunner(deps: UseScriptRunnerDeps) {
  const {
    runStateRef,
    objects,
    scenes,
    assets,
    animationClips = [],
    localization,
    setRunObjects,
    setDebugLogs,
    setResolutionMode,
  } = deps;

  /**
   * runNode — execute satu node visual script (legacy mode).
   * Recursive: panggil runNext(pin) yang akan call runNode untuk setiap
   * node seterusnya yang disambung pada pin tersebut.
   */
  const runNode = async (nodeId, objId, script, ctx) => {
    if (runStateRef.current.isStopped) return;
    const node = script.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    const getNextNodes = (pin) => {
      return (script.wires || [])
        .filter((w) => w.fromNode === nodeId && w.fromPin === pin)
        .map((w) => w.toNode);
    };
    const runNext = async (pin) => {
      const nextIds = getNextNodes(pin);
      for (const nid of nextIds) {
        await runNode(nid, objId, script, ctx);
      }
    };
    try {
      switch (node.type) {
        case "action_set_var":
          try {
            const varNameStr = String(node.params.varName || "").trim();
            const val = evalExpr(
              node.params.value,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            );
            if (varNameStr.startsWith("g."))
              ctx.g[varNameStr.substring(2)] = val;
            if (varNameStr.startsWith("l."))
              ctx.l[varNameStr.substring(2)] = val;
          } catch (e) {}
          await runNext("out");
          break;

        case "action_set_text":
          try {
            const textVal = evalExpr(
              node.params.text,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            );
            const currentObj = findObjRecursive(
              objId,
            );
            if (currentObj) {
              const textComp = currentObj.components?.find(
                (c) => c.type === "text",
              );
              if (textComp) {
                textComp.text = String(textVal);
                delete (textComp as any).translationKey;
              }
            }
          } catch (e) {}
          await runNext("out");
          break;

        case "action_get_prop":
          try {
            const getPropName = node.params.property || "x";
            const targetVarStr = String(node.params.targetVar || "").trim();
            const objP = findObjRecursive(
              objId,
            );
            let valP = 0;
            if (objP) {
              if (getPropName === "x") valP = objP.transform.x;
              else if (getPropName === "y") valP = objP.transform.y;
              else if (getPropName === "sX") valP = objP.transform.sX;
              else if (getPropName === "sY") valP = objP.transform.sY;
              else if (getPropName === "rot") valP = objP.transform.rot;
            }
            if (targetVarStr.startsWith("g."))
              ctx.g[targetVarStr.substring(2)] = valP;
            else if (targetVarStr.startsWith("l."))
              ctx.l[targetVarStr.substring(2)] = valP;
          } catch (e) {}
          await runNext("out");
          break;

        case "action_set_sprite": {
          const currentObjS = findObjRecursive(
            objId,
          );
          if (currentObjS) {
            const typeStr = node.params.assetType || "image";
            const valStr = node.params.assetValue;
            const sc = currentObjS.components.find(
              (c) => c.type === "sprite",
            );
            if (typeStr === "image") {
              if (sc && valStr) {
                sc.assetUrl = valStr;
              }
              currentObjS.components.forEach((c) => {
                if (c.type === "animation") {
                  c.playing = false;
                }
              });
            } else if (typeStr === "animation") {
              currentObjS.components.forEach((c) => {
                if (c.type === "animation") {
                  const anim = c;
                  if (anim.id === valStr) {
                    anim.playing = true;
                    anim._idx = 0;
                    anim._lastTime = 0;
                  } else {
                    anim.playing = false;
                  }
                }
              });
            }
          }
          await runNext("out");
          break;
        }

        case "action_set_opacity": {
          const currentObjO = findObjRecursive(objId);
          if (currentObjO) {
            const nop = evalExpr(
              node.params.opacity,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            );
            if (nop !== null) {
              let n = Number(nop);
              if (!isNaN(n))
                currentObjO.transform.opacity = Math.max(0, Math.min(1, n));
              else throw new Error("Opacity must be a valid number");
            }
          }
          await runNext("out");
          break;
        }

        case "action_transform": {
          const currentObjT = findObjRecursive(objId);
          if (currentObjT) {
            const nx = evalExpr(
              node.params.x,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            );
            const ny = evalExpr(
              node.params.y,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            );
            const nsX = evalExpr(
              node.params.sX,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            );
            const nsY = evalExpr(
              node.params.sY,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            );
            const nr = evalExpr(
              node.params.rot,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            );
            if (nx !== null) {
              let n = Number(nx);
              if (isNaN(n)) throw new Error("Transform X must be a valid number");
              currentObjT.transform.x = n;
            }
            if (ny !== null) {
              let n = Number(ny);
              if (isNaN(n)) throw new Error("Transform Y must be a valid number");
              currentObjT.transform.y = n;
            }
            if (nsX !== null) {
              let n = Number(nsX);
              if (isNaN(n))
                throw new Error("Transform Scale X must be a valid number");
              currentObjT.transform.sX = n;
            }
            if (nsY !== null) {
              let n = Number(nsY);
              if (isNaN(n))
                throw new Error("Transform Scale Y must be a valid number");
              currentObjT.transform.sY = n;
            }
            if (nr !== null) {
              let n = Number(nr);
              if (isNaN(n))
                throw new Error("Transform Rotation must be a valid number");
              currentObjT.transform.rot = n;
            }
          }
          await runNext("out");
          break;
        }

        case "action_velocity": {
          const vel = runStateRef.current.velocities.find(
            (v) => v.id === objId,
          );
          if (vel) {
            const nvx = evalExpr(
              node.params.vx,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            );
            const nvy = evalExpr(
              node.params.vy,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            );
            const nvr = evalExpr(
              node.params.vrot,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            );
            if (nvx !== null) {
              let n = Number(nvx);
              if (isNaN(n)) throw new Error("Velocity X must be a valid number");
              vel.vx = n;
            }
            if (nvy !== null) {
              let n = Number(nvy);
              if (isNaN(n)) throw new Error("Velocity Y must be a valid number");
              vel.vy = n;
            }
            if (nvr !== null && nvr !== undefined) {
              let n = Number(nvr);
              if (isNaN(n))
                throw new Error("Velocity Rotation must be a valid number");
              vel.vrot = n;
            }
          }
          await runNext("out");
          break;
        }

        case "action_destroy": {
          // Mark object sebagai _destroyed (recursive — find mana-mana depth).
          // Tick loop akan buang sebenar (filter) lepas semua scripts selesai.
          const objToDestroy = findObjRecursive(objId);
          if (objToDestroy) {
            objToDestroy._destroyed = true;
            // Also mark semua children (recursive) sebagai destroyed
            const markChildren = (children: any[]) => {
              for (const c of children) {
                c._destroyed = true;
                if (c.children) markChildren(c.children);
              }
            };
            if (objToDestroy.children) markChildren(objToDestroy.children);
          }
          await runNext("out");
          break;
        }

        case "action_play_sound": {
          const eUrl =
            evalExpr(
              node.params.soundAssetId,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            ) || "";
          const eVol = evalExpr(
            node.params.volume,
            ctx,
            runStateRef.current.objects,
            runStateRef.current.velocities,
            objId,
          );
          const assetUrl =
            assets?.find((a) => {
              const n = a.name || "";
              return a.id === eUrl || n === eUrl || n.replace(/\.[^/.]+$/, "") === eUrl || n === String(eUrl).replace(/\.[^/.]+$/, "");
            })?.url || eUrl;
          if (assetUrl) {
            try {
              const audio = new Audio(String(assetUrl));
              const vol = Number(eVol);
              if (!isNaN(vol)) audio.volume = Math.max(0, Math.min(1, vol));
              audio
                .play()
                .catch((e) => console.error("Audio block error:", e));
            } catch (e) {}
          }
          await runNext("out");
          break;
        }

        case "action_create": {
          const templateObjName = node.params.objName;
          const template = objects.find((o) => o.name === templateObjName);
          if (template) {
            const clone = JSON.parse(JSON.stringify(template));
            clone.id = genUniqueId('clone');
            runStateRef.current.locals[clone.id] = {};
            (clone.components || []).forEach((c) => {
              if (c.type === "script") {
                c.localVars.forEach((lv) => {
                  runStateRef.current.locals[clone.id][lv.name] = lv.value;
                });
              }
            });
            if (node.params.x && node.params.x !== "none") {
              const px = evalExpr(
                node.params.x,
                ctx,
                runStateRef.current.objects,
                runStateRef.current.velocities,
                objId,
              );
              if (px !== null) {
                let n = Number(px);
                if (!isNaN(n)) clone.transform.x = n;
                else throw new Error("Create X must be a valid number");
              }
            }
            if (node.params.y && node.params.y !== "none") {
              const py = evalExpr(
                node.params.y,
                ctx,
                runStateRef.current.objects,
                runStateRef.current.velocities,
                objId,
              );
              if (py !== null) {
                let n = Number(py);
                if (!isNaN(n)) clone.transform.y = n;
                else throw new Error("Create Y must be a valid number");
              }
            }
            runStateRef.current.objects.push(clone);
            let initVx = 0;
            let initVy = 0;
            if (node.params.vx && node.params.vx !== "none") {
              const vx = evalExpr(
                node.params.vx,
                ctx,
                runStateRef.current.objects,
                runStateRef.current.velocities,
                objId,
              );
              if (vx !== null) {
                let n = Number(vx);
                if (!isNaN(n)) initVx = n;
                else throw new Error("Create Vx must be a valid number");
              }
            }
            if (node.params.vy && node.params.vy !== "none") {
              const vy = evalExpr(
                node.params.vy,
                ctx,
                runStateRef.current.objects,
                runStateRef.current.velocities,
                objId,
              );
              if (vy !== null) {
                let n = Number(vy);
                if (!isNaN(n)) initVy = n;
                else throw new Error("Create Vy must be a valid number");
              }
            }
            runStateRef.current.velocities.push({
              id: clone.id,
              vx: initVx,
              vy: initVy,
            });
            executeScripts("event_load", clone.id);
          }
          await runNext("out");
          break;
        }

        case "action_camera_follow": {
          const tgName =
            evalExpr(
              node.params.targetObj,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            ) || "";
          const e_smooth = evalExpr(
            node.params.smooth,
            ctx,
            runStateRef.current.objects,
            runStateRef.current.velocities,
            objId,
          );
          const smooth = Number(e_smooth) || 0;
          const target = filterAllObjs((o) => o.name === tgName)[0];
          if (target) {
            runStateRef.current.camera.targetId = target.id;
            runStateRef.current.camera.smooth = smooth;
          }
          await runNext("out");
          break;
        }

        case "action_save_ram": {
          const key = String(
            evalExpr(
              node.params.key,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            ) || "",
          ).trim();
          const val = evalExpr(
            node.params.value,
            ctx,
            runStateRef.current.objects,
            runStateRef.current.velocities,
            objId,
          );
          if (key) {
            runStateRef.current.globalRAM[key] = val;
          }
          await runNext("out");
          break;
        }

        case "action_load_ram": {
          const key = String(
            evalExpr(
              node.params.key,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            ) || "",
          ).trim();
          const targetVarStr = String(node.params.targetVar || "").trim();
          if (key && targetVarStr) {
            const val = runStateRef.current.globalRAM[key];
            if (val !== undefined && val !== null) {
              if (targetVarStr.startsWith("g."))
                ctx.g[targetVarStr.substring(2)] = val;
              else ctx.l[targetVarStr.substring(2)] = val;
            }
          }
          await runNext("out");
          break;
        }

        case "action_save_storage": {
          const key = String(
            evalExpr(
              node.params.key,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            ) || "",
          ).trim();
          const val = evalExpr(
            node.params.value,
            ctx,
            runStateRef.current.objects,
            runStateRef.current.velocities,
            objId,
          );
          if (key) {
            try {
              const prefix = (runStateRef.current as any).storagePrefix || "applet-game:default:";
              localStorage.setItem(`${prefix}${key}`, JSON.stringify(val));
            } catch (e) {}
          }
          await runNext("out");
          break;
        }

        case "action_load_storage": {
          const key = String(
            evalExpr(
              node.params.key,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            ) || "",
          ).trim();
          const targetVarStr = String(node.params.targetVar || "").trim();
          if (key && targetVarStr) {
            try {
              const prefix = (runStateRef.current as any).storagePrefix || "applet-game:default:";
              let saved = localStorage.getItem(`${prefix}${key}`);
              // One-time compatibility migration from visual-node legacy saves.
              if (saved === null) {
                saved = localStorage.getItem(`ais_game_${key}`) ?? localStorage.getItem(`game_${key}`);
                if (saved !== null) localStorage.setItem(`${prefix}${key}`, saved);
              }
              if (saved !== null) {
                const val = JSON.parse(saved);
                if (targetVarStr.startsWith("g."))
                  ctx.g[targetVarStr.substring(2)] = val;
                else ctx.l[targetVarStr.substring(2)] = val;
              }
            } catch (e) {}
          }
          await runNext("out");
          break;
        }

        case "control_load_scene": {
          const targetSceneName = String(
            evalExpr(
              node.params.sceneName,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            ) || "",
          ).trim();
          // Queue the transition; applying it here used to mutate editor state
          // in the middle of a visual-script chain.
          if (!requestRuntimeSceneLoad(targetSceneName, `visual:${objId}`)) {
            throw new Error(`Scene '${targetSceneName}' not found`);
          }
          return;
        }

        case "control_wait": {
          const e_t = evalExpr(
            node.params.time,
            ctx,
            runStateRef.current.objects,
            runStateRef.current.velocities,
            objId,
          );
          const t = Number(e_t) || 0;
          await new Promise((r) => setTimeout(r, t * 1000));
          await runNext("out");
          break;
        }

        case "control_if_var":
          if (
            evalExpr(
              node.params.condition,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            )
          ) {
            await runNext("true");
          } else {
            await runNext("false");
          }
          break;

        case "control_if_col": {
          let isColliding = false;
          const targetNameStr = node.params.targetName;
          const objA = findObjRecursive(objId);
          if (objA) {
            const collA = objA.components?.find(
              (c) => c.type === "collision",
            );
            if (collA) {
              const others = filterAllObjs(
                (o) => o.name === targetNameStr && o.id !== objId,
              );
              for (const objB of others) {
                const collB = objB.components?.find(
                  (c) => c.type === "collision",
                );
                if (collB) {
                  const leftA =
                    objA.transform.x + collA.offsetX - collA.width / 2;
                  const rightA =
                    objA.transform.x + collA.offsetX + collA.width / 2;
                  const topA =
                    objA.transform.y + collA.offsetY - collA.height / 2;
                  const bottomA =
                    objA.transform.y + collA.offsetY + collA.height / 2;
                  const leftB =
                    objB.transform.x + collB.offsetX - collB.width / 2;
                  const rightB =
                    objB.transform.x + collB.offsetX + collB.width / 2;
                  const topB =
                    objB.transform.y + collB.offsetY - collB.height / 2;
                  const bottomB =
                    objB.transform.y + collB.offsetY + collB.height / 2;
                  if (
                    leftA <= rightB &&
                    rightA >= leftB &&
                    topA <= bottomB &&
                    bottomA >= topB
                  ) {
                    isColliding = true;
                    break;
                  }
                }
              }
            }
          }
          if (isColliding) {
            await runNext("true");
          } else {
            await runNext("false");
          }
          break;
        }

        case "control_repeat": {
          const timesVal =
            evalExpr(
              node.params.times,
              ctx,
              runStateRef.current.objects,
              runStateRef.current.velocities,
              objId,
            ) || 0;
          const times = Math.floor(Number(timesVal) || 0);
          for (let i = 0; i < times; i++) {
            if (runStateRef.current.isStopped) break;
            await runNext("loop");
            if (i % 10 === 0) await new Promise((r) => setTimeout(r, 0));
          }
          await runNext("out");
          break;
        }
      }
    } catch (err) {
      setDebugLogs((prev) => {
        const msg = `Logic Error [Obj ${objId.slice(0, 4)}]: ${
          err.message || String(err)
        }`;
        if (prev.slice(-5).some((l) => l.msg === msg)) {
          return prev;
        }
        return [...prev, { type: "error", msg }].slice(-50);
      });
      try {
        if (BLOCK_DEFS[node.type]?.outPins.includes("out")) {
          await runNext("out");
        } else if (BLOCK_DEFS[node.type]?.outPins.includes("false_out")) {
          await runNext("false_out");
        }
      } catch (safeErr) {}
    }
  };

  /**
   * executeScripts — trigger semua script yang match event.
   * - Code mode (Python-like): guna scriptEngine.runEvent
   * - Legacy node mode: guna runNode recursive
   *
   * @param eventType — jenis event ("event_run", "event_tick", dll)
   * @param targetObjId — kalau di-set, hanya execute script pada object ini
   * @param condition — filter callback untuk node events (legacy mode)
   */
  /**
   * Find object dalam tree by ID (recursive — support nested child, any depth).
   * SEBELUM ni hanya `runStateRef.current.objects.find` — ROOT SAHAJA,
   * jadi scripts yang target child (transform, set_opacity, destroy, dll) tak jalan.
   */
  const findObjRecursive = (id: string): any => {
    function search(objs: any[]): any {
      for (const o of objs) {
        if (o.id === id) return o;
        if (o.children && o.children.length > 0) {
          const found = search(o.children);
          if (found) return found;
        }
      }
      return null;
    }
    return search(runStateRef.current.objects);
  };

  /**
   * Filter SEMUA objects dalam tree (recursive — support nested child, any depth).
   * Untuk collision check, name lookup, dll.
   */
  const filterAllObjs = (predicate: (o: any) => boolean): any[] => {
    const result: any[] = [];
    function traverse(objs: any[]) {
      for (const o of objs) {
        if (predicate(o)) result.push(o);
        if (o.children && o.children.length > 0) traverse(o.children);
      }
    }
    traverse(runStateRef.current.objects);
    return result;
  };

  /**
   * PR3 — `codeModeDispatch` is the editor's bridge to the kernel's
   * `executeEventDispatch`. It calls the same dispatch function any host
   * consumes — the editor and the standalone web export now share this
   * code path. Scripts execute under the SAME `buildScriptContext`,
   * the SAME bytecache, the SAME builtin definitions.
   *
   * Visual-node (legacy) dispatch remains editor-only: `runOneScript`
   * handles those. The split lets the editor keep its non-code-mode
   * simulation (workspace for live in-editor debugging) while routing
   * the actual game logic through the kernel.
   */
  const codeModeDispatch = (eventType: string, targetName?: string, targetObjId?: string) => {
    const rs = runStateRef.current as any;
    const runtimeScenes = getRuntimeScenes();
    const scenes = runtimeScenes.map((s) => ({ id: s.id, name: s.name }));
    executeEventDispatch(
      rs,
      compileCacheRef.current as any,
      editorServices,
      {
        assets,
        animationClips: animationClips || [],
        scenes,
      },
      scriptTasksRef.current,
      {
        processCreatedObjects: () => {
          // The kernel's hook fires after this batch; per-script calls
          // also run processCreatedRuntimeObjects inline in runOneScript.
          // We invoke it once here for code-mode scripts the kernel ran.
          const createdIds: string[] = (rs as any).createdIds || [];
          if (!createdIds.length) return;
          (rs as any).createdIds = [];
          for (const id of createdIds) {
            if (!runStateRef.current.isStopped) executeScripts("event_load", id);
          }
        },
        applyPendingScene: () => {
          // PR4 — `pendingSceneRef` is set by the kernel on the shared
          // `RuntimeState` object. The editor's `applyPendingRuntimeSceneLoad`
          // (called after every `executeScripts` batch) picks it up via
          // `coreApplyPendingScene`. This post-hook is now a no-op — the
          // kernel writes into `rs.pendingSceneRef`, and the regular editor
          // lifecycle reads it from the same place.
        },
      },
      (yields) => {
        // Re-stamp yields with a scriptKey + objName so the editor's
        // bookkeeping (runningScripts dedup, debug console) keeps working.
        for (const y of yields) {
          scriptTasksRef.current.push({
            ...y,
            scriptKey: `kernel:${eventType}:${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            objName: "(kernel)",
          });
        }
      },
      eventType,
      targetName,
      targetObjId
    );
  };

  const executeScripts = (eventType, targetObjId?, condition?, targetName?: string) => {
    // CRASH SAFETY: Wrap ENTIRE body dalam try-catch supaya ANY error (Python bug,
    // undefined access, etc.) tak propagate up dan crash React event handlers atau
    // game loop. Errors dilog ke runtimeErrors (red panel) + console.
    try {
    processPendingScriptTasks();
    // Process scene streaming queue — preload/merge scenes setiap tick.
    processStreamQueue();
    // Guard: kalau objects undefined (sebelum handleRun init), exit silently.
    if (!runStateRef.current?.objects) return;
    // PERF: cache flattened allObjs dalam runStateRef. Sebelum ni setiap call
    // executeScripts buat recursive tree walk (O(n)) — bila multiple calls per
    // frame (event_tick + 2 collision events + 2 touch events = 5 calls), ia jadi
    // 5 × O(n) per frame. Sekarang: 1 walk per frame, cached invalidates bila
    // objects array reference berubah (setiap tick set runStateRef.current.objects
    // = nextObjects → cache automatically rebuild on next call).
    const rs = runStateRef.current as any;
    const objectsArr = rs.objects;
    let allObjs: any[];
    if (rs._flatObjsRef === objectsArr && rs._flatObjsCache) {
      allObjs = rs._flatObjsCache;
    } else {
      allObjs = [];
      const collect = (objs: any[]) => {
        for (const o of objs || []) {
          allObjs.push(o);
          if (o.children && o.children.length > 0) collect(o.children);
        }
      };
      collect(objectsArr);
      rs._flatObjsRef = objectsArr;
      rs._flatObjsCache = allObjs;
    }

    // For event_obj_touch: also fire scripts on OTHER objects whose event has a targetName filter.
    // This enables "trigger when ANY object named 'enemy' is touched" pattern.
    if (eventType === "event_obj_touch" && targetObjId) {
      const touchedObj = allObjs.find((o) => o.id === targetObjId);
      const touchedName = touchedObj?.name || "";

      // PR3 — Code-mode dispatch routes through the kernel.
      //
      // BUG FIX (OBJ_TOUCH NOT FIRING): Sebelum ni, codeModeDispatch dipanggil
      // dengan targetName="" (empty string). Bila user tulis:
      //   on obj_touch("down", "Node 1.left"):
      //       left = True
      // handler itu berada pada object Player (atau object lain), bukan pada
      // "Node 1.left" sendiri. Kernel hanya iterate touched object (Node 1.left),
      // jadi handler pada Player TIDAK dipanggil langsung.
      //
      // FIX: Dispatch DUA kali:
      //   1. Pada touched object (targetObjId) dengan targetName="" — untuk
      //      `on obj_touch():` dan `on obj_touch("down"):` TANPA targetName filter.
      //      Penting: kena pass "" (bukan touchedName) supaya kernel filter
      //      `if (targetName && !ev.targetName) return false` tak block
      //      no-targetName scripts pada touched object.
      //   2. Pada SEMUA objects dengan touchedName — untuk
      //      `on obj_touch("down", "Node 1.left"):` yang duduk pada object
      //      LAIN (contoh: Player script watching untuk button touches).
      codeModeDispatch(eventType, "", targetObjId);
      // Second dispatch: iterate SEMUA objects (targetObjId=undefined) dengan
      // touchedName — kernel akan filter gunakan matchEventArg (targetName
      // dalam event def mesti match touchedName OR "*").
      codeModeDispatch(eventType, touchedName, undefined);

      // First: fire visual-node scripts on the touched object itself
      allObjs.forEach((obj) => {
        if (targetObjId && obj.id !== targetObjId) return;
        const scripts =
          (obj.components?.filter(
            (c) => c.type === "script" && c.useCode !== true,
          )) || [];
        scripts.forEach((script) => {
          runOneScript(obj, script, eventType, targetObjId, condition, touchedName);
        });
      });
      // Second: fire visual-node scripts on OTHER objects whose on obj_touch(...)
      // has a targetName matching the touched object's name (or "*").
      allObjs.forEach((obj) => {
        if (obj.id === targetObjId) return;  // skip the touched obj
        const scripts =
          (obj.components?.filter(
            (c) => c.type === "script" && c.useCode !== true,
          )) || [];
        scripts.forEach((script) => {
          runOneScript(obj, script, eventType, targetObjId, condition, touchedName);
        });
      });
      // One safe scene transition after every script in this event had a chance
      // to run. `isChangingScene` prevents recursive flush during scene_exit.
      applyPendingRuntimeSceneLoad();
      return;
    }
    // PERF: subscribed-events cache. Bila scripts tak subscribe kepada event ini
    // (e.g. event_collision_enter bila tiada collision scripts), skip the entire
    // forEach loop. Cache invalidates bila objects array reference berubah.
    //
    // FIX: Previously, the cache rebuilt EVERY FRAME because `objectsArr` was
    // a new array reference from the physics tick's `.map()`. Now we use a
    // version counter instead — only rebuild when the STRUCTURE changes
    // (objects added/removed/modified), not when positions change.
    let subbed = rs._subscribedEvents as Map<string, boolean> | undefined;
    // Compute a cheap structural hash: count of objects + sum of code lengths.
    // If this hasn't changed, the cache is still valid.
    let structHash = allObjs.length;
    for (let i = 0; i < allObjs.length; i++) {
      const o = allObjs[i];
      if (o.components) {
        for (let j = 0; j < o.components.length; j++) {
          const c = o.components[j];
          if (c.type === "script" && c.code) structHash += c.code.length;
        }
      }
    }
    if (!subbed || rs._subscribedEventsHash !== structHash) {
      subbed = new Map<string, boolean>();
      rs._subscribedEventsHash = structHash;
      rs._subscribedEvents = subbed;
      for (const o of allObjs) {
        const comps = o.components;
        if (!comps) continue;
        for (let i = 0; i < comps.length; i++) {
          const c = comps[i];
          if (c.type !== "script") continue;
          // Code mode: parse event names dari `on EVENT_NAME(...)` patterns.
          if (c.useCode && c.code) {
            const matches = c.code.matchAll(/\bon\s+(event_[a-z_]+|tick|run|load|key|screen_touch|obj_touch|collision_[a-z]+|animation_finish|scene_[a-z]+|pause|resume|stop)\b/g);
            for (const m of matches) {
              let evt = m[1];
              if (evt === "tick") evt = "event_tick";
              else if (evt === "run") evt = "event_run";
              else if (evt === "load") evt = "event_load";
              else if (evt === "key") evt = "event_key";
              else if (!evt.startsWith("event_")) evt = "event_" + evt;
              subbed.set(evt, true);
            }
          } else if (c.nodes) {
            // Legacy node mode: each node type IS the event name.
            for (const n of c.nodes) {
              if (n && n.type) subbed.set(n.type, true);
            }
          }
        }
      }
    }
    if (!subbed.has(eventType)) {
      applyPendingRuntimeSceneLoad();
      return;
    }
    // PR3 — Code-mode scripts dispatch through the shared kernel for 1:1
    // parity with the standalone web export. `executeEventDispatch` (from
    // `@/lib/runtime-core`) iterates over all matching objects, compiles+
    // caches scripts with the SAME FNV-hash key as the editor's cache,
    // and dispatches via the SAME bytecache+tree-walker fallback.
    // `editorServices` is our `RuntimeServices` host bridge (built above).
    codeModeDispatch(eventType, targetName, targetObjId);

    // Visual-node (legacy) scripts stay editor-only. `runOneScript` returns
    // early for code-mode scripts (handled by the kernel above); legacy
    // nodes still walk their graph + run `runNode`.
    allObjs.forEach((obj) => {
      if (targetObjId && obj.id !== targetObjId) return;
      const scripts =
        (obj.components?.filter(
          (c) => c.type === "script" && c.useCode !== true,
        )) || [];
      scripts.forEach((script) => {
        runOneScript(obj, script, eventType, targetObjId, condition, targetName);
      });
    });
    applyPendingRuntimeSceneLoad();
    } catch (execErr) {
      // Catch ALL errors dari script execution. Log ke runtimeErrors supaya
      // user nampak red panel, + console untuk debugging. JANGAN rethrow.
      const rawMsg = `Script execution failed (${eventType}): ${execErr?.message || String(execErr)}`;
      console.error("[executeScripts]", rawMsg, execErr);
      try {
        if (!(runStateRef.current as any).runtimeErrors) {
          (runStateRef.current as any).runtimeErrors = [];
        }

        // FIX (PYTHON ERRORS): Map raw JS error ke Python-style message.
        // Tambah tip dinamik (e.g. "Use `=` for assignment, `==` for comparison").
        let friendlyMsg = rawMsg;
        try {
          const tip = suggestFix(execErr?.message || "");
          if (tip) {
            friendlyMsg = `${rawMsg}\n  Tip: ${tip}`;
          }
        } catch {}

        const key = `execScripts:${friendlyMsg}`.replace(/\s+/g, " ").trim().toLowerCase();
        const now = performance.now();
        const existing = (runStateRef.current as any).runtimeErrors.find((e: any) => e.key === key);
        if (existing) {
          existing.count++;
          existing.time = now;
        } else {
          (runStateRef.current as any).runtimeErrors.push({
            type: "error", msg: friendlyMsg, time: now, count: 1, key,
          });
          // FIX (CRASH CONTAINMENT — ERROR CAP): Without a cap, a tick handler
          // that throws every frame (60x/sec) grows runtimeErrors unbounded.
          // After ~1 minute = 3600 entries, React state sync (`setRuntimeErrors`)
          // takes >100ms per tick → engine freeze. Cap at 20 unique errors —
          // enough to debug, small enough to never freeze React.
          const errs = (runStateRef.current as any).runtimeErrors;
          if (errs.length > 20) {
            // Keep newest 20 (slice from end).
            (runStateRef.current as any).runtimeErrors = errs.slice(-20);
          }
        }
      } catch {}
    }
  };

  /** Run one script (code or legacy) on one object. Extracted for clarity. */
  // Parse cache + bytecode compile cache — elak re-parse/re-compile setiap frame.
  // FIX BUG: Sebelum ni cache key guna `code.slice(0, 50)` + length sahaja.
  // Bila user edit `smooth=0` → `smooth=5` di TENGAH code (panjang sama, first 50 chars sama),
  // cache key sama → STALE bytecode dihidangkan! Smooth=0 masih jalan!
  // Sekarang: hash FULL code string supaya sebarang perubahan detect.
  const compileCacheRef = useRef<Map<string, { program: Program; userFunctions: any; compiled: CompiledProgram }>>(new Map());
  const scriptTasksRef = useRef<Array<BytecodeYield & { scriptKey: string; objName: string }>>([]);
  const streamAssetTasksRef = useRef<Map<string, {
    sessionId: string;
    total: number;
    completed: number;
    done: boolean;
  }>>(new Map());

  const clearScriptKeyIfNoPending = (scriptKey: string) => {
    if (!scriptTasksRef.current.some((t) => t.scriptKey === scriptKey)) {
      runStateRef.current.runningScripts.delete(scriptKey);
    }
  };

  const cleanupDestroyedRuntimeObjects = () => {
    const destroyedIds = new Set<string>();
    const traverse = (arr: any[]): any[] => {
      return (arr || []).filter((o) => {
        if (o._destroyed) {
          destroyedIds.add(o.id);
          const markChildren = (children: any[]) => {
            for (const c of children || []) {
              destroyedIds.add(c.id);
              markChildren(c.children || []);
            }
          };
          markChildren(o.children || []);
          return false;
        }
        if (o.children && o.children.length > 0) o.children = traverse(o.children);
        return true;
      });
    };
    const survivors = traverse(runStateRef.current.objects);
    if (destroyedIds.size > 0) {
      runStateRef.current.objects = survivors;
      runStateRef.current.velocities = runStateRef.current.velocities.filter((v) => !destroyedIds.has(v.id));
      setRunObjects([...runStateRef.current.objects]);
    }
  };

  // ===== Runtime scene lifecycle =================================================
  // Scene switching must never write into editor `objects`, `variables`, or
  // `activeSceneId`. The old code had three divergent loaders and each mutated
  // editor state while Play was active. A run now owns an immutable scene
  // registry plus one deferred request applied after the current event batch.
  const getRuntimeScenes = (): ScriptRunnerScene[] => {
    const rs = runStateRef.current as any;
    return Array.isArray(rs.runtimeScenes) && rs.runtimeScenes.length > 0
      ? rs.runtimeScenes
      : scenes;
  };

  /** Resolve scene references through the shared, independently tested core. */
  const resolveRuntimeScene = (reference: string): ScriptRunnerScene | null => {
    const result = resolveRuntimeSceneReference(getRuntimeScenes(), reference);
    if (result.ok) return result.scene;
    if (result.reason === "ambiguous") {
      setDebugLogs((prev) => [...prev, {
        type: "error",
        msg: `load_scene("${String(reference || "").trim()}") is ambiguous; use a unique scene name or its scene ID.`,
      }].slice(-50));
    }
    return null;
  };

  const setRuntimeLocale = (requestedLocale: string, refresh = true): string => {
    const rs = runStateRef.current as any;
    const normalizedLocalization = normalizeGameLocalization(rs.localization || localization);
    rs.localization = normalizedLocalization;
    const resolved = resolveGameLocale(normalizedLocalization, requestedLocale);
    rs.activeLocale = resolved;
    rs.globals = rs.globals || {};
    rs.globals.locale = resolved;
    rs.globals.language = resolved;
    if (refresh && rs.objects) setRunObjects([...rs.objects]);
    return resolved;
  };

  /** Queue a request only; the actual replacement happens after the event. */
  const requestRuntimeSceneLoad = (reference: string, _requestedBy?: string): boolean => {
    // PR4 — Set state.pendingSceneRef (directly on the runState) so the
    // shared `coreApplyPendingScene` picks it up. The editor previously
    // used its own `pendingSceneLoad: { target, requestedBy }` slot — a
    // different shape from the kernel's `pendingSceneRef: string | null`.
    // This divergence is now removed.
    const target = resolveRuntimeScene(reference);
    if (!target) {
      setDebugLogs((prev) => [...prev, {
        type: "error",
        msg: `Scene "${String(reference || "").trim()}" was not found. load_scene accepts a scene name or ID.`,
      }].slice(-50));
      return false;
    }
    (runStateRef.current as any).pendingSceneRef = target.id;
    return true;
  };

  const applyPendingRuntimeSceneLoad = (): boolean => {
    const rs = runStateRef.current as any;
    // PR4a — The kernel's `coreApplyPendingScene` reads `state.scenes`
    // (the immutable scene registry) + `state.pendingSceneRef`. The editor's
    // runState uses `runtimeScenes` for the registry and historically used
    // its own `pendingSceneLoad` slot. Bridge both to kernel field names.
    if (!rs.scenes) rs.scenes = getRuntimeScenes();
    if (!rs.pendingSceneRef) return false;
    // Delegate to the shared kernel's scene-transition implementation.
    // `sceneControllerOps.executeEvent` routes through the kernel's
    // `executeEventDispatch` (PR3) for code-mode scripts; `setTimeout(0)`
    // fires the enter events after React mounts the new object tree.
    coreApplyPendingScene(rs, editorServices, {
      executeEvent: (eventType: string, targetName?: string, targetObjId?: string) => {
        if (eventType === "event_scene_exit") {
          // Fire scene_exit synchronously (same as web export).
          // The kernel's applyPendingScene fires this inline.
          codeModeDispatch("event_scene_exit");
          // Also fire visual-node scripts for scene_exit.
          const allObjs = rs.objects ? flatten(rs.objects) : [];
          for (const obj of allObjs) {
            const scripts = obj.components?.filter(
              (c) => c.type === "script" && c.useCode !== true,
            ) || [];
            for (const script of scripts) {
              runOneScript(obj, script, "event_scene_exit", undefined, undefined, undefined);
            }
          }
        }
        if (eventType === "event_load") {
          // Defer load + enter so React can mount the new objects first.
          // This matches the previous editor behavior (setTimeout(0)).
          setTimeout(() => {
            if (rs.isStopped) return;
            codeModeDispatch("event_load");
            codeModeDispatch("event_scene_enter");
          }, 0);
        }
      },
      render: () => {
        // The kernel calls this after instantiating the new scene.
        // The editor must sync objects into React state.
        setRunObjects([...rs.objects]);
        // Scene-local state resets (mirror previous editor behavior).
        rs.camera.x = 0;
        rs.camera.y = 0;
        rs.camera.targetId = null;
        rs.runningScripts?.clear?.();
        scriptTasksRef.current = [];
        setRuntimeLocale(rs.activeLocale || "", false);
        // Sync kernel-set scene id to editor's aliases.
        rs._activeSceneId = rs.activeSceneId;
        if (rs.globals) {
          rs.globals._active_scene_id = rs.activeSceneId;
          const sceneName = getRuntimeScenes().find((s) => s.id === rs.activeSceneId)?.name ?? "";
          rs.globals._active_scene_name = sceneName;
        }
      },
    });
    return true;
  };

  const processCreatedRuntimeObjects = (ctx: any) => {
    const ids: string[] = ctx?.createdIds || [];
    if (!ids.length) return;
    ctx.createdIds = [];
    for (const id of ids) {
      if (!runStateRef.current.isStopped) executeScripts("event_load", id);
    }
  };

  /** Collect actual image/audio URLs referenced by a scene (including children). */
  const collectScenePreloadUrls = (scene: ScriptRunnerScene): string[] => {
    const urls = new Set<string>();
    const add = (value: any) => {
      if (typeof value === "string" && value.trim()) urls.add(value);
    };
    const visit = (nodes: any[]) => {
      for (const object of nodes || []) {
        for (const component of object.components || []) {
          if (component.type === "sprite") add(component.assetUrl);
          if (component.type === "animation") {
            for (const frame of component.frames || []) add(frame);
            const clip = animationClips.find((entry: any) =>
              entry.id === component.clipId || entry.name === component.clipId || entry.name === component.clipName,
            );
            // Sprite-sheet clip: preload url sheet sekali sahaja (frames
            // kongsi image yang sama — jimat memori).
            if (clip?.sheetAssetId) add(assets.find((asset) => asset.id === clip.sheetAssetId)?.url);
            for (const frameId of clip?.frameAssetIds || []) add(assets.find((asset) => asset.id === frameId)?.url);
          }
        }
        visit(object.children || []);
      }
    };
    visit(scene.objects || []);
    return [...urls];
  };

  /** Begin a real browser preload instead of a fake frame-count progress bar. */
  const beginScenePreload = (key: string, scene: ScriptRunnerScene, sessionId: string) => {
    const urls = collectScenePreloadUrls(scene);
    const task = { sessionId, total: urls.length, completed: 0, done: urls.length === 0 };
    streamAssetTasksRef.current.set(key, task);
    if (task.done || typeof window === "undefined") {
      task.done = true;
      return task;
    }

    for (const url of urls) {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        task.completed += 1;
        if (task.completed >= task.total) task.done = true;
      };
      // Never let one corrupted/remote asset leave the loading screen hanging.
      const timeout = window.setTimeout(finish, 8000);
      const done = () => {
        window.clearTimeout(timeout);
        finish();
      };
      const isAudio = /^data:audio/i.test(url) || /\.(mp3|ogg|wav|m4a|aac|flac)(?:[?#].*)?$/i.test(url);
      try {
        if (isAudio && typeof Audio !== "undefined") {
          const audio = new Audio();
          audio.preload = "auto";
          audio.addEventListener("canplaythrough", done, { once: true });
          audio.addEventListener("loadeddata", done, { once: true });
          audio.addEventListener("error", done, { once: true });
          audio.src = url;
          audio.load();
        } else if (typeof Image !== "undefined") {
          const image = new Image();
          image.onload = done;
          image.onerror = done;
          image.src = url;
        } else {
          done();
        }
      } catch {
        done();
      }
    }
    return task;
  };

  /**
   * processStreamQueue preloads actual scene texture/audio URLs. `stream_scene`
   * is now a real readiness operation; progress reflects completed assets rather
   * than an arbitrary +0.08 value every frame.
   */
  const processStreamQueue = () => {
    // PHASE-2 (LOOP UNIFICATION): the queue iteration, loading-progress
    // bookkeeping and completion-signal firing now live ONCE in the shared
    // `runtime-core/streamQueue.ts` (used by the standalone web export too).
    // This adapter only supplies the host-specific pieces: the scene
    // resolver, the REAL asset preloader (progress 0..1) and the debug-log
    // sink. The MERGE pipeline moved to the kernel's dedicated
    // `processStreamMerges` step (GameEngineApp buildStepOps) — the shared
    // `processStreamMergesInState` is drain-and-clear, so nothing can
    // double-fire or double-merge.
    const rs = runStateRef.current as any;
    const sessionId = String(rs.streamSessionId || "legacy");
    processStreamQueueInState(
      rs,
      (name: string) => {
        const targetScene = resolveRuntimeScene(name);
        return targetScene ? { ok: true as const, scene: targetScene } : { ok: false as const };
      },
      (name: string, scene: any) => {
        let task = streamAssetTasksRef.current.get(name);
        if (!task || task.sessionId !== sessionId) task = beginScenePreload(name, scene, sessionId);
        const progress = task.total > 0 ? Math.min(1, task.completed / task.total) : 1;
        if (task.done || progress >= 1) streamAssetTasksRef.current.delete(name);
        return progress;
      },
      (eventName: string) => executeScripts(eventName),
      (msg: string) =>
        setDebugLogs((prev) => [...prev, { type: "error", msg }].slice(-50))
    );
  };

  const processPendingScriptTasks = () => {
    // PR4 — Delegate bytecode-yield resumption to the shared kernel.
    // The kernel's `resumeScriptTasks` handles all the logic (runBytecode,
    // yield handling, loadSceneTarget plumbing, error logging). The editor's
    // extra bookkeeping (scriptKey tracking for runningScripts dedup, objName
    // stamping for debug output) is applied after the kernel returns via a
    // thin wrapper.
    if (scriptTasksRef.current.length === 0) return;
    const now = performance.now();
    const prevSize = scriptTasksRef.current.length;
    resumeScriptTasks(
      scriptTasksRef.current,
      now,
      execBuiltinCall,
      // onLoadScene — writes to state.pendingSceneRef so the shared
      // scene-transition in applyPendingRuntimeSceneLoad picks it up.
      (target: string) => {
        (runStateRef.current as any).pendingSceneRef = target;
      },
      // onError — log to editor's debug console.
      (msg: string) => {
        setDebugLogs((prev) => [...prev, { type: "error", msg }].slice(-50));
      }
    );
    // The kernel mutated scriptTasksRef.current in-place (spliced resolved,
    // kept pending). No further bookkeeping needed — the kernel's filter
    // is authoritative.
  };
  const getCachedProgram = (scriptId: string, code: string) => {
    // PR3 — Defer to the shared kernel's program cache. Same FNV-1a hash
    // key scheme, same LRU eviction (>100 entries), same parse/extract/compile
    // pipeline. Before, the editor and the export runtime both had their OWN
    // copy of this code, meaning any compilation optimization only landed in
    // one place. Now both surfaces consume the kernel.
    return getOrCompileProgramById(compileCacheRef.current, scriptId, code);
  };

  // PR3 — Editor-side `RuntimeServices` for the kernel. The editor and the
  // web export now both drive their code-mode scripts through the SAME
  // `executeEventDispatch` from `@/lib/runtime-core/eventDispatcher`.
  // All builtins (`play_sound`, `set_camera_shake`, `set_locale`, ...) read
  // from this object — builtins are guaranteed identical because they share
  // the same library (`@/lib/scriptEngine.ts`).
  //
  // `editorServices` is rebuilt each render because it closes over the
  // latest `runStateRef`, `setDebugLogs`, and other React state. The kernel
  // doesn't read it after a dispatch completes, so a fresh object each
  // dispatch is safe.
  const editorServices: RuntimeServices = {
    log: (msg, level) => {
      const type = level === "error" ? "error" : "log";
      setDebugLogs((prev) => [...prev, { type, msg }].slice(-50));
    },
    // Audio callbacks — ported from runOneScript's ctx builder so the
    // kernel's code-mode dispatch and the legacy runOneScript execute
    // through the same audio registry.
    playSound: (id, vol) => {
      const rs = runStateRef.current as any;
      const stripExt = (n: string) => (n || "").replace(/\.[^/.]+$/, "");
      const idNoExt = stripExt(id);
      const asset =
        assets?.find(
          (a) =>
            a.id === id ||
            a.name === id ||
            stripExt(a.name) === id ||
            a.name === idNoExt,
        ) || null;
      const assetUrl = asset?.url || id;
      if (!assetUrl) return;
      const v = Number(vol);
      try {
        const audio = new Audio(String(assetUrl));
        if (!isNaN(v)) audio.volume = Math.max(0, Math.min(1, v));
        audio.play().catch(() => {});
        if (!rs.audioElements) rs.audioElements = {};
        const reg = rs.audioElements as Record<string, HTMLAudioElement[]>;
        const keys = new Set<string>();
        if (asset) {
          keys.add(asset.id);
          keys.add(asset.name);
          keys.add(stripExt(asset.name));
        } else {
          keys.add(id);
          keys.add(idNoExt);
        }
        for (const k of keys) {
          if (!reg[k]) reg[k] = [];
          reg[k].push(audio);
        }
        audio.addEventListener("ended", () => {
          for (const k of keys) {
            const arr = reg[k];
            if (!arr) continue;
            const idx = arr.indexOf(audio);
            if (idx >= 0) arr.splice(idx, 1);
            if (arr.length === 0) delete reg[k];
          }
        });
      } catch {}
    },
    stopSound: (id) => {
      const reg = (runStateRef.current as any).audioElements as
        | Record<string, HTMLAudioElement[]>
        | undefined;
      if (!reg) return;
      const stripExt = (n: string) => (n || "").replace(/\.[^/.]+$/, "");
      const seen = new Set<HTMLAudioElement>();
      for (const k of [id, stripExt(id)]) {
        const arr = reg[k];
        if (!arr) continue;
        for (const a of arr) {
          if (seen.has(a)) continue;
          seen.add(a);
          try {
            a.pause();
            a.currentTime = 0;
          } catch {}
        }
        delete reg[k];
      }
    },
    pauseSound: (id) => {
      const reg = (runStateRef.current as any).audioElements as
        | Record<string, HTMLAudioElement[]>
        | undefined;
      if (!reg) return;
      const stripExt = (n: string) => (n || "").replace(/\.[^/.]+$/, "");
      const seen = new Set<HTMLAudioElement>();
      for (const k of [id, stripExt(id)]) {
        const arr = reg[k];
        if (!arr) continue;
        for (const a of arr) {
          if (seen.has(a)) continue;
          seen.add(a);
          try {
            a.pause();
          } catch {}
        }
      }
    },
    resumeSound: (id) => {
      const reg = (runStateRef.current as any).audioElements as
        | Record<string, HTMLAudioElement[]>
        | undefined;
      if (!reg) return;
      const stripExt = (n: string) => (n || "").replace(/\.[^/.]+$/, "");
      const seen = new Set<HTMLAudioElement>();
      for (const k of [id, stripExt(id)]) {
        const arr = reg[k];
        if (!arr) continue;
        for (const a of arr) {
          if (seen.has(a)) continue;
          seen.add(a);
          try {
            if (a.paused && !a.ended) a.play().catch(() => {});
          } catch {}
        }
      }
    },
    setVolume: (id, vol) => {
      const reg = (runStateRef.current as any).audioElements as
        | Record<string, HTMLAudioElement[]>
        | undefined;
      if (!reg) return;
      const stripExt = (n: string) => (n || "").replace(/\.[^/.]+$/, "");
      const seen = new Set<HTMLAudioElement>();
      const v = Math.max(0, Math.min(1, Number(vol) || 0));
      for (const k of [id, stripExt(id)]) {
        const arr = reg[k];
        if (!arr) continue;
        for (const a of arr) {
          if (seen.has(a)) continue;
          seen.add(a);
          try {
            a.volume = v;
          } catch {}
        }
      }
    },
    loopSound: (id, loop) => {
      const reg = (runStateRef.current as any).audioElements as
        | Record<string, HTMLAudioElement[]>
        | undefined;
      if (!reg) return;
      const stripExt = (n: string) => (n || "").replace(/\.[^/.]+$/, "");
      const seen = new Set<HTMLAudioElement>();
      for (const k of [id, stripExt(id)]) {
        const arr = reg[k];
        if (!arr) continue;
        for (const a of arr) {
          if (seen.has(a)) continue;
          seen.add(a);
          try {
            a.loop = !!loop;
          } catch {}
        }
      }
    },
    setCameraShake: (intensity, durationMs) => {
      const rs = runStateRef.current as any;
      if (!rs.cameraShake) rs.cameraShake = { intensity: 0, until: 0 };
      rs.cameraShake.intensity = intensity;
      rs.cameraShake.until = performance.now() + durationMs;
    },
    resolveSetLocale: (locale) => setRuntimeLocale(locale),
    setResolutionMode: (mode) => {
      if (!setResolutionMode || (mode !== "landscape" && mode !== "portrait")) return false;
      setResolutionMode(mode);
      return true;
    },
    translate: (key, fallback, variables) => {
      const rs = runStateRef.current as any;
      const loc = normalizeGameLocalization(rs.localization || localization);
      rs.localization = loc;
      return translateGameText(loc, key, rs.activeLocale, fallback, variables);
    },
    now: () => performance.now(),
    requestFrame: (cb) =>
      typeof window !== "undefined" ? window.requestAnimationFrame((t) => cb(t)) : 0,
    cancelFrame: (id) => {
      if (typeof window !== "undefined") window.cancelAnimationFrame(id);
    },
    // PR3 note: the editor has no separate render layer (its rendering is
    // driven by React). We invoke setRunObjects(...) for state reflection;
    // any per-frame render trigger is handled by GameEngineApp's existing
    // RAF loop. So renderTick is a no-op here.
    renderTick: () => undefined,
  };

  const runOneScript = (obj: any, script: any, eventType: string, targetObjId?: string, condition?: any, targetName?: string) => {
    // === CODE MODE (Python-like) ===
    if (script.useCode && script.code && script.code.trim()) {
      // BUG FIX: Sebelum ni, scriptKey = `${obj.id}_${script.id}_code_${eventType}`.
      // Ini bermaksud bila user tekan kanan (event_screen_touch down), script yield
      // (wait) → runningScripts.add(scriptKey). Bila user tekan kiri pula,
      // executeScripts("event_screen_touch") dipanggil lagi → runOneScript check
      // runningScripts.has(scriptKey) → TRUE (sebab same key!) → return awal.
      // AKIBAT: SEMUA event screen_touch seterusnya di-SKIP sampai wait() selesai.
      // Itulah sebab "kena habis wait baru touch kanan kiri boleh detect".
      //
      // FIX: Tambah unique instance counter supaya setiap event fire dapat key
      // sendiri. Tick events (per frame) tetap di-skip bila masih running sebab
      // kita tak nak 60 tick scripts running serentak. Tapi touch/key events
      // boleh fire berulang — user expect setiap tekanan diterima.
      //
      // Strategi:
      // - Tick events: kekal dedup dengan same key (elak 60 concurrent scripts)
      // - Touch/key/joystick/collision/animation events: unique key per fire
      //   supaya user boleh trigger semula walaupun script sebelum masih running.
      const isTickLike = eventType === "event_tick";
      const scriptKey = isTickLike
        ? `${obj.id}_${script.id}_code_${eventType}`
        : `${obj.id}_${script.id}_code_${eventType}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      if (runStateRef.current.runningScripts.has(scriptKey)) return;
      runStateRef.current.runningScripts.add(scriptKey);
      let yielded = false;

      try {
        // GUNA CACHE — elak re-parse setiap frame. Penting untuk script panjang.
        const { program, userFunctions, compiled } = getCachedProgram(script.id, script.code);
        const runtimeState: any = runStateRef.current;
        const runtimeLocalization = normalizeGameLocalization(runtimeState.localization || localization);
        runtimeState.localization = runtimeLocalization;
        const ctx = {
          globals: runStateRef.current.globals,
          locals: runStateRef.current.locals[obj.id] || {},
          objects: runStateRef.current.objects,
          inactiveObjects: runStateRef.current.inactiveObjects,
          velocities: runStateRef.current.velocities,
          objId: obj.id,
          camera: runStateRef.current.camera,
          globalRAM: runStateRef.current.globalRAM || {},
          storagePrefix: runtimeState.storagePrefix,
          assets: assets,
          animationClips: animationClips,
          scenes: getRuntimeScenes().map((scene) => ({ id: scene.id, name: scene.name })),
          _activeSceneId: runtimeState.activeSceneId || "",
          loadSceneTarget: null as string | null,
          // Share streaming state with the RunState. Previously stream_scene()
          // only changed a throwaway per-script context, so nothing ever loaded.
          streamSceneQueue: runtimeState.streamSceneQueue || (runtimeState.streamSceneQueue = []),
          loadingProgress: runtimeState.loadingProgress || (runtimeState.loadingProgress = {}),
          streamCompleted: runtimeState.streamCompleted || (runtimeState.streamCompleted = []),
          localization: runtimeLocalization,
          activeLocale: runtimeState.activeLocale || setRuntimeLocale(runtimeLocalization.defaultLocale, false),
          setLocale: (locale: string) => setRuntimeLocale(locale),
          setResolutionMode: (mode: "landscape" | "portrait") => {
            if (!setResolutionMode || (mode !== "landscape" && mode !== "portrait")) return false;
            setResolutionMode(mode);
            return true;
          },
          translate: (key: string, fallback?: string, variables?: Record<string, unknown>) =>
            translateGameText(runtimeState.localization, key, runtimeState.activeLocale, fallback, variables),
          waitUntil: 0,
          functions: userFunctions,
          allLocals: runStateRef.current.locals,
          // FIX: reference SAME object dari runStateRef, bukan create new.
          typewriters: (runStateRef.current as any).typewriters,
          cameraShake: (runStateRef.current as any).cameraShake,
          debugVars: (runStateRef.current as any).debugVars,
          // ERROR REPORTER — wire runtime errors + suggestion lists from runStateRef.
          // Persistent across script executions so user sees all errors during a Run.
          runtimeErrors: (runStateRef.current as any).runtimeErrors,
          _allObjectNames: (runStateRef.current as any)._allObjectNames,
          _allSoundNames: (runStateRef.current as any)._allSoundNames,
          // Callback supaya camera_shake() writes directly ke runStateRef (persistent).
          // Sebelum ni, ctx.cameraShake create new object kalau undefined → state hilang.
          setCameraShake: (intensity: number, durationMs: number) => {
            if (!(runStateRef.current as any).cameraShake) {
              (runStateRef.current as any).cameraShake = { intensity: 0, until: 0 };
            }
            (runStateRef.current as any).cameraShake.intensity = intensity;
            (runStateRef.current as any).cameraShake.until = performance.now() + durationMs;
          },
          log: (msg: string, type: "log" | "error" = "log") => {
            setDebugLogs((prev) =>
              [...prev, { type, msg }].slice(-50),
            );
          },
          playSound: (id: string, vol: number) => {
            // FIX: previously dispatched a CustomEvent("play-sound") that NO listener
            // ever consumed — Python `play_sound()` was completely silent.
            // Now: mirror the visual-node path (action_play_sound, line ~377-388) —
            // resolve asset by id OR name, create HTMLAudioElement, push into the
            // runtime audio registry so stop/pause/resume/set_volume/loop can find it.
            //
            // SHORT-NAME SUPPORT: user boleh tulis `play_sound("music")` dan ia akan
            // match asset "music.mp3" / "music.ogg" / "music.wav" tanpa perlu tulis
            // extension. Standar()->standardize: id wins > exact name > name-no-ext.
            const stripExt = (n: string) => (n || "").replace(/\.[^/.]+$/, "");
            const idNoExt = stripExt(id);
            const assetUrl =
              assets?.find((a) => a.id === id || a.name === id || stripExt(a.name) === id || a.name === idNoExt)?.url || "";
            if (!assetUrl) {
              console.warn(`play_sound: asset "${id}" not found`);
              return;
            }
            // Use the canonical name (with extension) as the registry key so
            // stop/pause/resume/set_volume/loop can be invoked with EITHER short
            // or full name. We register under BOTH keys for safety.
            const asset = assets?.find((a) => a.url === assetUrl);
            const canonicalKeys = new Set<string>();
            if (asset) {
              canonicalKeys.add(asset.id);
              canonicalKeys.add(asset.name);
              canonicalKeys.add(stripExt(asset.name));
            } else {
              canonicalKeys.add(id);
              canonicalKeys.add(idNoExt);
            }
            try {
              const audio = new Audio(String(assetUrl));
              const v = Number(vol);
              if (!isNaN(v)) audio.volume = Math.max(0, Math.min(1, v));
              audio.play().catch((e) => console.error("play_sound error:", e));
              // Register under ALL canonical keys for stop/pause/resume/etc.
              if (!(runStateRef.current as any).audioElements) {
                (runStateRef.current as any).audioElements = {};
              }
              const reg = (runStateRef.current as any).audioElements as Record<string, HTMLAudioElement[]>;
              for (const key of canonicalKeys) {
                if (!reg[key]) reg[key] = [];
                reg[key].push(audio);
              }
              // Auto-clean on ended so the registry doesn't grow unbounded.
              audio.addEventListener("ended", () => {
                for (const key of canonicalKeys) {
                  const arr = reg[key];
                  if (!arr) continue;
                  const idx = arr.indexOf(audio);
                  if (idx >= 0) arr.splice(idx, 1);
                  if (arr.length === 0) delete reg[key];
                }
              });
            } catch (e) {
              console.error("play_sound exception:", e);
            }
          },
          // NEW: audio control APIs — backed by the registry above.
          // All accept short name (no extension) OR full name OR id.
          stopSound: (id: string) => {
            const reg = (runStateRef.current as any).audioElements as Record<string, HTMLAudioElement[]> | undefined;
            if (!reg) return;
            const stripExt = (n: string) => (n || "").replace(/\.[^/.]+$/, "");
            const keys = [id, stripExt(id)];
            const seen = new Set<HTMLAudioElement>();
            for (const k of keys) {
              const arr = reg[k];
              if (!arr) continue;
              for (const a of arr) {
                if (seen.has(a)) continue;
                seen.add(a);
                try { a.pause(); a.currentTime = 0; } catch {}
              }
              delete reg[k];
            }
          },
          pauseSound: (id: string) => {
            const reg = (runStateRef.current as any).audioElements as Record<string, HTMLAudioElement[]> | undefined;
            if (!reg) return;
            const stripExt = (n: string) => (n || "").replace(/\.[^/.]+$/, "");
            const keys = [id, stripExt(id)];
            const seen = new Set<HTMLAudioElement>();
            for (const k of keys) {
              const arr = reg[k];
              if (!arr) continue;
              for (const a of arr) {
                if (seen.has(a)) continue;
                seen.add(a);
                try { a.pause(); } catch {}
              }
            }
          },
          resumeSound: (id: string) => {
            const reg = (runStateRef.current as any).audioElements as Record<string, HTMLAudioElement[]> | undefined;
            if (!reg) return;
            const stripExt = (n: string) => (n || "").replace(/\.[^/.]+$/, "");
            const keys = [id, stripExt(id)];
            const seen = new Set<HTMLAudioElement>();
            for (const k of keys) {
              const arr = reg[k];
              if (!arr) continue;
              for (const a of arr) {
                if (seen.has(a)) continue;
                seen.add(a);
                try { if (a.paused && !a.ended) a.play().catch(() => {}); } catch {}
              }
            }
          },
          setVolume: (id: string, vol: number) => {
            const reg = (runStateRef.current as any).audioElements as Record<string, HTMLAudioElement[]> | undefined;
            if (!reg) return;
            const stripExt = (n: string) => (n || "").replace(/\.[^/.]+$/, "");
            const keys = [id, stripExt(id)];
            const seen = new Set<HTMLAudioElement>();
            const v = Math.max(0, Math.min(1, Number(vol) || 0));
            for (const k of keys) {
              const arr = reg[k];
              if (!arr) continue;
              for (const a of arr) {
                if (seen.has(a)) continue;
                seen.add(a);
                try { a.volume = v; } catch {}
              }
            }
          },
          loopSound: (id: string, loop: boolean) => {
            const reg = (runStateRef.current as any).audioElements as Record<string, HTMLAudioElement[]> | undefined;
            if (!reg) return;
            const stripExt = (n: string) => (n || "").replace(/\.[^/.]+$/, "");
            const keys = [id, stripExt(id)];
            const seen = new Set<HTMLAudioElement>();
            for (const k of keys) {
              const arr = reg[k];
              if (!arr) continue;
              for (const a of arr) {
                if (seen.has(a)) continue;
                seen.add(a);
                try { a.loop = !!loop; } catch {}
              }
            }
          },
        };
        let touchType: string | undefined;
        if (
          eventType === "event_screen_touch" ||
          eventType === "event_obj_touch"
        ) {
          touchType = (runStateRef.current.globals as any)._lastTouchType;
        } else if (eventType === "event_joystick") {
          // Supports: on joystick("joy1"):
          touchType = (runStateRef.current.globals as any)._lastJoystickName;
        } else if (eventType === "event_key") {
          // Supports: on key("down", "w"):
          touchType = (runStateRef.current.globals as any)._lastKeyType;
        } else if (eventType === "event_collision_enter" || eventType === "event_collision_stay" || eventType === "event_collision_exit") {
          // Supports: on collision_enter("ground"):
          touchType = targetName;
        } else if (
          eventType === "event_animation_finish" ||
          eventType === "event_ui_change" ||
          eventType === "event_ui_submit" ||
          eventType === "event_ui_focus" ||
          eventType === "event_ui_blur"
        ) {
          // Supports: on animation_finish("attack"): and on ui_change("Username"):
          touchType = targetName;
        }
        // BYTECODE PATH — now uses the same dynamic object resolver as tree-walker.
        // Fallback to tree-walker if VM throws, so user scripts don't hard-crash.
        try {
          const yields = runBytecodeEvent(compiled, eventType, ctx, touchType, targetName, execBuiltinCall);
          if (yields.length > 0) {
            yielded = true;
            scriptTasksRef.current.push(...yields.map((y) => ({ ...y, scriptKey, objName: obj.name })));
          }
        } catch (bytecodeErr) {
          runEvent(program, eventType, ctx, touchType, targetName);
        }
        processCreatedRuntimeObjects(ctx);

        // Handle destroy — recursive (collect semua _destroyed di mana-mana depth)
        const collectDestroyed = (objs: any[]): { destroyedIds: Set<string>, survivors: any[] } => {
          const destroyedIds = new Set<string>();
          function traverse(arr: any[]): any[] {
            return arr.filter(o => {
              if (o._destroyed) {
                destroyedIds.add(o.id);
                return false;
              }
              if (o.children && o.children.length > 0) {
                o.children = traverse(o.children);
              }
              return true;
            });
          }
          const survivors = traverse(objs);
          return { destroyedIds, survivors };
        };
        const allDestroyed = (() => {
          let found = false;
          function check(objs: any[]) {
            for (const o of objs) {
              if (o._destroyed) { found = true; return; }
              if (o.children) check(o.children);
            }
          }
          check(runStateRef.current.objects);
          return found;
        })();
        if (allDestroyed) {
          const { destroyedIds, survivors } = collectDestroyed(runStateRef.current.objects);
          runStateRef.current.objects = survivors;
          runStateRef.current.velocities =
            runStateRef.current.velocities.filter(
              (v) => !destroyedIds.has(v.id),
            );
          setRunObjects([...runStateRef.current.objects]);
        }

        // `load_scene()` is deferred until the whole event batch finishes.
        // This avoids old-scene scripts continuing against a half-replaced tree.
        if (ctx.loadSceneTarget) {
          requestRuntimeSceneLoad(ctx.loadSceneTarget, `code:${obj.id}`);
          ctx.loadSceneTarget = null;
        }
      } catch (err: any) {
        setDebugLogs((prev) => {
          const msg = `Code Error [${obj.name}]: ${
            err.message || String(err)
          }`;
          return [...prev, { type: "error", msg }].slice(-50);
        });
      } finally {
        if (!yielded) {
          clearScriptKeyIfNoPending(scriptKey);
        }
      }
      return; // Skip legacy node execution
    }

    // === LEGACY NODE MODE (visual script) ===
    const eventNodes = (script.nodes || []).filter(
      (n) => n.type === eventType && (!condition || condition(n)),
    );
    const legacyCtx = {
      g: runStateRef.current.globals,
      l: runStateRef.current.locals[obj.id] || {},
    };
    eventNodes.forEach((en) => {
      // BUG FIX: sama macam code mode — visual node scriptKey perlu unique
      // per event fire supaya touch/key events boleh re-trigger walaupun
      // instance sebelum masih running (e.g. wait() block).
      // Tick events kekal dedup (same key) untuk elak 60 concurrent scripts.
      const isTickLikeNode = en.eventType === "event_tick";
      const scriptKey = isTickLikeNode
        ? `${obj.id}_${en.id}`
        : `${obj.id}_${en.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      if (runStateRef.current.runningScripts.has(scriptKey)) return;
      runStateRef.current.runningScripts.add(scriptKey);
      const getNextNodes = (pin) => {
        return (script.wires || [])
          .filter((w) => w.fromNode === en.id && w.fromPin === pin)
          .map((w) => w.toNode);
      };
      const nextIds = getNextNodes("out");
      (async () => {
        for (const nid of nextIds) {
          if (runStateRef.current.isStopped) break;
          await runNode(nid, obj.id, script, legacyCtx);
        }
      })()
        .catch((err) => {
          setDebugLogs((prev) => {
            const msg = `Runtime Error [Obj ${obj.id.slice(0, 4)}]: ${
              err.message || String(err)
            }`;
            if (prev.slice(-5).some((l) => l.msg === msg)) {
              return prev;
            }
            return [...prev, { type: "error", msg }].slice(-50);
          });
        })
        .finally(() => {
          runStateRef.current.runningScripts.delete(scriptKey);
        });
    });
  };

  /** Clear compile cache — panggil bila start new run supaya pasti tak ada stale bytecode. */
  const clearCompileCache = () => {
    compileCacheRef.current.clear();
    scriptTasksRef.current = [];
    streamAssetTasksRef.current.clear();
  };

  return { runNode, executeScripts, clearCompileCache, scriptTasksRef, processPendingScriptTasks, processStreamQueue };
}
