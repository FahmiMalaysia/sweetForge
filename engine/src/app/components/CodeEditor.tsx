"use client";
 
import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import {
  AutocompletePopup,
  buildSuggestions,
  extractGlobalVars,
  extractLocalVars,
  extractPropsVars,
  extractUserFunctionNames,
  type Suggestion,
} from "./AutocompletePopup";

/**
 * CodeEditor — custom VS Code-style code editor.
 * Tiada external library (Monaco/CodeMirror). Hanya textarea + highlight overlay.
 *
 * Features:
 *  - Line numbers
 *  - Basic syntax highlighting (comments, strings, numbers, keywords, funcs)
 *  - Tab = 2 spaces
 *  - Auto-indent on Enter
 *  - Status bar: line/col, total lines, char count
 *  - Dark theme (VS Code Dark+ inspired)
 *
 * Syntax highlighting uses a simple line-based tokenizer with regex.
 */

const KEYWORDS = new Set([
  "on", "if", "elif", "else", "for", "while", "in", "range",
  "and", "or", "not", "true", "false", "True", "False", "None", "self",
  "break", "continue", "end",
  "def", "return", "pass", "is",
]);

const BUILTIN_FUNCS = new Set([
  "set_var", "set_local", "set_text", "set_text_obj", "set_text_obj_by_id",
  "set_text_align", "set_text_align_obj", "set_text_color", "set_text_color_obj",
  "set_text_font", "set_text_font_obj", "set_text_size", "set_text_size_obj",
  "set_text_opacity", "set_text_opacity_obj",
  "style_text", "style_text_obj",
  "set_sprite", "set_opacity",
  "typewriter", "typewriter_obj", "pause_typewriter", "resume_typewriter", "stop_typewriter",
  // String primitives
  "string_char", "string_length", "string_slice", "string_find", "string_replace",
  "string_upper", "string_lower", "string_concat", "string_split", "string_repeat",
  "string_trim", "string_starts", "string_ends", "string_contains",
  "transform", "transform_obj", "transform_obj_by_id",
  "velocity", "velocity_obj", "velocity_obj_by_id", "get_velocity",
  "camera_follow", "camera_set_offset", "camera_set", "camera_move", "camera_get", "camera_shake",
  "destroy", "destroy_obj", "destroy_obj_by_id",
  "create", "play_sound", "stop_sound", "pause_sound", "resume_sound", "set_volume", "loop_sound",
  "save_ram", "load_ram", "save_storage", "load_storage",
  "tr", "translate", "set_locale", "get_locale", "available_locales", "has_translation",
  "load_scene", "wait", "print", "log", "print_debug", "clear_debug",
  // Dynamic getters — baca VALUE dari object lain
  "get_text", "get_position_x", "get_position_y", "get_velocity_x", "get_velocity_y",
  "get_sprite_url", "get_color", "get_opacity", "get_rotation", "get_scale_x", "get_scale_y",
  "get_z", "get_name", "get_id", "get_text_color", "get_text_size", "get_text_font",
  "get_text_align", "has_component",
  // Math
  "abs", "min", "max", "int", "float", "str", "len",
  "random", "random_int", "random_choice",
  "sin", "cos", "tan", "asin", "acos", "atan", "atan2",
  "sqrt", "pow", "exp", "log", "log10",
  "floor", "ceil", "round", "sign",
  "clamp", "lerp", "dist",
  "range", "sum", "avg", "sorted", "reversed",
  "keys", "values", "type",
  // Object queries
  "get_prop", "find_obj", "find_obj_by_id", "obj_exists", "obj_count", "collide_with",
]);

type Token = {
  type: "comment" | "string" | "number" | "keyword" | "func" | "ident" | "var" | "op" | "punct" | "whitespace";
  value: string;
};

