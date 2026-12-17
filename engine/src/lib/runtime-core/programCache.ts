/**
 * Script program cache.
 *
 * Each attached `script` component has a `code` string. Each string is
 * parsed once (into an AST/program), its top-level functions extracted,
 * and then compiled into bytecode. The compiled triples are cached by
 * `script.id + source` so subsequent ticks reuse them.
 *
 * Before Phase-1, both the editor (via `useScriptRunner.compileProgram`
 * cache) and the standalone runtime (`entry.ts`'s `programCache` Map)
 * did this independently. We centralise it here.
 *
 * Future opportunity: share the cache across editor and web export so
 * that immediate "live preview" tweaks only invalidate changed scripts.
 */
import { extractFunctions, parseScript, type Program } from "../scriptEngine";
import {
  compileProgram,
  type CompiledProgram,
} from "../bytecode";

export interface CachedProgram {
  program: Program;
  functions: ReturnType<typeof extractFunctions>;
  /** FIX (TRY/EXCEPT + DEFAULT ARGS): null bila bytecode compiler tak sokong
   *  sesuatu statement (try/except, funcdef default args) — pemanggil mesti
   *  jatuh ke tree-walker runEvent (semantik rujukan). */
  compiled: CompiledProgram | null;
  /** Sebab bytecode tak boleh dibina (untuk log fallback). */
  compileError?: string;
}

/**
 * Read `script.code` (or fall back to empty), then ensure the script is
 * parsed + extracted + compiled and that the result is cached. Returns
 * `null` only when the script has no usable code.
 */
export function getOrCompileProgram(
  cache: Map<string, CachedProgram>,
  script: any
): CachedProgram | null {
  const source = String(script?.code || "").trim();
  if (!source) return null;
  const key = `${script?.id || "anon"}:${source}`;
  let cached = cache.get(key);
  if (!cached) {
    // FIX (RESILIENT DISPATCH): ParseError (skrip rosak) dahulu naik tanpa
    // tangkapan dari getOrCompileProgram dan meruntuhkan SELURUH dispatch
    // event — skrip objek lain turut terbatal tanpa ralat yang kelihatan.
    // Kini ralat parse direkod dalam cached (compiled=null) — pemanggil
    // jatuh ke tree-walker dengan log, game terus berjalan, dan imbasan
    // boot export runtime menunjukkan ralat pada overlay.
    let program: Program = [];
    let functions: ReturnType<typeof extractFunctions> = {};
    let compiled: CompiledProgram | null = null;
    let compileError: string | undefined;
    try {
      program = parseScript(source);
      functions = extractFunctions(program);
      try {
        compiled = compileProgram(program);
      } catch (error) {
        compileError = error instanceof Error ? error.message : String(error);
      }
    } catch (error) {
      compileError = error instanceof Error ? error.message : String(error);
    }
    cached = { program, functions, compiled, compileError };
    cache.set(key, cached);
  }
  return cached;
}

/** Editor-style cache helper keyed by (script id + code hash) so the
 * editor's existing `compileCacheRef` shape (Laravel-style) can also
 * pour into the same Map. */
export function getOrCompileProgramById(
  cache: Map<string, CachedProgram>,
  scriptId: string,
  source: string
): CachedProgram | null {
  const trimmed = String(source || "").trim();
  if (!trimmed) return null;
  const hash = djb2(trimmed);
  const key = `${scriptId}:${trimmed.length}:${hash}`;
  let cached = cache.get(key);
  if (!cached) {
    // FIX (RESILIENT DISPATCH): sama seperti getOrCompileProgram — ralat
    // parse direkod, bukan di-rethrow (lihat komen di atas).
    let program: Program = [];
    let functions: ReturnType<typeof extractFunctions> = {};
    let compiled: CompiledProgram | null = null;
    let compileError: string | undefined;
    try {
      program = parseScript(trimmed);
      functions = extractFunctions(program);
      try {
        compiled = compileProgram(program);
      } catch (error) {
        compileError = error instanceof Error ? error.message : String(error);
      }
    } catch (error) {
      compileError = error instanceof Error ? error.message : String(error);
    }
    cached = { program, functions, compiled, compileError };
    cache.set(key, cached);
    // LRU-ish bound — match the editor's >100 entries eviction policy.
    if (cache.size > 100) {
      const firstKey = cache.keys().next().value as string | undefined;
      if (firstKey) cache.delete(firstKey);
    }
  }
  return cached;
}

/** Lightweight djb2 hash for cache-key fingerprinting. */
function djb2(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) - hash + input.charCodeAt(i)) | 0;
  }
  return hash;
}
