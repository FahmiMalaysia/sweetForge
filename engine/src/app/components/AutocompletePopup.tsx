"use client";

import React, { useMemo, useState, useEffect, useRef } from "react";
import { SCRIPT_ALL_FUNCTIONS, SCRIPT_EVENTS, SCRIPT_GLOBALS, SCRIPT_KEYWORDS, PROPERTY_GROUPS, OBJECT_PROPERTIES, SCRIPT_METHODS } from "@/lib/scriptApiRegistry";
import { PROPERTY_SCHEMA_GROUPS, getPropertyField, getPropertyGroup } from "@/lib/propertySchemaRegistry";

/**
 * AutocompletePopup — custom lightweight autocomplete untuk CodeEditor.
 *
 * Tiada external library (Monaco/CodeMirror dibuang sebab berat untuk mobile).
 * Hanya React + Tailwind. Direka untuk mobile-first.
 *
 * Trigger:
 *  - Type "g." atau "l." → tunjuk semua variable global/local
 *  - Type perkataan baru (a-z) → tunjuk matching built-in functions + events
 *  - Type "  " (2 spaces di indent) selepas "on " → tunjuk event handlers
 *
 * Filter:
 *  - Hanya tunjuk max 8 items (slice) supaya popup tak panjang
 *  - Sort by relevance (prefix match first, then alphabetical)
 *  - Click atau Tab/Enter untuk insert
 *  - Escape untuk tutup
 *
 * Performance:
 *  - Debounce 80ms supaya tak compute setiap keystroke
 *  - Memoize suggestions list
 *  - Skip popup bila paste (detected via inputType === "insertFromPaste")
 *
 * Icons (text-based, ringan):
 *  [g] global var    [l] local var    [fn] function    [ev] event
 *  [o] object name   [k] keyword      [m] math
 */

export type Suggestion = {
  label: string;            // text yang display
  insertText: string;       // text yang insert (usually same as label)
  detail?: string;          // tooltip/description
  category: "global" | "local" | "function" | "event" | "object" | "keyword" | "math" | "builtin_var";
};

export type SuggestionsProvider = (
  code: string,
  cursorPos: number,
) => { suggestions: Suggestion[]; replaceStart: number; replaceEnd: number } | null;

interface Props {
  visible: boolean;
  suggestions: Suggestion[];
  position: { top: number; left: number };
  selectedIndex: number;
  onSelect: (s: Suggestion) => void;
  onDismiss: () => void;
}

const CATEGORY_COLORS: Record<Suggestion["category"], string> = {
  global: "#4fc1ff",
  local: "#9cdcfe",
  function: "#dcdcaa",
  event: "#c586c0",
  object: "#ce9178",
  keyword: "#569cd6",
  math: "#b5cea8",
  builtin_var: "#4fc1ff",
};

const CATEGORY_LABEL: Record<Suggestion["category"], string> = {
  global: "g",
  local: "l",
  function: "fn",
  event: "ev",
  object: "obj",
  keyword: "kw",
  math: "m",
  builtin_var: "v",
};

export const AutocompletePopup: React.FC<Props> = ({
  visible,
  suggestions,
  position,
  selectedIndex,
  onSelect,
  onDismiss,
}) => {
  const popupRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!visible) return;
    const handleOutsidePointer = (event: PointerEvent) => {
      if (!popupRef.current?.contains(event.target as Node)) onDismiss();
    };
    document.addEventListener("pointerdown", handleOutsidePointer);
    return () => document.removeEventListener("pointerdown", handleOutsidePointer);
  }, [visible, onDismiss]);

  if (!visible || suggestions.length === 0) return null;

  // On touch devices keep the list compact so it leaves the code and caret
  // visible. Desktop retains the wider reference list.
  const isCompact = typeof window !== "undefined" && (
    window.innerWidth < 700 || window.matchMedia?.("(pointer: coarse)").matches
  );
  const maxShow = isCompact ? 8 : 14;
  const visibleSuggestions = suggestions.slice(0, maxShow);

  // Account for the on-screen keyboard: visualViewport shrinks when it opens,
  // while innerHeight often still reports the full page height on mobile.
  const viewport = typeof window !== "undefined" ? window.visualViewport : null;
  const viewportLeft = viewport?.offsetLeft || 0;
  const viewportTop = viewport?.offsetTop || 0;
  const viewportWidth = viewport?.width || (typeof window !== "undefined" ? window.innerWidth : 420);
  const viewportHeight = viewport?.height || (typeof window !== "undefined" ? window.innerHeight : 360);
  const popupWidth = isCompact ? 320 : 420;
  const popupMaxHeight = isCompact ? 220 : 360;
  const width = Math.min(popupWidth, Math.max(200, viewportWidth - 16));
  const left = Math.max(
    viewportLeft + 8,
    Math.min(position.left, viewportLeft + viewportWidth - width - 8),
  );
  const belowSpace = Math.max(0, viewportTop + viewportHeight - position.top - 8);
  const aboveSpace = Math.max(0, position.top - viewportTop - 8);
  const placeAbove = belowSpace < Math.min(popupMaxHeight, 120) && aboveSpace > belowSpace;
  const availableSpace = placeAbove ? aboveSpace : belowSpace;
  const maxHeight = Math.max(72, Math.min(popupMaxHeight, availableSpace));
  const top = placeAbove ? Math.max(viewportTop + 8, position.top - maxHeight - 6) : position.top;

  return (
    <div
      ref={popupRef}
      className="fixed z-[201] bg-[#1e1e1e] border border-[#3c3c3c] rounded shadow-2xl overflow-hidden flex flex-col"
      style={{
        top,
        left,
        width: `${width}px`,
        maxWidth: "calc(100vw - 16px)",
        maxHeight: `${maxHeight}px`,
      }}
    >
        <div className="overflow-y-auto custom-scrollbar flex-1">
          {visibleSuggestions.map((s, i) => (
            <button
              key={`${s.category}-${s.label}-${i}`}
              onClick={() => onSelect(s)}
              className={`w-full text-left px-2 py-0.5 flex items-center gap-1.5 transition-colors ${
                i === selectedIndex ? "bg-[#04395e]" : "hover:bg-[#2a2d2e]"
              }`}
            >
              <span
                className="text-[8px] font-bold uppercase rounded px-1 py-0 shrink-0 w-6 text-center leading-4"
                style={{
                  color: CATEGORY_COLORS[s.category],
                  backgroundColor: `${CATEGORY_COLORS[s.category]}22`,
                }}
              >
                {CATEGORY_LABEL[s.category]}
              </span>
              <code
                className="text-[10px] font-mono text-[#d4d4d4] truncate flex-1 leading-4"
                style={{ color: i === selectedIndex ? "#fff" : undefined }}
              >
                {s.label}
              </code>
              {s.detail && (
                <span className={`text-[8px] text-[#888] truncate leading-4 ${isCompact ? "max-w-[110px]" : "max-w-[220px]"}`}>
                  {s.detail}
                </span>
              )}
            </button>
          ))}
        </div>
        {suggestions.length > maxShow && (
          <div className="px-2 py-0.5 bg-[#1a1a1a] text-[#777] text-[8px] text-center border-t border-[#3c3c3c] leading-4">
            +{suggestions.length - maxShow} more — type to filter
          </div>
        )}
    </div>
  );
};