function tokenizeLine(line: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const n = line.length;

  while (i < n) {
    const ch = line[i];

    // Whitespace
    if (ch === " " || ch === "\t") {
      let s = "";
      while (i < n && (line[i] === " " || line[i] === "\t")) {
        s += line[i];
        i++;
      }
      tokens.push({ type: "whitespace", value: s });
      continue;
    }

    // Comment
    if (ch === "#") {
      tokens.push({ type: "comment", value: line.slice(i) });
      i = n;
      continue;
    }

    // String (double or single quote)
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let s = ch;
      i++;
      while (i < n && line[i] !== quote) {
        if (line[i] === "\\" && i + 1 < n) {
          s += line[i] + line[i + 1];
          i += 2;
        } else {
          s += line[i];
          i++;
        }
      }
      if (i < n) { s += line[i]; i++; }
      tokens.push({ type: "string", value: s });
      continue;
    }

    // Number
    if (/[0-9]/.test(ch) || (ch === "-" && /[0-9]/.test(line[i + 1] || ""))) {
      let s = "";
      if (ch === "-") { s += "-"; i++; }
      while (i < n && /[0-9.]/.test(line[i])) {
        s += line[i];
        i++;
      }
      tokens.push({ type: "number", value: s });
      continue;
    }

    // Identifier / keyword / var / func
    if (/[a-zA-Z_]/.test(ch)) {
      let s = "";
      while (i < n && /[a-zA-Z0-9_]/.test(line[i])) {
        s += line[i];
        i++;
      }
      // Variable access g.xxx or l.xxx
      if ((s === "g" || s === "l") && line[i] === ".") {
        s += ".";
        i++;
        while (i < n && /[a-zA-Z0-9_]/.test(line[i])) {
          s += line[i];
          i++;
        }
        tokens.push({ type: "var", value: s });
        continue;
      }
      // Builtin variables (delta, last_touch_x, etc.) — treat as var
      if (["delta", "current_time", "current_time_ms", "current_time_sec",
           "last_touch_x", "last_touch_y", "joystick_x", "joystick_y",
           "touchdown_x", "touchdown_y", "touchdelta_x", "touchdelta_y",
           "event_target_name", "event_target_id"].includes(s)) {
        tokens.push({ type: "var", value: s });
        continue;
      }
      if (KEYWORDS.has(s)) {
        tokens.push({ type: "keyword", value: s });
        continue;
      }
      // Check if it's a function call (followed by '(')
      let j = i;
      while (j < n && (line[j] === " " || line[j] === "\t")) j++;
      if (line[j] === "(" && BUILTIN_FUNCS.has(s)) {
        tokens.push({ type: "func", value: s });
        continue;
      }
      tokens.push({ type: "ident", value: s });
      continue;
    }

    // Multi-char operators
    const two = line.substr(i, 2);
    if (["==", "!=", ">=", "<=", "&&", "||"].includes(two)) {
      tokens.push({ type: "op", value: two });
      i += 2;
      continue;
    }

    // Punctuation
    if ("()[]{},:".includes(ch)) {
      tokens.push({ type: "punct", value: ch });
      i++;
      continue;
    }

    // Operators
    if ("+-*/%<>=!".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }

    // Unknown char
    tokens.push({ type: "ident", value: ch });
    i++;
  }
  return tokens;
}

const TOKEN_COLORS: Record<Token["type"], string> = {
  comment: "#6a9955",
  string: "#ce9178",
  number: "#b5cea8",
  keyword: "#c586c0",
  func: "#dcdcaa",
  ident: "#9cdcfe",
  var: "#4fc1ff",
  op: "#d4d4d4",
  punct: "#d4d4d4",
  whitespace: "inherit",
};

type Props = {
  value: string;
  onChange: (val: string) => void;
  fontSize?: number;
  placeholder?: string;
  /** Optional: pass object names + IDs for autocomplete suggestions */
  objectNames?: { name: string; id: string }[];
  /** Optional: globals declared in OTHER scripts of the same project
   * (e.g. `g.joy_x` from a Joystick widget's script). These are MERGED
   * with the live-extracted globals from the current editor's textarea
   * so the autocomplete popup shows ALL globals accessible at runtime
   * (since `g.*` is project-wide — any script can read what another
   * script wrote). Dedup is automatic via Set. */
  extraGlobalVars?: string[];
  /** Props variables (self.props.X) from SIBLING scripts on the same parent.
   * Lets the autocomplete suggest `self.props.hp` even in a different script
   * that hasn't defined `hp` yet — so the user knows what data exists on the
   * parent object. */
  extraPropsVars?: string[];
};

