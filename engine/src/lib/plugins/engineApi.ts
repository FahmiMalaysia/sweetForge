/**
 * Engine API — Implementation of PluginContext.
 *
 * Bina satu PluginContext untuk satu plugin. Context ni yang plugin guna
 * untuk register object types, scene modifiers, UI panels, dan subscribe
 * ke engine events.
 *
 * Registry orang ramai (global) — semua plugin kongsi:
 *   - objectTypeFactories: Map<typeName, factory>
 *   - sceneModifiers: Set<fn>
 *   - uiPanels: Map<panelId, panel>
 *   - scriptCommands: Map<name, handler>
 *   - eventSubscribers: Map<event, Set<handler>>
 *
 * PluginContext tiap plugin cuma wrapper yang masukkan registration ke
 * registry orang ramai dengan plugin-id tagging (untuk cleanup bila disable).
 */

import type {
  PluginActivateFn,
  PluginContext,
  PluginEvent,
  PluginEventHandler,
  PluginUIPanel,
  SceneModifierFn,
} from "./types";
import type { RenderObject } from "@/lib/types";

/* ============================================================================
 * Global registry — semua plugin kongsi
 * ============================================================================ */
export interface EngineStateSnapshot {
  getObjects(): RenderObject[];
  getScenes(): any[];
  getActiveSceneId(): string | null;
  getAssets(): any[];
}

/** Engine state provider — di-set oleh GameEngineApp bila dia mount. */
let engineStateProvider: EngineStateSnapshot | null = null;

/** Set engine state provider — dipanggil oleh editor component. */
export function setEngineStateProvider(provider: EngineStateSnapshot | null): void {
  engineStateProvider = provider;
}

/** Object type factories — registered by plugins. */
const objectTypeFactories = new Map<string, (props?: Record<string, any>) => Partial<RenderObject>>();

/** Scene modifiers — called when scene loads. */
const sceneModifiers = new Set<SceneModifierFn>();

/** UI panels — registered by plugins. */
const uiPanels = new Map<string, PluginUIPanel>();

/** Script commands — registered by plugins. */
const scriptCommands = new Map<string, (...args: any[]) => any>();

/** Event subscribers — keyed by event name. */
const eventSubscribers = new Map<PluginEvent, Set<PluginEventHandler>>();

/* ============================================================================
 * Tagging — track siapa (plugin mana) yang register apa, untuk cleanup
 * ============================================================================ */
interface PluginRegistrations {
  objectTypes: Set<string>;
  sceneModifiers: Set<SceneModifierFn>;
  uiPanels: Set<string>;
  scriptCommands: Set<string>;
  unsubscribers: Array<() => void>;
}
const pluginRegistrations = new Map<string, PluginRegistrations>();

function getPluginRegs(pluginId: string): PluginRegistrations {
  let r = pluginRegistrations.get(pluginId);
  if (!r) {
    r = { objectTypes: new Set(), sceneModifiers: new Set(), uiPanels: new Set(), scriptCommands: new Set(), unsubscribers: [] };
    pluginRegistrations.set(pluginId, r);
  }
  return r;
}

/* ============================================================================
 * Public API — untuk engine sendiri panggil (bukan plugin)
 * ============================================================================ */

/** Get all registered object type factories. */
export function getObjectTypeFactories(): Map<string, (props?: Record<string, any>) => Partial<RenderObject>> {
  return objectTypeFactories;
}

/** Get all scene modifiers. */
export function getSceneModifiers(): Set<SceneModifierFn> {
  return sceneModifiers;
}

/** Get all UI panels registered by plugins. */
export function getUIPanels(): Map<string, PluginUIPanel> {
  return uiPanels;
}

/** Get all script commands registered by plugins. */
export function getScriptCommands(): Map<string, (...args: any[]) => any> {
  return scriptCommands;
}

/** Emit event ke semua subscribers (dipanggil oleh engine). */
export function emitPluginEvent(event: PluginEvent, data?: any): void {
  const subs = eventSubscribers.get(event);
  if (!subs) return;
  for (const handler of subs) {
    try {
      handler(data);
    } catch (err) {
      console.error(`[plugin:${event}] handler error:`, err);
    }
  }
}

/* ============================================================================
 * Cleanup — buang semua registration satu plugin
 * ============================================================================ */
/** Remove semua registration yang dibuat oleh plugin ini. Dipanggil bila
 *  plugin di-disable atau uninstall. */
export function cleanupPluginRegistrations(pluginId: string): void {
  const regs = pluginRegistrations.get(pluginId);
  if (!regs) return;

  // Panggil unsubscribe functions
  for (const unsub of regs.unsubscribers) {
    try { unsub(); } catch {}
  }
  // Buang object types
  for (const typeName of regs.objectTypes) objectTypeFactories.delete(typeName);
  // Buang scene modifiers
  for (const mod of regs.sceneModifiers) sceneModifiers.delete(mod);
  // Buang UI panels
  for (const panelId of regs.uiPanels) uiPanels.delete(panelId);
  // Buang script commands
  for (const cmdName of regs.scriptCommands) scriptCommands.delete(cmdName);

  // Buang dari semua event subscribers
  for (const [event, handlers] of eventSubscribers.entries()) {
    // Kena filter — kita tak track siapa subscribe apa, jadi kita assume
    // cleanup function handler dah handle. Tapi kita tetap track
    // unsubscribers (yang mana handler subscription).
  }

  pluginRegistrations.delete(pluginId);
}

/* ============================================================================
 * Bina PluginContext untuk satu plugin
 * ============================================================================ */
export function createPluginContext(pluginId: string, pluginName: string): PluginContext {
  const regs = getPluginRegs(pluginId);

  const ctx: PluginContext = {
    pluginId,
    pluginName,

    registerObjectType(typeName, factory) {
      objectTypeFactories.set(typeName, factory);
      regs.objectTypes.add(typeName);
    },

    registerSceneModifier(modifier) {
      sceneModifiers.add(modifier);
      regs.sceneModifiers.add(modifier);
    },

    registerUIPanel(panel) {
      const fullId = panel.id.includes(":") ? panel.id : `${pluginId}:${panel.id}`;
      uiPanels.set(fullId, { ...panel, id: fullId });
      regs.uiPanels.add(fullId);
    },

    registerScriptCommand(name, handler) {
      scriptCommands.set(name, handler);
      regs.scriptCommands.add(name);
    },

    on(event, handler) {
      let subs = eventSubscribers.get(event);
      if (!subs) {
        subs = new Set();
        eventSubscribers.set(event, subs);
      }
      subs.add(handler);
      const unsubscribe = () => {
        const s = eventSubscribers.get(event);
        if (s) s.delete(handler);
      };
      regs.unsubscribers.push(unsubscribe);
      return unsubscribe;
    },

    engine: {
      getObjects: () => engineStateProvider?.getObjects() ?? [],
      getScenes: () => engineStateProvider?.getScenes() ?? [],
      getActiveSceneId: () => engineStateProvider?.getActiveSceneId() ?? null,
      getAssets: () => engineStateProvider?.getAssets() ?? [],
    },

    log: (...args) => console.log(`[plugin:${pluginId}]`, ...args),
    warn: (...args) => console.warn(`[plugin:${pluginId}]`, ...args),
    error: (...args) => console.error(`[plugin:${pluginId}]`, ...args),
  };

  return ctx;
}