/**
 * Build suggestions based on context (what user is typing).
 *
 * Trigger conditions:
 *  - "g." → all global vars (current script + other scripts + built-ins)
 *  - "l." → all local vars (per-object, current script)
 *  - Word starting with letter → built-in funcs, events, math funcs, object names
 *  - After "on " → event handler names
 */
export function buildSuggestions(
  code: string,
  cursorPos: number,
  context: {
    globalVars: string[];
    localVars: string[];
    objectNames: { name: string; id: string }[];
    userFunctions: string[];
    /** Prop names defined via `self.props.X` in sibling scripts on the same
     * parent object. Lets the autocomplete suggest `self.props.X` when the
     * user types `self.` — so they know what data exists on the parent. */
    propsVars?: string[];
  },
): { suggestions: Suggestion[]; replaceStart: number; replaceEnd: number } | null {
  // Get text before cursor
  const before = code.slice(0, cursorPos);

  // Check if cursor is inside a property assignment right-hand side for an enum field.
  // Example: self.rigidbody.bodyType = "dyn  or  Hero.transform.anchor =
  const assignEnumMatch = before.match(/(?:^|[\s;])([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)*)\.([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(["']?)([^"',;\n\s]*)$/);
  if (assignEnumMatch) {
    const [, lhsBase, fieldName, quote, partialVal] = assignEnumMatch;
    const baseParts = lhsBase.split(".");
    const groupCandidate = baseParts[baseParts.length - 1];
    const groupId = groupCandidate === "self" ? "transform" : groupCandidate;
    const enumSugs = getEnumValueSuggestions(groupId, fieldName, partialVal.toLowerCase(), quote);
    if (enumSugs.length > 0) {
      return {
        suggestions: enumSugs,
        replaceStart: cursorPos - partialVal.length,
        replaceEnd: cursorPos,
      };
    }
  }

  // Check if cursor is typing a component_type argument for add_component/remove_component/has_component.
  const compArgMatch = before.match(/\b(add_component|remove_component|has_component)\s*\([^(),\n]+,\s*(["']?)([^"',)\s]*)$/);
  if (compArgMatch) {
    const [, fnName, quote, partialType] = compArgMatch;
    const compSugs = getComponentTypeSuggestions(fnName, partialType.toLowerCase(), quote);
    if (compSugs.length > 0) {
      return {
        suggestions: compSugs,
        replaceStart: cursorPos - partialType.length,
        replaceEnd: cursorPos,
      };
    }
  }

  // Check if cursor is typing an enum value for a keyword argument inside a function call.
  // Example: rigidbody(bodyType="dyn  or  add_component("p", "rigidbody", bodyType=
  const kwEnumMatch = before.match(/([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^()\n]*?)\b([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(["']?)([^"',)\s]*)$/);
  if (kwEnumMatch) {
    const [, fnName, insideArgs, kwName, quote, partialVal] = kwEnumMatch;
    const groupId = resolveCallSchemaGroupId(fnName, insideArgs);
    if (groupId) {
      const enumSugs = getEnumValueSuggestions(groupId, kwName, partialVal.toLowerCase(), quote);
      if (enumSugs.length > 0) {
        return {
          suggestions: enumSugs,
          replaceStart: cursorPos - partialVal.length,
          replaceEnd: cursorPos,
        };
      }
    }
  }

  // Find current word being typed (supports multi-level dot chains like self.rigidbody.gr)
  const wordMatch = before.match(/[a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]*)*$/);
  if (!wordMatch) {
    // Check if user just typed "on " → suggest event handlers
    if (/\bon\s+$/.test(before)) {
      return {
        suggestions: EVENT_SUGGESTIONS,
        replaceStart: cursorPos,
        replaceEnd: cursorPos,
      };
    }
    // If cursor is inside a function call right after '(', ',' or space, suggest kwargs immediately.
    const callMatchNoWord = before.match(/([a-zA-Z_][a-zA-Z0-9_]*)\s*\((?:[^()\n]*[,\s])?$/);
    if (callMatchNoWord) {
      const argsSoFar = before.slice(before.lastIndexOf("(") + 1);
      if (!isInsideUnclosedString(argsSoFar)) {
        const kwSugs = getCallKwargSuggestions(callMatchNoWord[1], argsSoFar, "");
        if (kwSugs.length > 0) {
          return {
            suggestions: kwSugs,
            replaceStart: cursorPos,
            replaceEnd: cursorPos,
          };
        }
      }
    }
    return null;
  }

  const word = wordMatch[0];
  const wordStart = cursorPos - word.length;

  // Event handler context: `on ui_` returns matching events (incl. bare & named UI events).
  if (/\bon\s+[a-zA-Z_]*$/.test(before)) {
    const partialEv = word.toLowerCase();
    const matchedEvents = EVENT_SUGGESTIONS.filter(
      (ev) => ev.insertText.toLowerCase().includes(partialEv),
    );
    if (matchedEvents.length > 0) {
      return { suggestions: matchedEvents, replaceStart: wordStart, replaceEnd: cursorPos };
    }
  }

  // Function keyword-argument suggestions (incl. registry aliases & add_component kwargs).
  // Example: velocity_obj("player", v  -> vx=, vy=, vrot=
  const callPrefix = before.slice(0, wordStart);
  const callMatch = callPrefix.match(/([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^()\n]*)$/);
  if (callMatch && !word.includes(".") && !isInsideUnclosedString(callMatch[2])) {
    const kwSuggestions = getCallKwargSuggestions(callMatch[1], callMatch[2], word.toLowerCase());
    if (kwSuggestions.length > 0) {
      return { suggestions: kwSuggestions, replaceStart: wordStart, replaceEnd: cursorPos };
    }
  }

  // Detect "g." or "l." prefix
  if (word.startsWith("g.")) {
    const partial = word.slice(2).toLowerCase();
    const matches = context.globalVars
      .filter(v => !v.startsWith("_") && v.toLowerCase().includes(partial))
      .slice(0, 12)
      .map(v => ({
        label: `g.${v}`,
        insertText: v,
        detail: "global var",
        category: "global" as const,
      }));
    // Also suggest built-in globals
    const builtinMatches = BUILTIN_GLOBAL_VARS
      .filter(v => v.name.toLowerCase().includes(partial))
      .slice(0, 6)
      .map(v => ({
        label: v.name,
        insertText: v.name,
        detail: v.detail,
        category: "builtin_var" as const,
      }));
    return {
      suggestions: [...matches, ...builtinMatches],
      replaceStart: wordStart + 2,  // replace after "g."
      replaceEnd: cursorPos,
    };
  }

  if (word.startsWith("l.")) {
    const partial = word.slice(2).toLowerCase();
    const matches = context.localVars
      .filter(v => !v.startsWith("_") && v.toLowerCase().includes(partial))
      .slice(0, 12)
      .map(v => ({
        label: `l.${v}`,
        insertText: v,
        detail: "local var",
        category: "local" as const,
      }));
    return {
      suggestions: matches,
      replaceStart: wordStart + 2,
      replaceEnd: cursorPos,
    };
  }

  // === self. AUTOCOMPLETE — OBJECT PROPERTIES + COMPONENT GROUPS + HIERARCHY ===
  // Derived directly from scriptApiRegistry & propertySchemaRegistry (strictly scriptVisible).
  if (word.startsWith("self.")) {
    const afterSelf = word.slice(5);
    if (afterSelf.includes(".")) {
      const selfParts = afterSelf.split(".");
      const lastSeg = selfParts[selfParts.length - 1].toLowerCase();
      const groupSeg = selfParts[selfParts.length - 2];
      const basePath = `self.${selfParts.slice(0, -1).join(".")}`;
      if (groupSeg === "props") {
        const propSugs = (context.propsVars || [])
          .filter((prop) => prop.toLowerCase().includes(lastSeg))
          .map((prop) => ({
            label: `${basePath}.${prop}`,
            insertText: prop,
            detail: "object property (from sibling script)",
            category: "global" as const,
          }));
        return {
          suggestions: propSugs,
          replaceStart: cursorPos - lastSeg.length,
          replaceEnd: cursorPos,
        };
      }
      const groupSugs = getGroupFieldSuggestions(groupSeg, lastSeg, basePath);
      if (groupSugs.length === 0) return null;
      return {
        suggestions: groupSugs,
        replaceStart: cursorPos - lastSeg.length,
        replaceEnd: cursorPos,
      };
    }

    const partial = afterSelf.toLowerCase();
    const suggestions: Suggestion[] = [];
    const seenSelf = new Set<string>();
    const addSelf = (s: Suggestion) => {
      if (seenSelf.has(s.label)) return;
      seenSelf.add(s.label);
      suggestions.push(s);
    };

    // Individual props.X names from sibling scripts
    if (context.propsVars && context.propsVars.length > 0) {
      for (const prop of context.propsVars) {
        if (prop.toLowerCase().includes(partial)) {
          addSelf({
            label: `self.props.${prop}`,
            insertText: `props.${prop}`,
            detail: "object property (from sibling script)",
            category: "global",
          });
        }
      }
    }

    // Hierarchy traversal helpers
    const hierarchyEntries = [
      { name: "parent(1)", detail: "parent at depth N (1=parent, 2=grandparent, ...)" },
      { name: "child", detail: "first child object" },
      { name: "child(1)", detail: "child at depth N (1=first child, 2=grandchild, ...)" },
      { name: "world_x", detail: "world position X" },
      { name: "world_y", detail: "world position Y" },
    ];
    for (const h of hierarchyEntries) {
      if (h.name.toLowerCase().includes(partial)) {
        addSelf({ label: `self.${h.name}`, insertText: h.name, detail: h.detail, category: "builtin_var" });
      }
    }

    // All public object properties & script-visible component/config groups from registry
    for (const prop of OBJECT_PROPERTIES) {
      if (prop.name.startsWith("_")) continue;
      if (prop.name.toLowerCase().includes(partial)) {
        addSelf({
          label: `self.${prop.name}`,
          insertText: prop.name,
          detail: prop.detail,
          category: "builtin_var",
        });
      }
    }
    // Transform direct fields (canonical first, then aliases)
    const txSugs = getGroupFieldSuggestions("transform", partial, "self");
    for (const prop of txSugs.filter((s) => !s.detail?.startsWith("alias of "))) {
      addSelf({ label: prop.label, insertText: prop.insertText, detail: prop.detail, category: "builtin_var" });
    }
    // Public group aliases (e.g. self.ui, self.ui_control, self.scene_instance)
    for (const group of PROPERTY_SCHEMA_GROUPS) {
      if (!group.scriptVisible || group.kind === "object" || group.id === "clip") continue;
      for (const alias of group.aliases || []) {
        if (alias.toLowerCase().includes(partial)) {
          addSelf({
            label: `self.${alias}`,
            insertText: alias,
            detail: `${group.id} alias`,
            category: "builtin_var",
          });
        }
      }
    }
    for (const prop of txSugs.filter((s) => s.detail?.startsWith("alias of "))) {
      addSelf({ label: prop.label, insertText: prop.insertText, detail: prop.detail, category: "builtin_var" });
    }

    return {
      suggestions: suggestions.slice(0, 80),
      replaceStart: wordStart + 5, // after "self."
      replaceEnd: cursorPos,
    };
  }

  // Regular word — suggest functions, events, objects, keywords, globals
  const partial = word.toLowerCase();
  const all: Suggestion[] = [];

  // BUILT-IN GLOBALS (v1.5.9 FIX: "delta", "current_time", "last_touch_x",
  // dsb. sebelum ini HANYA disyorkan selepas "g." — tetapi engine terima
  // SEMUA nama magic ini sebagai bare name (scriptEngine resolveName).
  // Pengguna taip "del" dan dapat tiada cadangan → nampak macam "tak wujud".
  // Kini disyorkan dalam konteks bare word juga.)
  for (const g of BUILTIN_GLOBAL_VARS) {
    if (g.name.toLowerCase().includes(partial)) {
      all.push({
        label: g.name,
        insertText: g.name,
        detail: `global — ${g.detail}`,
        category: "global" as const,
      });
    }
  }

  // Built-in functions (single pass over SCRIPT_ALL_FUNCTIONS; math keeps "math" category without duplicates)
  for (const fn of BUILTIN_FUNCTIONS) {
    if (fn.name.toLowerCase().includes(partial)) {
      all.push({
        label: fn.name + (fn.snippet || "()"),
        insertText: fn.name,
        detail: fn.detail,
        category: fn.category === "math" ? "math" : "function",
      });
    }
  }

  // Object names (when user is typing a string-like context or just bare)
  for (const obj of context.objectNames) {
    if (obj.name.toLowerCase().includes(partial)) {
      all.push({
        label: `"${obj.name}"`,
        insertText: `"${obj.name}"`,
        detail: `obj ${obj.id}`,
        category: "object",
      });
    }
  }

  // === DYNAMIC DOT NOTATION SUGGESTIONS — multi-level ===
  // Level 1: "player" → suggest "node.player" (full path)
  // Level 2: "node.player." → suggest transform, velocity, sprite, rigidbody, collision, ui_control, etc.
  // Level 3+: "node.player.transform." → suggest x, y, sX, sY, rot, opacity + valid aliases
  //           "node.player.rigidbody.gr" → suggest gravity, bodyType, body_type, sensorType
  if (word.includes(".")) {
    const pathParts = word.split(".");
    const lastSeg = pathParts[pathParts.length - 1].toLowerCase();
    const basePath = pathParts.slice(0, -1).join(".");

    // Check if basePath matches a known object path (case-insensitive)
    const basePathLower = basePath.toLowerCase();
    const baseObj = context.objectNames.find(o => o.name.toLowerCase() === basePathLower);

    // Level 3+: basePath ends with a scriptVisible schema group (canonical or alias) or virtual group
    const baseSegs = basePath.split(".");
    const lastBaseSeg = baseSegs[baseSegs.length - 1];
    const schemaGroup = getPropertyGroup(lastBaseSeg);
    if (schemaGroup && !schemaGroup.scriptVisible) {
      // Explicitly block non-scriptVisible groups (e.g. `Hero.script.`).
      return null;
    }
    const groupFields = getGroupFieldSuggestions(lastBaseSeg, lastSeg, basePath);
    if (schemaGroup || PROPERTY_GROUPS[lastBaseSeg.toLowerCase()]) {
      all.push(...groupFields);
    } else if (baseObj) {
      // Level 2: basePath matches object → suggest scriptVisible properties + group aliases
      for (const r of OBJECT_PROPERTIES) {
        if (r.name.startsWith("_")) continue;
        if (r.name.toLowerCase().includes(lastSeg)) {
          all.push({
            label: `${baseObj.name}.${r.name}`,
            insertText: r.name,
            detail: r.detail,
            category: "object",
          });
        }
      }
      for (const group of PROPERTY_SCHEMA_GROUPS) {
        if (!group.scriptVisible || group.kind === "object" || group.id === "clip") continue;
        for (const alias of group.aliases || []) {
          if (alias.toLowerCase().includes(lastSeg)) {
            all.push({
              label: `${baseObj.name}.${alias}`,
              insertText: alias,
              detail: `${group.id} alias`,
              category: "object",
            });
          }
        }
      }
    } else if (pathParts.length === 2) {
      // === METHOD-STYLE SUGGESTIONS ===
      // User typed "varname." or "varname.meth" — suggest methods that
      // apply to the variable type. We infer type from how it was assigned.
      //   arr.append(x)   → arr is array (assigned with [..])
      //   s.upper()      → s is string (assigned with "..." or '...')
      //   dict.get(k)    → dict is dict (assigned with {..})
      const varName = pathParts[0];
      const inferredType = inferVariableType(code, varName);
      if (inferredType) {
        for (const m of SCRIPT_METHODS) {
          if (m.target === inferredType || m.target === "any") {
            if (m.name.toLowerCase().includes(lastSeg)) {
              all.push({
                label: `${varName}.${m.name}${m.snippet || "()"}`,
                insertText: m.name,
                detail: `${inferredType} method — ${m.detail}`,
                category: "function",
              });
            }
          }
        }
      } else {
        // Unknown var type — show all methods (any target)
        for (const m of SCRIPT_METHODS) {
          if (m.name.toLowerCase().includes(lastSeg)) {
            all.push({
              label: `${varName}.${m.name}${m.snippet || "()"}`,
              insertText: m.name,
              detail: `${m.target} method — ${m.detail}`,
              category: "function",
            });
          }
        }
      }
    } else {
      // basePath belum complete (object path traversal)
      // e.g. user type "node.pla" → suggest "Node.player" jika wujud (case-insensitive)
      for (const obj of context.objectNames) {
        if (obj.name.toLowerCase().startsWith(basePathLower + ".") || obj.name.toLowerCase() === basePathLower) {
          const nextSeg = obj.name.slice(basePath.length + 1).split(".")[0];
          if (nextSeg && nextSeg.toLowerCase().includes(lastSeg)) {
            all.push({
              label: `${obj.name.slice(0, basePath.length)}.${nextSeg}`,
              insertText: nextSeg,
              detail: `child of ${obj.name.slice(0, basePath.length)}`,
              category: "object",
            });
          }
        }
      }
    }
  } else {
    // Bare word — suggest full path bila object ada parent
    // e.g. type "player" → suggest "node.player" jika "player" adalah child of "node"
    for (const obj of context.objectNames) {
      if (obj.name.includes(".")) {
        const lastPart = obj.name.split(".").pop() || "";
        if (lastPart.toLowerCase().includes(partial) && lastPart.toLowerCase() !== partial) {
          all.push({
            label: obj.name,
            insertText: obj.name,
            detail: `object path (parent.child)`,
            category: "object",
          });
        }
      }
    }
  }

  // User-defined functions
  for (const fn of context.userFunctions) {
    if (fn.toLowerCase().includes(partial)) {
      all.push({
        label: fn + "()",
        insertText: fn,
        detail: "user fn",
        category: "function",
      });
    }
  }

  // === VARIABLE SUGGESTIONS (bare name) ===
  // Tunjuk global + local variables yang user dah declare guna:
  //   g.NAME = ...   /   l.NAME = ...
  //   set_var("NAME", ...)
  //   NAME = ...     (auto-scope → global kalau nama baru)
  // Global dari script LAIN (extraGlobalVars) dah di-merge oleh CodeEditor
  // sebelum panggil buildSuggestions — jadi cadangan `g.` dan bare name
  // automatik include variable global dari sibling scripts.
  // Bare NAME read valid sebab auto-scope: locals → globals.
  for (const v of context.globalVars) {
    if (v.startsWith("_")) continue;  // skip internal globals
    if (v.toLowerCase().includes(partial)) {
      all.push({
        label: v,
        insertText: v,
        detail: "global var",
        category: "global" as const,
      });
    }
  }
  for (const v of context.localVars) {
    if (v.startsWith("_")) continue;
    if (v.toLowerCase().includes(partial)) {
      all.push({
        label: v,
        insertText: v,
        detail: "local var",
        category: "local" as const,
      });
    }
  }

  // Keywords
  for (const kw of PYTHON_KEYWORDS) {
    if (kw.toLowerCase().includes(partial)) {
      all.push({
        label: kw,
        insertText: kw,
        category: "keyword",
      });
    }
  }

  // Deduplicate + sort: prefix matches first, then alphabetical
  const deduped: Suggestion[] = [];
  const seenKey = new Set<string>();
  for (const s of all) {
    const key = `${s.category}:${s.label}`;
    if (seenKey.has(key)) continue;
    seenKey.add(key);
    deduped.push(s);
  }
  deduped.sort((a, b) => {
    const aStarts = a.insertText.toLowerCase().startsWith(partial) ? 0 : 1;
    const bStarts = b.insertText.toLowerCase().startsWith(partial) ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;
    return a.insertText.localeCompare(b.insertText);
  });

  if (deduped.length === 0) return null;
  const replaceStart = word.includes(".") ? cursorPos - (word.split(".").pop()?.length || 0) : wordStart;
  return {
    suggestions: deduped.slice(0, 40),
    replaceStart,
    replaceEnd: cursorPos,
  };
}

// ====== Suggestion data (derived strictly from registry) ======

const BUILTIN_GLOBAL_VARS = SCRIPT_GLOBALS
  .filter((g) => !g.name.startsWith("_"))
  .map((g) => ({ name: g.name, detail: g.detail }));

const BUILTIN_FUNCTIONS = SCRIPT_ALL_FUNCTIONS.map((fn) => ({
  name: fn.name,
  category: fn.category,
  detail: fn.detail,
  snippet: fn.snippet || "()",
}));

const UNIFIED_FN_GROUP_ID = new Map<string, string>();
for (const group of PROPERTY_SCHEMA_GROUPS) {
  if (!group.scriptVisible) continue;
  UNIFIED_FN_GROUP_ID.set(group.fnPrefix, group.id);
  UNIFIED_FN_GROUP_ID.set(`${group.fnPrefix}_obj`, group.id);
  UNIFIED_FN_GROUP_ID.set(`${group.fnPrefix}_obj_by_id`, group.id);
}

function isInsideUnclosedString(argsText: string): boolean {
  let quote: string | null = null;
  for (let i = 0; i < argsText.length; i++) {
    const ch = argsText[i];
    if (quote) {
      if (ch === "\\" && i + 1 < argsText.length) { i++; continue; }
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    }
  }
  return quote !== null;
}

function resolveCallSchemaGroupId(fnName: string, insideArgs: string): string | undefined {
  const direct = UNIFIED_FN_GROUP_ID.get(fnName);
  if (direct) return direct;
  if (fnName === "add_component") {
    const compMatch = insideArgs.match(/^[^,]+,\s*["']([^"']+)["']\s*,/);
    if (compMatch) {
      const grp = getPropertyGroup(compMatch[1]);
      if (grp?.kind === "component" && grp.scriptVisible) return grp.id;
    }
  }
  return undefined;
}

function getCallKwargSuggestions(fnName: string, insideArgs: string, partialLower: string): Suggestion[] {
  const out: Suggestion[] = [];
  const seen = new Set<string>();
  const pushKw = (name: string, detail?: string) => {
    if (name.startsWith("_") || seen.has(name)) return;
    if (!name.toLowerCase().includes(partialLower)) return;
    seen.add(name);
    out.push({ label: `${name}=`, insertText: `${name}=`, detail, category: "keyword" });
  };

  const fn = SCRIPT_ALL_FUNCTIONS.find((f) => f.name === fnName);
  const schemaGroupId = resolveCallSchemaGroupId(fnName, insideArgs);
  const schemaGroup = schemaGroupId ? getPropertyGroup(schemaGroupId) : undefined;

  if (schemaGroup && schemaGroup.scriptVisible) {
    // Canonical writable kwargs first
    for (const f of schemaGroup.fields) {
      if (!f.scriptVisible || f.readOnly) continue;
      const enumHint = f.choices?.length ? ` [${f.choices.join("|")}]` : "";
      pushKw(f.key, `${f.detail}${enumHint}`);
    }
    // Valid aliases from propertySchemaRegistry (without duplicating metadata)
    for (const f of schemaGroup.fields) {
      if (!f.scriptVisible || f.readOnly || !f.aliases?.length) continue;
      for (const alias of f.aliases) {
        if (alias.startsWith("_")) continue;
        pushKw(alias, `alias of ${f.key} — ${f.detail}`);
      }
    }
    return out;
  }

  if (fn?.kwargs?.length) {
    for (const kw of fn.kwargs) {
      pushKw(kw.name, kw.detail || fn.detail);
    }
  }
  return out;
}

function getEnumValueSuggestions(
  groupIdOrAlias: string,
  fieldName: string,
  partialLower: string,
  quoteChar: string,
): Suggestion[] {
  const group = getPropertyGroup(groupIdOrAlias);
  if (!group || !group.scriptVisible) return [];
  const field = getPropertyField(group.id, fieldName);
  if (!field || !field.scriptVisible || field.readOnly || !field.choices?.length) return [];
  const q = quoteChar || '"';
  return field.choices
    .filter((c) => c.toLowerCase().includes(partialLower))
    .map((choice) => ({
      label: `${q}${choice}${q}`,
      insertText: quoteChar ? choice : `${q}${choice}${q}`,
      detail: `${group.id}.${field.key} enum`,
      category: "keyword" as const,
    }));
}

function getComponentTypeSuggestions(
  fnName: string,
  partialLower: string,
  quoteChar: string,
): Suggestion[] {
  const includeScript = fnName === "has_component";
  const q = quoteChar || '"';
  return PROPERTY_SCHEMA_GROUPS
    .filter((g) => g.kind === "component" && (includeScript || g.scriptVisible))
    .filter((g) => g.id.toLowerCase().includes(partialLower))
    .map((g) => ({
      label: `${q}${g.id}${q}`,
      insertText: quoteChar ? g.id : `${q}${g.id}${q}`,
      detail: includeScript && !g.scriptVisible ? "read-only check (cannot add/remove)" : `${g.id} component`,
      category: "keyword" as const,
    }));
}

function getGroupFieldSuggestions(
  groupIdOrAlias: string,
  partialLower: string,
  labelPrefix: string,
): Suggestion[] {
  const out: Suggestion[] = [];
  const seen = new Set<string>();
  const schemaGroup = getPropertyGroup(groupIdOrAlias);
  if (schemaGroup) {
    if (!schemaGroup.scriptVisible) return [];
    for (const f of schemaGroup.fields) {
      if (!f.scriptVisible) continue;
      const enumHint = f.choices?.length ? ` [${f.choices.join("|")}]` : "";
      if (f.key.toLowerCase().includes(partialLower) && !seen.has(f.key)) {
        seen.add(f.key);
        out.push({
          label: `${labelPrefix}.${f.key}`,
          insertText: f.key,
          detail: `${f.detail}${enumHint}`,
          category: "object",
        });
      }
      for (const alias of f.aliases || []) {
        if (alias.startsWith("_")) continue;
        if (alias.toLowerCase().includes(partialLower) && !seen.has(alias)) {
          seen.add(alias);
          out.push({
            label: `${labelPrefix}.${alias}`,
            insertText: alias,
            detail: `alias of ${f.key} — ${f.detail}`,
            category: "object",
          });
        }
      }
    }
    return out;
  }

  const virtualProps = PROPERTY_GROUPS[groupIdOrAlias.toLowerCase()];
  if (virtualProps) {
    for (const prop of virtualProps) {
      if (prop.name.startsWith("_")) continue;
      if (prop.name.toLowerCase().includes(partialLower) && !seen.has(prop.name)) {
        seen.add(prop.name);
        out.push({
          label: `${labelPrefix}.${prop.name}`,
          insertText: prop.name,
          detail: prop.detail,
          category: "object",
        });
      }
    }
  }
  return out;
}

const EVENT_SUGGESTIONS: Suggestion[] = SCRIPT_EVENTS.map((ev) => ({
  label: ev.insertText,
  insertText: ev.insertText,
  detail: ev.detail,
  category: "event",
}));

const PYTHON_KEYWORDS = SCRIPT_KEYWORDS;

/**
 * Extract all assigned global variables from code.
 * Supports the prefix syntaxes:
 *   1. g.varname = ...        (explicit global — the engine syntax)
 *   2. set_var("varname", ...) (builtin helper — also writes a global)
 *   3. varname = ...           (auto-scope bare assign — writes to globals
 *                              when the name doesn't already exist as a local)
 */
export function extractGlobalVars(code: string): string[] {
  const vars = new Set<string>();
  let m;
  // 1. Match g.varname = / g.varname += / etc. (assignment + augmented assign).
  //    `(?!=)` skips `==` comparisons.
  const re = /\bg\.([a-zA-Z_][a-zA-Z0-9_]*)\s*(\+=|-=|\*=|\/=|%=|=)(?!=)/g;
  while ((m = re.exec(code)) !== null) {
    vars.add(m[1]);
  }
  // 2. Match set_var("varname", ...)
  const re2 = /\bset_var\(\s*["']([^"']+)["']/g;
  while ((m = re2.exec(code)) !== null) {
    vars.add(m[1]);
  }
  // 3. Match bare `varname = ...` (auto-scope assign → globals for new names).
  //    - Prefix char must NOT be `.` (skips obj.attr = / g.x / l.x writes).
  //    - If the prefix char is `(` or `,`, this is a keyword-argument inside
  //      a function call (velocity_obj("p", vx=100)) → skip, NOT a variable.
  //    - `(?!=)` skips `==` comparisons.
  const re3 = /(^|[^.\w])[ \t]*([a-zA-Z_][a-zA-Z0-9_]*)[ \t]*(\+=|-=|\*=|\/=|%=|=)(?!=)/gm;
  while ((m = re3.exec(code)) !== null) {
    if (m[1] === "(" || m[1] === ",") continue; // kwarg, not an assignment
    vars.add(m[2]);
  }
  return Array.from(vars);
}

/**
 * Extract all local variables from code.
 * Local = per-object state, written with the prefix syntax:
 *   1. l.varname = ...        (explicit local — shared by all scripts on
 *                              the SAME object, hidden from other objects)
 */
export function extractLocalVars(code: string): string[] {
  const vars = new Set<string>();
  let m;
  // Match l.varname = / l.varname += / etc. (assignment + augmented assign).
  // `(?!=)` skips `==` comparisons.
  const re = /\bl\.([a-zA-Z_][a-zA-Z0-9_]*)\s*(\+=|-=|\*=|\/=|%=|=)(?!=)/g;
  while ((m = re.exec(code)) !== null) {
    vars.add(m[1]);
  }
  return Array.from(vars);
}

/**
 * Extract all `self.props.NAME` patterns from code.
 * These are object properties — state stored on the object instance (or its
 * parent via auto-redirect). Used by the autocomplete popup to suggest
 * `self.props.X` when the user types `self.` in a sibling script.
 *
 * Matches:
 *   self.props.hp = 100         → "hp"
 *   self.props.hp += 1          → "hp"
 *   self.props.hp -= 1          → "hp"
 *   self.parent.props.hp = 50   → "hp" (also captures parent.props access)
 *   self.parent(2).props.hp = 0 → "hp" (multi-level parent props)
 *
 * Does NOT match:
 *   self.props                  (no NAME after props)
 *   self.props.get("hp", 0)     (method call, not assignment — but we DO want
 *                                to suggest "hp" here too, so we also scan for
 *                                props.get("NAME") and props.has("NAME"))
 */
export function extractPropsVars(code: string): string[] {
  const vars = new Set<string>();
  let m;
  // 1. self.props.NAME = / += / -= (assignment)
  //    Also matches self.parent.props.NAME, self.parent(N).props.NAME
  const re = /\bself(?:\.parent(?:\(\d+\)|\.parent)*)?\.props\.([a-zA-Z_][a-zA-Z0-9_]*)\s*(\+=|-=|\*=|\/=|%=|=)/g;
  while ((m = re.exec(code)) !== null) {
    vars.add(m[1]);
  }
  // 2. self.props.get("NAME", ...) and self.props.has("NAME") (reads)
  //    Also matches parent(N).props.get/has patterns
  const re2 = /\bself(?:\.parent(?:\(\d+\)|\.parent)*)?\.props\.(?:get|has|contains)\(\s*["']([^"']+)["']/g;
  while ((m = re2.exec(code)) !== null) {
    vars.add(m[1]);
  }
  // 3. owner.props.NAME = ... (common pattern in HP widget scripts)
  const re3 = /\b\w+\.props\.([a-zA-Z_][a-zA-Z0-9_]*)\s*(\+=|-=|\*=|\/=|%=|=)/g;
  while ((m = re3.exec(code)) !== null) {
    vars.add(m[1]);
  }
  return Array.from(vars);
}

/**
 * Extract user-defined function names from code (def name(...):).
 */
export function extractUserFunctionNames(code: string): string[] {
  const fns = new Set<string>();
  const re = /\bdef\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/g;
  let m;
  while ((m = re.exec(code)) !== null) {
    fns.add(m[1]);
  }
  return Array.from(fns);
}

/**
 * Infer the type of a variable by inspecting how it was assigned in the code.
 * Looks for the most recent assignment `var = ...` (or `g.var = ...` /
 * `l.var = ...`) and inspects the RHS:
 *   - `var = [...]` → array
 *   - `var = "..."` or `var = '...'` → string
 *   - `var = {...}` → dict
 *   - `var = True` / `var = False` → boolean (no methods)
 *   - `var = 5` / `var = 3.14` → number (no methods)
 * Returns null if no assignment found or type can't be inferred.
 */
function inferVariableType(code: string, varName: string): "array" | "string" | "dict" | null {
  // Match patterns: `varName = RHS`, `g.varName = RHS`, `l.varName = RHS`.
  // We use a global regex and take the LAST match (most recent assignment).
  const patterns = [
    new RegExp(`\\b${escapeRegex(varName)}\\s*=\\s*([\\s\\S][^\\n]*)`, "g"),
    new RegExp(`\\bg\\.${escapeRegex(varName)}\\s*=\\s*([\\s\\S][^\\n]*)`, "g"),
    new RegExp(`\\bl\\.${escapeRegex(varName)}\\s*=\\s*([\\s\\S][^\\n]*)`, "g"),
  ];
  let lastRhs: string | null = null;
  for (const re of patterns) {
    let m;
    while ((m = re.exec(code)) !== null) {
      lastRhs = m[1].trim();
    }
  }
  if (!lastRhs) return null;
  // Inspect first non-whitespace char of RHS.
  const firstChar = lastRhs[0];
  if (firstChar === "[") return "array";
  if (firstChar === "{" ) return "dict";
  if (firstChar === '"' || firstChar === "'") return "string";
  // f-string → string
  if ((firstChar === "f" || firstChar === "F") && (lastRhs[1] === '"' || lastRhs[1] === "'")) return "string";
  return null;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