export const CodeEditor: React.FC<Props> = ({
  value,
  onChange: rawOnChange,
  fontSize = 13,
  placeholder,
  objectNames = [],
  extraGlobalVars = [],
  extraPropsVars = [],
}) => {
  const localChangePendingRef = useRef(false);
  const lastValueRef = useRef(value);

  const onChange = useCallback((newValue: string) => {
    localChangePendingRef.current = true;
    lastValueRef.current = newValue;
    rawOnChange(newValue);
  }, [rawOnChange]);

  useEffect(() => {
    if (value !== lastValueRef.current) {
      const textarea = textareaRef.current;
      const isFocused = textarea && document.activeElement === textarea;
      
      let selectionStart = 0;
      let selectionEnd = 0;
      
      if (isFocused && textarea) {
        selectionStart = textarea.selectionStart;
        selectionEnd = textarea.selectionEnd;
      }
      
      const isLocal = localChangePendingRef.current;
      localChangePendingRef.current = false;
      lastValueRef.current = value;
      
      // If focused and this was a remote update, restore the caret position
      if (!isLocal && isFocused && textarea) {
        requestAnimationFrame(() => {
          if (textareaRef.current) {
            textareaRef.current.selectionStart = selectionStart;
            textareaRef.current.selectionEnd = selectionEnd;
          }
        });
      }
    }
  }, [value]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const lineNumbersRef = useRef<HTMLDivElement>(null);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });

  // Shared line geometry — ONE source of truth so the line-number gutter and the
  // code column always have identical pixel heights. Fixes vertical drift on
  // Android WebView, where separate scroll layers (line numbers / highlight /
  // textarea) each scrolled independently and fell out of sync as code grew.
  const LINE_HEIGHT = Math.round(fontSize * 1.5);
  const GUTTER = 40;
  const PAD = 8;

  // ANDROID 13 / ColorOS WebView FIX (caret misalignment):
  //
  // SYMPTOM: On Android 13 (esp. Oppo/ColorOS 13), the text caret "|" inside
  // the code editor appears at the WRONG X coordinate — typically shifted
  // ~40px to the LEFT of where the text actually renders. On desktop Chrome
  // (and the Z.ai web preview), the caret is perfectly aligned.
  //
  // ROOT CAUSE: This is a known Chromium WebView bug
  // (https://issues.chromium.org/41346641 — "input's cursor position wrong
  // when different padding-top"). It triggers when a <textarea> has
  // ASYMMETRIC horizontal padding (e.g. padding-left: 40px while padding-
  // right: 8px). The textarea's text glyphs DO respect the padding, but the
  // caret position is computed via a different code path that doesn't
  // correctly account for asymmetric padding on Android WebView.
  //
  // Desktop Chrome computes both caret and glyph positions the same way, so
  // the bug doesn't manifest. Mobile WebView (especially ColorOS 13, which
  // ships a patched Chromium with extra IME handling) shows the bug.
  //
  // FIX: Use IDENTICAL padding on BOTH the <pre> highlight layer AND the
  // <textarea> overlay. This is the official recommendation from the overlay
  // syntax-highlighting technique (Helge Sverre's article, CSS-Tricks, and
  // the Kilo-Org/kilocode#7808 fix all confirm this).
  //
  // Previously:
  //   pre      padding: 8px 8px 8px 0       (left padding = 0, relied on a
  //                                          40px inline span for line nums)
  //   textarea padding: 8px 8px 8px 40px    (left padding = GUTTER = 40px)
  //
  // The 40px asymmetry is exactly what triggers the Android bug.
  //
  // Now:
  //   pre      padding: 8px 8px 8px 40px    (matches textarea)
  //   textarea padding: 8px 8px 8px 40px    (unchanged)
  //   line numbers live in a SEPARATE sticky column at left:0, width:40,
  //   rendered as a sibling of the <pre> (not inside it).
  //
  // The sticky column stays visible during horizontal scroll (so line
  // numbers don't disappear when the user scrolls right to see long code),
  // and scrolls vertically in sync with the code because it lives inside the
  // same scroll container.
  const MONO_FONT =
    "'Menlo', 'Monaco', 'Courier New', 'Roboto Mono', 'Droid Sans Mono', monospace";

  // Autocomplete state
  const [acVisible, setAcVisible] = useState(false);
  const [acSuggestions, setAcSuggestions] = useState<Suggestion[]>([]);
  const [acSelectedIndex, setAcSelectedIndex] = useState(0);
  const [acPosition, setAcPosition] = useState({ top: 0, left: 0 });
  const acReplaceRange = useRef<{ start: number; end: number }>({ start: 0, end: 0 });
  // Track if last input was a paste — to skip autocomplete (avoid popup flash + crash)
  const lastInputWasPaste = useRef(false);
  // Debounce timer for autocomplete
  const acDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lines = value.split("\n");

  // Memoize extracted variables/functions from code — only recompute when value changes
  const globalVars = useMemo(() => extractGlobalVars(value), [value]);
  const localVars = useMemo(() => extractLocalVars(value), [value]);
  const userFns = useMemo(() => extractUserFunctionNames(value), [value]);

  // The line numbers + highlighted code live inside ONE scroll container and are
  // rendered as sibling rows, so they can never drift vertically. The textarea is
  // a non-scrolling transparent overlay sized to the content; because it is also a
  // child of the same scroll container, it scrolls together with them naturally —
  // no manual scrollTop syncing (which is what drifted on Android).
  const resizeTextarea = useCallback(() => {
    const pre = preRef.current;
    const ta = textareaRef.current;
    const ln = lineNumbersRef.current;
    if (!pre || !ta) return;
    const w = pre.scrollWidth;
    const h = pre.scrollHeight;
    ta.style.width = `${w}px`;
    ta.style.height = `${h}px`;
    // Line-numbers column matches the content height so it scrolls in sync
    // and never shows trailing empty space below the last line.
    if (ln) ln.style.height = `${h}px`;
  }, []);

  const ensureCaretVisible = useCallback(() => {
    const sc = scrollRef.current;
    const ta = textareaRef.current;
    if (!sc || !ta) return;
    const line = ta.value.slice(0, ta.selectionStart).split("\n").length;
    const top = PAD + (line - 1) * LINE_HEIGHT;
    const bottom = top + LINE_HEIGHT;
    if (top < sc.scrollTop) sc.scrollTop = top;
    else if (bottom > sc.scrollTop + sc.clientHeight) sc.scrollTop = bottom - sc.clientHeight;
  }, [fontSize]);

  const syncLayout = useCallback(() => {
    resizeTextarea();
    ensureCaretVisible();
  }, [resizeTextarea, ensureCaretVisible]);

  const updateCursorPos = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    const pos = ta.selectionStart;
    const before = ta.value.slice(0, pos);
    const line = before.split("\n").length;
    const col = pos - before.lastIndexOf("\n");
    setCursorPos({ line, col });
  };

  /**
   * Compute popup position based on caret location.
   * Approximation: count lines/chars before caret, multiply by line height & char width.
   * Good enough for mobile + desktop, no expensive getBoundingClientRect per char.
   */
  const computePopupPosition = (caretPos: number): { top: number; left: number } => {
    const ta = textareaRef.current;
    const sc = scrollRef.current;
    if (!ta) return { top: 0, left: 0 };
    const before = ta.value.slice(0, caretPos);
    const lineNum = before.split("\n").length;
    const colInLine = caretPos - before.lastIndexOf("\n");
    const charWidth = fontSize * 0.6;  // approximate for monospace
    const scrollTop = sc ? sc.scrollTop : 0;
    const scrollLeft = sc ? sc.scrollLeft : 0;
    const editorRect = (sc || ta).getBoundingClientRect();
    // Use viewport coordinates from the actual editor container. Previously
    // these were only editor-local coordinates, so the fixed popup jumped to
    // the page's top-left and covered the code being edited.
    const top = editorRect.top + PAD + (lineNum - 1) * LINE_HEIGHT - scrollTop + LINE_HEIGHT + 4;
    const left = editorRect.left + GUTTER + PAD + (colInLine - 1) * charWidth - scrollLeft;
    return { top, left };
  };

  /**
   * Trigger autocomplete — debounced 80ms to avoid computing on every keystroke.
   * Skip if last input was a paste (avoid popup flash + perf hit on huge paste).
   *
   * BUG FIX (penting): Jangan guna `value` dari closure sebab ia STALE —
   * bila user type, onChange(newValue) update parent state tapi `value` prop
   * belum propagate dalam render cycle ini. Popup tak muncul sebab kena
   * guna value lama. Hanya muncul bila user padam (sebab masa tu value
   * dah sync). Fix: baca `ta.value` langsung dari textarea element —
   * ia sentiasa current (DOM source of truth).
   */
  const triggerAutocomplete = useCallback(() => {
    if (lastInputWasPaste.current) {
      lastInputWasPaste.current = false;
      setAcVisible(false);
      return;
    }
    if (acDebounceRef.current) clearTimeout(acDebounceRef.current);
    acDebounceRef.current = setTimeout(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      // CRITICAL: guna ta.value (DOM, always current), BUKAN value (closure, stale)
      const currentValue = ta.value;
      const caretPos = ta.selectionStart;
      // Re-extract vars dari CURRENT value, bukan dari memoized (yang juga stale)
      const currentGlobals = extractGlobalVars(currentValue);
      const currentLocals = extractLocalVars(currentValue);
      const currentProps = extractPropsVars(currentValue);
      const currentUserFns = extractUserFunctionNames(currentValue);
      // CROSS-SCRIPT GLOBALS: merge with `extraGlobalVars` (globals from
      // sibling scripts in the project). Dedup via Set so a var defined in
      // BOTH the current script and another script appears only once.
      const mergedGlobals = Array.from(new Set([...currentGlobals, ...extraGlobalVars]));
      // CROSS-SCRIPT PROPS: merge current script's self.props.X with
      // extraPropsVars (props from sibling scripts on the same parent).
      // This lets the autocomplete suggest `self.props.hp` even when the
      // user is writing in a DIFFERENT script that hasn't defined `hp` yet.
      const mergedProps = Array.from(new Set([...currentProps, ...(extraPropsVars || [])]));
      const result = buildSuggestions(currentValue, caretPos, {
        globalVars: mergedGlobals,
        localVars: currentLocals,
        objectNames,
        userFunctions: currentUserFns,
        propsVars: mergedProps,
      });
      if (result && result.suggestions.length > 0) {
        acReplaceRange.current = { start: result.replaceStart, end: result.replaceEnd };
        setAcSuggestions(result.suggestions);
        setAcSelectedIndex(0);
        setAcPosition(computePopupPosition(caretPos));
        setAcVisible(true);
      } else {
        setAcVisible(false);
      }
    }, 80);
  }, [objectNames, fontSize, extraGlobalVars, extraPropsVars]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    // Detect paste via inputType — modern browsers provide this on InputEvent
    // For React.ChangeEvent, we check e.nativeEvent.inputType
    const nativeEvent = e.nativeEvent as any;
    if (nativeEvent?.inputType === "insertFromPaste") {
      lastInputWasPaste.current = true;
      setAcVisible(false);
    }
    onChange(e.target.value);
    requestAnimationFrame(() => {
      syncLayout();
      updateCursorPos();
      triggerAutocomplete();
    });
  };

  /**
   * Insert a suggestion into the code.
   * Replace the range [acReplaceRange.start, acReplaceRange.end] with suggestion.insertText.
   */
  const insertSuggestion = (s: Suggestion) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const { start, end } = acReplaceRange.current;
    const newValue = value.slice(0, start) + s.insertText + value.slice(end);
    onChange(newValue);
    setAcVisible(false);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        const newCursor = start + s.insertText.length;
        textareaRef.current.selectionStart = textareaRef.current.selectionEnd = newCursor;
        textareaRef.current.focus();
      }
    });
  };

  const dismissAutocomplete = () => {
    setAcVisible(false);
  };

  /**
   * Handle paste — lightweight filter to prevent crashes on huge paste.
   *
   * Strategy:
   *  1. Read clipboard text (may be huge — 100KB+)
   *  2. Truncate to MAX_PASTE_LENGTH (50KB) to protect memory & parser
   *  3. Strip control chars except newlines/tabs (some clipboard sources have weird chars)
   *  4. Set flag to skip autocomplete trigger (popup would be jarring + slow)
   *  5. Let default paste proceed (we just preview/modify via preventDefault)
   *
   * Performance: all string ops are O(n) and very fast even for 50KB.
   * The expensive part is React re-render + parser; truncation keeps those bounded.
   */
  const MAX_PASTE_LENGTH = 50000;  // 50KB — enough for ~1500 lines of code
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    lastInputWasPaste.current = true;
    setAcVisible(false);
    const clipData = e.clipboardData;
    if (!clipData) return;
    let text = clipData.getData("text/plain");
    if (!text) return;
    // Strip null bytes & other control chars except \n \t \r
    text = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");
    // Normalize line endings to \n
    text = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    // Truncate if too long — protect memory & parser
    if (text.length > MAX_PASTE_LENGTH) {
      text = text.slice(0, MAX_PASTE_LENGTH) + "\n# [truncated: paste exceeded 50KB limit]\n";
      console.warn(`Paste truncated from ${text.length} to ${MAX_PASTE_LENGTH} chars`);
    }
    // If text was modified, manually insert it; else let default proceed
    if (text !== clipData.getData("text/plain")) {
      e.preventDefault();
      const ta = textareaRef.current;
      if (!ta) return;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const newValue = value.slice(0, start) + text + value.slice(end);
      onChange(newValue);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          const newCursor = start + text.length;
          textareaRef.current.selectionStart = textareaRef.current.selectionEnd = newCursor;
          syncLayout();
          updateCursorPos();
        }
      });
    }
    // Else: let native paste happen (text was clean)
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const ta = e.currentTarget;

    // Autocomplete navigation — handle BEFORE other key handlers so popup takes priority
    if (acVisible && acSuggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setAcSelectedIndex(i => (i + 1) % Math.min(acSuggestions.length, 8));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setAcSelectedIndex(i => (i - 1 + Math.min(acSuggestions.length, 8)) % Math.min(acSuggestions.length, 8));
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        // Insert selected suggestion (only if user hasn't pressed Shift+Tab for outdent)
        if (!(e.key === "Tab" && e.shiftKey)) {
          e.preventDefault();
          insertSuggestion(acSuggestions[acSelectedIndex]);
          return;
        }
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setAcVisible(false);
        return;
      }
    }

    if (e.key === "Tab") {
      e.preventDefault();
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const indent = "  ";
      if (e.shiftKey) {
        // Outdent
        const lineStart = ta.value.lastIndexOf("\n", start - 1) + 1;
        if (ta.value.slice(lineStart, lineStart + 2) === "  ") {
          const newValue = ta.value.slice(0, lineStart) + ta.value.slice(lineStart + 2);
          onChange(newValue);
          requestAnimationFrame(() => {
            if (textareaRef.current) {
              textareaRef.current.selectionStart = Math.max(lineStart, start - 2);
              textareaRef.current.selectionEnd = Math.max(lineStart, end - 2);
            }
          });
        }
      } else {
        const newValue = ta.value.slice(0, start) + indent + ta.value.slice(end);
        onChange(newValue);
        requestAnimationFrame(() => {
          if (textareaRef.current) {
            textareaRef.current.selectionStart = textareaRef.current.selectionEnd = start + indent.length;
          }
        });
      }
    } else if (e.key === "Enter") {
      // Auto-indent
      e.preventDefault();
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const lineStart = ta.value.lastIndexOf("\n", start - 1) + 1;
      const currentLine = ta.value.slice(lineStart, start);
      const match = currentLine.match(/^(\s*)/);
      const baseIndent = match ? match[1] : "";
      // Extra indent if line ends with ':'
      const extraIndent = currentLine.trimEnd().endsWith(":") ? "  " : "";
      const insert = "\n" + baseIndent + extraIndent;
      const newValue = ta.value.slice(0, start) + insert + ta.value.slice(end);
      onChange(newValue);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          const newCursor = start + insert.length;
          textareaRef.current.selectionStart = textareaRef.current.selectionEnd = newCursor;
        }
      });
    } else if (e.key === "(") {
      // Auto-close paren
      e.preventDefault();
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const newValue = ta.value.slice(0, start) + "()" + ta.value.slice(end);
      onChange(newValue);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = textareaRef.current.selectionEnd = start + 1;
        }
      });
    } else if (e.key === '"') {
      e.preventDefault();
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const newValue = ta.value.slice(0, start) + '""' + ta.value.slice(end);
      onChange(newValue);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = textareaRef.current.selectionEnd = start + 1;
        }
      });
    }
    requestAnimationFrame(() => {
      syncLayout();
      updateCursorPos();
    });
  };

  // Resize the textarea overlay whenever the code changes so it always covers the
  // full content (which also keeps it scrolling in lockstep with the line numbers).
  useEffect(() => {
    resizeTextarea();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, resizeTextarea]);

  useEffect(() => {
    syncLayout();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontSize]);

  return (
    <div className="flex flex-col h-full bg-[#1e1e1e] text-[#d4d4d4] overflow-hidden">
      {/* Editor body */}
      <div className="flex-1 overflow-hidden relative">
        {/* ONE scroll container holds the line-numbers column, the highlighted
            code <pre>, AND the transparent <textarea> overlay as siblings.
            Because all three live in the same scroller, they scroll together
            vertically AND horizontally — no manual scrollTop syncing (which
            is what drifted on Android). */}
        <div
          ref={scrollRef}
          className="absolute inset-0 overflow-auto no-scrollbar bg-[#1e1e1e]"
        >
          {/*
            ANDROID 13 / ColorOS CARET FIX — line-numbers column.

            Previously, line numbers lived INSIDE the <pre> as inline spans
            with width: GUTTER. That required the <pre> to have padding-left:0
            while the <textarea> had padding-left: GUTTER — an asymmetric
            padding mismatch that triggers the Chromium caret-position bug
            on Android WebView (issues.chromium.org/41346641).

            Now the line numbers live in their OWN absolutely-positioned
            column at left:0, width:GUTTER. Both the <pre> and <textarea>
            have IDENTICAL padding (padding-left: GUTTER), so the Android
            caret calculation matches the text glyph position.

            position: sticky; left: 0 keeps the line numbers visible when
            the user scrolls horizontally to view long code lines. The
            column scrolls vertically with the content because it lives
            inside the scroll container.
          */}
          <div
            ref={lineNumbersRef}
            aria-hidden="true"
            className="pointer-events-none select-none editor-line-numbers"
            style={{
              position: "sticky",
              left: 0,
              float: "left",
              width: GUTTER,
              minWidth: GUTTER,
              maxWidth: GUTTER,
              margin: 0,
              padding: `${PAD}px 0`,
              boxSizing: "border-box",
              fontSize,
              lineHeight: `${LINE_HEIGHT}px`,
              fontFamily: MONO_FONT,
              color: "#858585",
              textAlign: "right",
              whiteSpace: "pre",
              background: "#1e1e1e",
              zIndex: 2,
              WebkitTextSizeAdjust: "100%",
              textSizeAdjust: "100%",
            }}
          >
            {lines.map((_, idx) => (
              <div
                key={idx}
                style={{
                  height: LINE_HEIGHT,
                  lineHeight: `${LINE_HEIGHT}px`,
                  paddingRight: PAD,
                  whiteSpace: "pre",
                  boxSizing: "border-box",
                }}
              >
                {idx + 1}
              </div>
            ))}
          </div>

          <pre
            ref={preRef}
            aria-hidden="true"
            className="pointer-events-none select-none"
            style={{
              display: "block",
              minWidth: "100%",
              margin: 0,
              // CRITICAL: padding must MATCH the textarea below exactly,
              // including padding-left: GUTTER. Asymmetric padding between
              // <pre> and <textarea> is what causes the Android 13 / ColorOS
              // caret to drift away from the visible text.
              padding: `${PAD}px ${PAD}px ${PAD}px ${GUTTER}px`,
              fontSize,
              lineHeight: `${LINE_HEIGHT}px`,
              // Android WebView-safe monospace stack: generic 'monospace' last so the OS
              // picks its native mono font (Droid Sans Mono on Android).
              fontFamily: MONO_FONT,
              whiteSpace: "pre",
              wordBreak: "keep-all",
              WebkitTextSizeAdjust: "100%",
              textSizeAdjust: "100%",
              boxSizing: "border-box",
            }}
          >
            {lines.map((line, idx) => {
              const tokens = tokenizeLine(line);
              return (
                // One plain line box per row, exactly LINE_HEIGHT tall — NO flex and
                // NO forced height + centering. A <textarea> draws each line at the
                // TOP of its line box, so a flex row that vertically centers the text
                // makes the caret (from the textarea) appear ABOVE the highlight.
                // Block rows with the same line-height keep both in lockstep.
                <div
                  key={idx}
                  style={{
                    height: LINE_HEIGHT,
                    lineHeight: `${LINE_HEIGHT}px`,
                    whiteSpace: "pre",
                    boxSizing: "border-box",
                  }}
                >
                  <span
                    style={{
                      whiteSpace: "pre",
                      wordBreak: "keep-all",
                      color: "#d4d4d4",
                    }}
                  >
                    {tokens.length === 0 ? (
                      <span>&nbsp;</span>
                    ) : (
                      tokens.map((t, i) => (
                        <span key={i} style={{ color: TOKEN_COLORS[t.type] }}>
                          {t.value}
                        </span>
                      ))
                    )}
                  </span>
                </div>
              );
            })}
          </pre>

          {/* Textarea (transparent text, caret visible) — non-scrolling overlay sized to
              the content so it scrolls in lockstep with the line numbers + highlight.

              ANDROID 13 / ColorOS FIX: padding must be IDENTICAL to the <pre> above
              (including padding-left: GUTTER). Do NOT add any extra horizontal padding
              that the <pre> doesn't have, or the caret position calculation in Android
              WebView will diverge from the text glyph position.

              Other Android hardening:
              - font-variant-ligatures: none — disables Fira/Roboto Mono ligatures
                like ==, =>, != that shift character widths on Android.
              - font-feature-settings: "liga" 0, "calt" 0 — same, with higher
                specificity for Chromium WebView.
              - -webkit-user-modify: read-write — explicitly tells WebView this is
                an editable region, avoiding some IME composition quirks.
          */}
          <textarea
            ref={textareaRef}
            value={value}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onKeyUp={() => { updateCursorPos(); ensureCaretVisible(); }}
            onClick={() => { updateCursorPos(); ensureCaretVisible(); dismissAutocomplete(); }}
            onSelect={() => { updateCursorPos(); ensureCaretVisible(); }}
            onPaste={handlePaste}
            onBlur={() => setTimeout(() => setAcVisible(false), 150)}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            wrap="off"
            placeholder={placeholder}
            // editor-clip = reliable clip on Android WebView (textareas can ignore
            // inline overflow:hidden, so this class enforces it with !important).
            className="editor-clip bg-transparent resize-none outline-none"
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              margin: 0,
              border: 0,
              // padding MUST match the <pre> exactly — see comment above.
              padding: `${PAD}px ${PAD}px ${PAD}px ${GUTTER}px`,
              boxSizing: "border-box",
              fontSize,
              lineHeight: `${LINE_HEIGHT}px`,
              fontFamily: MONO_FONT,
              color: "transparent",
              caretColor: "#aeafad",
              whiteSpace: "pre",
              wordBreak: "keep-all",
              overflow: "hidden",
              WebkitTextSizeAdjust: "100%",
              textSizeAdjust: "100%",
              // Android-specific text-rendering hardening
              fontVariantLigatures: "none",
              fontFeatureSettings: '"liga" 0, "calt" 0',
              WebkitFontSmoothing: "antialiased",
              textRendering: "optimizeLegibility",
              zIndex: 1,
            }}
          />
        </div>
      </div>

      {/* Autocomplete popup — lightweight, custom built, mobile-friendly */}
      <AutocompletePopup
        visible={acVisible}
        suggestions={acSuggestions}
        position={acPosition}
        selectedIndex={acSelectedIndex}
        onSelect={insertSuggestion}
        onDismiss={dismissAutocomplete}
      />

      {/* Status bar (VS Code style) */}
      <div className="flex items-center justify-between bg-[#007acc] text-white text-[10px] px-3 py-0.5 shrink-0">
        <div className="flex items-center gap-3">
          <span>{lines.length} lines</span>
          <span>{value.length} chars</span>
        </div>
        <div className="flex items-center gap-3">
          <span>Ln {cursorPos.line}, Col {cursorPos.col}</span>
          <span>UTF-8</span>
          <span>Python-like</span>
        </div>
      </div>
    </div>
  );
};
