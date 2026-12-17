 
/**
 * ScriptingGuidePopup — Official bilingual tutorial and reference
 * for the Applet Engine custom Python-like scripting language.
 *
 * ARCHITECTURE
 * ============
 * - All UI strings (button labels, search placeholder, footer) guna i18n.t()
 * - Each chapter has separate titleMs/titleEn, pitchMs/pitchEn
 * - Each section has separate bodyMs/bodyEn
 * - ALL CODE EXAMPLES stay in English (universal — Python-like syntax)
 * - When language = Melayu, the body text becomes "Malay notes" explaining the English code
 * - When language = English, the body text matches the code naturally
 *
 * LANGUAGE DETECTION
 * ==================
 * - Auto-detect dari browser: navigator.language.startsWith("ms") → Melayu
 * - Lain-lain → English (default)
 * - User boleh override via setLanguage() — saved ke localStorage
 *
 * WHY CODE STAYS ENGLISH
 * ======================
 * Code is universal. Function names like velocity_obj(), play_sound() are English.
 * Translating function names would break the engine. So code = English always.
 * In Melayu mode, the explanation text acts as "Malay notes" that describe
 * what the English code does — same as how developers comment code in their
 * native language but keep the code itself in English.
 */
import React, { useMemo, useState } from "react";
import { X, Lightbulb, Search, Copy, Check } from "lucide-react";
import { t, useLanguage, getLanguage } from "@/lib/i18n";
import {
  GUIDE_GROUPS,
  CHAPTER_META,
  REWRITTEN_CHAPTERS,
  type GuideGroupId,
} from "./guideRewrittenChapters";
import {
  SCRIPT_ALL_FUNCTIONS,
  SCRIPT_EVENTS,
  SCRIPT_GLOBALS,
  SCRIPT_KEYWORDS,
  SCRIPT_METHODS,
  OBJECT_PROPERTIES,
  PROPERTY_GROUPS,
} from "@/lib/scriptApiRegistry";

type Props = {
  visible: boolean;
  onClose: () => void;
  /** If provided, the popup opens with this chapter selected instead of the
   *  default ("mental-model"). Used by tools/settings to deep-link to a
   *  relevant API reference chapter. */
  initialChapterId?: string;
};

/**
 * FIX (I18N EXPANSION): Setiap field ada 4 versi bahasa — en (wajib),
 * ms, id, es (optional). Kalau current language tak ada translation,
 * fallback ke `en`.
 */
type Section = {
  headingMs?: string;
  headingEn?: string;
  headingId?: string;
  headingEs?: string;
  bodyMs?: string;
  bodyEn?: string;
  bodyId?: string;
  bodyEs?: string;
  code?: string;
  notesMs?: string[];
  notesEn?: string[];
  notesId?: string[];
  notesEs?: string[];
};

type Chapter = {
  id: string;
  group?: GuideGroupId;
  titleMs: string;
  titleEn: string;
  titleId?: string;
  titleEs?: string;
  pitchMs: string;
  pitchEn: string;
  pitchId?: string;
  pitchEs?: string;
  sections: Section[];
};

const code = (s: string) => s.trim();

/**
 * FIX (I18N EXPANSION): Helper function untuk pick localized string.
 * Priority: current language → English fallback.
 *
 * Usage: pickStr({ en: "Hello", ms: "Selamat", id: "Halo", es: "Hola" }, "id")
 * Returns: "Halo"
 */
function pickStr(fields: { en?: string; ms?: string; id?: string; es?: string }, lang: string): string {
  const base = lang.split("-")[0].toLowerCase();
  if (base === "ms" && fields.ms) return fields.ms;
  if (base === "id" && fields.id) return fields.id;
  if (base === "es" && fields.es) return fields.es;
  return fields.en || fields.ms || "";
}

/** Helper untuk pick localized array (notes). */
function pickArr(fields: { en?: string[]; ms?: string[]; id?: string[]; es?: string[] }, lang: string): string[] | undefined {
  const base = lang.split("-")[0].toLowerCase();
  if (base === "ms" && fields.ms) return fields.ms;
  if (base === "id" && fields.id) return fields.id;
  if (base === "es" && fields.es) return fields.es;
  return fields.en || fields.ms;
}

const CHAPTERS: Chapter[] = [
  // ============================================================
  // BAB 0 — MENTAL MODEL
  // ============================================================
  {
    id: "mental-model",
    titleMs: "Bab 0 — Model Minda: Cara Engine Berfikir",
    titleEn: "Chapter 0 — Mental Model: How the Engine Thinks",
    titleId: "Bab 0 — Model Mental: Cara Engine Berpikir",
    titleEs: "Capítulo 0 — Modelo Mental: Cómo Piensa el Engine",
    pitchMs: "Fahami struktur asas sebelum menulis skrip.",
    pitchEn: "Understand the basic structure before writing scripts.",
    pitchId: "Pahami struktur dasar sebelum menulis skrip.",
    pitchEs: "Entiende la estructura básica antes de escribir scripts.",
    sections: [
      {
        headingMs: "Game → Scene → Object → Component → Script → Event",
        headingEn: "Game → Scene → Object → Component → Script → Event",
        headingId: "Game → Scene → Object → Component → Script → Event",
        headingEs: "Game → Scene → Object → Component → Script → Event",
        bodyMs:
          "Projek disusun secara berlapis. Game mengandungi scene. Scene mengandungi object. Object mempunyai component dan skrip. Skrip mengandungi event seperti on run dan on tick.",
        bodyEn:
          "The project is layered. A game contains scenes. A scene contains objects. An object has components and scripts. A script contains events such as on run and on tick.",
        bodyId:
          "Proyek disusun secara berlapis. Game berisi scene. Scene berisi object. Object memiliki component dan skrip. Skrip berisi event seperti on run dan on tick.",
        bodyEs:
          "El proyecto se organiza en capas. Un game contiene scenes. Una scene contiene objects. Un object tiene components y scripts. Un script contiene eventos como on run y on tick.",
        code: code(`
Game
  Scene: "Level 1"
    Object: "player"
      Component: sprite / collision / rigidbody / text / script
      Script:
        on run: ...
        on tick: ...
        on obj_touch("down", "button_jump"): ...
`),
      },
      {
        headingMs: "Object adalah Node",
        headingEn: "Objects are Nodes",
        headingId: "Object adalah Node",
        headingEs: "Los Objects son Nodos",
        bodyMs:
          "Setiap object adalah node dalam tree. Object boleh ada children (nested). Bila parent bergerak, semua children ikut (inherit transform). Ini penting untuk hierarchy dan scene streaming.",
        bodyEn:
          "Every object is a node in a tree. Objects can have children (nested). When the parent moves, all children follow (inherit transform). This is important for hierarchy and scene streaming.",
        bodyId:
          "Setiap object adalah node dalam tree. Object bisa memiliki children (bersarang). Saat parent bergerak, semua children ikut (inherit transform). Ini penting untuk hierarchy dan scene streaming.",
        bodyEs:
          "Cada object es un nodo en un árbol. Los objects pueden tener children (anidados). Cuando el parent se mueve, todos los children lo siguen (inherit transform). Esto es importante para la jerarquía y el scene streaming.",
        code: code(`
# Tree structure:
player
  child: "weapon"
  child: "shield"

# Move parent → children follow
transform_obj("player", x=100)
# weapon + shield automatically at player + their local offset
`),
      },
      {
        headingMs: "Event-Driven: Skrip hanya jalan bila ada event",
        headingEn: "Event-Driven: Scripts only run on events",
        headingId: "Event-Driven: Skrip hanya berjalan saat ada event",
        headingEs: "Event-Driven: Los scripts solo se ejecutan en eventos",
        bodyMs:
          "Skrip tak berjalan secara berterusan. Ia hanya jalan bila event berlaku — tick (setiap frame), touch (sentuhan), collision (perlanggaran), key (kekunci), dll. Setiap event adalah pintu masuk yang berasingan.",
        bodyEn:
          "Scripts don't run continuously. They only run when an event occurs — tick (every frame), touch, collision, key, etc. Each event is a separate entry point.",
        bodyId:
          "Skrip tidak berjalan secara terus-menerus. Ia hanya berjalan saat event terjadi — tick (setiap frame), touch (sentuhan), collision (tabrakan), key (tombol), dll. Setiap event adalah pintu masuk yang terpisah.",
        bodyEs:
          "Los scripts no se ejecutan continuamente. Solo se ejecutan cuando ocurre un evento — tick (cada frame), touch, collision, key, etc. Cada evento es un punto de entrada separado.",
        code: code(`
on run:        # once when Play starts
  print("Game started")

on tick:       # every frame (60fps)
  g.timer += delta

on obj_touch("down", "button"):  # when "button" is touched
  print("Clicked!")
`),
      },
    ],
  },

  // ============================================================
  // BAB 1 — SYNTAX 101
  // ============================================================
  {
    id: "syntax-101",
    titleMs: "Bab 1 — Sintaks Asas",
    titleEn: "Chapter 1 — Syntax Basics",
    titleId: "Bab 1 — Sintaks Dasar",
    titleEs: "Capítulo 1 — Sintaxis Básica",
    pitchMs: "Asas tatabahasa skrip — indentasi, komen, jenis data.",
    pitchEn: "Basic script grammar — indentation, comments, data types.",
    pitchId: "Tata bahasa dasar skrip — indentasi, komentar, tipe data.",
    pitchEs: "Gramática básica del script — indentación, comentarios, tipos de datos.",
    sections: [
      {
        headingMs: "Indentasi (4 ruang) menentukan blok",
        headingEn: "Indentation (4 spaces) defines blocks",
        headingId: "Indentasi (4 spasi) menentukan blok",
        headingEs: "Indentación (4 espacios) define bloques",
        bodyMs:
          "Sama macam Python. Guna 4 ruang untuk indent. Selepas tanda titik bertindak (:), baris seterusnya mesti diindent. Salah indent = sintaks ralat.",
        bodyEn:
          "Same as Python. Use 4 spaces for indent. After a colon (:), the next line must be indented. Wrong indent = syntax error.",
        bodyId:
          "Sama seperti Python. Gunakan 4 spasi untuk indent. Setelah tanda titik dua (:), baris berikutnya harus diindent. Indentasi salah = error sintaks.",
        bodyEs:
          "Igual que Python. Usa 4 espacios para indentar. Después de dos puntos (:), la siguiente línea debe estar indentada. Indentación incorrecta = error de sintaxis.",
        code: code(`
on tick:
    if g.hp > 0:
        print("alive")
    else:
        print("dead")
`),
      },
      {
        headingMs: "Komen dengan #",
        headingEn: "Comments with #",
        headingId: "Komentar dengan #",
        headingEs: "Comentarios con #",
        bodyMs: "Tulis komen selepas # — engine abaikan baris ini. Berguna untuk nota.",
        bodyEn: "Write comments after # — the engine ignores these lines. Useful for notes.",
        bodyId: "Tulis komentar setelah # — engine mengabaikan baris ini. Berguna untuk catatan.",
        bodyEs: "Escribe comentarios después de # — el engine ignora estas líneas. Útil para notas.",
        code: code(`
on run:
    # This is a comment
    g.score = 0  # Initialize score
`),
      },
      {
        headingMs: "Jenis Data",
        headingEn: "Data Types",
        bodyMs: "Number (nombor), String (teks dalam tanda petik), Boolean (True/False), List (senarai dalam kurung segi empat).",
        bodyEn: "Number, String (text in quotes), Boolean (True/False), List (in square brackets).",
        code: code(`
g.score = 100             # Number
g.name = "Player"         # String
g.alive = True            # Boolean
g.items = ["sword", "shield"]  # List
g.pos = {x: 10, y: 20}         # Dict (dictionary)
l.ammo = 30               # Number (this object only)
`),
      },
      {
        headingMs: "Operator",
        headingEn: "Operators",
        bodyMs: "Matematik: + - * / %. Perbandingan: == != > < >= <=. Logik: and or not (Python style) ATAU && || ! (C-style). Kedua-dua disokong.",
        bodyEn: "Math: + - * / %. Comparison: == != > < >= <=. Logic: and or not (Python style) OR && || ! (C-style). Both are supported.",
        code: code(`
if g.hp <= 0 and g.lives == 0:
    print("Game Over")

# Same thing, C-style:
if g.hp <= 0 && g.lives == 0:
    print("Game Over")
`),
      },
    ],
  },

  // ============================================================
  // BAB 2 — VARIABLES
  // ============================================================
  {
    id: "variables",
    titleMs: "Bab 2 — Pembolehubah (Variables)",
    titleEn: "Chapter 2 — Variables",
    titleId: "Bab 2 — Variabel",
    titleEs: "Capítulo 2 — Variables",
    pitchMs: "Prefix g. / l., kongsi antara skrip, dan nama kosong (auto-scope).",
    pitchEn: "g. / l. prefixes, sharing across scripts, and bare names (auto-scope).",
    pitchId: "Prefix g. / l., berbagi antar skrip, dan nama polos (auto-scope).",
    pitchEs: "Prefijos g. / l., compartir entre scripts, y nombres simples (auto-ámbito).",
    sections: [
      {
        headingMs: "g.NAMA = nilai — Global (kongsi semua skrip)",
        headingEn: "g.NAME = value — Global (shared by every script)",
        headingId: "g.NAMA = nilai — Global (dibagi semua skrip)",
        headingEs: "g.NOMBRE = valor — Global (compartido por todos los scripts)",
        bodyMs:
          "Cara utama buat variable global. `g.number = 0` isytihar + beri nilai permulaan. Variable ini DISIMPAN dalam satu ruang kongsi — semua skrip pada semua object baca/tulis nilai yang sama melalui `g.number`, dan ia kekal walaupun tukar scene. Baca balik dengan `g.number` di skrip mana-mana.",
        bodyEn:
          "The primary way to make a global. `g.number = 0` declares + initializes it. It lives in ONE shared storage — every script on every object reads/writes the same value via `g.number`, and it survives scene switches. Read it back with `g.number` from any script.",
        bodyId:
          "Cara utama membuat variabel global. `g.number = 0` mendeklarasikan + memberi nilai awal. Variabel ini disimpan dalam satu ruang bersama — semua skrip di semua objek membaca/menulis nilai yang sama melalui `g.number`, dan tetap ada saat berganti scene. Baca kembali dengan `g.number` dari skrip mana pun.",
        bodyEs:
          "La forma principal de crear una global. `g.number = 0` la declara + inicializa. Vive en UN almacenamiento compartido — todos los scripts de todos los objetos leen/escriben el mismo valor vía `g.number`, y sobrevive los cambios de escena. Léela con `g.number` desde cualquier script.",
        code: code(`
g.score = 0               # declare + init global
g.player_name = "Hero"

on tick:
    g.score += 1          # update from anywhere
    print_debug("score", g.score)
`),
      },
      {
        headingMs: "l.NAMA = nilai — Local (object ini sahaja)",
        headingEn: "l.NAME = value — Local (this object only)",
        headingId: "l.NAMA = nilai — Lokal (hanya objek ini)",
        headingEs: "l.NOMBRE = valor — Local (solo este objeto)",
        bodyMs:
          "Variable local milik OBJECT ini sahaja — semua skrip pada object yang sama berkongsi nilai `l.xxx` itu, tapi object lain (dengan nama variable sama) tak berlanggar. Guna untuk counter, cooldown, index, dan nilai sementara. Nak salin nilai global ke local? `l.nombor = g.number` — selepas itu l.nombor ialah salinan bebas.",
        bodyEn:
          "A local belongs to THIS object only — every script on the same object shares the same `l.xxx`, but other objects (even with the same variable name) never clash. Use it for counters, cooldowns, indexes, and temp values. To copy a global into a local: `l.nombor = g.number` — after that, l.nombor is an independent copy.",
        bodyId:
          "Variabel lokal milik OBJEK ini saja — semua skrip di objek yang sama berbagi nilai `l.xxx`, tapi objek lain (dengan nama variabel sama) tidak bentrok. Gunakan untuk counter, cooldown, index, dan nilai sementara. Untuk menyalin global ke lokal: `l.nombor = g.number` — setelah itu l.nombor menjadi salinan independen.",
        bodyEs:
          "Una local pertenece solo a ESTE objeto — todos los scripts del mismo objeto comparten el mismo `l.xxx`, pero otros objetos (incluso con el mismo nombre de variable) no chocan. Úsala para contadores, cooldowns, índices y valores temporales. Para copiar una global a una local: `l.nombor = g.number` — después l.nombor es una copia independiente.",
        code: code(`
l.cooldown = 0            # this object's own variable
l.index = 0               # e.g. a list index counter

on tick:
    if l.cooldown > 0:
        l.cooldown -= delta
`),
      },
      {
        headingMs: "Kongsi antara skrip (cross-script)",
        headingEn: "Sharing across scripts (cross-script)",
        headingId: "Berbagi antar skrip (cross-script)",
        headingEs: "Compartir entre scripts (cross-script)",
        bodyMs:
          "Global ialah SATU ruang kongsi untuk semua skrip. Skrip 1 initialize `g.number = 1`; Skrip 2 terus baca `g.number` — TIADA declare tambahan diperlukan, nilai di-load automatik dan tak reset. Skrip 2 boleh salin ke local sendiri: `l.nombor = g.number`. Perubahan dari mana-mana skrip nampak di semua tempat.",
        bodyEn:
          "A global is ONE shared storage for all scripts. Script 1 initializes `g.number = 1`; Script 2 reads `g.number` directly — NO extra declaration needed, the value loads automatically and is never reset. Script 2 can copy it into its own local: `l.nombor = g.number`. Changes from any script are visible everywhere.",
        bodyId:
          "Global adalah SATU ruang bersama untuk semua skrip. Skrip 1 menginisialisasi `g.number = 1`; Skrip 2 langsung membaca `g.number` — TIDAK perlu deklarasi tambahan, nilai di-load otomatis dan tidak di-reset. Skrip 2 dapat menyalin ke lokal sendiri: `l.nombor = g.number`. Perubahan dari skrip mana pun terlihat di semua tempat.",
        bodyEs:
          "Una global es UN almacenamiento compartido para todos los scripts. El Script 1 inicializa `g.number = 1`; el Script 2 lee `g.number` directamente — SIN declaración extra, el valor se carga automáticamente y nunca se reinicia. El Script 2 puede copiarla a su propia local: `l.nombor = g.number`. Los cambios desde cualquier script son visibles en todas partes.",
        code: code(`
# ===== Script 1 (on player) =====
g.number = 0

on collision_enter("ground"):
    g.number += 1

# ===== Script 2 (on label) =====
# g.number is shared — no declaration needed:
on tick:
    l.nombor = g.number     # copy into this object's local
    set_text(f"Count: {l.nombor}")
    print_debug("number:", g.number)
`),
      },
      {
        headingMs: "Nama kosong (auto-scope)",
        headingEn: "Bare names (auto-scope)",
        headingId: "Nama polos (auto-scope)",
        headingEs: "Nombres simples (auto-ámbito)",
        bodyMs:
          "Nama kosong seperti `jump = True` juga disokong — auto-scope: tulis ke locals kalau nama dah wujud sebagai local, kalau tak jadi global. Baca: locals dulu, kalau tak ada baru globals. Dalam def function, nama kosong jadi local. Untuk kesempurnaan, guna prefix `g.` / `l.` supaya scope jelas. Guna `or` untuk nilai default jika variable belum wujud. NOTA: keyword `global NAMA` / `local NAMA` (tanpa titik) sudah DIBUANG dari engine — kini jadi parse error.",
        bodyEn:
          "Bare names like `jump = True` also work — auto-scope: writes go to locals if the name already exists as a local, otherwise it becomes a global. Reads check locals first, then globals. Inside def functions, bare names are local. For clarity, prefer the explicit `g.` / `l.` prefixes. Use `or` for a default value when a variable may not exist yet. NOTE: the `global NAME` / `local NAME` keywords (no dot) have been REMOVED from the engine — they are now a parse error.",
        bodyId:
          "Nama polos seperti `jump = True` juga didukung — auto-scope: tulis ke lokal jika nama sudah ada sebagai lokal, kalau tidak jadi global. Baca: lokal dulu, kalau tidak ada baru global. Di dalam function def, nama polos menjadi lokal. Untuk kejelasan, gunakan prefix `g.` / `l.`. Gunakan `or` untuk nilai default jika variabel belum ada. CATATAN: keyword `global NAMA` / `local NAMA` (tanpa titik) sudah DIHAPUS dari engine — kini menjadi parse error.",
        bodyEs:
          "Los nombres simples como `jump = True` también funcionan — auto-ámbito: escriben a las locales si el nombre ya existe como local, si no se vuelven globales. Las lecturas revisan locales primero, luego globales. Dentro de funciones def, los nombres simples son locales. Para mayor claridad, usa los prefijos `g.` / `l.`. Usa `or` para un valor por defecto si la variable aún no existe. NOTA: las palabras clave `global NOMBRE` / `local NOMBRE` (sin punto) fueron ELIMINADAS del engine — ahora son un error de sintaxis.",
        code: code(`
on run:
    jump = True           # auto → global (new name)
    g.highscore = 0       # explicit global
    l.hp = 100            # explicit per-object local

on tick:
    timer = g.timer or 0  # default value if undefined
    timer += delta
    g.timer = timer
`),
      },
    ],
  },

  // ============================================================
  // BAB 3 — OBJECT MODEL
  // ============================================================
  {
    id: "object-model",
    titleMs: "Bab 3 — Model Object",
    titleEn: "Chapter 3 — Object Model",
    titleId: "Bab 3 — Model Objek",
    titleEs: "Capítulo 3 — Modelo de Objeto",
    pitchMs: "Cara akses dan ubah object dari skrip.",
    pitchEn: "How to access and modify objects from scripts.",
    pitchId: "Cara akses dan ubah objek dari skrip.",
    pitchEs: "Cómo acceder y modificar objetos desde scripts.",
    sections: [
      {
        headingMs: "Akses object dengan nama",
        headingEn: "Access objects by name",
        headingId: "Akses objek dengan nama",
        headingEs: "Acceder a objetos por nombre",
        bodyMs: "Gunakan nama object dalam string. Nama adalah case-sensitive (GameNode ≠ gamenode).",
        bodyEn: "Use the object name in a string. Names are case-sensitive (GameNode ≠ gamenode).",
        bodyId: "Gunakan nama objek dalam string. Nama bersifat case-sensitive (GameNode ≠ gamenode).",
        bodyEs: "Usa el nombre del objeto en un string. Los nombres son case-sensitive (GameNode ≠ gamenode).",
        code: code(`
# Get position
px = get_position_x("player")
py = get_position_y("player")

# Set transform
transform_obj("player", x=100, y=200)
transform_obj("player", sX=50, sY=50)  # scale
transform_obj("player", rot=90)         # rotation
transform_obj("player", opacity=0.5)    # transparency
`),
      },
      {
        headingMs: "Tag dan Layer (# dan .)",
        headingEn: "Tags and Layers (# and .)",
        headingId: "Tag dan Layer (# dan .)",
        headingEs: "Tags y Layers (# y .)",
        bodyMs: "Tanda # cari by tag. Tanda . cari by layer. Berguna bila nak kawal banyak objek serentak (semua enemy).",
        bodyEn: "# searches by tag. . searches by layer. Useful when controlling many objects at once (all enemies).",
        bodyId: "# mencari berdasarkan tag. . mencari berdasarkan layer. Berguna saat mengatur banyak objek sekaligus (semua enemy).",
        bodyEs: "# busca por tag. . busca por layer. Útil cuando controlas muchos objetos a la vez (todos los enemy).",
        code: code(`
# Move ALL objects tagged "enemy"
velocity_obj("#enemy", vx=-100)

# Destroy ALL objects in layer "bullets"
destroy_obj(".bullets")

# Count enemies
count = obj_count("#enemy")
`),
      },
      {
        headingMs: "Dot notation untuk child (Node.parent.child)",
        headingEn: "Dot notation for children (Node.parent.child)",
        headingId: "Dot notation untuk child (Node.parent.child)",
        headingEs: "Dot notation para children (Node.parent.child)",
        bodyMs: "Gunakan titik untuk akses child secara spesifik. Contoh: 'player.weapon' akses weapon yang anak kepada player.",
        bodyEn: "Use dots to access children specifically. Example: 'player.weapon' accesses weapon that is a child of player.",
        bodyId: "Gunakan titik untuk mengakses child secara spesifik. Contoh: 'player.weapon' mengakses weapon yang merupakan child dari player.",
        bodyEs: "Usa puntos para acceder a children de forma específica. Ejemplo: 'player.weapon' accede al weapon que es child de player.",
        code: code(`
# Access child of player
transform_obj("player.weapon", x=20)

# Access deeply nested child
transform_obj("World.Chunk1.Tree", y=100)
`),
      },
      {
        headingMs: "Object attributes — baca/tulis transform terus",
        headingEn: "Object attributes — read/write transform directly",
        headingId: "Atribut object — baca/tulis transform langsung",
        headingEs: "Atributos de object — leer/escribir transform directamente",
        bodyMs: "Setiap object expose atribut transform terus dalam expression. x/y untuk root = world; untuk child = LOCAL (relative parent). Guna world_x/world_y untuk posisi sebenar. visible=False sembunyikan object dan semua child (physics/script tetap jalan).",
        bodyEn: "Every object exposes its transform attributes directly in expressions. x/y for a root = world; for a child = LOCAL (parent-relative). Use world_x/world_y for the real on-screen position. visible=False hides the object and all children (physics/scripts still run).",
        bodyId: "Setiap object mengekspos atribut transform langsung di expression. x/y untuk root = world; untuk child = LOCAL (relatif parent). Gunakan world_x/world_y untuk posisi sebenarnya. visible=False menyembunyikan object dan semua child (physics/script tetap jalan).",
        bodyEs: "Cada object expone sus atributos de transform directamente en las expresiones. x/y para un root = world; para un child = LOCAL (relativo al parent). Usa world_x/world_y para la posición real. visible=False oculta el object y todos sus hijos (la física/scripts siguen funcionando).",
        code: code(`
# Read
g.px = player.x            # LOCAL x (root = world)
g.pwx = player.world_x     # WORLD x (child: + all parent offsets)
g.alive = player.visible   # True/False

# Write
player.x = 100             # set LOCAL x
player.opacity = 0.5       # set opacity
player.visible = False     # hide (render-only)
player.rotation = 45       # set rotation (same as player.rot)
player.anchor = "mc"       # center anchor
`),
      },
    ],
  },

  // ============================================================
  // BAB 4 — EVENTS
  // ============================================================
  {
    id: "events",
    titleMs: "Bab 4 — Event (Peristiwa)",
    titleEn: "Chapter 4 — Events",
    titleId: "Bab 4 — Event (Peristiwa)",
    titleEs: "Capítulo 4 — Eventos",
    pitchMs: "Senarai semua event yang tersedia dan bila ia berlaku.",
    pitchEn: "List of all available events and when they occur.",
    pitchId: "Daftar semua event yang tersedia dan kapan itu terjadi.",
    pitchEs: "Lista de todos los eventos disponibles y cuándo ocurren.",
    sections: [
      {
        headingMs: "Event Lifecycle",
        headingEn: "Event Lifecycle",
        headingId: "Siklus Event",
        headingEs: "Ciclo de Vida de Eventos",
        bodyMs: "run = sekali bila Play. load = bila object baru dimuat (clone/scene load). tick = setiap frame (60fps).",
        bodyEn: "run = once when Play starts. load = when an object is loaded (clone/scene load). tick = every frame (60fps).",
        bodyId: "run = sekali saat Play dimulai. load = saat object dimuat (clone/scene load). tick = setiap frame (60fps).",
        bodyEs: "run = una vez cuando inicia Play. load = cuando un object se carga (clone/scene load). tick = cada frame (60fps).",
        code: code(`
on run: print("Game started")
on load: print("Object loaded")
on tick: g.timer += delta
`),
      },
      {
        headingMs: "Touch Events",
        headingEn: "Touch Events",
        headingId: "Event Touch",
        headingEs: "Eventos de Toque",
        bodyMs: "screen_touch = sentuh mana-mana skrin. obj_touch = sentuh object tertentu. Parameter: 'down' (tekan), 'move' (gerak), 'up' (lepas).",
        bodyEn: "screen_touch = touch anywhere on screen. obj_touch = touch a specific object. Parameter: 'down', 'move', 'up'.",
        bodyId: "screen_touch = sentuh di mana pun di layar. obj_touch = sentuh object tertentu. Parameter: 'down', 'move', 'up'.",
        bodyEs: "screen_touch = tocar en cualquier parte de la pantalla. obj_touch = tocar un object específico. Parámetro: 'down', 'move', 'up'.",
        code: code(`
on screen_touch("down"):
    print("Screen touched at", last_touch_x, last_touch_y)

on obj_touch("down", "button_jump"):
    g.jump = True

on obj_touch("up", "button_jump"):
    g.jump = False
`),
      },
      {
        headingMs: "Collision Events",
        headingEn: "Collision Events",
        headingId: "Event Collision",
        headingEs: "Eventos de Colisión",
        bodyMs: "collision_enter = sentuh pertama. collision_stay = sentuh berterusan. collision_exit = berpisah. Parameter: nama object/layer yang dilanggar.",
        bodyEn: "collision_enter = first contact. collision_stay = continuous contact. collision_exit = separated. Parameter: name/layer of collided object.",
        bodyId: "collision_enter = kontak pertama. collision_stay = kontak berkelanjutan. collision_exit = terpisah. Parameter: nama/layer dari object yang ditabrak.",
        bodyEs: "collision_enter = primer contacto. collision_stay = contacto continuo. collision_exit = separados. Parámetro: nombre/layer del object colisionado.",
        code: code(`
on collision_enter("enemy"):
    l.hp -= 10
    print("Hit by:", collision_name)

on collision_stay("ground"):
    g.grounded = True

on collision_exit("ground"):
    g.grounded = False
`),
      },
      {
        headingMs: "Key Events (keyboard)",
        headingEn: "Key Events (keyboard)",
        headingId: "Event Key (keyboard)",
        headingEs: "Eventos de Teclas (teclado)",
        bodyMs: "key = bila kekunci ditekan/lepas. Boleh senarai banyak kekunci: on key(\"w\", \"a\") — fire bila W ATAU A ditekan. Parameter pilihan: 'down'/'up' di hadapan.",
        bodyEn: "key = when a key is pressed/released. Can list multiple keys: on key(\"w\", \"a\") fires when W OR A is pressed. Optional 'down'/'up' prefix.",
        bodyId: "key = saat tombol ditekan/dilepas. Bisa daftar banyak tombol: on key(\"w\", \"a\") menyala saat W ATAU A ditekan. Awalan 'down'/'up' opsional.",
        bodyEs: "key = cuando se presiona/suelta una tecla. Puedes listar varias: on key(\"w\", \"a\") se dispara al presionar W O A. Prefijo 'down'/'up' opcional.",
        code: code(`
on key("down", "w"):
    g.move_up = True

on key("up", "w"):
    g.move_up = False

# Multiple keys (ANY match): W or A or Space
on key("w", "a", "space"):
    g.move_left = True

on key("up", "w"):
    g.move_up = False

# Or check in tick:
on tick:
    if key_down("space"):
        print("Jump!")
`),
      },
      {
        headingMs: "Joystick Events",
        headingEn: "Joystick Events",
        headingId: "Event Joystick",
        headingEs: "Eventos de Joystick",
        bodyMs: "joystick = bila joystick UI digerakkan. Parameter: nama joystick.",
        bodyEn: "joystick = when a UI joystick is moved. Parameter: joystick name.",
        bodyId: "joystick = saat joystick UI digerakkan. Parameter: nama joystick.",
        bodyEs: "joystick = cuando se mueve un joystick UI. Parámetro: nombre del joystick.",
        code: code(`
on joystick("joy1"):
    px = joystick_x
    py = joystick_y
    velocity_obj("player", vx=px * 400, vy=py * 400)
`),
      },
      {
        headingMs: "Animation Finish Event",
        headingEn: "Animation Finish Event",
        headingId: "Event Animation Finish",
        headingEs: "Evento de Fin de Animación",
        bodyMs: "animation_finish = bila animation (non-loop) tamat. Berguna untuk chain animation (attack → idle).",
        bodyEn: "animation_finish = when a non-loop animation ends. Useful for chaining animations (attack → idle).",
        bodyId: "animation_finish = saat animasi non-loop berakhir. Berguna untuk merangkai animasi (attack → idle).",
        bodyEs: "animation_finish = cuando termina una animación non-loop. Útil para encadenar animaciones (attack → idle).",
        code: code(`
on animation_finish("attack"):
    play_anim("idle")
`),
      },
    ],
  },

  // ============================================================
  // BAB 5 — MOVEMENT & PHYSICS
  // ============================================================
  {
    id: "movement-physics",
    titleMs: "Bab 5 — Gerakan dan Fizik",
    titleEn: "Chapter 5 — Movement & Physics",
    titleId: "Bab 5 — Pergerakan dan Fisika",
    titleEs: "Capítulo 5 — Movimiento y Física",
    pitchMs: "Velocity, gravity, collision response.",
    pitchEn: "Velocity, gravity, collision response.",
    pitchId: "Kecepatan, gravitasi, respons tabrakan.",
    pitchEs: "Velocidad, gravedad, respuesta de colisión.",
    sections: [
      {
        headingMs: "Velocity — gerakkan object",
        headingEn: "Velocity — move objects",
        headingId: "Velocity — gerakkan objek",
        headingEs: "Velocity — mover objetos",
        bodyMs: "velocity() gerakkan self. velocity_obj() gerakkan object lain. vx = velocity X, vy = velocity Y, vrot = putaran. Nama relativ boleh guna: velocity_obj(\"parent\", vx=100) gerakkan parent, velocity_obj(\"self\", ...) = self.",
        bodyEn: "velocity() moves self. velocity_obj() moves another object. vx = X velocity, vy = Y velocity, vrot = rotation. Relative names work: velocity_obj(\"parent\", vx=100) moves the parent, velocity_obj(\"self\", ...) = self.",
        bodyId: "velocity() menggerakkan diri sendiri. velocity_obj() menggerakkan object lain. vx = velocity X, vy = velocity Y, vrot = rotasi. Nama relativ bisa dipakai: velocity_obj(\"parent\", vx=100) menggerakkan parent, velocity_obj(\"self\", ...) = self.",
        bodyEs: "velocity() mueve a sí mismo. velocity_obj() mueve otro object. vx = velocidad X, vy = velocidad Y, vrot = rotación. Nombres relativos válidos: velocity_obj(\"parent\", vx=100) mueve al parent, velocity_obj(\"self\", ...) = self.",
        code: code(`
# Move player right
velocity_obj("player", vx=400)

# Move self (in event handler)
velocity(vx=100, vy=-300)  # right + jump

# Stop
velocity_obj("player", vx=0, vy=0)
`),
      },
      {
        headingMs: "Rigidbody + Gravity",
        headingEn: "Rigidbody + Gravity",
        headingId: "Rigidbody + Gravity",
        headingEs: "Rigidbody + Gravity",
        bodyMs: "Tambah komponen Rigidbody ke object untuk enable physics. Gravity tarik object ke bawah. bodyType: dynamic (terkesan gravity) / static (tak bergerak).",
        bodyEn: "Add a Rigidbody component to enable physics. Gravity pulls objects down. bodyType: dynamic (affected by gravity) / static (doesn't move).",
        bodyId: "Tambahkan komponen Rigidbody ke object untuk mengaktifkan physics. Gravity menarik object ke bawah. bodyType: dynamic (terpengaruh gravity) / static (tidak bergerak).",
        bodyEs: "Agrega un componente Rigidbody al object para activar physics. Gravity tira del object hacia abajo. bodyType: dynamic (afectado por gravity) / static (no se mueve).",
        code: code(`
# In Properties panel: add Rigidbody to "player"
# Set bodyType = dynamic, gravity = 1.0

on tick:
    if g.jump and is_grounded("player"):
        velocity_obj("player", vy=-600)  # jump up
        g.jump = False
`),
      },
      {
        headingMs: "is_grounded() — check standing on ground",
        headingEn: "is_grounded() — check standing on ground",
        headingId: "is_grounded() — cek bersentuhan dengan tanah",
        headingEs: "is_grounded() — verificar si está en el suelo",
        bodyMs: "is_grounded() return True kalau object sedang menyentuh ground. Penting untuk jump logic (elak double-jump).",
        bodyEn: "is_grounded() returns True if the object is touching ground. Important for jump logic (prevent double-jump).",
        bodyId: "is_grounded() mengembalikan True jika object sedang menyentuh ground. Penting untuk logika jump (mencegah double-jump).",
        bodyEs: "is_grounded() devuelve True si el object está tocando el ground. Importante para la lógica de jump (evitar double-jump).",
        code: code(`
on tick:
    if g.jump:
        if is_grounded("player"):
            velocity_obj("player", vy=-600)
        g.jump = False
`),
      },
      {
        headingMs: "collide_with() — check overlap",
        headingEn: "collide_with() — check overlap",
        headingId: "collide_with() — cek tumpang tindih",
        headingEs: "collide_with() — verificar superposición",
        bodyMs: "collide_with() check sama ada self bertindih dengan object/layer. Return True/False. Berguna untuk pickup, trigger zone.",
        bodyEn: "collide_with() checks if self overlaps with an object/layer. Returns True/False. Useful for pickups, trigger zones.",
        bodyId: "collide_with() mengecek apakah diri sendiri tumpang tindih dengan object/layer. Mengembalikan True/False. Berguna untuk pickup, trigger zone.",
        bodyEs: "collide_with() verifica si self se superpone con un object/layer. Devuelve True/False. Útil para pickups, trigger zones.",
        code: code(`
on tick:
    if collide_with("coin"):
        g.score += 10
        destroy_obj("coin")  # or specific coin id
`),
      },
      {
        headingMs: "set_gravity() — adjust per object",
        headingEn: "set_gravity() — adjust per object",
        headingId: "set_gravity() — atur per object",
        headingEs: "set_gravity() — ajustar por objeto",
        bodyMs: "set_gravity() ubah gravity untuk object tertentu. 0 = no gravity (floating). 1 = normal. 2 = double gravity.",
        bodyEn: "set_gravity() changes gravity for a specific object. 0 = no gravity (floating). 1 = normal. 2 = double gravity.",
        bodyId: "set_gravity() mengubah gravity untuk object tertentu. 0 = tanpa gravity (melayang). 1 = normal. 2 = gravity dua kali lipat.",
        bodyEs: "set_gravity() cambia la gravity para un object específico. 0 = sin gravity (flotando). 1 = normal. 2 = gravity doble.",
        code: code(`
# Make balloon float up
set_gravity("balloon", -0.5)

# Make heavy block fall faster
set_gravity("anvil", 2.0)
`),
      },
    ],
  },

  // ============================================================
  // BAB 5A — TAYAR & SUSPENSI KERETA (WHEEL)
  // ============================================================
  {
    id: "wheel-suspension",
    titleMs: "Bab 5A — Tayar & Suspensi Kereta (Wheel)",
    titleEn: "Chapter 5A — Car Wheels & Suspension (Wheel)",
    titleId: "Bab 5A — Roda & Suspensi Mobil (Wheel)",
    titleEs: "Capítulo 5A — Ruedas y Suspensión de Coche (Wheel)",
    pitchMs: "Sistem tayar penuh: setup betul, maksud Hz, damping, paksi x/y, had min/max, dan motor — macam WheelCollider Unity atau VehicleWheel3D Godot.",
    pitchEn: "The full wheel system: correct setup, what Hz means, damping, the x/y axis, min/max travel limits, and the motor — like Unity's WheelCollider or Godot's VehicleWheel3D.",
    pitchId: "Sistem roda lengkap: setup benar, arti Hz, damping, sumbu x/y, batas min/max, dan motor — seperti WheelCollider Unity atau VehicleWheel3D Godot.",
    pitchEs: "El sistema de ruedas completo: configuración correcta, qué significa Hz, amortiguación, eje x/y, límites min/max y el motor — como WheelCollider de Unity o VehicleWheel3D de Godot.",
    sections: [
      {
        headingMs: "Setup betul: komponen wheel pada TAYAR, bukan pada badan",
        headingEn: "Correct setup: wheel component on the TIRE, not on the body",
        headingId: "Setup benar: komponen wheel pada RODA, bukan pada bodi",
        headingEs: "Configuración correcta: componente wheel en la RUEDA, no en el cuerpo",
        bodyMs: "Letak komponen \"wheel\" pada OBJEK TAYAR — JANGAN letak pada badan kereta (pada badan, tiada apa berlaku). Tayar perlu: collision bulat (circle) + rigidbody Dynamic. Badan kereta perlu rigidbody Dynamic. Paling baik: tayar sebagai ANAK badan kereta dalam Hierarchy (klik kanan kereta → Add Child) supaya Target chassis auto = parent. Kalau tayar BUKAN anak, pilih badan kereta dalam medan Target chassis. Kalau sambungan tak jumpa chassis, console debug beri amaran jelas (English) — dan tayar akan jatuh bebas, bukan glitch misteri.",
        bodyEn: "Put the \"wheel\" component on the TIRE object — never on the car body (on the body, nothing happens). The tire needs: a circle collision + a Dynamic rigidbody. The car body needs a Dynamic rigidbody. Best setup: the tire is a CHILD of the car in the Hierarchy (right-click the car → Add Child) so Target chassis defaults to the parent. If the tire is NOT a child, pick the car body in the Target chassis field. If a wheel can't find its chassis, the debug console shows a clear (English) warning — and the tire falls freely instead of glitching mysteriously.",
        bodyId: "Letakkan komponen \"wheel\" pada OBJEK RODA — jangan pada bodi mobil (di bodi, tidak terjadi apa-apa). Roda butuh: collision bulat (circle) + rigidbody Dynamic. Bodi mobil butuh rigidbody Dynamic. Terbaik: roda sebagai ANAK bodi mobil di Hierarchy (klik kanan mobil → Add Child) agar Target chassis otomatis = parent. Jika roda BUKAN anak, pilih bodi mobil di kolom Target chassis. Jika sambungan tak menemukan chassis, konsol debug memberi peringatan jelas (English) — dan roda jatuh bebas, bukan glitch misterius.",
        bodyEs: "Pon el componente \"wheel\" en el OBJETO RUEDA — nunca en el cuerpo del coche (en el cuerpo no pasa nada). La rueda necesita: colisión circular (circle) + rigidbody Dynamic. El cuerpo necesita rigidbody Dynamic. Lo mejor: la rueda como HIJO del coche en el Hierarchy (clic derecho → Add Child) para que Target chassis sea el padre por defecto. Si la rueda NO es hija, elige el cuerpo en el campo Target chassis. Si la unión no encuentra el chasis, la consola de debug muestra una advertencia clara (en inglés) — y la rueda cae libremente en vez de fallar de forma misteriosa.",
        code: code(`
# Hierarchy:          car  ->  tire_l, tire_r   (wheels as CHILDREN)
# tire_l components:  collision (circle) + rigidbody (Dynamic) + wheel
# car components:     rigidbody (Dynamic)
# wheel fields:       Target chassis = Parent (auto)
#                     Stiffness (Hz), Damping
#                     Allowed movement: Move Y / Move X + min/max (px), Collide
`),
      },
      {
        headingMs: "Stiffness (Hz) — apa maksud nombor ini",
        headingEn: "Stiffness (Hz) — what this number means",
        headingId: "Stiffness (Hz) — arti angka ini",
        headingEs: "Stiffness (Hz) — qué significa este número",
        bodyMs: "Stiffness ialah FREKUENSI spring dalam Hertz — berapa kali suspensi melenting sedar per saat kalau ditekan dan dilepas. Nombor BESAR = spring KERAS (kereta responsif, hentaman keras); nombor KECIL = spring LEMBUT (kereta melayang macam boat). Cadangan: 1–3 lembut (perahu/truck berat), 4–6 kereta biasa, 8–12 kereta lumba. 0 = paksi tetap (rigid axle — tiada spring langsung). Engine tukar Hz → N/m secara dalaman ikut jisim kereta (b2LinearStiffness Box2D) — kau tak perlu sentuh unit N/m langsung.",
        bodyEn: "Stiffness is the spring FREQUENCY in Hertz — how many times per second the suspension oscillates if you press it and let go. BIG number = STIFF spring (responsive car, harsh hits); SMALL number = SOFT spring (floating, boat-like car). Suggestions: 1–3 soft (boats/heavy trucks), 4–6 normal cars, 8–12 race cars. 0 = rigid axle (no spring at all). The engine converts Hz → N/m internally using the car's mass (Box2D b2LinearStiffness) — you never touch N/m units.",
        bodyId: "Stiffness adalah FREKUENSI pegas dalam Hertz — berapa kali per detik suspensi berayun jika ditekan lalu dilepas. Angka BESAR = pegas KERAS (mobil responsif, benturan keras); angka KECIL = pegas LEMBUT (mobil melayang seperti perahu). Saran: 1–3 lembut (perahu/truk berat), 4–6 mobil biasa, 8–12 mobil balap. 0 = as tetap (tanpa pegas). Engine mengubah Hz → N/m secara internal sesuai massa mobil (b2LinearStiffness Box2D) — kamu tak perlu menyentuh unit N/m.",
        bodyEs: "La stiffness es la FRECUENCIA del resorte en hercios — cuántas veces por segundo oscila la suspensión si la presionas y sueltas. Número GRANDE = resorte RÍGIDO (coche responsivo, golpes duros); número PEQUEÑO = resorte SUAVE (coche flotante, como un barco). Sugerencias: 1–3 suave (barcos/camiones pesados), 4–6 coches normales, 8–12 coches de carreras. 0 = eje rígido (sin resorte). El motor convierte Hz → N/m internamente según la masa del coche (b2LinearStiffness de Box2D) — nunca tocas unidades de N/m.",
        code: code(`
# Soft floating car (boat feel)
wheel_joint("tire_l", "car", stiffness=2, damping=0.5)

# Responsive race car
wheel_joint("tire_l", "car", stiffness=10, damping=0.8)

# Rigid axle (no suspension)
wheel_joint("tire_l", "car", stiffness=0)
`),
      },
      {
        headingMs: "Damping — kawal lantunan suspensi",
        headingEn: "Damping — control the suspension bounce",
        headingId: "Damping — mengendalikan pantulan suspensi",
        headingEs: "Damping — controla el rebote de la suspensión",
        bodyMs: "Damping ialah NISBAH redaman 0–1. 0 = tiada redaman — kereta melenting terus-menerus macam spring mainan. 0.4–0.7 = julat biasa kereta (lantunan sekejap, lepas cepat). 1.0 = hampir kritikal — hentaman DISERAP cepat, hampir tiada lantunan (racing / off-road berat). Nilai tinggi buat suspensi \"sejuk\" tapi boleh rasa macam lembap; nilai rendah buat kereta melonjak-lonjak selepas lubang.",
        bodyEn: "Damping is a 0–1 RATIO. 0 = no damping — the car bounces forever like a toy spring. 0.4–0.7 = typical car range (a bounce or two, then settles). 1.0 = near-critical — hits are absorbed fast with almost no bounce (racing / heavy off-road). High values feel \"dead\" but stable; low values make the car hop repeatedly after bumps.",
        bodyId: "Damping adalah RASIO redaman 0–1. 0 = tanpa redaman — mobil memantul terus seperti pegas mainan. 0.4–0.7 = rentang mobil biasa (pantulan sebentar, lalu tenang). 1.0 = hampir kritis — benturan diserap cepat, hampir tanpa pantulan (balap / off-road berat). Nilai tinggi terasa \"mati\" tapi stabil; nilai rendah membuat mobil melompat-lompat setelah melewati gundukan.",
        bodyEs: "El damping es una PROPORCIÓN de amortiguación 0–1. 0 = sin amortiguación — el coche rebota sin parar como un resorte de juguete. 0.4–0.7 = rango típico de coche (rebota un poco y se asienta). 1.0 = casi crítico — los golpes se absorben rápido casi sin rebote (carreras / todoterreno pesado). Valores altos se sienten \"muertos\" pero estables; valores bajos hacen que el coche salte tras los baches.",
        code: code(`
# Bouncy cart (toy feel)
wheel_joint("tire_l", "car", stiffness=5, damping=0.1)

# Normal car — settles after 1-2 small bounces
wheel_joint("tire_l", "car", stiffness=4, damping=0.6)

# Race car — hits absorbed instantly
wheel_joint("tire_l", "car", stiffness=10, damping=1.0)
`),
      },
      {
        headingMs: "Axis (skrip lama) — arah luncur sepanjang satu garisan",
        headingEn: "Axis (older scripts) — slide direction along one line",
        headingId: "Axis (skrip lama) — arah geser sepanjang satu garis",
        headingEs: "Axis (scripts antiguos) — dirección de deslizamiento sobre una línea",
        bodyMs: "Medan Axis (X, Y) ialah ARAH suspensi dalam ruang enjin (y ke bawah). (0, 1) = menegak sahaja — tayar naik-turun (kereta biasa). (1, 0) = mengufuk sahaja — tayar luncur kiri-kanan (senapang/zip-line). (1, 1) = PEPENJURU 45° — satu garisan serong sahaja (BUKAN bebas X dan Y; untuk itu guna Move X + Move Y di bawah). Nilai dinormalkan automatik, jadi (2, 0) sama sahaja dengan (1, 0). Berhati-hati: paksi mengawal ARAH luncur, bukan graviti.",
        bodyEn: "The Axis (X, Y) field is the SUSPENSION DIRECTION in engine space (y points down). (0, 1) = vertical only — the wheel moves up/down (normal cars). (1, 0) = horizontal only — the wheel slides left/right (ziplines/side-scrollers). (1, 1) = a 45° DIAGONAL — one slanted line only (NOT free X and Y; for that use Move X + Move Y below). Values are normalized automatically, so (2, 0) is the same as (1, 0). Careful: the axis controls the SLIDE direction, not gravity.",
        bodyId: "Kolom Axis (X, Y) adalah ARAH suspensi di ruang engine (y ke bawah). (0, 1) = vertikal saja — roda naik-turun (mobil biasa). (1, 0) = horizontal saja — roda bergeser kiri-kanan (zip-line). (1, 1) = DIAGONAL 45° — satu garis miring saja (BUKAN bebas X dan Y; untuk itu pakai Move X + Move Y di bawah). Nilai dinormalkan otomatis, jadi (2, 0) sama dengan (1, 0). Hati-hati: sumbu mengatur ARAH geser, bukan gravitasi.",
        bodyEs: "El campo Axis (X, Y) es la DIRECCIÓN de la suspensión en el espacio del motor (y hacia abajo). (0, 1) = solo vertical — la rueda sube/baja (coches normales). (1, 0) = solo horizontal — la rueda se desliza izquierda/derecha (tirolinas). (1, 1) = DIAGONAL a 45° — una sola línea inclinada (NO libre en X e Y; para eso usa Move X + Move Y abajo). Los valores se normalizan automáticamente, así que (2, 0) equivale a (1, 0). Cuidado: el eje controla la DIRECCIÓN de deslizamiento, no la gravedad.",
        code: code(`
# Vertical suspension (normal car)
wheel_joint("tire_l", "car", axis_x=0, axis_y=1)

# Horizontal slider (zip-line wheel)
wheel_joint("slider", "car", axis_x=1, axis_y=0)

# Diagonal — one slanted line (45 degrees)
wheel_joint("tire_l", "car", axis_x=1, axis_y=1)
`),
      },
      {
        headingMs: "Move X / Move Y — arah mana tayar DIBENARKAN bergerak (v1.5.11)",
        headingEn: "Move X / Move Y — which way the wheel MAY move (v1.5.11)",
        headingId: "Move X / Move Y — ke arah mana roda BOLEH bergerak (v1.5.11)",
        headingEs: "Move X / Move Y — hacia dónde PUEDE moverse la rueda (v1.5.11)",
        bodyMs: "Di Properties, komponen wheel ada dua suis di bawah Allowed movement. Move Y (lalai ON) membenarkan tayar naik/turun antara min ↑ dan max ↓. Move X (lalai OFF) membenarkan tayar ke kiri/kanan antara min ← dan max →. Suis yang OFF MENGUNCI arah itu sepenuhnya — tayar kereta biasa: Move Y ON, Move X OFF, jadi ia hanya boleh turun naik. Kedua-dua ON = tayar terapung dalam satu kotak; kedua-dua OFF = tayar hanya berpusing. X dan Y ikut BADAN KERETA (kereta senget, arah pun senget sama). 0 = kedudukan tayar di editor; Y negatif = atas, Y positif = bawah. Had ini KERAS: selepas setiap step fizik tayar dikepit semula ke dalam julat, jadi ia tak boleh terlajak semasa melantun atau mendarat kuat. Untuk NAMPAK julat: pilih tayar (atau kereta) — zon hijau menunjukkan semua tempat tayar boleh berada, bulatan putus biru = min, jingga = max; seret pemegang segi empat untuk ubah had. Dalam Debug Run dengan collision overlay ON, panduan yang sama dilukis secara langsung bersama titik kedudukan tayar semasa (merah bila kena had).",
        bodyEn: "In the Properties, the wheel component has two switches under Allowed movement. Move Y (ON by default) lets the wheel go up/down between min ↑ and max ↓. Move X (OFF by default) lets it go left/right between min ← and max →. A switch that is OFF LOCKS that direction completely — a normal car tire is Move Y ON, Move X OFF, so it can only go up and down. Both ON = the wheel floats inside a box; both OFF = the wheel only spins. X and Y follow the CAR BODY (if the car tilts, the directions tilt with it). 0 is where the wheel sits in the editor; negative Y = up, positive Y = down. These limits are HARD: after every physics step the wheel is clamped back inside the range, so it cannot overshoot on a bounce or a hard landing. To SEE the range: select the wheel (or the car) — a green zone shows everywhere the wheel can be, a blue dashed circle marks min, an orange one marks max; drag the square handles to change the limits. In Debug Run with the collision overlay ON, the same guide is drawn live with a dot for the wheel's current position (red when it touches a limit).",
        bodyId: "Di Properties, komponen wheel punya dua sakelar di bawah Allowed movement. Move Y (default ON) mengizinkan roda naik/turun antara min ↑ dan max ↓. Move X (default OFF) mengizinkan roda ke kiri/kanan antara min ← dan max →. Sakelar yang OFF MENGUNCI arah itu sepenuhnya — roda mobil biasa: Move Y ON, Move X OFF, jadi hanya bisa naik turun. Keduanya ON = roda mengambang di dalam kotak; keduanya OFF = roda hanya berputar. X dan Y mengikuti BODI MOBIL (mobil miring, arah ikut miring). 0 = posisi roda di editor; Y negatif = atas, Y positif = bawah. Batas ini KERAS: setelah setiap step fisika roda dijepit kembali ke dalam rentang, jadi tidak bisa kebablasan saat memantul atau mendarat keras. Untuk MELIHAT rentang: pilih roda (atau mobil) — zona hijau menunjukkan semua tempat roda bisa berada, lingkaran putus-putus biru = min, oranye = max; seret pegangan kotak untuk mengubah batas. Di Debug Run dengan collision overlay ON, panduan yang sama digambar langsung dengan titik posisi roda saat ini (merah saat menyentuh batas).",
        bodyEs: "En el Properties, el componente wheel tiene dos interruptores bajo Allowed movement. Move Y (ON por defecto) permite que la rueda suba/baje entre min ↑ y max ↓. Move X (OFF por defecto) permite que vaya a izquierda/derecha entre min ← y max →. Un interruptor en OFF BLOQUEA esa dirección por completo — una rueda normal: Move Y ON, Move X OFF, así que solo sube y baja. Ambos ON = la rueda flota dentro de una caja; ambos OFF = la rueda solo gira. X e Y siguen al CUERPO DEL COCHE (si el coche se inclina, las direcciones se inclinan con él). 0 = la posición de la rueda en el editor; Y negativo = arriba, Y positivo = abajo. Estos límites son DUROS: tras cada paso de física la rueda se vuelve a meter en el rango, así que no puede pasarse en un rebote o un aterrizaje fuerte. Para VER el rango: selecciona la rueda (o el coche) — una zona verde muestra dónde puede estar la rueda, un círculo discontinuo azul marca min y uno naranja marca max; arrastra los tiradores cuadrados para cambiar los límites. En Debug Run con el collision overlay ON, la misma guía se dibuja en vivo con un punto para la posición actual de la rueda (rojo cuando toca un límite).",
        code: code(`
# Normal tire: up/down only — 4px up, 12px down, left/right locked
wheel_joint("tire_l", "car", move_x=False, move_y=True, travel_min=-4, travel_max=12)

# Free inside a box: also 6px left/right
wheel_joint("tire_l", "car", move_x=True, move_y=True, travel_min=-4, travel_max=12, travel_min_x=-6, travel_max_x=6)

# Change the X limits WHILE the game runs
set_wheel_limits("tire_l", min_x=-2, max_x=2)

# Properties: wheel component -> Allowed movement -> Move Y / Move X + min / max
`),
      },
      {
        headingMs: "Travel min/max — had luncur suspensi (penting!)",
        headingEn: "Travel min/max — suspension slide limits (important!)",
        headingId: "Travel min/max — batas geser suspensi (penting!)",
        headingEs: "Travel min/max — límites de deslizamiento de la suspensión (¡importante!)",
        bodyMs: "Travel min/max (px) mengehad BERAPA JAUH tayar boleh luncur sepanjang paksi: min = arah SANGKAN paksi (naik untuk paksi menegak), max = arah paksi (turun). Tanpa had, tayar boleh terus tergantung jauh / tertolak melampau bila kereta terbalik atau hentaman kuat — bouncing melampaui apa dev harapkan. Dengan had: tayar TIDAK PERNAH melebihi julat itu, tak kira hentaman. GIZMO HIJAU di kanvas (garisan dashed + label min/max) dilukis bila objek tayar dipilih — guna untuk setup tepat tanpa terteka. Runtime: set_wheel_limits() ubah had dalam game berjalan. Contoh: min=−4, max=12 → tayar hanya boleh naik 4px tapi boleh turun sampai 12px (suspen lembut bila beban, tak mudah tembus badan).",
        bodyEn: "Travel min/max (px) limits HOW FAR the wheel can slide along the axis: min = AGAINST the axis direction (up for a vertical axis), max = along the axis (down). Without limits, the wheel can hang far away or get shoved extreme distances when the car flips or lands hard — bouncing beyond what you expected. With limits: the wheel can NEVER exceed that range, no matter how hard the hit. A GREEN GIZMO on the canvas (dashed line + min/max labels) is drawn when the wheel object is selected — use it to set exact values without guessing. Runtime: set_wheel_limits() changes the limits while the game runs. Example: min=−4, max=12 → the wheel can rise only 4px but drop up to 12px (soft under load, hard stop before poking through the body).",
        bodyId: "Travel min/max (px) membatasi SEJAUH MANA roda bisa bergeser sepanjang sumbu: min = MELAWAN arah sumbu (naik untuk sumbu vertikal), max = searah sumbu (turun). Tanpa batas, roda bisa menggantung jauh atau terdorong ekstrem saat mobil terbalik atau mendarat keras — memantul melebihi ekspektasimu. Dengan batas: roda TIDAK PERNAH melebihi rentang itu, keras hentaman apa pun. GIZMO HIJAU di kanvas (garis putus-putus + label min/max) muncul saat objek roda dipilih — gunakan untuk nilai presisi tanpa menebak. Runtime: set_wheel_limits() mengubah batas saat game berjalan. Contoh: min=−4, max=12 → roda hanya bisa naik 4px tapi bisa turun sampai 12px.",
        bodyEs: "Travel min/max (px) limita CUÁNTO puede deslizarse la rueda a lo largo del eje: min = CONTRA la dirección del eje (arriba en un eje vertical), max = a favor del eje (abajo). Sin límites, la rueda puede quedar colgando lejos o desplazarse demasiado cuando el coche se vuelca o aterriza fuerte — rebotando más de lo esperado. Con límites: la rueda NUNCA supera ese rango, por fuerte que sea el golpe. Un GIZMO VERDE en el lienzo (línea discontinua + etiquetas min/max) aparece al seleccionar la rueda — úsalo para valores exactos sin adivinar. En runtime: set_wheel_limits() cambia los límites mientras el juego corre. Ejemplo: min=−4, max=12 → la rueda solo sube 4px pero puede bajar hasta 12px.",
        code: code(`
# Asymmetric limits: rise 4px max, drop up to 12px
wheel_joint("tire_l", "car", travel_min=-4, travel_max=12)

# Change limits WHILE the game runs (e.g. boost mode)
on tick:
    if key_down("Shift"):
        set_wheel_limits("tire_l", min=-2, max=6)

# Properties equivalent: Allowed movement -> Move Y -> min / max
# Select the wheel on the canvas -> green min/max gizmo shows the range.
`),
      },
      {
        headingMs: "Tayar jatuh laju dari kereta? — dah dibaiki (v1.5.9)",
        headingEn: "Tire falling faster than the car? — fixed (v1.5.9)",
        headingId: "Roda jatuh lebih cepat dari mobil? — sudah diperbaiki (v1.5.9)",
        headingEs: "¿La rueda cae más rápido que el coche? — corregido (v1.5.9)",
        bodyMs: "Dahulu: bila kereta jatuh (contoh gravity kereta 0.6), tayar dengan gravity sendiri 1.0 meluru lebih laju — suspensi keta dan tayar nampak \"jatuh keluar\" dari kereta. Kini dibaiki: tayar yang bersambung dengan wheel joint AUTOMATIK ikut gravityScale badan kereta, DAN mewarisi halaju kereta pada saat sambungan dibina (mencipta sambungan di tengah-jatuh tak lagi melenting kuat). Kalau tayar masih keluar tanggah laku: (1) semak tayar betul-betul jadi anak kereta / Target chassis betul; (2) tayar mesti ada rigidbody Dynamic + collision circle; (3) jangan letak komponen wheel pada badan.",
        bodyEn: "Before: when the car fell (e.g. car gravity 0.6), a tire with its own gravity 1.0 shot down faster — the suspension stretched and the tire looked like it \"fell out\" of the car. Now fixed: a tire attached with a wheel joint AUTOMATICALLY follows the car body's gravity scale, AND inherits the car's velocity the moment the joint is created (creating a joint mid-fall no longer yanks the suspension). If a tire still misbehaves: (1) check the tire really is a child of the car / Target chassis is right; (2) the tire needs a Dynamic rigidbody + circle collision; (3) don't put the wheel component on the body.",
        bodyId: "Dulu: saat mobil jatuh (mis. gravity mobil 0.6), roda dengan gravity sendiri 1.0 melesat lebih cepat — suspensi melar dan roda terlihat \"jatuh keluar\" dari mobil. Kini diperbaiki: roda yang terhubung wheel joint OTOMATIS mengikuti gravityScale bodi mobil, DAN mewarisi kecepatan mobil saat sambungan dibuat (membuat sambungan di tengah-jatuh tak lagi melar kuat). Jika roda masih bermasalah: (1) cek roda benar-benar anak mobil / Target chassis benar; (2) roda butuh rigidbody Dynamic + collision circle; (3) jangan letak komponen wheel pada bodi.",
        bodyEs: "Antes: cuando el coche caía (p. ej. gravedad 0.6), una rueda con gravedad propia 1.0 caía más rápido — la suspensión se estiraba y la rueda parecía \"salir\" del coche. Ahora corregido: una rueda unida con wheel joint SIGUE automáticamente la escala de gravedad del cuerpo, Y hereda la velocidad del coche al crearse la unión (crear la unión en plena caída ya no tira de la suspensión). Si una rueda sigue fallando: (1) comprueba que la rueda es hija del coche / Target chassis correcto; (2) la rueda necesita rigidbody Dynamic + colisión circle; (3) no pongas el componente wheel en el cuerpo.",
        code: code(`
# Tire follows the car's gravity automatically after the fix:
# car gravity 0.6 + tire gravity 1.0  ->  tire now falls at 0.6 too
wheel_joint("tire_l", "car")
# Also inherits the car's velocity the moment the joint is created.
`),
      },
      {
        headingMs: "Motor — set_wheel_motor() + set_wheel_limits()",
        headingEn: "Motor — set_wheel_motor() + set_wheel_limits()",
        headingId: "Motor — set_wheel_motor() + set_wheel_limits()",
        headingEs: "Motor — set_wheel_motor() + set_wheel_limits()",
        bodyMs: "Pacu kereta dengan set_wheel_motor(): speed = kelajuan tanah sasaran px/s (positif = kanan), max_torque = tork maksimum N·m (unit sama macam motorTorque Unity — tiada skala tersembunyi). Speed BEBAS-SAIZ: tayar besar atau kecil, kelajuan kereta sama (radius diambil dari bentuk fizik tayar). (0, 0) = bebas (coast). set_wheel_limits() ubah had suspensi semasa game berjalan. Kalau amaran \"no wheel_joint on ...\" muncul — panggil wheel_joint() dahulu atau guna setup Properties.",
        bodyEn: "Drive the car with set_wheel_motor(): speed = target ground speed in px/s (positive = right), max_torque = maximum torque in N·m (the same unit as Unity's motorTorque — no hidden scaling). Speed is SIZE-INDEPENDENT: big or small tires give the same car speed (radius comes from the tire's physics shape). (0, 0) = coast. set_wheel_limits() changes the suspension limits while the game runs. If you see the warning \"no wheel_joint on ...\" — call wheel_joint() first or use the Properties setup.",
        bodyId: "Gerakkan mobil dengan set_wheel_motor(): speed = kecepatan tanah target px/s (positif = kanan), max_torque = torsi maksimum N·m (unit sama dengan motorTorque Unity — tanpa skala tersembunyi). Speed BEBAS-UKURAN: roda besar atau kecil, kecepatan mobil sama (radius diambil dari bentuk fisik roda). (0, 0) = bebas (coast). set_wheel_limits() mengubah batas suspensi saat game berjalan. Jika muncul peringatan \"no wheel_joint on ...\" — panggil wheel_joint() dulu atau gunakan setup Properties.",
        bodyEs: "Conduce el coche con set_wheel_motor(): speed = velocidad objetivo del suelo en px/s (positivo = derecha), max_torque = par máximo en N·m (la misma unidad que motorTorque de Unity — sin escalado oculto). La velocidad es INDEPENDIENTE del tamaño: ruedas grandes o pequeñas dan la misma velocidad (el radio sale de la forma física de la rueda). (0, 0) = rueda libre. set_wheel_limits() cambia los límites de suspensión en pleno juego. Si ves la advertencia \"no wheel_joint on ...\" — llama primero a wheel_joint() o usa la configuración del Properties.",
        code: code(`
on tick:
    if key_down("ArrowRight"):
        set_wheel_motor("tire_l", speed=220, max_torque=40)
        set_wheel_motor("tire_r", speed=220, max_torque=40)
    elif key_down("ArrowLeft"):
        set_wheel_motor("tire_l", speed=-220, max_torque=40)
        set_wheel_motor("tire_r", speed=-220, max_torque=40)
    else:
        set_wheel_motor("tire_l", speed=0, max_torque=0)  # coast
        set_wheel_motor("tire_r", speed=0, max_torque=0)
`),
      },
    ],
  },

  // ============================================================
  // BAB 5B — COLLISION LAYER & MASK (POLA GODOT)
  // ============================================================
  {
    id: "collision-layers",
    titleMs: "Bab 5B — Collision Layer & Mask (pola Godot)",
    titleEn: "Chapter 5B — Collision Layers & Masks (Godot-style)",
    titleId: "Bab 5B — Collision Layer & Mask (gaya Godot)",
    titleEs: "Capítulo 5B — Capas y Máscaras de Colisión (estilo Godot)",
    pitchMs: "Kawal SIAPA langgar SIAPA: layer 1–32 + mask bitmask, di Properties dan dalam skrip semasa game berjalan. Berkesan untuk box, circle dan polygon.",
    pitchEn: "Control WHO collides with WHOM: layers 1–32 + bitmask masks, in the Properties and from script while the game runs. Works for box, circle and polygon.",
    pitchId: "Kendalikan SIAPA bertabrakan dengan SIAPA: layer 1–32 + mask bitmask, di Properties dan lewat skrip saat game berjalan. Berlaku untuk box, circle, dan polygon.",
    pitchEs: "Controla QUIÉN choca con QUIÉN: capas 1–32 + máscaras de bits, en el Properties y desde script mientras el juego corre. Funciona con box, circle y polygon.",
    sections: [
      {
        headingMs: "Konsep: Layer = saya berada di mana, Mask = saya langgar siapa",
        headingEn: "Concept: Layer = where I am, Mask = what I hit",
        headingId: "Konsep: Layer = di mana saya, Mask = saya menabrak siapa",
        headingEs: "Concepto: Layer = dónde estoy, Mask = a quién golpeo",
        bodyMs: "Sama macam Godot: collision LAYER ialah lapisan yang objek BERADA padanya (nombor 1–32). collision MASK ialah bitmask lapisan yang objek cuba LANGGAR. Hukum dua-hala: A langgar B hanya bila (mask A ada layer B) DAN (mask B ada layer A). Nilai mask ialah HASIL TAMBAH 2^(layer−1) — contoh 3 = layer 1+2, 4 = layer 3 sahaja, 65535 = semua 32 layer. Default semua objek: layer 1, mask 65535 (langgar semua — perilaku enjin lama, tak rosak apa-apa).",
        bodyEn: "Exactly like Godot: the collision LAYER is the layer an object IS on (number 1–32). The collision MASK is the bitmask of layers the object tries to HIT. Two-way rule: A hits B only when (A's mask contains B's layer) AND (B's mask contains A's layer). A mask value is the SUM of 2^(layer−1) — e.g. 3 = layers 1+2, 4 = layer 3 only, 65535 = all 32 layers. Every object defaults to layer 1, mask 65535 (hits everything — the engine's old behavior, nothing breaks).",
        bodyId: "Persis seperti Godot: collision LAYER adalah lapisan tempat objek BERADA (angka 1–32). collision MASK adalah bitmask lapisan yang ingin DI TABRAK objek. Aturan dua arah: A menabrak B hanya jika (mask A memuat layer B) DAN (mask B memuat layer A). Nilai mask adalah JUMLAH 2^(layer−1) — mis. 3 = layer 1+2, 4 = layer 3 saja, 65535 = semua 32 layer. Default semua objek: layer 1, mask 65535 (menabrak semuanya — perilaku lama, tidak ada yang rusak).",
        bodyEs: "Igual que Godot: la LAYER de colisión es la capa en la que ESTÁ el objeto (número 1–32). La MASK de colisión es la máscara de bits de las capas que el objeto intenta GOLPEAR. Regla bidireccional: A golpea a B solo si (la mask de A contiene la layer de B) Y (la mask de B contiene la layer de A). Un valor de mask es la SUMA de 2^(capa−1) — p. ej. 3 = capas 1+2, 4 = solo capa 3, 65535 = las 32 capas. Por defecto todo objeto: layer 1, mask 65535 (golpea todo — el comportamiento antiguo, nada se rompe).",
        code: code(`
Layer numbers -> mask bit value (sum of 2^(layer-1)):
  layer 1 -> 1        layer 2 -> 2        layer 3 -> 4
  layers 1+2 -> 3     layers 1+3 -> 5     all (1..32) -> 65535

Rule (like Godot): A hits B  iff  (A.mask has B.layer)
                                 AND (B.mask has A.layer)
`),
      },
      {
        headingMs: "Properties: medan Layer & Mask pada komponen collision",
        headingEn: "Properties: Layer & Mask fields on the collision component",
        headingId: "Properties: kolom Layer & Mask pada komponen collision",
        headingEs: "Properties: campos Layer & Mask en el componente collision",
        bodyMs: "Pilih mana-mana objek → panel Properties → komponen collision (Box / Circle / Polygon — ketiga-tiga bentuk sokong layer). Dua medan ringkas: Layer (nombor 1–32, satu lapisan per objek) dan Mask (bitmask 0–65535). UI sengaja tanpa penerangan — panduan ini yang ajar. Bila Run bermula, filter Box2D dibina dari medan ini; bila kau ubah di tengah run, badan fizik dibina semula dengan filter baharu secara automatik.",
        bodyEn: "Select any object → Properties panel → collision component (Box / Circle / Polygon — all three shapes support layers). Two simple fields: Layer (number 1–32, one layer per object) and Mask (bitmask 0–65535). The UI is intentionally minimal — this guide is the teacher. When Run starts, the Box2D filter is built from these fields; if you change them mid-run, the physics body is rebuilt with the new filter automatically.",
        bodyId: "Pilih objek apa pun → panel Properties → komponen collision (Box / Circle / Polygon — ketiga bentuk mendukung layer). Dua kolom sederhana: Layer (angka 1–32, satu layer per objek) dan Mask (bitmask 0–65535). UI sengaja minim — panduan inilah yang mengajarkan. Saat Run dimulai, filter Box2D dibuat dari kolom ini; jika diubah di tengah run, bodi fisik dibangun ulang dengan filter baru otomatis.",
        bodyEs: "Selecciona un objeto → panel Properties → componente collision (Box / Circle / Polygon — las tres formas admiten capas). Dos campos simples: Layer (número 1–32, una capa por objeto) y Mask (bitmask 0–65535). La UI es minimal a propósito — esta guía es la maestra. Al iniciar Run, el filtro Box2D se crea desde estos campos; si los cambias a mitad de partida, el cuerpo físico se reconstruye con el filtro nuevo automáticamente.",
        code: code(`
# Properties: select object -> collision component
#   Shape  = Box / Circle / Polygon   (all support layers)
#   Layer  = 1        (which layer this object IS on, 1-32)
#   Mask   = 65535    (which layers it hits; 3 = layers 1+2)
`),
      },
      {
        headingMs: "Kawal masa game berjalan (script runtime)",
        headingEn: "Control while the game runs (script runtime)",
        headingId: "Kendalikan saat game berjalan (runtime script)",
        headingEs: "Controlar mientras el juego corre (script runtime)",
        bodyMs: "set_collision_layer(\"nama\", layer=, mask=) — ubah layer/mask BILA-BILA (on run, on tick, event collision). Boleh set kedua-dua atau satu sahaja. get_collision_layer(\"nama\") pulangkan nombor layer (1–32); get_collision_mask(\"nama\") pulangkan bitmask. Tiada konsep \"kunci setengah langgar\" — perubahan melibatkan bina semula badan fizik, jadi benda berlaku serta-merta pada tick berikutnya. Berkesan untuk semua bentuk (box, circle, polygon).",
        bodyEn: "set_collision_layer(\"name\", layer=, mask=) — change layer/mask ANY time (on run, on tick, collision events). Set both or just one. get_collision_layer(\"name\") returns the layer number (1–32); get_collision_mask(\"name\") returns the bitmask. Changes rebuild the physics body, so they apply immediately on the next tick. Works for every shape (box, circle, polygon).",
        bodyId: "set_collision_layer(\"nama\", layer=, mask=) — ubah layer/mask KAPAN SAJA (on run, on tick, event collision). Bisa mengatur keduanya atau salah satu. get_collision_layer(\"nama\") mengembalikan angka layer (1–32); get_collision_mask(\"nama\") mengembalikan bitmask. Perubahan membangun ulang bodi fisik, jadi berlaku langsung pada tick berikutnya. Berlaku untuk semua bentuk (box, circle, polygon).",
        bodyEs: "set_collision_layer(\"nombre\", layer=, mask=) — cambia layer/mask EN CUALQUIER momento (on run, on tick, eventos de colisión). Puedes fijar ambos o solo uno. get_collision_layer(\"nombre\") devuelve el número de capa (1–32); get_collision_mask(\"nombre\") devuelve la máscara. Los cambios reconstruyen el cuerpo físico y se aplican en el siguiente tick. Funciona con todas las formas (box, circle, polygon).",
        code: code(`
# Player becomes "ghost" for 2 seconds after being hit
on collision_enter("enemy"):
    set_collision_layer("player", mask=0)      # hit nothing
    wait(2)
    set_collision_layer("player", mask=65535)  # solid again

# Read current values
g.my_layer = get_collision_layer("player")
g.my_mask  = get_collision_mask("player")
`),
      },
      {
        headingMs: "Contoh praktikal: player, enemy, bullet, pickup",
        headingEn: "Practical example: player, enemies, bullets, pickups",
        headingId: "Contoh praktis: player, enemy, bullet, pickup",
        headingEs: "Ejemplo práctico: player, enemigos, balas, objetos",
        bodyMs: "Susun dunia dengan layer: lantai/platform layer 1; player layer 1 (langgar lantai + pickup, TAK langgar enemy langsung — tiada tolakan fizik, event collision pun tak keluar); enemy layer 2; bullet (sensor) layer 3 dengan mask 2 sahaja — bullet tertembus lantai dan hanya \"kena\" enemy. Pickup sensor layer 4 mask 1. Atur sebegini elak bullet sesat langgar dinding dan pickup tertolak player. Gunakan Properties untuk objek statik, guna set_collision_layer() untuk objek dicipta runtime (create()).",
        bodyEn: "Organize the world with layers: floor/platforms layer 1; player layer 1 (hits floor + pickups, does NOT physically push enemies); enemies layer 2; bullets (sensor) layer 3 with mask 2 only — bullets pass through floors and only \"hit\" enemies. Pickup sensors layer 4, mask 1. This stops stray bullets from hitting walls and pickups from blocking the player. Use the Properties for static objects, and set_collision_layer() for objects created at runtime (create()).",
        bodyId: "Atur dunia dengan layer: lantai/platform layer 1; player layer 1 (menabrak lantai + pickup, TIDAK mendorong enemy secara fisik); enemy layer 2; bullet (sensor) layer 3 dengan mask 2 saja — bullet menembus lantai dan hanya \"kena\" enemy. Pickup sensor layer 4, mask 1. Ini mencegah bullet nyasar menabrak dinding dan pickup menghalangi player. Gunakan Properties untuk objek statis, dan set_collision_layer() untuk objek yang dibuat saat runtime (create()).",
        bodyEs: "Organiza el mundo con capas: suelo/plataformas capa 1; jugador capa 1 (toca suelo + recogidas, NO empuja enemigos físicamente); enemigos capa 2; balas (sensor) capa 3 con mask 2 solo — las balas atraviesan suelos y solo \"golpean\" enemigos. Recogidas sensor capa 4, mask 1. Así las balas perdidas no chocan con muros ni las recogidas bloquean al jugador. Usa el Properties para objetos estáticos y set_collision_layer() para objetos creados en runtime (create()).",
        code: code(`
# Properties setup:
#   floor    : Layer 1, Mask 65535
#   player   : Layer 1, Mask 1+16=17   (floor + pickups, NOT enemies)
#   enemy    : Layer 2, Mask 1         (stands on floor)
#   bullet   : Layer 3, Mask 2, sensor (hits ONLY enemies)
#   pickup   : Layer 4, Mask 1, sensor (only the player collects)

on run:
    g.b = create("bullet_template", relative_to="player", forward=10)
    set_collision_layer("bullet", layer=3, mask=2)
`),
      },
      {
        headingMs: "Nota wheel joint + bentuk shape",
        headingEn: "Wheel joint note + shape notes",
        headingId: "Catatan wheel joint + bentuk shape",
        headingEs: "Nota del wheel joint + formas",
        bodyMs: "Tayar kereta dengan wheel joint: tayar TIDAK langgar badan keretanya sendiri melalui mekanisme collideConnected (medan Collide di Properties wheel) — layer/mask tetap berkuat kuasa terhadap OBJEK LAIN (tayar layer 2 mask 1 tetap langgar lantai layer 1). Semua bentuk collision (box, circle, polygon) guna medan Layer/Mask yang sama — tiada medan berlainan per bentuk. Sensor (sensorType sensor) juga hormati layer/mask.",
        bodyEn: "Car tires with a wheel joint: the tire does NOT hit its own car body through the collideConnected mechanism (the wheel Properties's Collide field) — layers/masks still apply to OTHER objects (a tire on layer 2 mask 1 still hits a floor on layer 1). All collision shapes (box, circle, polygon) use the same Layer/Mask fields — nothing shape-specific. Sensors (sensorType sensor) also respect layers/masks.",
        bodyId: "Roda mobil dengan wheel joint: roda TIDAK menabrak bodi mobilnya sendiri lewat mekanisme collideConnected (kolom Collide di Properties wheel) — layer/mask tetap berlaku untuk OBJEK LAIN (roda layer 2 mask 1 tetap menabrak lantai layer 1). Semua bentuk collision (box, circle, polygon) memakai kolom Layer/Mask yang sama. Sensor (sensorType sensor) juga menghormati layer/mask.",
        bodyEs: "Las ruedas con wheel joint: la rueda NO choca con su propio cuerpo mediante collideConnected (el campo Collide del Properties de la rueda) — las capas/máscaras sí aplican a OTROS objetos (una rueda capa 2 mask 1 sí choca con un suelo capa 1). Todas las formas (box, circle, polygon) usan los mismos campos Layer/Mask. Los sensores (sensorType sensor) también respetan capas/máscaras.",
        code: code(`
# Tire ignores its own car (collide=False) but still hits the floor:
wheel_joint("tire_l", "car", collide=False)
set_collision_layer("tire_l", layer=2, mask=1)   # floor is layer 1
`),
      },
    ],
  },

  // ============================================================
  // BAB 6 — INPUT: TOUCH, BUTTONS, JOYSTICK
  // ============================================================
  {
    id: "input",
    titleMs: "Bab 6 — Input: Sentuh, Butang, Joystick",
    titleEn: "Chapter 6 — Input: Touch, Buttons, Joystick",
    titleId: "Bab 6 — Input: Sentuh, Tombol, Joystick",
    titleEs: "Capítulo 6 — Input: Toque, Botones, Joystick",
    pitchMs: "Cara terima input dari pengguna.",
    pitchEn: "How to receive user input.",
    pitchId: "Cara menerima input dari pengguna.",
    pitchEs: "Cómo recibir input del usuario.",
    sections: [
      {
        headingMs: "Touch coordinates",
        headingEn: "Touch coordinates",
        headingId: "Koordinat touch",
        headingEs: "Coordenadas de toque",
        bodyMs: "last_touch_x/y = posisi sentuh dalam world space. touchdown_x/y = posisi bila mula sentuh. touchdelta_x/y = pergerakan sejak frame lepas.",
        bodyEn: "last_touch_x/y = touch position in world space. touchdown_x/y = position when touch started. touchdelta_x/y = movement since last frame.",
        bodyId: "last_touch_x/y = posisi touch di world space. touchdown_x/y = posisi saat touch dimulai. touchdelta_x/y = pergerakan sejak frame terakhir.",
        bodyEs: "last_touch_x/y = posición del toque en world space. touchdown_x/y = posición cuando empezó el toque. touchdelta_x/y = movimiento desde el último frame.",
        code: code(`
on screen_touch("down"):
    print("Touched at world:", last_touch_x, last_touch_y)
    print("Screen coords:", last_touch_screen_x, last_touch_screen_y)
`),
      },
      {
        headingMs: "Button pattern (hold to move)",
        headingEn: "Button pattern (hold to move)",
        headingId: "Pola button (tahan untuk gerak)",
        headingEs: "Patrón de botón (mantener para mover)",
        bodyMs: "Pattern standard untuk button: down = set true, up = set false. Dalam tick, check variable untuk gerak.",
        bodyEn: "Standard button pattern: down = set true, up = set false. In tick, check the variable to move.",
        bodyId: "Pola button standar: down = set true, up = set false. Di tick, cek variabel untuk bergerak.",
        bodyEs: "Patrón de botón estándar: down = set true, up = set false. En tick, revisa la variable para mover.",
        code: code(`
on obj_touch("down", "btn_right"):
    g.moving_right = True
on obj_touch("up", "btn_right"):
    g.moving_right = False

on tick:
    if g.moving_right:
        velocity_obj("player", vx=400)
    elif g.moving_left:
        velocity_obj("player", vx=-400)
    else:
        velocity_obj("player", vx=0)
`),
      },
      {
        headingMs: "Joystick (analog control)",
        headingEn: "Joystick (analog control)",
        headingId: "Joystick (kontrol analog)",
        headingEs: "Joystick (control analógico)",
        bodyMs: "touch_joystick() setup joystick UI. joystick_x/y beri nilai -1 ke 1 (analog). Berguna untuk movement halus.",
        bodyEn: "touch_joystick() sets up a UI joystick. joystick_x/y give values -1 to 1 (analog). Useful for smooth movement.",
        bodyId: "touch_joystick() menyiapkan joystick UI. joystick_x/y memberikan nilai -1 sampai 1 (analog). Berguna untuk pergerakan halus.",
        bodyEs: "touch_joystick() configura un joystick UI. joystick_x/y dan valores -1 a 1 (analógico). Útil para movimiento suave.",
        code: code(`
on tick:
    # Read joystick values (set by joystick event)
    vx = joystick_x * 400
    vy = joystick_y * 400
    velocity_obj("player", vx=vx, vy=vy)
`),
      },
      {
        headingMs: "key_down() / key_pressed() / key_released()",
        headingEn: "key_down() / key_pressed() / key_released()",
        headingId: "key_down() / key_pressed() / key_released()",
        headingEs: "key_down() / key_pressed() / key_released()",
        bodyMs: "key_down = sentiasa true selagi kekunci ditekan. key_pressed = true sekali bila mula tekan. key_released = true sekali bila lepas.",
        bodyEn: "key_down = always true while key is held. key_pressed = true once when first pressed. key_released = true once when released.",
        bodyId: "key_down = selalu true selama tombol ditekan. key_pressed = true sekali saat pertama ditekan. key_released = true sekali saat dilepas.",
        bodyEs: "key_down = siempre true mientras se mantiene la tecla. key_pressed = true una vez al presionar. key_released = true una vez al soltar.",
        code: code(`
on tick:
    if key_down("w") or key_down("arrowup"):
        velocity_obj("player", vy=-300)

    if key_pressed("space"):
        print("Jump pressed this frame")

    if key_released("escape"):
        load_scene("menu")
`),
      },
    ],
  },

  // ============================================================
  // BAB 7 — WAIT AND FUNCTIONS (NEW: unique scriptKey)
  // ============================================================
  {
    id: "wait-functions",
    titleMs: "Bab 7 — wait() dan Function",
    titleEn: "Chapter 7 — wait() and Functions",
    titleId: "Bab 7 — wait() dan Function",
    titleEs: "Capítulo 7 — wait() y Funciones",
    pitchMs: "Coroutines, def, dan cara elak event blocking.",
    pitchEn: "Coroutines, def, and how to avoid event blocking.",
    pitchId: "Coroutines, def, dan cara menghindari event blocking.",
    pitchEs: "Coroutines, def, y cómo evitar el bloqueo de eventos.",
    sections: [
      {
        headingMs: "wait() — pause script",
        headingEn: "wait() — pause script",
        headingId: "wait() — jeda skrip",
        headingEs: "wait() — pausar script",
        bodyMs: "wait() pause skrip untuk beberapa saat. SEMENTARA skrip dijeda, event lain masih boleh berjalan (tak block). Ini fix terbaru — sebelum ni, wait block semua event.",
        bodyEn: "wait() pauses the script for a duration. WHILE the script is paused, other events can still run (non-blocking). This is a recent fix — previously wait blocked all events.",
        bodyId: "wait() menjeda skrip selama beberapa saat. SELAMA skrip dijeda, event lain masih bisa berjalan (non-blocking). Ini fix terbaru — sebelumnya wait memblokir semua event.",
        bodyEs: "wait() pausa el script por una duración. MIENTRAS el script está pausado, otros eventos aún pueden ejecutarse (non-blocking). Esto es un fix reciente — antes wait bloqueaba todos los eventos.",
        code: code(`
on obj_touch("down", "door"):
    print("Opening door...")
    wait(0.5)  # wait half second
    load_scene("room2")
    # Player can still move/touch during this 0.5s
`),
      },
      {
        headingMs: "def — define function",
        headingEn: "def — define function",
        headingId: "def — definisikan function",
        headingEs: "def — definir función",
        bodyMs: "def membuat function yang boleh dipanggil berulang kali. Variable dalam def adalah local (auto).",
        bodyEn: "def creates a function that can be called repeatedly. Variables inside def are local (auto).",
        bodyId: "def membuat function yang bisa dipanggil berulang kali. Variabel di dalam def bersifat local (otomatis).",
        bodyEs: "def crea una función que puede llamarse repetidamente. Las variables dentro de def son local (auto).",
        code: code(`
def move_player(vx, vy):
    velocity_obj("player", vx=vx, vy=vy)

def damage(amount):
    l.hp -= amount
    if l.hp <= 0:
        destroy()

on tick:
    if g.right: move_player(400, 0)
    elif g.left: move_player(-400, 0)
    else: move_player(0, 0)

on collision_enter("spike"):
    damage(25)
`),
      },
      {
        headingMs: "return — return value from function",
        headingEn: "return — return value from function",
        headingId: "return — kembalikan nilai dari function",
        headingEs: "return — devolver valor de función",
        bodyMs: "return menghantar nilai balik dari function. Berguna untuk calculation.",
        bodyEn: "return sends a value back from a function. Useful for calculations.",
        bodyId: "return mengirim nilai balik dari function. Berguna untuk perhitungan.",
        bodyEs: "return envía un valor de vuelta desde una función. Útil para cálculos.",
        code: code(`
def calculate_damage(base, multiplier):
    return base * multiplier

on collision_enter("enemy"):
    dmg = calculate_damage(10, 1.5)
    print("Dealt", dmg, "damage")
`),
      },
    ],
  },

  // ============================================================
  // BAB 8 — SPAWN AND DESTROY
  // ============================================================
  {
    id: "spawn-destroy",
    titleMs: "Bab 8 — Cipta dan Musnahkan Object",
    titleEn: "Chapter 8 — Spawn and Destroy Objects",
    titleId: "Bab 8 — Membuat dan Menghapus Objek",
    titleEs: "Capítulo 8 — Crear y Destruir Objetos",
    pitchMs: "create() untuk clone, destroy() untuk buang.",
    pitchEn: "create() to clone, destroy() to remove.",
    pitchId: "create() untuk klon, destroy() untuk hapus.",
    pitchEs: "create() para clonar, destroy() para eliminar.",
    sections: [
      {
        headingMs: "create() — clone template object",
        headingEn: "create() — clone template object",
        headingId: "create() — klon objek template",
        headingEs: "create() — clonar objeto plantilla",
        bodyMs: "create() salin object sedia ada sebagai template. Berguna untuk bullet, enemy spawn, particle.",
        bodyEn: "create() copies an existing object as a template. Useful for bullets, enemy spawns, particles.",
        bodyId: "create() menyalin object yang sudah ada sebagai template. Berguna untuk bullet, spawn enemy, particle.",
        bodyEs: "create() copia un object existente como plantilla. Útil para bullets, spawns de enemy, particles.",
        code: code(`
# Clone "bullet" template, set velocity
on obj_touch("down", "shoot_btn"):
    create("bullet", x=0, y=0, vx=500, vy=0)

# Clone relative to player
on tick:
    if key_pressed("space"):
        create("bullet", relative_to="player", forward=10, vx=500)
`),
      },
      {
        headingMs: "destroy() — remove object",
        headingEn: "destroy() — remove object",
        headingId: "destroy() — hapus objek",
        headingEs: "destroy() — eliminar objeto",
        bodyMs: "destroy() buang self. destroy_obj() buang object lain by nama/tag. destroy_obj_by_id() buang by ID.",
        bodyEn: "destroy() removes self. destroy_obj() removes another by name/tag. destroy_obj_by_id() removes by ID.",
        bodyId: "destroy() menghapus diri sendiri. destroy_obj() menghapus object lain berdasarkan nama/tag. destroy_obj_by_id() menghapus berdasarkan ID.",
        bodyEs: "destroy() elimina a sí mismo. destroy_obj() elimina otro por nombre/tag. destroy_obj_by_id() elimina por ID.",
        code: code(`
# Destroy self (e.g., bullet hits wall)
on collision_enter("wall"):
    destroy()

# Destroy all enemies in tag
destroy_obj("#enemy")

# Destroy specific object
destroy_obj_by_id("obj_123")
`),
      },
      {
        headingMs: "_lastCreatedId — track created object",
        headingEn: "_lastCreatedId — track created object",
        headingId: "_lastCreatedId — lacak objek yang dibuat",
        headingEs: "_lastCreatedId — rastrear objeto creado",
        bodyMs: "Selepas create(), _lastCreatedId beri ID object baru. Boleh guna untuk kawal object tersebut.",
        bodyEn: "After create(), _lastCreatedId gives the new object's ID. Can be used to control that object.",
        bodyId: "Setelah create(), _lastCreatedId memberikan ID object baru. Bisa digunakan untuk mengatur object tersebut.",
        bodyEs: "Después de create(), _lastCreatedId da el ID del nuevo object. Se puede usar para controlar ese object.",
        code: code(`
on obj_touch("down", "spawn_btn"):
    create("enemy", x=100, y=0)
    new_id = _lastCreatedId
    print("Spawned enemy:", new_id)
    # Set its HP via local var
    set_property(new_id, "l.hp", 50)
`),
      },
      {
        headingMs: "Widget HP Bar — hp bar per-object (setiap enemy ada bar sendiri)",
        headingEn: "HP Bar widget — per-object health bar (every enemy gets its own bar)",
        headingId: "Widget HP Bar — health bar per-objek (setiap enemy punya bar sendiri)",
        headingEs: "Widget HP Bar — barra de vida por objeto (cada enemy tiene su propia barra)",
        bodyMs:
          "Widget HP Bar (Add → widget HP Bar) ialah bar nyawa yang MELEKAT pada satu object. Struktur: Owner (e.g. Enemy) → child HpBar (Clip → Fill + Script). Script bar tu baca props.hp OWNER melalui rujukan relatif (self.parent.parent) — TIADA global — jadi bila anda create(\"Enemy\", ...), SETIAP clone dapat bar + hp SENDIRI secara automatik. Default: props.hp = 100, props.hp_max = 100 (auto-set bila game start). Untuk cedera: self.props.hp -= 10 dari skrip pada enemy itu, atau enemy.props.hp -= 10 dari skrip lain. Nak spawn enemy ber-hp sendiri? Pastikan template enemy tak rosak (clone salin props semasa spawn) — atau reset hp dalam on load skrip enemy tu.",
        bodyEn:
          "The HP Bar widget (Add → widget HP Bar) is a health bar that ATTACHES to one object. Structure: Owner (e.g. Enemy) → child HpBar (Clip → Fill + Script). The bar's script reads the OWNER's props.hp via relative references (self.parent.parent) — NO globals — so when you create(\"Enemy\", ...), EVERY clone automatically gets its OWN bar + OWN hp. Defaults: props.hp = 100, props.hp_max = 100 (auto-set at game start). To damage: self.props.hp -= 10 from a script on that enemy, or enemy.props.hp -= 10 from any other script. Spawning enemies with fresh hp? Keep the enemy TEMPLATE undamaged (clones copy props at spawn time) — or reset hp in the enemy's own on load.",
        bodyId:
          "Widget HP Bar (Add → widget HP Bar) adalah health bar yang MENEMPEL pada satu objek. Struktur: Owner (mis. Enemy) → child HpBar (Clip → Fill + Script). Skrip bar itu membaca props.hp OWNER melalui referensi relatif (self.parent.parent) — TANPA global — sehingga saat Anda create(\"Enemy\", ...), SETIAP clone otomatis mendapat bar + hp MILIKNYA SENDIRI. Default: props.hp = 100, props.hp_max = 100 (di-set otomatis saat game start). Untuk melukai: self.props.hp -= 10 dari skrip di enemy itu, atau enemy.props.hp -= 10 dari skrip lain. Spawn enemy dengan hp segar? Jaga template enemy tetap utuh (clone menyalin props saat spawn) — atau reset hp di on load skrip enemy.",
        bodyEs:
          "El widget HP Bar (Add → widget HP Bar) es una barra de vida que SE ADJUNTA a un objeto. Estructura: Owner (p. ej. Enemy) → child HpBar (Clip → Fill + Script). El script de la barra lee el props.hp del OWNER mediante referencias relativas (self.parent.parent) — SIN globales — así que cuando haces create(\"Enemy\", ...), CADA clon recibe automáticamente SU PROPIA barra + SU PROPIO hp. Por defecto: props.hp = 100, props.hp_max = 100 (auto-set al iniciar). Para dañar: self.props.hp -= 10 desde un script en ese enemy, o enemy.props.hp -= 10 desde cualquier otro script. ¿Spawnear enemies con hp nuevo? Mantén la PLANTILLA del enemy sin daño (los clones copian los props al spawn) — o resetea el hp en el on load del enemy.",
        code: code(`
# 1) Select the Enemy object → Add → widget HP Bar (as Child).
#    The bar floats above it and shows Enemy's OWN props.hp.

# 2) Enemy's own script — take damage on collision:
on collision_enter("bullet"):
    self.props.hp -= 25
    if self.props.hp <= 0:
        destroy()

# 3) Spawner script — every clone gets its OWN bar + hp:
on obj_touch("down", "spawn_btn"):
    create("Enemy", x=200, y=100)

# 4) Custom HP on the template (clones copy it at spawn):
#    self.props.hp_max = 50
#    self.props.hp = 50
`),
      },
    ],
  },

  // ============================================================
  // BAB 9 — ANIMATION CLIPS (NEW: flip via transform)
  // ============================================================
  {
    id: "animation",
    titleMs: "Bab 9 — Animasi",
    titleEn: "Chapter 9 — Animation",
    titleId: "Bab 9 — Animasi",
    titleEs: "Capítulo 9 — Animación",
    pitchMs: "Frame animation, autoplay, dan flip sprite.",
    pitchEn: "Frame animation, autoplay, and sprite flip.",
    pitchId: "Animasi frame, putar otomatis, dan flip sprite.",
    pitchEs: "Animación de frames, reproducción automática, y flip de sprite.",
    sections: [
      {
        headingMs: "Animation Clips — setup",
        headingEn: "Animation Clips — setup",
        headingId: "Animation Clips — pengaturan",
        headingEs: "Animation Clips — configuración",
        bodyMs: "Dalam Animation Manager, buat clip (kumpulan frame). Attach komponen Animation ke object, pilih clip. Set autoplay untuk main automatik bila Run.",
        bodyEn: "In Animation Manager, create a clip (group of frames). Attach an Animation component to an object, select clip. Set autoplay to play automatically on Run.",
        bodyId: "Di Animation Manager, buat clip (kumpulan frame). Pasang komponen Animation ke object, pilih clip. Set autoplay untuk diputar otomatis saat Run.",
        bodyEs: "En Animation Manager, crea un clip (grupo de frames). Adjunta un componente Animation a un object, selecciona clip. Configura autoplay para reproducir automáticamente al Run.",
        code: code(`
# Properties panel:
#   Animation component → clipId = "walk"
#   autoplay = True, loop = True, speed = 1.0
`),
      },
      {
        headingMs: "play_anim() — trigger animation",
        headingEn: "play_anim() — trigger animation",
        headingId: "play_anim() — pemicu animasi",
        headingEs: "play_anim() — activar animación",
        bodyMs: "play_anim() main animasi pada object yang script melekat. Script pada ROOT object (tiada parent) → main pada object itu sendiri. Script pada CHILD node (node Script bawah sprite, node script+animation, dll) → auto main pada PARENT — bukan pada node script. kwargs: loop, restart, speed. Target eksplisit: play_anim_obj(\"self\" / \"parent\" / \"nama\", \"clip\").",
        bodyEn: "play_anim() plays the animation on the object the script is attached to. Script on a ROOT object (no parent) → plays on that object itself. Script on a CHILD node (Script node under a sprite, script+animation node, etc.) → automatically plays on the PARENT — not the script node. kwargs: loop, restart, speed. Explicit target: play_anim_obj(\"self\" / \"parent\" / \"name\", \"clip\").",
        bodyId: "play_anim() memutar animasi pada object tempat script menempel. Script pada object ROOT (tanpa parent) → berputar pada object itu sendiri. Script pada node CHILD (node Script di bawah sprite, node script+animation, dll) → otomatis berputar pada PARENT — bukan node script. kwargs: loop, restart, speed. Target eksplisit: play_anim_obj(\"self\" / \"parent\" / \"nama\", \"clip\").",
        bodyEs: "play_anim() reproduce la animación en el object donde está el script. Script en un object ROOT (sin parent) → se reproduce en ese object. Script en un nodo CHILD (nodo Script bajo un sprite, nodo script+animation, etc.) → se reproduce automáticamente en el PARENT — no en el nodo script. kwargs: loop, restart, speed. Destino explícito: play_anim_obj(\"self\" / \"parent\" / \"nombre\", \"clip\").",
        code: code(`
on obj_touch("down", "attack_btn"):
    play_anim("attack", loop=False)

on tick:
    if g.moving:
        play_anim("walk", loop=True)
    else:
        play_anim("idle", loop=True)

# Script ni CHILD node? play_anim("walk") auto main pada PARENT.
# Main pada diri sendiri secara eksplisit:
play_anim_obj("self", "blink")
`),
      },
      {
        headingMs: "Animasi pada parent — play_anim_obj(\"parent\", ...)",
        headingEn: "Animation on parent — play_anim_obj(\"parent\", ...)",
        headingId: "Animasi pada parent — play_anim_obj(\"parent\", ...)",
        headingEs: "Animación en el parent — play_anim_obj(\"parent\", ...)",
        bodyMs: "Script child dah auto main pada parent (seksyen atas). Guna play_anim_obj() bila nak PILIH target: \"parent\" = parent terus, \"grandparent\" = 2 tingkat ke atas, \"self\" = object skrip sendiri, atau nama object lain. Boleh chain: \"parent.parent\". SEMUA command *_obj terima nama relativ ni: velocity_obj(\"parent\", vx=100), position_obj(\"parent\", x=200), stop_anim_obj(\"parent\"), is_anim_playing(\"parent\", \"clip\"). Sebab resolve dari object skrip (bukan nama global), ia tetap BETUL walaupun ada 10 clone — setiap clone dapat parent masing-masing.",
        bodyEn: "Child scripts already auto-play on the parent (section above). Use play_anim_obj() to PICK the target: \"parent\" = direct parent, \"grandparent\" = 2 levels up, \"self\" = the script's own object, or another object's name. Chains work: \"parent.parent\". EVERY *_obj command accepts relative names: velocity_obj(\"parent\", vx=100), position_obj(\"parent\", x=200), stop_anim_obj(\"parent\"), is_anim_playing(\"parent\", \"clip\"). Because it resolves from the script's own object (not a global name), it stays CORRECT even with 10 clones — each clone gets its own parent.",
        bodyId: "Script child sudah otomatis berputar pada parent (seksyen di atas). Gunakan play_anim_obj() untuk MEMILIH target: \"parent\" = parent langsung, \"grandparent\" = 2 tingkat ke atas, \"self\" = object skrip sendiri, atau nama object lain. Bisa berantai: \"parent.parent\". SEMUA command *_obj menerima nama relatif ini: velocity_obj(\"parent\", vx=100), position_obj(\"parent\", x=200), stop_anim_obj(\"parent\"), is_anim_playing(\"parent\", \"clip\"). Karena di-resolve dari object skrip (bukan nama global), tetap BENAR meski ada 10 clone — setiap clone mendapat parent masing-masing.",
        bodyEs: "Los scripts child ya se reproducen automáticamente en el parent (sección anterior). Usa play_anim_obj() para ELEGIR el destino: \"parent\" = parent directo, \"grandparent\" = 2 niveles arriba, \"self\" = el propio object del script, o el nombre de otro object. Las cadenas funcionan: \"parent.parent\". TODOS los comandos *_obj aceptan nombres relativos: velocity_obj(\"parent\", vx=100), position_obj(\"parent\", x=200), stop_anim_obj(\"parent\"), is_anim_playing(\"parent\", \"clip\"). Como se resuelve desde el object del script (no un nombre global), sigue siendo CORRECTO incluso con 10 clones — cada clone obtiene su propio parent.",
        code: code(`
# Script node under Player: play_anim("walk") is enough — auto targets parent.
# Use play_anim_obj() when you want an explicit target:
on obj_touch("down", "btn_attack"):
    play_anim_obj("parent", "attack", loop=False)

# Main pada node script itu sendiri (jarang):
play_anim_obj("self", "blink")

# 2 tingkat ke atas / chain:
play_anim_obj("grandparent", "spin")
play_anim_obj("parent.parent", "spin")

# Same style for other commands:
velocity_obj("parent", vx=100)
position_obj("parent", x=200)
`),
      },
      {
        headingMs: "Animation flip via transform (NEW)",
        headingEn: "Animation flip via transform (NEW)",
        headingId: "Flip animasi via transform (NEW)",
        headingEs: "Flip de animación vía transform (NEW)",
        bodyMs: "Bila transform.sX negatif, sprite auto-flip horizontal. Jadi animasi 'menghadap kanan' akan nampak 'menghadap kiri'. Tak perlu buat clip berasingan untuk arah kiri/kanan.",
        bodyEn: "When transform.sX is negative, the sprite auto-flips horizontally. So a 'facing right' animation will appear 'facing left'. No need for separate clips per direction.",
        bodyId: "Saat transform.sX negatif, sprite otomatis flip horizontal. Jadi animasi 'menghadap kanan' akan terlihat 'menghadap kiri'. Tidak perlu clip terpisah untuk setiap arah.",
        bodyEs: "Cuando transform.sX es negativo, el sprite se voltea automáticamente en horizontal. Así una animación 'mirando a la derecha' se verá 'mirando a la izquierda'. No necesitas clips separados por dirección.",
        code: code(`
on tick:
    if g.right:
        velocity_obj("player", vx=400)
        play_anim("walk_right")
        # Ensure facing right (positive scale)
        transform_obj("player", sX=50)  # positive = right
    elif g.left:
        velocity_obj("player", vx=-400)
        play_anim("walk_right")  # same clip!
        # Flip to face left (negative scale)
        transform_obj("player", sX=-50)  # negative = flipped
`),
      },
      {
        headingMs: "animation_finish event",
        headingEn: "animation_finish event",
        headingId: "event animation_finish",
        headingEs: "evento animation_finish",
        bodyMs: "Bila animation non-loop tamat, event animation_finish di-fire. Berguna untuk chain: attack → idle.",
        bodyEn: "When a non-loop animation ends, animation_finish event fires. Useful for chaining: attack → idle.",
        bodyId: "Saat animasi non-loop berakhir, event animation_finish di-fire. Berguna untuk chaining: attack → idle.",
        bodyEs: "Cuando termina una animación non-loop, se dispara el evento animation_finish. Útil para encadenar: attack → idle.",
        code: code(`
on animation_finish("attack"):
    play_anim("idle", loop=True)
`),
      },
    ],
  },

  // ============================================================
  // BAB 10 — CAMERA, TEXT, STORAGE
  // ============================================================
  {
    id: "camera-text-storage",
    titleMs: "Bab 10 — Kamera, Teks, Storan",
    titleEn: "Chapter 10 — Camera, Text, Storage",
    titleId: "Bab 10 — Kamera, Teks, Penyimpanan",
    titleEs: "Capítulo 10 — Cámara, Texto, Almacenamiento",
    pitchMs: "Camera follow, text styling, save/load data.",
    pitchEn: "Camera follow, text styling, save/load data.",
    pitchId: "Kamera mengikuti, styling teks, simpan/muat data.",
    pitchEs: "Cámara sigue, estilo de texto, guardar/cargar datos.",
    sections: [
      {
        headingMs: "camera_follow() — track player",
        headingEn: "camera_follow() — track player",
        headingId: "camera_follow() — lacak player",
        headingEs: "camera_follow() — rastrear player",
        bodyMs: "camera_follow() buat kamera ikut object. smooth = kekuatan smoothing (3-5 biasa). offset_x/y = offset dari center.",
        bodyEn: "camera_follow() makes the camera follow an object. smooth = smoothing strength (3-5 typical). offset_x/y = offset from center.",
        bodyId: "camera_follow() membuat kamera mengikuti object. smooth = kekuatan smoothing (3-5 biasanya). offset_x/y = offset dari tengah.",
        bodyEs: "camera_follow() hace que la cámara siga a un object. smooth = fuerza de suavizado (3-5 típico). offset_x/y = offset desde el centro.",
        code: code(`
on tick:
    camera_follow("player", smooth=3, offset_y=-50)
    # Camera follows player, slightly above center
`),
      },
      {
        headingMs: "camera_shake() — screen shake effect",
        headingEn: "camera_shake() — screen shake effect",
        headingId: "camera_shake() — efek goncangan layar",
        headingEs: "camera_shake() — efecto de sacudida de pantalla",
        bodyMs: "camera_shake() goncang skrin. Parameter: intensity (px), duration (saat). Berguna untuk explosion, damage.",
        bodyEn: "camera_shake() shakes the screen. Parameters: intensity (px), duration (seconds). Useful for explosions, damage.",
        bodyId: "camera_shake() menggoncangkan layar. Parameter: intensity (px), duration (detik). Berguna untuk ledakan, damage.",
        bodyEs: "camera_shake() sacude la pantalla. Parámetros: intensity (px), duration (segundos). Útil para explosiones, damage.",
        code: code(`
on collision_enter("explosion"):
    camera_shake(20, 0.3)  # shake 20px for 0.3s
`),
      },
      {
        headingMs: "Text — set_text() dan style_text()",
        headingEn: "Text — set_text() and style_text()",
        headingId: "Teks — set_text() dan style_text()",
        headingEs: "Texto — set_text() y style_text()",
        bodyMs: "set_text() ubah kandungan teks. style_text() ubah style (color, size, font, align, shadow, outline, opacity).",
        bodyEn: "set_text() changes text content. style_text() changes style (color, size, font, align, shadow, outline, opacity).",
        bodyId: "set_text() mengubah konten teks. style_text() mengubah style (color, size, font, align, shadow, outline, opacity).",
        bodyEs: "set_text() cambia el contenido del texto. style_text() cambia el style (color, size, font, align, shadow, outline, opacity).",
        code: code(`
on tick:
    # Update score display
    set_text_obj("score_label", "Score: " + str(g.score))

    # Style text (one-time setup)
    style_text_obj("score_label",
        color="#4a90e2",
        size=24,
        font="Arial",
        align="center",
        shadow=True,
        outline=2,
        outline_color="#000",
        opacity=0.9
    )
`),
      },
      {
        headingMs: "Text opacity (independent)",
        headingEn: "Text opacity (independent)",
        headingId: "Opasitas teks (independen)",
        headingEs: "Opacidad de texto (independiente)",
        bodyMs: "Text ada opacity sendiri (0-1). Berasingan dari object opacity. Kalau object opacity=0, text juga hilang. Kalau text opacity=0 sahaja, sprite/collision kekal visible.",
        bodyEn: "Text has its own opacity (0-1), separate from object opacity. If object opacity=0, text also disappears. If text opacity=0 only, sprite/collision stay visible.",
        bodyId: "Teks punya opacity sendiri (0-1), terpisah dari opacity object. Kalau object opacity=0, teks juga hilang. Kalau hanya text opacity=0, sprite/collision tetap terlihat.",
        bodyEs: "El texto tiene su propia opacity (0-1), separada de la opacity del object. Si object opacity=0, el texto también desaparece. Si solo text opacity=0, sprite/collision siguen visibles.",
        code: code(`
# Fade out text only (object stays visible)
set_text_opacity_obj("hint_label", 0.3)

# Full text opacity
set_text_opacity_obj("hint_label", 1.0)
`),
      },
      {
        headingMs: "Storage — persist data",
        headingEn: "Storage — persist data",
        headingId: "Storage — simpan data permanen",
        headingEs: "Storage — persistir datos",
        bodyMs: "save_storage() simpan ke localStorage (survive app restart). load_storage() baca semula. has_storage() check wujud. clear_storage() padam.",
        bodyEn: "save_storage() saves to localStorage (survives app restart). load_storage() reads it back. has_storage() checks existence. clear_storage() deletes.",
        bodyId: "save_storage() menyimpan ke localStorage (bertahan saat app di-restart). load_storage() membacanya kembali. has_storage() mengecek keberadaan. clear_storage() menghapus.",
        bodyEs: "save_storage() guarda en localStorage (sobrevive al reinicio de la app). load_storage() lo lee de vuelta. has_storage() verifica existencia. clear_storage() elimina.",
        code: code(`
on run:
    # Load highscore (default 0 if not found)
    load_storage("highscore", "hs", default=0)
    print("Highscore:", hs)

    # First run check
    if not has_storage("initialized"):
        save_storage("initialized", True)
        print("Welcome new player!")

on obj_touch("down", "coin"):
    hs += 10
    save_storage("highscore", hs)

on obj_touch("down", "reset_btn"):
    clear_storage()  # delete ALL game data
    load_scene("menu")
`),
      },
      {
        headingMs: "RAM — temporary data between scenes",
        headingEn: "RAM — temporary data between scenes",
        headingId: "RAM — data sementara antar scene",
        headingEs: "RAM — datos temporales entre escenas",
        bodyMs: "save_ram() simpan ke memory (hilang bila app close). load_ram() baca. Berguna untuk transfer data antara scene tanpa persist.",
        bodyEn: "save_ram() saves to memory (lost when app closes). load_ram() reads it. Useful for transferring data between scenes without persisting.",
        bodyId: "save_ram() menyimpan ke memory (hilang saat app ditutup). load_ram() membacanya. Berguna untuk transfer data antar scene tanpa persist.",
        bodyEs: "save_ram() guarda en memoria (se pierde al cerrar la app). load_ram() lo lee. Útil para transferir datos entre scenes sin persistir.",
        code: code(`
# Scene 1: save player stats before transition
on obj_touch("down", "next_level"):
    save_ram("player_hp", l.hp)
    save_ram("player_score", g.score)
    load_scene("Level2")

# Scene 2: restore stats
on run:
    load_ram("player_hp", "hp", default=100)
    load_ram("player_score", "score", default=0)
    l.hp = hp
    g.score = score
`),
      },
    ],
  },

  // ============================================================
  // BAB 11 — AUDIO (NEW CHAPTER)
  // ============================================================
  {
    id: "audio",
    titleMs: "Bab 11 — Audio (Bunyi)",
    titleEn: "Chapter 11 — Audio",
    titleId: "Bab 11 — Audio (Suara)",
    titleEs: "Capítulo 11 — Audio (Sonido)",
    pitchMs: "Main, henti, jeda, kawal volum, loop bunyi.",
    pitchEn: "Play, stop, pause, control volume, loop sounds.",
    pitchId: "Putar, hentikan, jeda, atur volume, loop suara.",
    pitchEs: "Reproducir, detener, pausar, controlar volumen, loop de sonidos.",
    sections: [
      {
        headingMs: "play_sound() — main bunyi",
        headingEn: "play_sound() — play sound",
        headingId: "play_sound() — putar suara",
        headingEs: "play_sound() — reproducir sonido",
        bodyMs: "play_sound() main aset bunyi. Parameter: nama (atau ID), volum (0-1). Nama boleh tanpa extension — 'music' akan jumpa 'music.mp3'.",
        bodyEn: "play_sound() plays a sound asset. Parameters: name (or ID), volume (0-1). Names can omit extension — 'music' will find 'music.mp3'.",
        bodyId: "play_sound() memutar aset suara. Parameter: nama (atau ID), volume (0-1). Nama boleh tanpa extension — 'music' akan mencari 'music.mp3'.",
        bodyEs: "play_sound() reproduce un asset de sonido. Parámetros: nombre (o ID), volume (0-1). Los nombres pueden omitir extensión — 'music' encontrará 'music.mp3'.",
        code: code(`
on obj_touch("down", "coin"):
    play_sound("coin", 0.8)  # 80% volume

# BGM (background music)
on run:
    play_sound("bgm", 0.5)
    loop_sound("bgm", True)  # loop continuously
`),
      },
      {
        headingMs: "stop/pause/resume sound",
        headingEn: "stop/pause/resume sound",
        headingId: "stop/pause/resume suara",
        headingEs: "stop/pause/resume sonido",
        bodyMs: "stop_sound() henti dan ulang ke mula. pause_sound() jeda. resume_sound() sambung. Semua accept nama (short atau full).",
        bodyEn: "stop_sound() stops and rewinds. pause_sound() pauses. resume_sound() continues. All accept name (short or full).",
        bodyId: "stop_sound() menghentikan dan memutar ulang ke awal. pause_sound() menjeda. resume_sound() melanjutkan. Semua menerima nama (singkat atau lengkap).",
        bodyEs: "stop_sound() detiene y rebobina. pause_sound() pausa. resume_sound() continúa. Todos aceptan nombre (corto o completo).",
        code: code(`
on obj_touch("down", "pause_btn"):
    pause_sound("bgm")

on obj_touch("down", "resume_btn"):
    resume_sound("bgm")

on obj_touch("down", "stop_btn"):
    stop_sound("bgm")
`),
      },
      {
        headingMs: "set_volume() dan loop_sound()",
        headingEn: "set_volume() and loop_sound()",
        headingId: "set_volume() dan loop_sound()",
        headingEs: "set_volume() y loop_sound()",
        bodyMs: "set_volume() ubah volum (0-1) untuk bunyi yang sedang main. loop_sound() toggle loop. Berguna untuk BGM fade in/out.",
        bodyEn: "set_volume() changes volume (0-1) for currently playing sound. loop_sound() toggles loop. Useful for BGM fade in/out.",
        bodyId: "set_volume() mengubah volume (0-1) untuk suara yang sedang diputar. loop_sound() toggle loop. Berguna untuk BGM fade in/out.",
        bodyEs: "set_volume() cambia el volume (0-1) para el sonido que se está reproduciendo. loop_sound() activa/desactiva el loop. Útil para fade in/out de BGM.",
        code: code(`
# Fade out BGM
on tick:
    if g.fading:
        g.bgm_vol -= 0.02
        set_volume("bgm", g.bgm_vol)
        if g.bgm_vol <= 0:
            stop_sound("bgm")
            g.fading = False
`),
      },
    ],
  },

  // ============================================================
  // BAB 12 — SCENE MANAGEMENT (NEW CHAPTER)
  // ============================================================
  {
    id: "scene-management",
    titleMs: "Bab 12 — Pengurusan Scene",
    titleEn: "Chapter 12 — Scene Management",
    titleId: "Bab 12 — Manajemen Scene",
    titleEs: "Capítulo 12 — Gestión de Escenas",
    pitchMs: "load_scene, stream_scene, merge dengan offset — macam Godot.",
    pitchEn: "load_scene, stream_scene, merge with offset — like Godot.",
    pitchId: "load_scene, stream_scene, merge dengan offset — seperti Godot.",
    pitchEs: "load_scene, stream_scene, merge con offset — como Godot.",
    sections: [
      {
        headingMs: "load_scene() — tukar scene penuh",
        headingEn: "load_scene() — full scene switch",
        headingId: "load_scene() — ganti scene penuh",
        headingEs: "load_scene() — cambio completo de escena",
        bodyMs: "load_scene() buang scene semasa, ganti dengan scene baru. Semua object, variable reset. Berguna untuk menu → game, level → level.",
        bodyEn: "load_scene() discards the current scene, replaces with new. All objects, variables reset. Useful for menu → game, level → level.",
        bodyId: "load_scene() membuang scene saat ini, menggantinya dengan scene baru. Semua object, variabel di-reset. Berguna untuk menu → game, level → level.",
        bodyEs: "load_scene() descarta la scene actual, la reemplaza con una nueva. Todos los objects, variables se resetean. Útil para menu → game, level → level.",
        code: code(`
on obj_touch("down", "start_btn"):
    load_scene("Level1")

on obj_touch("down", "next_level"):
    load_scene("Level2")
`),
      },
      {
        headingMs: "stream_scene() — preload tanpa unload (macam Godot)",
        headingEn: "stream_scene() — preload without unload (like Godot)",
        headingId: "stream_scene() — preload tanpa unload (seperti Godot)",
        headingEs: "stream_scene() — preload sin unload (como Godot)",
        bodyMs: "stream_scene() muat scene lain secara async (tanpa buang scene semasa). Progress di-track. Bila siap, signal event di-fire. Berguna untuk open world chunk.",
        bodyEn: "stream_scene() loads another scene async (without discarding current). Progress is tracked. When done, a signal event fires. Useful for open world chunks.",
        bodyId: "stream_scene() memuat scene lain secara async (tanpa membuang scene saat ini). Progress dilacak. Saat selesai, signal event di-fire. Berguna untuk open world chunk.",
        bodyEs: "stream_scene() carga otra scene de forma async (sin descartar la actual). Se rastrea el progress. Al terminar, se dispara un signal event. Útil para chunks de open world.",
        code: code(`
# Preload Level2 when player nears boundary
on tick:
    if get_position_x("player") > 800:
        if not is_scene_loaded("Level2"):
            stream_scene("Level2", signal="level2_ready")

# When preload complete
on level2_ready:
    print("Level2 preloaded!")
    merge_streamed_scene("Level2")
`),
      },
      {
        headingMs: "merge_streamed_scene() — attach preloaded scene",
        headingEn: "merge_streamed_scene() — attach preloaded scene",
        headingId: "merge_streamed_scene() — lampirkan scene yang sudah di-preload",
        headingEs: "merge_streamed_scene() — adjuntar scene preloaded",
        bodyMs: "merge_streamed_scene() attach scene yang dah siap stream ke scene semasa. Boleh specify parent (attach sebagai child) dan offset (x, y, rot, sX, sY).",
        bodyEn: "merge_streamed_scene() attaches a preloaded scene to the current scene. Can specify parent (attach as child) and offset (x, y, rot, sX, sY).",
        bodyId: "merge_streamed_scene() melampirkan scene yang sudah di-preload ke scene saat ini. Bisa menentukan parent (lampirkan sebagai child) dan offset (x, y, rot, sX, sY).",
        bodyEs: "merge_streamed_scene() adjunta una scene preloaded a la scene actual. Puede especificar parent (adjuntar como child) y offset (x, y, rot, sX, sY).",
        code: code(`
# Attach at world position (1000, 0)
merge_streamed_scene("Chunk2", x=1000, y=0)

# Attach as child of "World" node + offset
merge_streamed_scene("Chunk3", parent="World", x=2000, y=0, rot=90)

# Attach as child without offset (inherit parent transform)
merge_streamed_scene("UI_Overlay", parent="Canvas")
`),
      },
      {
        headingMs: "unload_streamed_scene() — buang chunk",
        headingEn: "unload_streamed_scene() — remove chunk",
        headingId: "unload_streamed_scene() — hapus chunk",
        headingEs: "unload_streamed_scene() — eliminar chunk",
        bodyMs: "unload_streamed_scene() buang semua objects yang berasal dari scene streamed tersebut. Berguna untuk open world — unload chunk yang player dah jauh.",
        bodyEn: "unload_streamed_scene() removes all objects that came from the streamed scene. Useful for open world — unload chunks the player has left behind.",
        bodyId: "unload_streamed_scene() menghapus semua object yang berasal dari scene yang di-stream. Berguna untuk open world — unload chunk yang sudah ditinggalkan player.",
        bodyEs: "unload_streamed_scene() elimina todos los objects que vinieron de la scene streamed. Útil para open world — eliminar chunks que el player ya dejó atrás.",
        code: code(`
on tick:
    if get_position_x("player") > 2000:
        if is_scene_loaded("Chunk1"):
            unload_streamed_scene("Chunk1")
            print("Unloaded Chunk1")
`),
      },
      {
        headingMs: "Loading screen dengan progress bar",
        headingEn: "Loading screen with progress bar",
        headingId: "Loading screen dengan progress bar",
        headingEs: "Pantalla de carga con barra de progreso",
        bodyMs: "get_loading_progress() beri nilai 0-1. Boleh guna untuk scale loading bar, update text percentage.",
        bodyEn: "get_loading_progress() gives a 0-1 value. Can be used to scale a loading bar, update text percentage.",
        bodyId: "get_loading_progress() memberikan nilai 0-1. Bisa digunakan untuk scale loading bar, update persentase teks.",
        bodyEs: "get_loading_progress() da un valor 0-1. Se puede usar para escalar una barra de carga, actualizar el porcentaje de texto.",
        code: code(`
on tick:
    if not is_scene_loaded("Level2"):
        progress = get_loading_progress("Level2")
        # Scale loading bar
        transform_obj("loading_bar", sX=progress * 200)
        # Update text
        set_text_obj("loading_text", "Loading... " + str(int(progress * 100)) + "%")
    else:
        set_text_obj("loading_text", "Ready!")
`),
      },
    ],
  },

  // ============================================================
  // BAB 13 — TEXT STYLING (NEW CHAPTER)
  // ============================================================
  {
    id: "text-styling",
    titleMs: "Bab 13 — Styling Teks",
    titleEn: "Chapter 13 — Text Styling",
    titleId: "Bab 13 — Styling Teks",
    titleEs: "Capítulo 13 — Estilo de Texto",
    pitchMs: "Fon, saiz, warna, bayang, garis luar, jajaran, kelutsinaran.",
    pitchEn: "Font, size, color, shadow, outline, alignment, opacity.",
    pitchId: "Font, ukuran, warna, bayangan, garis luar, perataan, opasitas.",
    pitchEs: "Fuente, tamaño, color, sombra, contorno, alineación, opacidad.",
    sections: [
      {
        headingMs: "Properties panel — text controls",
        headingEn: "Properties panel — text controls",
        headingId: "Panel Properties — kontrol teks",
        headingEs: "Panel Properties — controles de texto",
        bodyMs: "Pilih object dengan komponen Text. Properties panel tunjuk: Text Content, Size, Color, Align (L/C/R), Outline (width + color), Font (dropdown + import), Shadow toggle, Text Opacity slider.",
        bodyEn: "Select an object with a Text component. Properties panel shows: Text Content, Size, Color, Align (L/C/R), Outline (width + color), Font (dropdown + import), Shadow toggle, Text Opacity slider.",
        bodyId: "Pilih object dengan komponen Text. Panel Properties menampilkan: Text Content, Size, Color, Align (L/C/R), Outline (width + color), Font (dropdown + import), toggle Shadow, slider Text Opacity.",
        bodyEs: "Selecciona un object con un componente Text. El panel Properties muestra: Text Content, Size, Color, Align (L/C/R), Outline (width + color), Font (dropdown + import), toggle de Shadow, slider de Text Opacity.",
        code: code(`
# All these can also be set via script:
style_text(
    color="#4a90e2",
    size=32,
    font="Arial",
    align="center",  # "left" | "center" | "right"
    shadow=True,
    outline=2,             # outline width in px
    outline_color="#000",
    opacity=0.9            # 0..1, independent from object opacity
)
`),
      },
      {
        headingMs: "Font import",
        headingEn: "Font import",
        headingId: "Import font",
        headingEs: "Importar fuente",
        bodyMs: "Klik butang + di sebelah dropdown Font untuk import fail .ttf/.otf/.woff. Fon didaftarkan ke document.fonts, jadi ia berfungsi di editor + runtime + APK.",
        bodyEn: "Click the + button next to the Font dropdown to import .ttf/.otf/.woff files. Fonts are registered to document.fonts, so they work in editor + runtime + APK.",
        bodyId: "Klik tombol + di sebelah dropdown Font untuk import file .ttf/.otf/.woff. Font didaftarkan ke document.fonts, jadi berfungsi di editor + runtime + APK.",
        bodyEs: "Haz clic en el botón + junto al dropdown de Font para importar archivos .ttf/.otf/.woff. Las fuentes se registran en document.fonts, así funcionan en editor + runtime + APK.",
        code: code(`
# After importing "PixelFont.ttf", use it:
set_text_font_obj("score_label", "PixelFont")
# Or via style_text:
style_text_obj("score_label", font="PixelFont")
`),
      },
      {
        headingMs: "Align buttons — instant feedback",
        headingEn: "Align buttons — instant feedback",
        headingId: "Tombol Align — umpan balik instan",
        headingEs: "Botones de Align — feedback instantáneo",
        bodyMs: "Butang Align (L/C/R) kini lebih jelas — butang aktif bercahaya biru. Klik untuk tukar alignment, perubahan serta-merta kelihatan di canvas.",
        bodyEn: "Align buttons (L/C/R) are now clearer — active button glows blue. Click to change alignment, change is immediately visible on canvas.",
        bodyId: "Tombol Align (L/C/R) sekarang lebih jelas — tombol aktif menyala biru. Klik untuk mengubah alignment, perubahan langsung terlihat di canvas.",
        bodyEs: "Los botones de Align (L/C/R) ahora son más claros — el botón activo brilla en azul. Haz clic para cambiar la alineación, el cambio se ve inmediatamente en el canvas.",
        code: code(`
# Set alignment via script
set_text_align_obj("title", "center")  # "left" | "center" | "right"
`),
      },
    ],
  },

  // ============================================================
  // BAB 14 — DEBUGGING (NEW CHAPTER)
  // ============================================================
  {
    id: "debugging",
    titleMs: "Bab 14 — Debugging",
    titleEn: "Chapter 14 — Debugging",
    titleId: "Bab 14 — Debugging",
    titleEs: "Capítulo 14 — Depuración",
    pitchMs: "print, print_debug, ralat merah, ErrorBoundary.",
    pitchEn: "print, print_debug, red errors, ErrorBoundary.",
    pitchId: "print, print_debug, error merah, ErrorBoundary.",
    pitchEs: "print, print_debug, errores rojos, ErrorBoundary.",
    sections: [
      {
        headingMs: "print() — output ke console",
        headingEn: "print() — output to console",
        headingId: "print() — output ke console",
        headingEs: "print() — salida a la consola",
        bodyMs: "print() papar teks di debug console (Run mode). print_debug() papar sebagai 'watch variable' di atas console (kekal sehingga clear).",
        bodyEn: "print() shows text in the debug console (Run mode). print_debug() shows as a 'watch variable' at top of console (persists until cleared).",
        bodyId: "print() menampilkan teks di debug console (mode Run). print_debug() menampilkan sebagai 'watch variable' di atas console (tetap sampai di-clear).",
        bodyEs: "print() muestra texto en la debug console (modo Run). print_debug() muestra como 'watch variable' en la parte superior de la console (persiste hasta que se borre).",
        code: code(`
on tick:
    print("Player at:", get_position_x("player"))
    print_debug("hp", l.hp)
    print_debug("score", g.score)
`),
      },
      {
        headingMs: "Debug Run mode — ralat merah",
        headingEn: "Debug Run mode — red errors",
        headingId: "Mode Debug Run — error merah",
        headingEs: "Modo Debug Run — errores rojos",
        bodyMs: "Debug Run (bukan Run biasa) tunjuk panel ralat merah. Kalau ada bug Python (typo nama function, object tak wujud), ralat muncul di sini dengan suggestion 'Did you mean...'.",
        bodyEn: "Debug Run (not regular Run) shows a red error panel. If there's a Python bug (typo in function name, missing object), errors appear here with 'Did you mean...' suggestions.",
        bodyId: "Debug Run (bukan Run biasa) menampilkan panel error merah. Kalau ada bug Python (typo nama function, object hilang), error muncul di sini dengan saranan 'Did you mean...'.",
        bodyEs: "Debug Run (no el Run normal) muestra un panel de error rojo. Si hay un bug de Python (typo en nombre de function, object faltante), los errores aparecen aquí con sugerencias 'Did you mean...'.",
        code: code(`
# This will show red error:
on run:
    get_position_x("NonExistent")
    # Error: get_position_x("NonExistent") failed:
    #   object "NonExistent" not found.
    #   Did you mean: "player"?
`),
      },
      {
        headingMs: "ErrorBoundary — engine tak crash",
        headingEn: "ErrorBoundary — engine doesn't crash",
        headingId: "ErrorBoundary — engine tidak crash",
        headingEs: "ErrorBoundary — el engine no crashea",
        bodyMs: "Engine ada ErrorBoundary global. Kalau ada ralat teruk (render crash), engine tunjuk skrin 'Engine Crash Caught' dengan Reset button — bukan skrin kosong. Data tak hilang.",
        bodyEn: "The engine has a global ErrorBoundary. If there's a severe error (render crash), the engine shows an 'Engine Crash Caught' screen with a Reset button — not a blank screen. Data is not lost.",
        bodyId: "Engine punya ErrorBoundary global. Kalau ada error parah (render crash), engine menampilkan layar 'Engine Crash Caught' dengan tombol Reset — bukan layar kosong. Data tidak hilang.",
        bodyEs: "El engine tiene un ErrorBoundary global. Si hay un error severo (render crash), el engine muestra una pantalla 'Engine Crash Caught' con un botón Reset — no una pantalla en blanco. Los datos no se pierden.",
        code: code(`
# Even if your script has a fatal bug, the engine survives:
on run:
    crash_here()  # undefined function
    # Engine shows error, but doesn't crash
    # Fix the bug, click Reset, try again
`),
      },
      {
        headingMs: "wait() bug fix — event tak block lagi",
        headingEn: "wait() bug fix — events no longer block",
        headingId: "wait() bug fix — event tidak lagi memblokir",
        headingEs: "wait() fix de bug — eventos ya no bloquean",
        bodyMs: "Sebelum ni, bila skrip jumpa wait(), SEMUA event lain di-block sampai wait selesai. Sekarang, setiap event fire dapat scriptKey unik — event baru masih boleh berjalan walaupun wait masih running.",
        bodyEn: "Previously, when a script hit wait(), ALL other events were blocked until wait finished. Now, each event fire gets a unique scriptKey — new events can still run even while wait is running.",
        bodyId: "Sebelumnya, saat skrip menemui wait(), SEMUA event lain diblokir sampai wait selesai. Sekarang, setiap event fire mendapat scriptKey unik — event baru masih bisa berjalan bahkan saat wait sedang berjalan.",
        bodyEs: "Antes, cuando un script llegaba a wait(), TODOS los demás eventos se bloqueaban hasta que wait terminaba. Ahora, cada disparo de evento recibe un scriptKey único — los eventos nuevos pueden ejecutarse incluso mientras wait está corriendo.",
        code: code(`
# Player can press jump WHILE door is opening:
on obj_touch("down", "door"):
    print("Opening...")
    wait(0.5)
    load_scene("room2")

on obj_touch("down", "jump_btn"):
    velocity_obj("player", vy=-600)
    # This works even during the 0.5s wait above
`),
      },
    ],
  },

  // ============================================================
  // BAB 15 — DRAWING EDITOR (NEW CHAPTER)
  // ============================================================
  {
    id: "drawing-editor",
    titleMs: "Bab 15 — Editor Lukisan",
    titleEn: "Chapter 15 — Drawing Editor",
    titleId: "Bab 15 — Editor Gambar",
    titleEs: "Capítulo 15 — Editor de Dibujo",
    pitchMs: "Gerak isyarat, brush preview, keyboard shortcuts, shapes panel.",
    pitchEn: "Gestures, brush preview, keyboard shortcuts, shapes panel.",
    pitchId: "Gerak isyarat, pratinjau brush, pintasan keyboard, panel bentuk.",
    pitchEs: "Gestos, vista previa de pincel, atajos de teclado, panel de formas.",
    sections: [
      {
        headingMs: "Gestures (touch + mouse)",
        headingEn: "Gestures (touch + mouse)",
        headingId: "Gestur (touch + mouse)",
        headingEs: "Gestos (touch + mouse)",
        bodyMs: "1 jari = lukis/pilih. 2 jari = pan + pinch zoom (auto, tak perlu butang). 2-jari tekan dua kali = fit view. 3-jari leret kiri/kanan = undo/redo. Roda tatal = zoom (desktop).",
        bodyEn: "1 finger = draw/select. 2 fingers = pan + pinch zoom (auto, no button needed). 2-finger double-tap = fit view. 3-finger swipe left/right = undo/redo. Scroll wheel = zoom (desktop).",
        bodyId: "1 jari = gambar/pilih. 2 jari = pan + pinch zoom (otomatis, tanpa tombol). 2-jari double-tap = fit view. 3-jari geser kiri/kanan = undo/redo. Scroll wheel = zoom (desktop).",
        bodyEs: "1 dedo = dibujar/seleccionar. 2 dedos = pan + pinch zoom (automático, sin botón). Doble tap con 2 dedos = ajustar vista. Deslizar con 3 dedos izq/der = undo/redo. Rueda de scroll = zoom (desktop).",
        code: code(`
// No code needed — gestures work automatically in Drawing Editor
// Just open the editor and use touch/mouse
`),
      },
      {
        headingMs: "Zero contamination — zoom tanpa conteng",
        headingEn: "Zero contamination — zoom without stray marks",
        headingId: "Tanpa kontaminasi — zoom tanpa coretan liar",
        headingEs: "Cero contaminación — zoom sin marcas sueltas",
        bodyMs: "Bila 2 jari turun untuk zoom, dot awal di-delay 80ms. Kalau jari kedua turun dalam tempoh itu, dot di-cancel sepenuhnya. Tiada lagi 'accidental mark' semasa zoom.",
        bodyEn: "When 2 fingers go down for zoom, the initial dot is delayed 80ms. If the second finger lands within that window, the dot is cancelled entirely. No more 'accidental marks' during zoom.",
        bodyId: "Saat 2 jari turun untuk zoom, titik awal di-delay 80ms. Kalau jari kedua turun dalam waktu tersebut, titik dibatalkan sepenuhnya. Tidak ada lagi 'coretan tak sengaja' saat zoom.",
        bodyEs: "Cuando 2 dedos tocan la pantalla para zoom, el punto inicial se retrasa 80ms. Si el segundo dedo aterriza en ese lapso, el punto se cancela completamente. No más 'marcas accidentales' durante el zoom.",
        code: code(`
// Automatic — no code needed
// Single tap (no movement) also doesn't save to history
// → undo stack stays clean
`),
      },
      {
        headingMs: "Keyboard shortcuts (desktop)",
        headingEn: "Keyboard shortcuts (desktop)",
        headingId: "Pintasan keyboard (desktop)",
        headingEs: "Atajos de teclado (desktop)",
        bodyMs: "B = brush, E = eraser, F = bucket, V = select. [ ] = kurang/tambah brush size. Ctrl+Z = undo, Ctrl+Y = redo, Ctrl+S = save, Esc = close.",
        bodyEn: "B = brush, E = eraser, F = bucket, V = select. [ ] = decrease/increase brush size. Ctrl+Z = undo, Ctrl+Y = redo, Ctrl+S = save, Esc = close.",
        bodyId: "B = brush, E = eraser, F = bucket, V = select. [ ] = kurangi/tambah ukuran brush. Ctrl+Z = undo, Ctrl+Y = redo, Ctrl+S = save, Esc = close.",
        bodyEs: "B = brush, E = eraser, F = bucket, V = select. [ ] = disminuir/aumentar tamaño del brush. Ctrl+Z = undo, Ctrl+Y = redo, Ctrl+S = save, Esc = close.",
        code: code(`
// Press B → brush tool active
// Press E → eraser tool active
// Press [ → brush size -2
// Press ] → brush size +2
// Ctrl+Z → undo
`),
      },
      {
        headingMs: "Shapes panel — hierarchy style",
        headingEn: "Shapes panel — hierarchy style",
        headingId: "Panel Shapes — gaya hierarki",
        headingEs: "Panel de Shapes — estilo jerarquía",
        bodyMs: "Panel Shapes di penjuru kanan atas (icon Layers). Klik + untuk tambah Box/Circle. Klik shape dalam panel untuk select. Hover untuk delete button.",
        bodyEn: "Shapes panel at top-right corner (Layers icon). Click + to add Box/Circle. Click a shape in the panel to select. Hover for delete button.",
        bodyId: "Panel Shapes di sudut kanan atas (icon Layers). Klik + untuk tambah Box/Circle. Klik shape di panel untuk pilih. Hover untuk tombol delete.",
        bodyEs: "Panel de Shapes en la esquina superior derecha (icono Layers). Haz clic en + para agregar Box/Circle. Haz clic en una shape del panel para seleccionarla. Hover para el botón de delete.",
        code: code(`
// Shapes are vector objects — not part of rasterized layers
// Can be moved, scaled, rotated independently
// Useful for UI elements, collision boundaries, guides
`),
      },
    ],
  },

  // ============================================================
  // BAB 16 — HIERARCHY PANEL (NEW CHAPTER)
  // ============================================================
  {
    id: "hierarchy-panel",
    titleMs: "Bab 16 — Panel Hierarki",
    titleEn: "Chapter 16 — Hierarchy Panel",
    titleId: "Bab 16 — Panel Hierarki",
    titleEs: "Capítulo 16 — Panel de Jerarquía",
    pitchMs: "Tree view, long-press context menu, drag reorder, auto-select.",
    pitchEn: "Tree view, long-press context menu, drag reorder, auto-select.",
    pitchId: "Tampilan pohon, menu konteks tekan lama, seret urut ulang, auto-pilih.",
    pitchEs: "Vista de árbol, menú contextual de pulsación larga, arrastrar para reordenar, auto-seleccionar.",
    sections: [
      {
        headingMs: "Tree view — nested objects",
        headingEn: "Tree view — nested objects",
        headingId: "Tampilan tree — object bersarang",
        headingEs: "Vista de árbol — objetos anidados",
        bodyMs: "Panel Hierarki tunjuk semua object dalam tree. Root objects di atas, children diindent. Klik chevron untuk expand/collapse. Garis penunjuk menunjukkan parent-child relationship.",
        bodyEn: "The Hierarchy panel shows all objects in a tree. Root objects at top, children indented. Click chevron to expand/collapse. Guide lines show parent-child relationships.",
        bodyId: "Panel Hierarchy menampilkan semua object dalam tree. Object root di atas, children diindentasi. Klik chevron untuk expand/collapse. Garis pandu menunjukkan relasi parent-child.",
        bodyEs: "El panel de Hierarchy muestra todos los objects en un árbol. Los objects root arriba, los children indentados. Haz clic en el chevron para expandir/colapsar. Las líneas guía muestran las relaciones parent-child.",
        code: code(`
// Visual structure:
player
  weapon
  shield
enemy1
enemy2
`),
      },
      {
        headingMs: "Long-press context menu (root + child)",
        headingEn: "Long-press context menu (root + child)",
        headingId: "Menu konteks tekan lama (root + child)",
        headingEs: "Menú contextual de pulsación larga (root + child)",
        bodyMs: "Tahan (hold) object selama 450ms untuk popup menu: Duplicate, Copy, Paste, Delete. Berfungsi untuk root DAN child (sekarang support nested).",
        bodyEn: "Hold an object for 450ms to popup menu: Duplicate, Copy, Paste, Delete. Works for root AND child (now supports nested).",
        bodyId: "Tahan object selama 450ms untuk popup menu: Duplicate, Copy, Paste, Delete. Berfungsi untuk root DAN child (sekarang mendukung nested).",
        bodyEs: "Mantén presionado un object durante 450ms para el menú emergente: Duplicate, Copy, Paste, Delete. Funciona para root Y child (ahora soporta nested).",
        code: code(`
// Long-press root → can duplicate/copy/paste/delete
// Long-press child → same menu, but delete removes from parent
// Paste adds as sibling in same parent
`),
      },
      {
        headingMs: "Drag to reorder / reparent",
        headingEn: "Drag to reorder / reparent",
        headingId: "Drag untuk reorder / reparent",
        headingEs: "Arrastrar para reordenar / reparent",
        bodyMs: "Drag grip handle (⋮) untuk reorder root objects. Lepas di atas root lain = jadi child. Lepas sebelum/selepas = reorder.",
        bodyEn: "Drag the grip handle (⋮) to reorder root objects. Drop onto another root = becomes child. Drop before/after = reorder.",
        bodyId: "Drag grip handle (⋮) untuk reorder object root. Lepas di atas root lain = menjadi child. Lepas sebelum/sesudah = reorder.",
        bodyEs: "Arrastra el grip handle (⋮) para reordenar los objects root. Soltar sobre otro root = se convierte en child. Soltar antes/después = reorder.",
        code: code(`
// Drag "enemy1" onto "player" → enemy1 becomes child of player
// Drag "weapon" before "shield" → reorder siblings
`),
      },
      {
        headingMs: "Auto-select new objects",
        headingEn: "Auto-select new objects",
        headingId: "Auto-pilih object baru",
        headingEs: "Auto-seleccionar objetos nuevos",
        bodyMs: "Bila tambah object baru (Add Child, Paste, dll), ia auto-select + parent auto-expand. User terus boleh edit tanpa perlu klik cari.",
        bodyEn: "When adding a new object (Add Child, Paste, etc.), it auto-selects + parent auto-expands. User can immediately edit without clicking to find it.",
        bodyId: "Saat menambahkan object baru (Add Child, Paste, dll), auto-terpilih + parent auto-ter-expand. User langsung bisa edit tanpa harus klik untuk mencarinya.",
        bodyEs: "Al agregar un nuevo object (Add Child, Paste, etc.), se auto-selecciona + el parent se auto-expande. El usuario puede editarlo inmediatamente sin hacer clic para buscarlo.",
        code: code(`
// Click "+ Add Child" on "player" → new child created + selected
// Properties panel shows the new child immediately
// Hierarchy auto-expands "player" so child is visible
`),
      },
    ],
  },

  // ============================================================
  // TUTORIAL — PARALLAX
  // ============================================================
  {
    id: "parallax-tutorial",
    titleMs: "Bab 17 — Tutorial: Parallax",
    titleEn: "Chapter 17 — Tutorial: Parallax",
    titleId: "Bab 17 — Tutorial: Parallax",
    titleEs: "Capítulo 17 — Tutorial: Parallax",
    pitchMs: "Latar belakang berlapis yang bergerak pada kelajuan berbeza ikut camera.",
    pitchEn: "Layered backgrounds that move at different speeds with the camera.",
    pitchId: "Latar belakang berlapis yang bergerak pada kecepatan berbeda mengikuti camera.",
    pitchEs: "Fondos en capas que se mueven a distintas velocidades con la cámara.",
    sections: [
      {
        headingMs: "1. Konsep",
        headingEn: "1. Concept",
        headingId: "1. Konsep",
        headingEs: "1. Concepto",
        bodyMs: "Parallax = beberapa lapisan gambar bergerak pada kelajuan berbeza bila camera gerak. Lapisan jauh gerak LAMBAT (factor kecil), lapisan dekat gerak CEPAT (factor besar). Ini bagi ilusi kedalaman 2.5D. Setiap lapisan = satu objek Parallax (Add → Layout → Parallax).",
        bodyEn: "Parallax = several image layers moving at different speeds as the camera moves. Far layers move SLOW (small factor), near layers move FAST (big factor). This gives a 2.5D depth illusion. Each layer = one Parallax object (Add → Layout → Parallax).",
        bodyId: "Parallax = beberapa lapisan gambar bergerak pada kecepatan berbeda saat camera bergerak. Lapisan jauh bergerak LAMBAT (factor kecil), lapisan dekat bergerak CEPAT (factor besar). Ini memberi ilusi kedalaman 2.5D. Setiap lapisan = satu object Parallax (Add → Layout → Parallax).",
        bodyEs: "Parallax = varias capas de imagen moviéndose a distintas velocidades con la cámara. Las capas lejanas se mueven LENTO (factor pequeño), las cercanas RÁPIDO (factor grande). Da una ilusión de profundidad 2.5D. Cada capa = un object Parallax (Add → Layout → Parallax).",
        code: code(`
Factor = kelajuan ikut camera:
  0   = stuck to the screen (like UI, does not move)
  0.5 = separuh kelajuan (latar jauh)
  1   = normal (ikut camera penuh)

JAUH (factor 0.3) → Gunung, Awan
TENGAH (factor 0.6) → Pokok, Bukit
DEKAT (factor 1) → Player, Ground (tanpa parallax)
`),
      },
      {
        headingMs: "2. Susunan hierarchy",
        headingEn: "2. Hierarchy layout",
        headingId: "2. Susunan hierarchy",
        headingEs: "2. Layout de jerarquía",
        bodyMs: "Setiap lapisan = objek Parallax, dan SPRITE di dalamnya sebagai child. Susun ikut kedalaman: jauh di atas, dekat di bawah (z-order). Ground & player TIDAK dalam parallax (factor 1, biasa).",
        bodyEn: "Each layer = a Parallax object, with the SPRITES inside as children. Order by depth: far on top, near below (z-order). Ground & player are NOT inside a parallax (factor 1, normal).",
        bodyId: "Setiap lapisan = object Parallax, dengan SPRITE di dalamnya sebagai child. Urutkan sesuai kedalaman: jauh di atas, dekat di bawah (z-order). Ground & player TIDAK dalam parallax (factor 1, normal).",
        bodyEs: "Cada capa = un object Parallax, con los SPRITES dentro como children. Ordena por profundidad: lejos arriba, cerca abajo (z-order). Ground y player NO están dentro de un parallax (factor 1, normal).",
        code: code(`
Parallax (factor 0.3)  <- Sky & Clouds
├── Cloud1 (Sprite)
├── Cloud2 (Sprite)
└── Cloud3 (Sprite)

Parallax (factor 0.6)  <- Mountains
├── Mountain1 (Sprite)
└── Mountain2 (Sprite)

Player (Sprite)         <- normal, luar parallax
Ground (Sprite)         <- normal, luar parallax
`),
      },
      {
        headingMs: "3. Properties",
        headingEn: "3. Properties",
        headingId: "3. Properti",
        headingEs: "3. Propiedades",
        bodyMs: "Pilih objek Parallax → Properties → Factor X / Factor Y. Factor X = kelajuan ikut camera mendatar, Factor Y = menegak. Default 0.5. Untuk game side-scroller (kamera gerak kiri-kanan), Factor X paling penting — Factor Y boleh biar 0 (awan tak turun-naik).",
        bodyEn: "Select the Parallax object → Properties → Factor X / Factor Y. Factor X = horizontal camera speed, Factor Y = vertical. Default 0.5. For side-scrollers (camera moves left-right), Factor X matters most — set Factor Y to 0 so clouds don't bob up/down.",
        bodyId: "Pilih object Parallax → Properties → Factor X / Factor Y. Factor X = kecepatan kamera horizontal, Factor Y = vertikal. Default 0.5. Untuk side-scroller (kamera gerak kiri-kanan), Factor X paling penting — atur Factor Y ke 0 supaya awan tidak naik-turun.",
        bodyEs: "Selecciona el object Parallax → Properties → Factor X / Factor Y. Factor X = velocidad horizontal de cámara, Factor Y = vertical. Default 0.5. Para side-scrollers (cámara izquierda-derecha), Factor X es lo importante — pon Factor Y en 0 para que las nubes no suban/bajen.",
        code: code(`
Clouds (Parallax): factorX = 0.3, factorY = 0
Mountains:        factorX = 0.6, factorY = 0.1
`),
      },
      {
        headingMs: "4. Kawal dari Python (dot-notation, tiada fungsi baru)",
        headingEn: "4. Control from Python (dot-notation, no new function)",
        headingId: "4. Kontrol dari Python (dot-notation, tanpa fungsi baru)",
        headingEs: "4. Controlar desde Python (dot-notation, sin función nueva)",
        bodyMs: "Parallax tak perlukan fungsi khas. Baca/tulis terus: Objek.parallax.factorX. Ini boleh buat parallax DINAMIK — cth. factor berubah ikut kelajuan player (rasa laju bila lari).",
        bodyEn: "Parallax needs no special function. Read/write directly: Object.parallax.factorX. This enables DYNAMIC parallax — e.g. factor scales with player speed (feels faster when running).",
        bodyId: "Parallax tidak butuh fungsi khusus. Baca/tulis langsung: Objek.parallax.factorX. Ini memungkinkan parallax DINAMIS — mis. factor berubah sesuai kecepatan player (terasa cepat saat berlari).",
        bodyEs: "Parallax no necesita una función especial. Lee/escribe directo: Objeto.parallax.factorX. Esto permite parallax DINÁMICO — p.ej. el factor escala con la velocidad del player (se siente más rápido al correr).",
        code: code(`
on run:
    g.speed = 0

on tick:
    # Read player velocity and adjust the far parallax factor
    v = get_velocity("player")
    g.speed = abs(v.vx)

    # Semakin laju, semakin tinggi factor (latar nampak lebih pantas)
    Clouds.parallax.factorX = 0.2 + g.speed / 2000
    Mountains.parallax.factorX = 0.5 + g.speed / 3000
`),
      },
      {
        headingMs: "5. Latar tak terhingga (infinite scroll)",
        headingEn: "5. Infinite scrolling background",
        headingId: "5. Latar tak terbatas (infinite scroll)",
        headingEs: "5. Fondo con scroll infinito",
        bodyMs: "Untuk background yang berulang tanpa hujung: letak 2-3 sprite sama lebar berbaris, dan bila salah satu keluar dari pandangan camera, alihkan ke belakang barisan (modular wrap). Guna world_x untuk tahu kedudukan sebenar sprite.",
        bodyEn: "For an endlessly repeating background: place 2-3 same-width sprites in a row, and when one scrolls out of view, wrap it to the back (modular wrap). Use world_x to know a sprite's real position.",
        bodyId: "Untuk background berulang tanpa ujung: tempatkan 2-3 sprite selebar sama berbaris, dan saat salah satu keluar dari pandangan camera, pindahkan ke belakang barisan (modular wrap). Gunakan world_x untuk tahu posisi sebenarnya sprite.",
        bodyEs: "Para un fondo repetido sin fin: coloca 2-3 sprites del mismo ancho en fila, y cuando uno salga de la vista, envuélvelo al final (wrap modular). Usa world_x para saber la posición real del sprite.",
        code: code(`
# Pada setiap sprite latar (3 sprite lebar 1280)
on tick:
    # When sprite exits left of camera, move it to the right end of the row
    if self.world_x < get_world_x("player") - 1920:
        transform(x=self.x + 3840, y=self.y)
`),
      },
    ],
  },

  // ============================================================
  // TUTORIAL — JOYSTICK
  // ============================================================
  {
    id: "joystick-tutorial",
    titleMs: "Bab 18 — Tutorial: Joystick",
    titleEn: "Chapter 18 — Tutorial: Joystick",
    titleId: "Bab 18 — Tutorial: Joystick",
    titleEs: "Capítulo 18 — Tutorial: Joystick",
    pitchMs: "Kawalan sentuh untuk gerakkan player — dari tambah sampai customize.",
    pitchEn: "Touch control to move the player — from adding to customizing.",
    pitchId: "Kontrol sentuh untuk menggerakkan player — dari tambah sampai kustomisasi.",
    pitchEs: "Control táctil para mover al player — de añadir a personalizar.",
    sections: [
      {
        headingMs: "1. Tambah joystick (Widget)",
        headingEn: "1. Add the joystick (Widget)",
        headingId: "1. Tambah joystick (Widget)",
        headingEs: "1. Añadir el joystick (Widget)",
        bodyMs: "Klik \"Add\" → panel kanan \"Widgets\" → Joystick. Sistem auto-tambah: bulatan besar + bulatan kecil (Knob) + skrip siap + 2 imej PNG ke Resources. Klik lagi = reuse imej sama (tak duplicate).",
        bodyEn: "Click \"Add\" → right panel \"Widgets\" → Joystick. The engine auto-adds: big circle + small circle (Knob) + a ready script + 2 PNG images to Resources. Adding another reuses the same images (no duplicates).",
        bodyId: "Klik \"Add\" → panel kanan \"Widgets\" → Joystick. Sistem auto-tambah: lingkaran besar + lingkaran kecil (Knob) + skrip siap + 2 gambar PNG ke Resources. Klik lagi = pakai gambar sama (tidak duplikat).",
        bodyEs: "Haz clic en \"Add\" → panel derecho \"Widgets\" → Joystick. El engine añade: círculo grande + círculo pequeño (Knob) + un script listo + 2 imágenes PNG a Resources. Añadir otro reutiliza las mismas imágenes (sin duplicados).",
        code: code(`
Joystick (Widget)
├── Knob        <- bulatan kecil (ikut jari)
└── Script      <- pre-written script (drag + clamp + outputs g.joy_x/y)

Imej: "Joystick Base" + "Joystick Knob" auto masuk Resources
`),
      },
      {
        headingMs: "2. Gerakkan player (kod pra-tulis)",
        headingEn: "2. Move the player (pre-written code)",
        headingId: "2. Gerakkan player (kode pra-tulis)",
        headingEs: "2. Mover al player (código pre-escrito)",
        bodyMs: "Skrip joystick dah set g.joy_x dan g.joy_y (-1..1). Letak kod ini pada PLAYER untuk gerak ikut joystick. Bulatan kecil ikut jari, dan bila jari keluar bulatan, ia kekal di tepi (ikut arah, bukan beku).",
        bodyEn: "The joystick script already sets g.joy_x and g.joy_y (-1..1). Put this on the PLAYER to move with the joystick. The small circle follows your finger, and when the finger leaves the circle it stays on the edge (follows the angle, never freezes).",
        bodyId: "Skrip joystick sudah mengatur g.joy_x dan g.joy_y (-1..1). Letakkan kode ini pada PLAYER untuk bergerak dengan joystick. Lingkaran kecil mengikuti jari, dan saat jari keluar lingkaran ia tetap di tepi (ikuti arah, tidak membeku).",
        bodyEs: "El script del joystick ya define g.joy_x y g.joy_y (-1..1). Pon esto en el PLAYER para moverse con el joystick. El círculo pequeño sigue al dedo, y al salir del círculo se queda en el borde (sigue el ángulo, nunca se congela).",
        code: code(`
# Pada PLAYER
on tick:
    velocity(vx=g.joy_x * 400, vy=g.joy_y * 400)
`),
      },
      {
        headingMs: "3. Lock satu paksi (gerak kiri-kanan sahaja)",
        headingEn: "3. Lock one axis (left-right only)",
        headingId: "3. Kunci satu sumbu (kiri-kanan saja)",
        headingEs: "3. Bloquear un eje (solo izquierda-derecha)",
        bodyMs: "Untuk game side-scroller (gerak kiri-kanan sahaja), padam line vy. Untuk game top-down (atas-bawah sahaja), padam line vx. Output masih sokong negatif (kiri/atas) & positif (kanan/bawah).",
        bodyEn: "For a side-scroller (left-right only), delete the vy line. For top-down (up-down only), delete the vx line. The output still supports negative (left/up) and positive (right/down).",
        bodyId: "Untuk side-scroller (kiri-kanan saja), hapus baris vy. Untuk top-down (atas-bawah saja), hapus baris vx. Output tetap mendukung negatif (kiri/atas) dan positif (kanan/bawah).",
        bodyEs: "Para un side-scroller (solo izquierda-derecha), borra la línea vy. Para top-down (solo arriba-abajo), borra la línea vx. La salida sigue soportando negativo (izquierda/arriba) y positivo (derecha/abajo).",
        code: code(`
# Kiri-kanan sahaja (padam vy):
on tick:
    velocity(vx=g.joy_x * 400)

# Atas-bawah sahaja (padam vx):
on tick:
    velocity(vy=g.joy_y * 400)
`),
      },
      {
        headingMs: "4. Customize (sprite, saiz, kedudukan)",
        headingEn: "4. Customize (sprite, size, position)",
        headingId: "4. Kustomisasi (sprite, ukuran, posisi)",
        headingEs: "4. Personalizar (sprite, tamaño, posición)",
        bodyMs: "Semua bahagian objek biasa: pilih Joystick → guna gizmo untuk gerak/resize, atau Properties → Sprite → Change Asset untuk ganti bulatan dengan imej sendiri (transparent bg OK). joy_r (radius) auto-kira dari saiz — kalau resize, ia akan update sendiri pada frame seterusnya. Variable yang tersedia: joy_x, joy_y (-1..1), joy_mag (magnitud 0..1, dinamik), joy_ang (radian), joy_deg (darjah), joy_on (true/false), joy_r (radius, statik).",
        bodyEn: "All parts are normal objects: select the Joystick → use the gizmo to move/resize, or Properties → Sprite → Change Asset to swap the circle with your own image (transparent bg OK). joy_r (radius) is auto-computed from size — if you resize, it self-updates on the next frame. Available variables: joy_x, joy_y (-1..1), joy_mag (magnitude 0..1, dynamic), joy_ang (radians), joy_deg (degrees), joy_on (true/false), joy_r (radius, static).",
        bodyId: "Semua bagian adalah object biasa: pilih Joystick → pakai gizmo untuk gerak/resize, atau Properties → Sprite → Change Asset untuk mengganti lingkaran dengan gambar sendiri (transparent bg OK). joy_r (radius) dihitung otomatis dari ukuran — jika diubah, akan update sendiri di frame berikutnya. Variabel yang tersedia: joy_x, joy_y (-1..1), joy_mag (magnitudo 0..1, dinamis), joy_ang (radian), joy_deg (derajat), joy_on (true/false), joy_r (radius, statis).",
        bodyEs: "Todas las partes son objects normales: selecciona el Joystick → usa el gizmo para mover/redimensionar, o Properties → Sprite → Change Asset para cambiar el círculo por tu propia imagen (bg transparente OK). joy_r (radio) se calcula automáticamente del tamaño — si redimensionas, se actualiza solo en el siguiente frame. Variables disponibles: joy_x, joy_y (-1..1), joy_mag (magnitud 0..1, dinámica), joy_ang (radianes), joy_deg (grados), joy_on (true/false), joy_r (radio, estático).",
        code: code(`
# Variable joystick (semuanya auto-setiap frame):
#   g.joy_x   - horizontal  (-1..1)
#   g.joy_y   - vertical    (-1..1)
#   g.joy_mag - magnitud    (0..1, 0 = tengah, 1 = tepi)
#   g.joy_ang - sudut (radian, -pi..pi)
#   g.joy_deg - sudut (darjah, -180..180)
#   g.joy_on  - true ketika disentuh
#   g.joy_r   - radius (static, auto-computed from size)

# 2 joystick: widget kedua auto-gunakan prefix "joy2_"
# joy2_x, joy2_y, joy2_mag, joy2_deg, joy2_on, joy2_r
`),
      },
      {
        headingMs: "5. Idea lanjutan (dash + butang arah)",
        headingEn: "5. Advanced ideas (dash + direction buttons)",
        headingId: "5. Ide lanjutan (dash + tombol arah)",
        headingEs: "5. Ideas avanzadas (dash + botones de dirección)",
        bodyMs: "Dash: bila joystick ditekan penuh (g.joy_mag >= 0.9, atau |joy_x|/|joy_y| >= 0.9) dan kekunci/butang ditekan, beri kelajuan tinggi sekejap. Butang arah: guna joy_x/y sebagai butang — > 0.5 = kanan, < -0.5 = kiri. Untuk aim 360°, guna joy_deg (sudut dalam darjah) terus ke rotation(). Boleh buat 2 joystick (gerak + tembak) — widget kedua auto-dapat prefix berbeza (joy2_x, joy2_y, joy2_deg, ...), jadi tak conflict.",
        bodyEn: "Dash: when the joystick is pushed full (g.joy_mag >= 0.9, or |joy_x|/|joy_y| >= 0.9) and a key/button is pressed, give a brief speed burst. Direction buttons: use joy_x/y as buttons — > 0.5 = right, < -0.5 = left. For 360° aim, feed joy_deg (angle in degrees) straight into rotation(). You can add 2 joysticks (move + shoot) — the 2nd widget auto-gets a different prefix (joy2_x, joy2_y, joy2_deg, ...) so they don't conflict.",
        bodyId: "Dash: saat joystick ditekan penuh (g.joy_mag >= 0.9, atau |joy_x|/|joy_y| >= 0.9) dan tombol ditekan, beri ledakan kecepatan sesaat. Tombol arah: pakai joy_x/y sebagai tombol — > 0.5 = kanan, < -0.5 = kiri. Untuk aim 360°, masukkan joy_deg (sudut dalam derajat) ke rotation(). Bisa buat 2 joystick (gerak + tembak) — widget kedua auto-dapat prefix berbeda (joy2_x, joy2_y, joy2_deg, ...), jadi tidak bentrokan.",
        bodyEs: "Dash: cuando el joystick está a tope (g.joy_mag >= 0.9, o |joy_x|/|joy_y| >= 0.9) y se pulsa una tecla/botón, da un impulso de velocidad. Botones de dirección: usa joy_x/y como botones — > 0.5 = derecha, < -0.5 = izquierda. Para apuntar 360°, pasa joy_deg (ángulo en grados) a rotation(). Puedes hacer 2 joysticks (moverse + disparar) — el 2º widget recibe automáticamente un prefijo distinto (joy2_x, joy2_y, joy2_deg, ...), así no chocan.",
        code: code(`
# Dash (pada Player) — joystick penuh + kekunci "d"
on key("down", "d"):
    if g.joy_mag >= 0.9:
        velocity(vx=g.joy_x * 1200, vy=g.joy_y * 1200)
        wait(0.15)
        velocity(vx=0, vy=0)

# Butang arah (g.joy_x sebagai kiri/kanan)
on tick:
    if g.joy_x > 0.5:
        set_text("Bergerak kanan")
    elif g.joy_x < -0.5:
        set_text("Bergerak kiri")

# Aim 360° (player sentiasa hadap arah joystick)
on tick:
    if g.joy_mag > 0.1:
        rotation(rot=g.joy_deg)

# 2 joystick (gerak + tembak):
#   Joystick pertama  → g.joy_x, g.joy_y, g.joy_deg
#   Joystick kedua    → g.joy2_x, g.joy2_y, g.joy2_deg
# Player script can read both at the same time.
`),
      },
    ],
  },

  // ============================================================
  // QUICK REFERENCE
  // ============================================================
  {
    id: "quick-reference",
    titleMs: "Rujukan Pantas",
    titleEn: "Quick Reference",
    titleId: "Referensi Cepat",
    titleEs: "Referencia Rápida",
    pitchMs: "Senarai LENGKAP semua syntax, keyword, event, dan API function.",
    pitchEn: "COMPLETE list of all syntax, keywords, events, and API functions.",
    pitchId: "Daftar LENGKAP semua syntax, keyword, event, dan function API.",
    pitchEs: "Lista COMPLETA de toda la sintaxis, palabras clave, eventos y funciones API.",
    sections: [
      {
        headingMs: "Variables & Scope (lengkap)",
        headingEn: "Variables & Scope (complete)",
        headingId: "Variabel & Scope (lengkap)",
        headingEs: "Variables y ámbito (completo)",
        bodyMs: "Tiga cara buat variable — prefix `g.` / `l.` (utama) dan nama kosong (auto-scope). Keyword `global` / `local` TANPA titik telah dibuang.",
        bodyEn: "Three ways to make a variable — the `g.` / `l.` prefixes (primary) and bare names (auto-scope). The dot-less `global` / `local` keywords have been removed.",
        bodyId: "Tiga cara membuat variabel — prefix `g.` / `l.` (utama) dan nama polos (auto-scope). Keyword `global` / `local` tanpa titik telah dihapus.",
        bodyEs: "Tres formas de crear una variable — los prefijos `g.` / `l.` (principal) y nombres simples (auto-ámbito). Las palabras clave `global` / `local` sin punto fueron eliminadas.",
        code: code(`
g.number = 0           # declare + init GLOBAL (shared, survives scenes)
l.index = 0            # declare + init LOCAL (this object only)
jump = True            # bare name → auto-scope (locals if exists,
                       #                  else globals)
timer = g.timer or 0   # default value if undefined

# CROSS-SCRIPT: Script 1 initializes, Script 2 reuses DIRECTLY —
# no declaration needed, the shared value loads automatically:
#   Script 1:  g.number = 1
#   Script 2:  print_debug(g.number)      ← reads Script 1's value
#              l.nombor = g.number        ← independent local copy

# Top-level statements (outside any on-block) run once at script load,
# BEFORE on run — good for global config:
#   g.Config = {"speed": 5}
#   def helper(): return 42
`),
      },
      {
        headingMs: "Statements & Keywords (semua)",
        headingEn: "Statements & Keywords (all)",
        headingId: "Statement & Keyword (semua)",
        headingEs: "Sentencias y palabras clave (todas)",
        bodyMs: "Semua statement yang engine fahami. Susunan blok ikut indentasi 4 ruang, macam Python.",
        bodyEn: "Every statement the engine understands. Blocks are defined by 4-space indentation, like Python.",
        bodyId: "Semua statement yang dipahami engine. Blok ditentukan indentasi 4 spasi, seperti Python.",
        bodyEs: "Todas las sentencias que el engine entiende. Los bloques se definen por indentación de 4 espacios, como Python.",
        code: code(`
on EVENT(args):            # event handler block (see Events below)
if cond: ... elif cond: ... else: ...
for i in range(10):        # counted loop
for item in my_list:       # iterate list / dict / iterable
while cond:                # loop (guarded at 10000 iterations)
def my_func(a, b):         # user function (top-level, callable anywhere)
    return a + b           # return value (or bare return)
break                      # exit loop
continue                   # next iteration
pass                       # do nothing
g.NAME = value             # global variable (shared by every script)
l.NAME = value             # local variable (this object only)
end                        # optional explicit block terminator
# comment                  # rest of line ignored

# Keywords: on  if  elif  else  for  while  in  and  or  not  True
#           False  None  self  end  break  continue  def  return
#           pass  is
`),
      },
      {
        headingMs: "Operator & Expression",
        headingEn: "Operators & Expressions",
        headingId: "Operator & Ekspresi",
        headingEs: "Operadores y expresiones",
        bodyMs: "Aritmetik, perbandingan, logik (Python DAN C-style), f-string, slice, unpacking, comprehension.",
        bodyEn: "Arithmetic, comparison, logic (Python AND C-style), f-strings, slicing, unpacking, comprehensions.",
        bodyId: "Aritmetika, perbandingan, logika (Python DAN C-style), f-string, slicing, unpacking, comprehension.",
        bodyEs: "Aritmética, comparación, lógica (Python Y estilo C), f-strings, slicing, unpacking, comprehensions.",
        code: code(`
# Arithmetic
a + b   a - b   a * b   a / b   a % b   a // b   a ** b

# Augmented assignment
=  +=  -=  *=  /=  %=  //=  **=  &=  |=  ^=

# Comparison
==  !=  >  <  >=  <=

# Logic — BOTH styles work
if hp <= 0 and lives == 0:     # Python style
if hp <= 0 && lives == 0:      # C style
not alive   !alive   a or b   a || b   a is b

# Ternary
label = "alive" if hp > 0 else "dead"

# f-string (with format spec)
set_text(f"Score: {score}  HP: {hp:.2f}")

# Index / slice (negative index supported)
items[0]   items[-1]   items[1:3]   name[0]
d["key"]   d.key       g._touches[tid]

# Tuple unpacking
a, b = 1, 2
a, b = b, a             # swap
x, y = get_velocity("player")["vx"], 0

# Literals & comprehensions
[1, 2, 3]   {"speed": 5, "hp": 100}
[x * 2 for x in items]  [i for i in range(10) if i % 2 == 0]
{k: v for k, v in pairs}
`),
      },
      {
        headingMs: "Events",
        headingEn: "Events",
        headingId: "Event",
        headingEs: "Eventos",
        bodyMs: "Senarai semua event yang tersedia.",
        bodyEn: "List of all available events.",
        bodyId: "Daftar semua event yang tersedia.",
        bodyEs: "Lista de todos los eventos disponibles.",
        code: code(`
# --- Lifecycle ---
on run:                           # once when Play starts
on load:                          # object loaded/cloned
on tick:                          # every frame before physics
on stop:                          # when Run stops
on pause:                         # when paused
on resume:                        # when resumed from pause
on scene_enter:                   # when scene loads
on scene_exit:                    # when scene unloads

# --- Touch ---
on screen_touch("down"|"move"|"up"):    # screen touch anywhere
on obj_touch("down"|"up"):              # THIS object touched/released
on obj_touch("down", "name"):           # object name/tag/layer touched
on touch_down: / on touchdown:          # aliases of obj_touch down
on touch_up: / on touchup:              # aliases of obj_touch up
on click: / on tap: / on press:         # aliases of obj_touch down

# --- Input devices ---
on joystick("joy1"):              # built-in joystick moved
on key("W"):                      # key pressed (any case)
on key("W", "A", "S", "D"):       # multi-key (ANY match)
on key("down"|"up", "w"):         # legacy form: type + key
on keyboard("w"):                 # alias of key

# --- Collision ---
on collision_enter("ground"):     # first contact frame
on collision_stay("ground"):      # while colliding
on collision_exit("ground"):      # separated

# --- Animation ---
on animation_finish("clip"):      # non-loop animation finished
on anim_finish("clip"):           # alias
`),
      },
      {
        headingMs: "Movement & Transform",
        headingEn: "Movement & Transform",
        headingId: "Pergerakan & Transform",
        headingEs: "Movimiento y Transform",
        bodyMs: "Velocity (dual-mode get/set), transform, position/scale/rotation shortcut, world-space.",
        bodyEn: "Velocity (dual-mode get/set), transform, position/scale/rotation shortcuts, world-space.",
        bodyId: "Velocity (get/set dual-mode), transform, shortcut position/scale/rotation, world-space.",
        bodyEs: "Velocity (get/set dual-mode), transform, atajos position/scale/rotation, world-space.",
        code: code(`
velocity(vx=0, vy=0, vrot=0)              # SET self velocity
velocity("vx")                            # GET self vx (dual-mode)
velocity_obj("name", vx=300)              # SET object velocity
velocity_obj("name")                      # GET {vx, vy, vrot}
velocity_obj("name", "vx")               # GET vx value only
velocity_obj_by_id("id", vx=300)          # SET by ID
get_velocity("name")                      # returns {vx, vy, vrot}
get_velocity_x("name")  get_velocity_y("name")

transform(x=0, y=0, sX=0, sY=0, rot=0, z=0, opacity=1, ui=False, anchor="free", scale=1, visible=True)  # self
transform_obj("name", ...)                # same kwargs on other object
transform_obj_by_id("id", ...)            # by ID

# Dual-mode shortcut getters/setters:
position("name")                          # {x, y}
position_obj("name", x=10, y=20)          # set other object position
scale("name")  scale_obj("name", sX=50)   # scale get/set
rotation("name")  rotation_obj("name", 90)
color("name")  color_obj("name", "#ff0000")
opacity("name")  opacity_obj("name", 0.5)
text("name")  text_obj("name", "hello")
world("name")  world_obj("name")         # {x, y, rot} world-space

# Position getters — LOCAL vs WORLD:
get_position_x("name")  get_position_y("name")   # LOCAL (relative to parent)
get_world_x("name")     get_world_y("name")      # WORLD (all parent offsets)
get_world_rotation("name")                     # WORLD rotation degrees
get_rotation("name")                            # LOCAL rotation degrees
get_scale_x("name")  get_scale_y("name")
set_opacity(0.5)                           # self opacity 0..1
`),
      },
      {
        headingMs: "Physics",
        headingEn: "Physics",
        headingId: "Fisika",
        headingEs: "Física",
        bodyMs: "Rigidbody, force/torque, collision shape, dan ground check.",
        bodyEn: "Rigidbody, force/torque, collision shapes, and ground checks.",
        bodyId: "Rigidbody, force/torque, bentuk collision, dan ground check.",
        bodyEs: "Rigidbody, fuerza/par, formas de colisión y ground checks.",
        code: code(`
set_gravity("player", 1.0)                # rigidbody gravity scale
set_rigidbody("player", mass=2,          # configure rigidbody
    freezeRotation=False, restitution=0.5)
apply_force("player", fx=100, fy=0,       # linear force (off-center
    offset_x=0, offset_y=0)               # generates torque)
apply_torque("player", 100)               # rotational force
is_grounded("player")                     # True if standing on solid
collide_with("wall")                       # True if overlapping
set_collision("player", "box",            # add/modify collision
    width=50, height=50, offsetX=0, offsetY=0)   # box|circle|polygon
has_component("player", "rigidbody")      # component exists?

# Physics globals:
world_gravity        # global gravity acceleration scale
terminal_velocity    # max vertical falling speed
`),
      },
      {
        headingMs: "Animation",
        headingEn: "Animation",
        headingId: "Animasi",
        headingEs: "Animación",
        bodyMs: "Main/berhenti animation clip. Script pada root object → diri sendiri; script pada child node → auto PARENT (sama macam velocity). Object lain: guna *_obj dengan nama relativ.",
        bodyEn: "Play/stop animation clips. Script on a root object → itself; script on a child node → auto PARENT (same as velocity). Other objects: use *_obj with relative names.",
        bodyId: "Main/hentikan clip animasi. Script pada object root → diri sendiri; script pada node child → otomatis PARENT (sama seperti velocity). Object lain: gunakan *_obj dengan nama relatif.",
        bodyEs: "Reproducir/detener clips de animación. Script en un object root → sí mismo; script en un nodo child → automático PARENT (igual que velocity). Otros objects: usa *_obj con nombres relativos.",
        code: code(`
play_anim("walk", loop=True, restart=True, speed=1.0)  # root script: self; child script: parent
play_anim_obj("self", "walk")                          # diri sendiri secara eksplisit
play_anim_obj("parent", "walk", loop=True)             # parent
play_anim_obj("player", "walk", loop=True)             # other object
stop_anim()                                # stop (child script → parent)
stop_anim_obj("player")                    # stop object animation
is_anim_playing("parent", "walk")         # animation state
on animation_finish("walk"):              # fired when clip ends
    play_anim("idle")
`),
      },
      {
        headingMs: "Input (keyboard & joystick)",
        headingEn: "Input (keyboard & joystick)",
        headingId: "Input (keyboard & joystick)",
        headingEs: "Input (teclado y joystick)",
        bodyMs: "Polling keyboard + custom joystick pada object sendiri.",
        bodyEn: "Keyboard polling + custom joystick on your own objects.",
        bodyId: "Polling keyboard + joystick kustom di objek sendiri.",
        bodyEs: "Polling de teclado + joystick personalizado en tus objetos.",
        code: code(`
key_down("w")            # True while key held
key_pressed("space")     # True on first press frame
key_released("space")    # True on release frame
key_w                    # shortcut global: True while W held

# Custom joystick from your own objects (base + knob):
touch_joystick("joy_base", "joy_base.knob", 50,
    deadzone=5, outer_radius=60, var="move")
reset_joystick("joy_base", "joy_base.knob", 50, var="move")

# Writes globals every frame (var="move" → move_x, move_y, ...):
move_x  move_y           # direction -1..1
move_val                # magnitude 0..1
move_ang                # angle
move_active             # True while touching
move_knob_x  move_knob_y

# Built-in joystick (Joystick tool) reads joy_* globals:
joy_x  joy_y  joy_mag  joy_ang  joy_deg  joy_on  joy_r
`),
      },
      {
        headingMs: "Objects",
        headingEn: "Objects",
        headingId: "Objek",
        headingEs: "Objetos",
        bodyMs: "Function untuk cipta, cari, musnahkan object.",
        bodyEn: "Functions to create, find, destroy objects.",
        bodyId: "Function untuk membuat, mencari, menghapus object.",
        bodyEs: "Funciones para crear, buscar, destruir objects.",
        code: code(`
create("template", x=0, y=0, vx=0, vy=0,     # clone object (full kwargs)
    vrot=0, rot=0, sX=0, sY=0, name="", tags=[], layer="",
    props={}, relative_to="", offset_x=0, offset_y=0,
    forward=0, side=0, inherit_rot=True, parent="")
create_obj("template", x=50, y=60)           # alias of create
_lastCreatedId                              # global: id of last create()
destroy()                                  # destroy self
destroy_obj("name"|"#tag"|".layer")       # destroy by name/tag/layer
destroy_obj_by_id("id")                   # destroy by ID
find_obj("name")                          # returns ID
find_obj_by_id("id")                      # returns name
get_id("name")                            # returns ID (alias)
get_name("id")                            # returns name by ID
obj_exists("name")                        # True/False
obj_count("#tag")                         # count matching
has_component("name", "sprite")           # component exists?
add_tag("name", "enemy")                  # add tag
remove_tag("name", "enemy")               # remove tag
has_tag("name", "enemy")                  # check tag
set_layer("name", "solid")                # set layer

# Generic property paths (deep dot-notation):
get_property("Obj", "transform.x")         # get by string path
set_property("Obj", "transform.x", 100)    # set by string path
get("target", "width")                     # dynamic getter
set("target", width=50)                    # dynamic setter
get_prop("name", "x")                      # property getter (x/y/sX/sY/...)

# Scroll containers:
get_scroll_x("name")                      # scroll container offset x
get_scroll_y("name")                      # scroll container offset y
scroll_to(x=0, y=0)                       # set scroll offset (self, must be scroll)
scroll_obj("name", x=0, y=0)              # set scroll offset (other scroll)
Scroll1.scroll_x = 40                     # write scroll offset directly

# ANY object field is reachable by dot-notation (no new builtin needed):
#   MyParallax.parallax.factorX = 0.5     # set parallax speed
#   player.text.value = "hi"              # text component (instead of set_text)
`),
      },
      {
        headingMs: "Text",
        headingEn: "Text",
        headingId: "Teks",
        headingEs: "Texto",
        bodyMs: "Function untuk ubah teks dan style.",
        bodyEn: "Functions to change text and style.",
        bodyId: "Function untuk mengubah teks dan style.",
        bodyEs: "Funciones para cambiar texto y style.",
        code: code(`
set_text("new text")                     # self text
set_text_obj("name", "text")             # object text
set_text_obj_by_id("id", "text")         # by ID
style_text(color="#fff", size=24,        # self style
    align="center", font="Arial",
    shadow=True, outline=2,
    outline_color="#000", opacity=0.9)
style_text_obj("name", color="#fff")     # object style
set_text_opacity(0.5)                    # self text opacity
set_text_opacity_obj("name", 0.5)        # object text opacity
set_text_font("Arial")                   # self font
set_text_font_obj("name", "Arial")       # object font
set_text_size(24)                        # self size
set_text_size_obj("name", 24)            # object size
set_text_color("#fff")                   # self color
set_text_color_obj("name", "#fff")       # object color
set_text_align("center")                 # self align
set_text_align_obj("name", "center")     # object align
get_text("name")                         # read text content
get_text_size("name")                    # read font size
get_text_color("name")                   # read color
get_text_font("name")                    # read font
get_text_align("name")                   # read align

# Typewriter (letter-by-letter reveal):
typewriter("Hello", 2.0, cursor="_",     # self, chars per second
    blink=True, start_delay=0, on_complete="")
typewriter_obj("dialog", "Hello", 2.0)   # on other object
pause_typewriter()                       # pause mid-reveal
resume_typewriter()                      # resume
stop_typewriter()                        # finish instantly

# Localization (Game Settings i18n):
tr("menu.play", "Play")                  # translate key (+ {player} vars)
translate("menu.play", "Play")           # alias
set_locale("ms-MY")                      # switch game locale
get_locale()                             # current locale
available_locales()                      # configured locale codes
has_translation("menu.play")             # locale has this key?
`),
      },
      {
        headingMs: "Audio",
        headingEn: "Audio",
        headingId: "Audio",
        headingEs: "Audio",
        bodyMs: "Function untuk kawal bunyi.",
        bodyEn: "Audio control functions.",
        bodyId: "Function kontrol audio.",
        bodyEs: "Funciones de control de audio.",
        code: code(`
play_sound("name", 1.0)                  # play (volume 0..1)
stop_sound("name")                       # stop + rewind
pause_sound("name")                      # pause
resume_sound("name")                     # resume
set_volume("name", 0.5)                  # change volume
loop_sound("name", True)                 # toggle loop
`),
      },
      {
        headingMs: "Scene",
        headingEn: "Scene",
        headingId: "Scene",
        headingEs: "Scene",
        bodyMs: "Function untuk pengurusan scene.",
        bodyEn: "Scene management functions.",
        bodyId: "Function manajemen scene.",
        bodyEs: "Funciones de gestión de scene.",
        code: code(`
load_scene("Level2")                     # full scene switch
stream_scene("Level2", signal="done")    # async preload
merge_streamed_scene("Level2",           # attach preloaded
    parent="Node1", x=500, y=0, rot=90)
unload_streamed_scene("Level2")          # remove streamed
get_loading_progress("Level2")           # 0..1
is_scene_loaded("Level2")                # True/False
get_active_scene()                       # current scene name
`),
      },
      {
        headingMs: "Storage & RAM",
        headingEn: "Storage & RAM",
        headingId: "Storage & RAM",
        headingEs: "Storage & RAM",
        bodyMs: "Function untuk simpan data.",
        bodyEn: "Data storage functions.",
        bodyId: "Function penyimpanan data.",
        bodyEs: "Funciones de almacenamiento de datos.",
        code: code(`
save_storage("key", value)               # persist (survives restart)
load_storage("key", "var", default=0)    # load with fallback
has_storage("key")                       # True if exists
clear_storage("key")                     # delete key (or all if no arg)
save_ram("key", value)                   # temp (lost on close)
load_ram("key", "var", default=0)        # load from RAM
`),
      },
      {
        headingMs: "Camera",
        headingEn: "Camera",
        headingId: "Kamera",
        headingEs: "Cámara",
        bodyMs: "Function untuk kawal kamera.",
        bodyEn: "Camera control functions.",
        bodyId: "Function kontrol kamera.",
        bodyEs: "Funciones de control de cámara.",
        code: code(`
camera_follow("name", smooth=3,         # follow object (smooth 0..10)
    offset_x=0, offset_y=0,             # camera center offset
    deadzone=0,                         # radius where camera stays still
    limit_x=[0, 2000], limit_y=[0, 1000],  # clamp bounds (list OR min/max)
    limit_x_min=0, limit_x_max=2000,
    limit_y_min=0, limit_y_max=1000,
    left=0, right=2000, top=1000, bottom=0,   # bound aliases
    zoom=1.0)                           # 1.0 normal, 2.0 zoom in, 0.5 out
camera_set_offset(offset_y=150, zoom=1.5)    # update offset/limits/zoom
                                             # without re-setting target
camera_set(x=0, y=0)                    # manual position
camera_move(dx=0, dy=0)                 # move by delta
camera_shake(20, 0.3)                   # shake (intensity, duration_sec)
camera_get()                            # returns camera object
`),
      },
      {
        headingMs: "Math & helper functions",
        headingEn: "Math & helper functions",
        headingId: "Function matematika & helper",
        headingEs: "Funciones matemáticas y auxiliares",
        bodyMs: "Semua function matematik dan helper yang tersedia.",
        bodyEn: "All available math and helper functions.",
        bodyId: "Semua function matematika dan helper yang tersedia.",
        bodyEs: "Todas las funciones matemáticas y auxiliares disponibles.",
        code: code(`
abs(x)   min(a, b)   max(a, b)          # basics
int(x)   float(x)   str(x)   type(x)    # conversion & type
len(list_or_string)                     # length
random()                                # 0..1
random_int(1, 10)                       # integer in range
random_choice(["a", "b", "c"])          # random list item
range(10)   range(0, 10, 2)             # range object (for loops)
sum(items)   avg(items)                 # aggregates
sorted(items)   reversed(items)         # ordering
sin(x)  cos(x)  tan(x)                  # trigonometry
asin(x) acos(x) atan(x)  atan2(y, x)
sqrt(x)  pow(a, b)  exp(x)              # power & roots
log(x)   log10(x)                       # logarithms
floor(x) ceil(x) round(x, 2)            # rounding
sign(x)                                 # -1, 0, 1
clamp(x, min, max)                      # constrain to range
lerp(a, b, t)                           # linear interpolation
dist(x1, y1, x2, y2)                    # distance between points
keys(dict)   values(dict)               # dict helpers
`),
      },
      {
        headingMs: "String functions",
        headingEn: "String functions",
        headingId: "Function string",
        headingEs: "Funciones de string",
        bodyMs: "Semua function manipulasi teks (selain method .upper() dsb.).",
        bodyEn: "All text manipulation functions (besides .upper() etc. methods).",
        bodyId: "Semua function manipulasi teks (selain method .upper() dll.).",
        bodyEs: "Todas las funciones de manipulación de texto (aparte de métodos .upper() etc.).",
        code: code(`
string_char("Hello", 0)                 # "H" (char at index)
string_length("Hello")                  # 5
string_slice("Hello", 0, 3)             # "Hel" (negative end = from back)
string_find("Hello", "l")               # first index (or -1)
string_replace("Hello", "l", "L")       # replace ALL occurrences
string_upper("hi")   string_lower("HI")
string_concat("a", "b")                 # "ab"
string_split("a,b,c", ",")              # ["a", "b", "c"]
string_repeat("ab", 3)                  # "ababab"
string_trim("  hi  ")                   # "hi"
string_starts("Hello", "He")            # True
string_ends("Hello", "lo")              # True
string_contains("Hello", "ell")         # True
`),
      },
      {
        headingMs: "Method pada value (list / string / dict)",
        headingEn: "Methods on values (list / string / dict)",
        headingId: "Method pada nilai (list / string / dict)",
        headingEs: "Métodos en valores (list / string / dict)",
        bodyMs: "Panggil selepas titik pada variable — contohnya items.append(1).",
        bodyEn: "Call them after a dot on a variable — e.g. items.append(1).",
        bodyId: "Panggil setelah titik pada variabel — misalnya items.append(1).",
        bodyEs: "Llámalos tras un punto en una variable — p. ej. items.append(1).",
        code: code(`
# List methods
items.append(x)          items.pop()          items.pop(2)
items.insert(0, x)       items.remove(x)      items.reverse()
items.sort()             items.copy()         items.clear()
items.extend(other)      items.count(x)       items.index(x)
items.first   items.last   items.len   items.length
items.join(",")          # join list into a string

# String methods
s.upper()  s.lower()  s.strip()  s.trim()
s.lstrip()  s.rstrip()
s.split(",")  s.replace("old", "new")  s.find("sub")
s.startswith("He")  s.endswith("lo")  s.contains("ell")
s.format(a, b)  s.count("l")  s.index("l")  s.char(0)

# Dict methods
d.get(key, default)   d.keys()   d.values()   d.items()
d.pop(key)   d.has(key)   d.contains(key)
d.update(other)   d.clear()   d.copy()   d.len
`),
      },
      {
        headingMs: "Object properties (akses titik)",
        headingEn: "Object properties (dot access)",
        headingId: "Properti objek (akses titik)",
        headingEs: "Propiedades de objeto (acceso con punto)",
        bodyMs: "Semua field object boleh dibaca/ditulis terus melalui nama object.",
        bodyEn: "Every object field can be read/written directly through the object name.",
        bodyId: "Semua field objek bisa dibaca/ditulis langsung melalui nama objek.",
        bodyEs: "Todos los campos del objeto se pueden leer/escribir directamente por su nombre.",
        code: code(`
player.x = 100              # position x        (aliases: position_x, local_x)
player.y = 200              # position y        (aliases: position_y, local_y)
player.sX = 50              # width / scale x   (aliases: sx, scale_x, width, w)
player.sY = 50              # height / scale y  (aliases: sy, scale_y, height, h)
player.rot = 45             # rotation degrees  (aliases: rotation, angle)
player.opacity = 0.5        # 0..1              (alias: alpha)
player.z = 2                # z order           (aliases: zIndex, z_index)
player.ui = True            # screen-space     (alias: screen_space)
player.anchor = "center"    # anchor preset
player.visible = True       # show/hide
player.color = "#ff0000"    # sprite color
player.layer = "solid"      # layer name
player.tags = ["enemy"]     # tag list
player.props = {"hp": 5}    # custom data dict
player.grounded             # True if on ground
player.ground_name          # name of ground object
player.velocity             # velocity object {vx, vy, vrot}
player.parent               # parent object
player.children             # child objects list
player.components           # component array
player.sprite   player.rigidbody   player.collision
player.text   player.animation

# Component sub-fields:
player.sprite.color = "#fff"     player.sprite.assetUrl = "url"
player.rigidbody.gravity = 1     player.rigidbody.bodyType = "dynamic"
player.text.value = "hi"         player.text.fontSize = 24

# self — the object running this script:
self.x   self.rot   self.children   self.props.hp
`),
      },
      {
        headingMs: "Semua global (input, event, fizik)",
        headingEn: "All globals (input, event, physics)",
        headingId: "Semua global (input, event, fisika)",
        headingEs: "Todas las globales (input, evento, física)",
        bodyMs: "Variable auto yang engine kemaskini setiap frame — baca terus, tak perlu declare.",
        bodyEn: "Auto variables the engine updates every frame — read directly, no declaration needed.",
        bodyId: "Variabel otomatis yang engine perbarui tiap frame — baca langsung, tanpa deklarasi.",
        bodyEs: "Variables automáticas que el engine actualiza cada frame — se leen directamente, sin declarar.",
        code: code(`
# --- Time ---
delta                     # frame delta seconds (real)
fixed_delta               # physics step seconds
current_time   current_time_ms    # ms
current_time_sec          # seconds

# --- Touch (single) ---
last_touch_x   last_touch_y       # last touch world x/y
last_touch_screen_x  last_touch_screen_y
touchdown_x   touchdown_y         # touch start world x/y
touchdown_screen_x  touchdown_screen_y
touchdelta_x  touchdelta_y        # touch movement delta
touchdelta_screen_x  touchdelta_screen_y

# --- Multi-touch ---
touch_id                  # pointerId of current touch event
touch_count               # fingers currently down
g._touches[touch_id]      # per-finger {x, y, screen_x, screen_y}

# --- Events ---
event_target_name   event_target_id
key_name   key_raw   key_type       # last key info
key_w                             # True while W held (any key_XXX)
animation_name   animation_id     # finished clip (alias: anim_*)
collision_name   collision_id
collision_self_name   collision_self_id
collision_normal_x   collision_normal_y
collision_overlap_x  collision_overlap_y

# --- Joystick (built-in) ---
joy_x  joy_y               # -1..1
joy_mag                    # 0..1 magnitude
joy_ang  joy_deg           # radians / degrees
joy_on                     # active?
joy_r                      # radius (static)

# --- Physics ---
world_gravity              # global gravity scale
terminal_velocity          # max falling speed
_lastCreatedId             # id from last create()

# Defaults: undefined variable → use 'or'
timer = g.timer or 0
`),
      },
      {
        headingMs: "Debug & legacy",
        headingEn: "Debug & legacy",
        headingId: "Debug & legacy",
        headingEs: "Debug y heredado",
        bodyMs: "Console, wait, dan function lama yang masih disokong.",
        bodyEn: "Console, wait, and old functions still supported.",
        bodyId: "Console, wait, dan function lama yang masih didukung.",
        bodyEs: "Consola, wait y funciones antiguas que siguen soportadas.",
        code: code(`
# --- Debug ---
print("hello", score)      # console log (multi-arg OK)
print_debug("hp", g.hp)    # watch line at top of console
clear_debug()              # clear watch lines
say("hi")                  # alias of print
log("hi")                  # alias of print
wait(1.0)                  # pause this script coroutine 1s

# --- Legacy setters (still work; prefer = / global / local) ---
set_var("score", 10)       # old global setter
set_local("hp", 100)       # old per-object setter
set_sprite("name")         # set self sprite asset
set_stretch("name", True)  # sprite stretch mode
`),
      },
    ],
  },
];

/**
 * Registry-backed appendix. Unlike hand-written chapters, this is generated
 * from the same API registry used by autocomplete and Visual Script, so every
 * newly registered event/function/global/method/property automatically appears
 * in the Guide instead of silently becoming an undocumented feature.
 */
const cleanSnippet = (snippet = "()") => snippet
  .replace(/\$\{\d+:([^}]+)\}/g, "$1")
  .replace(/\$\d+/g, "");
const functionLine = (fn: (typeof SCRIPT_ALL_FUNCTIONS)[number]) =>
  `${fn.name}${cleanSnippet(fn.snippet || "()")}    # ${fn.detail}`;

export function buildRegistryReferenceChapters(): Chapter[] {
  const categories = Array.from(new Set(SCRIPT_ALL_FUNCTIONS.map((fn) => fn.category)));
  const functionSections: Section[] = categories.map((category) => ({
    headingMs: `Semua fungsi: ${category}`,
    headingEn: `All functions: ${category}`,
    bodyMs: "Senarai ini dijana terus daripada registry autocomplete. Nama, bentuk panggilan dan fungsi yang baru ditambah akan muncul di sini secara automatik.",
    bodyEn: "This list is generated directly from the autocomplete registry. Newly added names, call shapes, and functions appear here automatically.",
    code: SCRIPT_ALL_FUNCTIONS.filter((fn) => fn.category === category).map(functionLine).join("\n"),
  }));

  const methodTargets = Array.from(new Set(SCRIPT_METHODS.map((method) => method.target)));
  return [
    {
      id: "complete-live-api",
      titleMs: "Lampiran A — Semua API Semasa (Auto-Sync)",
      titleEn: "Appendix A — Complete Current API (Auto-Synced)",
      pitchMs: "Rujukan lengkap yang sentiasa sepadan dengan autocomplete dan runtime script.",
      pitchEn: "A complete reference that always matches autocomplete and the scripting runtime.",
      sections: [
        {
          headingMs: "Semua event",
          headingEn: "All events",
          bodyMs: "Event ialah pintu masuk skrip. Varian dengan argumen disenaraikan berasingan supaya bentuk sentuhan, key, collision dan animation jelas.",
          bodyEn: "Events are script entry points. Argument variants are listed separately so touch, key, collision, and animation forms are explicit.",
          code: SCRIPT_EVENTS.map((event) => `on ${event.insertText}    # ${event.detail}`).join("\n\n"),
        },
        {
          headingMs: "Semua global auto",
          headingEn: "All automatic globals",
          bodyMs: "Nilai ini disediakan oleh engine. Baca terus tanpa declare; sesetengahnya hanya bermakna di dalam event berkaitan.",
          bodyEn: "The engine supplies these values. Read them without declaration; some only have meaning inside their related event.",
          code: SCRIPT_GLOBALS.map((item) => `${item.name}    # ${item.detail}`).join("\n"),
        },
        ...functionSections,
        ...methodTargets.map((target): Section => ({
          headingMs: `Method ${target}`,
          headingEn: `${target} methods`,
          bodyMs: "Method dipanggil selepas nilai dan titik, contohnya items.append(x).",
          bodyEn: "Methods are called after a value and a dot, for example items.append(x).",
          code: SCRIPT_METHODS.filter((method) => method.target === target)
            .map((method) => `value.${method.name}${cleanSnippet(method.snippet || "")}    # ${method.detail}`)
            .join("\n"),
        })),
        {
          headingMs: "Semua keyword bahasa",
          headingEn: "All language keywords",
          bodyMs: "Keyword membina aliran logik, function, loop dan nilai boolean/null.",
          bodyEn: "Keywords build logic flow, functions, loops, and boolean/null values.",
          code: SCRIPT_KEYWORDS.join("    "),
        },
      ],
    },
    {
      id: "complete-properties",
      titleMs: "Lampiran B — Object, Component & Property",
      titleEn: "Appendix B — Objects, Components & Properties",
      pitchMs: "Semua property direct, proxy transform dan sub-component yang boleh dibaca/diubah.",
      pitchEn: "Every direct property, transform proxy, and sub-component that can be read or changed.",
      sections: [
        {
          headingMs: "Property object utama",
          headingEn: "Main object properties",
          bodyMs: "Akses dengan self.property atau object.property. Nested object juga boleh dicari melalui path parent.child.",
          bodyEn: "Access with self.property or object.property. Nested objects can also be found through parent.child paths.",
          code: OBJECT_PROPERTIES.map((item) => `self.${item.name}    # ${item.detail}`).join("\n"),
        },
        ...Object.entries(PROPERTY_GROUPS).map(([group, properties]): Section => ({
          headingMs: `Property ${group}`,
          headingEn: `${group} properties`,
          bodyMs: `Baca atau set melalui self.${group}.nama_property apabila component/proxy berkaitan wujud.`,
          bodyEn: `Read or set through self.${group}.property_name when the related component/proxy exists.`,
          code: properties.map((item) => `self.${group}.${item.name}    # ${item.detail}`).join("\n"),
        })),
      ],
    },
    {
      id: "advanced-hidden-syntax",
      titleMs: "Lampiran C — Sintaks Lanjutan & API Tersembunyi",
      titleEn: "Appendix C — Advanced Syntax & Previously Hidden API",
      pitchMs: "Keupayaan parser dan alias runtime yang sah tetapi mudah terlepas daripada tutorial biasa.",
      pitchEn: "Parser capabilities and runtime aliases that are valid but easy to miss in ordinary tutorials.",
      sections: [
        {
          headingMs: "Operator lengkap dan syarat gabungan",
          headingEn: "Complete operators and compound conditions",
          bodyMs: "Engine menerima gaya Python dan alias biasa. and/or sama dengan &&/||. Kurungan menentukan keutamaan.",
          bodyEn: "The engine accepts Python style and common aliases. and/or are equivalent to &&/||. Parentheses control precedence.",
          code: code(`
# Arithmetic
result = a + b - c * d / e
whole = 9 // 2
remainder = 9 % 2
power = 2 ** 8

# Comparison + logic
if kanan or kiri == True:
    pass
if (kanan || kiri) == True:
    pass
if g.po and g.jp == True:
    pass
if not g.dead and g.hp >= 1:
    pass

# Bitwise operators
mask = value & 255
flags = flags | 4
shifted = value << 2

# Augmented assignment
score += 10
hp -= 1
scale *= 2
`),
        },
        {
          headingMs: "Collection, comprehension, tuple dan ternary",
          headingEn: "Collections, comprehensions, tuples, and ternary",
          bodyMs: "List/dict boleh nested, di-index, diubah, di-loop dan dibina dengan comprehension. Assignment berbilang dan ternary juga disokong.",
          bodyEn: "Lists/dicts can be nested, indexed, changed, looped, and built with comprehensions. Multiple assignment and ternary are also supported.",
          code: code(`
items = [1, 2, 3]
config = {"speed": 5, "name": "player"}
items[0] = 99
config["speed"] += 1

squares = [x * x for x in range(10)]
visible = [x for x in items if x > 1]
lookup = {x: x * x for x in range(5)}

x, y = 10, 20
status = "alive" if g.hp > 0 else "dead"
message = f"HP: {g.hp}, status: {status}"
`),
        },
        {
          headingMs: "Alias runtime dan getter lanjutan",
          headingEn: "Runtime aliases and advanced getters",
          bodyMs: "Nama ini kekal disokong untuk compatibility atau operasi khusus. API utama dalam Lampiran A lebih disyorkan untuk projek baharu.",
          bodyEn: "These names remain supported for compatibility or specialized operations. The primary APIs in Appendix A are preferred for new projects.",
          code: code(`
# Object aliases / exact lookup
create_obj("Enemy", x=100, y=50)
find_obj_all("Enemy")
get_id("Enemy")
get_name("object-id")
has_component("player", "rigidbody")

# World/local transform getters
get_world_x("player")
get_world_y("player")
get_world_rotation("player")
local_x("player")
local_y("player")
get_z("player")

# Legacy transform aliases
position_obj("player", x=100, y=50)
rotation_obj("player", 45)
scale_obj("player", 2, 2)
opacity_obj("player", 0.5)
color_obj("player", "#ff0000")

# Text/style compatibility helpers
set_text_align("center")
set_text_color("#ffffff")
set_text_font("Arial")
set_text_size(24)
set_text_align_obj("label", "center")
set_text_color_obj("label", "#ffffff")
set_text_font_obj("label", "Arial")
set_text_size_obj("label", 24)

# Scroll/screen helpers
screen_space("hud", True)
scroll_to("inventory", x=0, y=200)
get_scroll_x("inventory")
get_scroll_y("inventory")
`),
        },
        {
          headingMs: "Cari object: nama, path, tag, layer dan ID",
          headingEn: "Object lookup: name, path, tag, layer, and ID",
          bodyMs: "Kebanyakan API target menerima nama biasa, path dot, #tag atau .layer. Gunakan ID untuk sasaran exact apabila nama boleh duplicate.",
          bodyEn: "Most target APIs accept a plain name, dot path, #tag, or .layer. Use an ID for an exact target when names may be duplicated.",
          code: code(`
velocity_obj("player", vx=200)
velocity_obj("Player.Weapon", vx=20)
destroy_obj("#enemy")
obj_count(".hostile")
find_obj_by_id("exact-runtime-id")

# LocalStorage template trees are searchable but remain inactive
create("EnemyTemplate")
create("localStorage.EnemyTemplate")
`),
        },
      ],
    },
    {
      id: "resolution",
      titleMs: "Resolusi Game — Landscape / Portrait",
      titleEn: "Game Resolution — Landscape / Portrait",
      pitchMs: "Tukar saiz canvas logik semasa Run melalui Engine Settings atau skrip.",
      pitchEn: "Switch the logical game canvas during Run through Engine Settings or a script.",
      sections: [
        {
          headingMs: "Sintaks",
          headingEn: "Syntax",
          bodyMs: "set_resolution_mode() menukar canvas untuk Run semasa: landscape ialah 1280×720, portrait ialah 720×1280. get_resolution_mode() memulangkan mod semasa. Pertukaran skrip tidak mengubah Engine Settings yang disimpan atau kunci orientasi peranti; tetapan kunci skrin app masih berada dalam Game Settings.",
          bodyEn: "set_resolution_mode() changes the logical canvas for the current Run: landscape is 1280×720 and portrait is 720×1280. get_resolution_mode() returns the current mode. A script switch does not edit the saved Engine Settings or the device orientation lock; the app's screen lock remains in Game Settings.",
          code: code(`
# Start this Run in portrait
on run:
    set_resolution_mode("portrait")

# Switch to landscape when the player presses L
on key("L"):
    set_resolution_mode("landscape")

# Read the current logical mode
mode = get_resolution_mode()
`),
        },
      ],
    },
    // ============================================================
    // ADS API — ADMOB STATUS AND SYNTAX
    // ============================================================
    {
      id: "ads",
      titleMs: "Ads & AdMob",
      titleEn: "Ads & AdMob",
      titleId: "Ads & AdMob",
      titleEs: "Ads y AdMob",
      pitchMs: "Sintaks has_ads/play_ad dan status sebenar integrasi AdMob dalam build ini.",
      pitchEn: "The has_ads/play_ad syntax and the actual AdMob integration status in this build.",
      pitchId: "Sintaks has_ads/play_ad dan status integrasi AdMob saat ini.",
      pitchEs: "Sintaxis has_ads/play_ad y estado real de la integración de AdMob en esta versión.",
      sections: [
        {
          headingMs: "Status integrasi sekarang",
          headingEn: "Current integration status",
          headingId: "Status integrasi saat ini",
          headingEs: "Estado actual de la integración",
          bodyMs: "KINI SEBENAR: android-template membawa AdMobPlugin.java berasaskan SDK rasmi Google Mobile Ads (play-services-ads), dan export APK membakar ID AdMob anda ke dalam manifest + native plugin. Dalam APK, has_ads memulangkan True bila projek ada AdMob App ID (Game Settings → AdMob), dan play_ad memaparkan iklan sebenar. Di web/browser, has_ads kekal False (fail-closed). Unit ID yang dibiarkan kosong menggunakan unit ujian rasmi Google.",
          bodyEn: "NOW REAL: the android-template ships AdMobPlugin.java built on the official Google Mobile Ads SDK (play-services-ads), and the APK export bakes your AdMob IDs into the manifest + native plugin. Inside the APK, has_ads returns True when the project has an AdMob App ID (Game Settings → AdMob), and play_ad shows real ads. On the web/browser, has_ads stays False (fail-closed). Empty unit IDs fall back to Google's official TEST units.",
          bodyId: "SEKARANG NYATA: android-template membawa AdMobPlugin.java berbasis SDK resmi Google Mobile Ads (play-services-ads), dan ekspor APK membakar ID AdMob kamu ke manifest + plugin native. Di dalam APK, has_ads mengembalikan True jika proyek punya AdMob App ID (Game Settings → AdMob), dan play_ad menampilkan iklan nyata. Di web/browser, has_ads tetap False (fail-closed). Unit ID yang dibiarkan kosong memakai unit uji resmi Google.",
          bodyEs: "AHORA REAL: la android-template incluye AdMobPlugin.java basado en el SDK oficial de Google Mobile Ads (play-services-ads) y la exportación del APK incrusta tus IDs de AdMob en el manifest y el plugin nativo. Dentro del APK, has_ads devuelve True cuando el proyecto tiene un AdMob App ID (Game Settings → AdMob) y play_ad muestra anuncios reales. En la web/navegador, has_ads sigue siendo False (fail-closed). Los unit IDs vacíos usan las unidades de prueba oficiales de Google.",
        },
        {
          headingMs: "Sintaks yang dikenali",
          headingEn: "Recognized syntax",
          headingId: "Sintaks yang dikenali",
          headingEs: "Sintaxis reconocida",
          bodyMs: "Parser menerima has_ads (atau has_ads()) dan play_ad(), dengan interstitial sebagai jenis lalai. Jenis banner/interstitial boleh ditulis sebagai teks atau shorthand tanpa tanda petik. Dalam APK dengan plugin AdMob sebenar, play_ad menghantar permintaan ke plugin native (AdMobPlugin.java) dengan unit ID projek.",
          bodyEn: "The parser accepts has_ads (or has_ads()) and play_ad(), with interstitial as the default type. banner/interstitial can be written as strings or as unquoted shorthand. Inside an APK with the real AdMob plugin, play_ad forwards the request to the native bridge (AdMobPlugin.java) using the project's unit IDs.",
          bodyId: "Parser menerima has_ads (atau has_ads()) dan play_ad(), dengan interstitial sebagai tipe default. banner/interstitial boleh ditulis sebagai teks atau shorthand tanpa tanda kutip. Di dalam APK dengan plugin AdMob nyata, play_ad meneruskan permintaan ke bridge native (AdMobPlugin.java) menggunakan unit ID proyek.",
          bodyEs: "El parser acepta has_ads (o has_ads()) y play_ad(), con interstitial como tipo predeterminado. banner/interstitial pueden escribirse como texto o como atajo sin comillas. Dentro de un APK con el plugin real de AdMob, play_ad envía la solicitud al puente nativo (AdMobPlugin.java) usando los unit IDs del proyecto.",
          code: code(`
# Syntax (works in APK when AdMob App ID is configured)
if has_ads:
    play_ad("interstitial")

# Setara: shorthand jenis turut disokong
play_ad(interstitial)
play_ad("banner")
`),
        },
        {
          headingMs: "Jenis iklan & nilai pulangan",
          headingEn: "Ad types & return value",
          headingId: "Jenis iklan & nilai kembalian",
          headingEs: "Tipos de anuncio y valor devuelto",
          bodyMs: `play_ad() memilih interstitial. Argumen sah: "banner" atau "interstitial". API script synchronous, tetapi pemuatan/paparan AdMob asynchronous. Jika handler memulangkan True secara synchronous, itu hanya bermaksud permintaan diterima—bukan bukti iklan dimuat, dipaparkan atau ditonton. Jika handler asynchronous, hasil script ialah False kerana VM tidak menunggu. Jangan beri hadiah menggunakan if play_ad == true. Rewarded ads perlukan unit ID dan callback ganjaran native khusus; belum disediakan di sini.`,
          bodyEn: `play_ad() defaults to interstitial. Valid types: "banner" or "interstitial". The script API is synchronous, but AdMob loading/display is asynchronous. If a handler returns True synchronously, that only means it accepted the request—not that an ad loaded, appeared, or was watched. An async handler yields False to the script because the VM does not wait. Do not grant rewards with if play_ad == true. Rewarded ads need a rewarded unit ID and native reward callback, neither provided here.`,
          bodyId: `play_ad() menggunakan interstitial secara default. Tipe yang sah: "banner" atau "interstitial". API script synchronous, tetapi pemuatan/tampilan AdMob asynchronous. Jika handler mengembalikan True secara synchronous, artinya hanya permintaan diterima—bukan bukti iklan dimuat, tampil, atau ditonton. Handler asynchronous menghasilkan False karena VM tidak menunggu. Jangan memberi hadiah dengan if play_ad == true. Rewarded ads memerlukan unit ID dan callback reward native khusus; belum tersedia di sini.`,
          bodyEs: `play_ad() usa interstitial por defecto. Tipos válidos: "banner" o "interstitial". La API de scripts es síncrona, pero la carga/visualización de AdMob es asíncrona. Si un handler devuelve True de forma síncrona, solo significa que aceptó la solicitud, no que el anuncio se cargó, apareció o se vio. Un handler asíncrono devuelve False al script porque la VM no espera. No otorgues recompensas con if play_ad == true. Los anuncios recompensados necesitan un ID de unidad y una callback nativa de recompensa, aún no disponibles aquí.`, 
          code: code(`
# Safe use: request an ad in response to a player action
on click:
    if has_ads:
        play_ad("interstitial")

# Do not treat the return value as proof that an ad was watched
`),
        },
        {
          headingMs: "Cara aktifkan AdMob dalam APK",
          headingEn: "How to enable AdMob in your APK",
          headingId: "Cara mengaktifkan AdMob di APK",
          headingEs: "Cómo activar AdMob en tu APK",
          bodyMs: "1) Isi AdMob App ID + unit ID dalam Game Settings → AdMob (dari admob.google.com). 2) Export game (Export Web/Game) dan bina APK — ID dibakar ke AndroidManifest (com.google.android.gms.ads.APPLICATION_ID) dan plugin native dilog odaftarkan dalam MainActivity. 3) Dalam skrip, panggil has_ads/play_ad. Tanpa App ID, APK kekal tanpa iklan (has_ads = False); tanpa unit ID, iklan ujian rasmi Google dipaparkan.",
          bodyEn: "1) Fill the AdMob App ID + unit IDs in Game Settings → AdMob (from admob.google.com). 2) Export the game (Export Web/Game) and build the APK — the IDs are baked into AndroidManifest (com.google.android.gms.ads.APPLICATION_ID) and the native plugin is registered in MainActivity. 3) In scripts, call has_ads/play_ad. Without an App ID the APK stays ad-free (has_ads = False); without a unit ID, Google's official test ads are shown.",
          bodyId: "1) Isi AdMob App ID + unit ID di Game Settings → AdMob (dari admob.google.com). 2) Ekspor game (Export Web/Game) dan build APK — ID dibakar ke AndroidManifest (com.google.android.gms.ads.APPLICATION_ID) dan plugin native didaftarkan di MainActivity. 3) Di skrip, panggil has_ads/play_ad. Tanpa App ID, APK tetap tanpa iklan (has_ads = False); tanpa unit ID, iklan uji resmi Google ditampilkan.",
          bodyEs: "1) Rellena el AdMob App ID + unit IDs en Game Settings → AdMob (desde admob.google.com). 2) Exporta el juego (Export Web/Game) y compila el APK: los IDs se incrustan en AndroidManifest (com.google.android.gms.ads.APPLICATION_ID) y el plugin nativo se registra en MainActivity. 3) En los scripts, llama a has_ads/play_ad. Sin App ID el APK queda sin anuncios (has_ads = False); sin unit ID se muestran anuncios de prueba oficiales de Google.",
        },
      ],
    },
  ];
}

/**
 * Gabungkan bab asal + bab yang ditulis semula dalam bahasa manusia
 * (guideRewrittenChapters.ts) + topik baharu (cth. Tilemap), kemudian
 * susun ikut kumpulan topik (Mula Di Sini, Gameplay, Topik Khusus, Debug,
 * Rujukan API). Semua ujian liputan API kekal terjamin.
 */
function buildOrganizedChapters(): Chapter[] {
  const raw: Chapter[] = [...CHAPTERS, ...buildRegistryReferenceChapters()];
  const seen = new Set<string>();
  const merged: Chapter[] = raw.map((ch) => {
    seen.add(ch.id);
    const rewritten = REWRITTEN_CHAPTERS[ch.id];
    const base: Chapter = rewritten ? { ...rewritten } : { ...ch };
    const meta = CHAPTER_META[base.id];
    if (meta) {
      base.group = meta.group;
      if (!rewritten && meta.titleMs) base.titleMs = meta.titleMs;
      if (!rewritten && meta.titleEn) base.titleEn = meta.titleEn;
    } else if (!base.group) {
      base.group = "reference";
    }
    return base;
  });
  // Tambah bab baharu (seperti Tilemap) yang tiada dalam CHAPTERS lama
  for (const [id, ch] of Object.entries(REWRITTEN_CHAPTERS)) {
    if (seen.has(id)) continue;
    const meta = CHAPTER_META[id];
    merged.push({ ...ch, group: meta?.group || ch.group || "special" });
  }
  merged.sort((a, b) => (CHAPTER_META[a.id]?.order ?? 99) - (CHAPTER_META[b.id]?.order ?? 99));
  return merged;
}

export const SCRIPT_GUIDE_CHAPTERS: Chapter[] = buildOrganizedChapters();

/** Format ringkas inline: **tebal**, `kod`, *condong* — tanpa dangerouslySetInnerHTML. */
function renderGuideText(text: string): React.ReactNode {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
      return <strong key={i} className="text-white font-semibold">{tok.slice(2, -2)}</strong>;
    }
    if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
      return <code key={i} className="px-1 py-[1px] bg-[#252730] text-[#93c5fd] font-mono text-[11.5px]">{tok.slice(1, -1)}</code>;
    }
    if (tok.startsWith("*") && tok.endsWith("*") && tok.length > 2) {
      return <em key={i} className="text-[#a1a1aa] italic">{tok.slice(1, -1)}</em>;
    }
    return tok;
  });
}

function GuideCodeBlock({ snippet }: { snippet: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try { await navigator.clipboard.writeText(snippet); } catch { /* ignore */ }
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };
  return (
    <div className="relative group mb-3">
      <button
        type="button"
        onClick={handleCopy}
        className="absolute top-1.5 right-1.5 px-1.5 py-0.5 bg-[#1e242c] hover:bg-[#2c3440] border border-[#363d48] text-[10px] text-[#bbb] hover:text-white inline-flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity"
        title="Copy code"
      >
        {copied ? <Check size={10} className="text-[#4ade80]" /> : <Copy size={10} />}
        <span>{copied ? "Copied" : "Copy"}</span>
      </button>
      <pre className="bg-[#111318] border border-[#2c2f36] p-3 pr-16 text-[11.5px] text-[#e6edf3] font-mono overflow-x-auto whitespace-pre leading-relaxed">
        {snippet}
      </pre>
    </div>
  );
}

export const ScriptingGuidePopup: React.FC<Props> = ({ visible, onClose, initialChapterId }) => {
  // Subscribe ke language changes supaya re-render bila language bertukar.
  useLanguage();
  const lang = getLanguage();
  const baseLang = lang.split("-")[0].toLowerCase();
  const [selectedId, setSelectedId] = useState<string | null>(initialChapterId || "mental-model");
  const [search, setSearch] = useState("");

  const chapters = useMemo(() => {
    if (!search.trim()) return SCRIPT_GUIDE_CHAPTERS;
    const q = search.toLowerCase();
    return SCRIPT_GUIDE_CHAPTERS.filter(ch => {
      const title = pickStr({ en: ch.titleEn, ms: ch.titleMs, id: ch.titleId, es: ch.titleEs }, lang).toLowerCase();
      const pitch = pickStr({ en: ch.pitchEn, ms: ch.pitchMs, id: ch.pitchId, es: ch.pitchEs }, lang).toLowerCase();
      const body = ch.sections.some(s =>
        pickStr({ en: s.bodyEn, ms: s.bodyMs, id: s.bodyId, es: s.bodyEs }, lang)?.toLowerCase().includes(q) ||
        pickStr({ en: s.headingEn, ms: s.headingMs, id: s.headingId, es: s.headingEs }, lang)?.toLowerCase().includes(q) ||
        s.code?.toLowerCase().includes(q)
      );
      return title.includes(q) || pitch.includes(q) || body;
    });
  }, [search, lang]);

  const groupedChapters = useMemo(() => {
    return GUIDE_GROUPS.map((g) => ({
      group: g,
      items: chapters.filter((ch) => (ch.group || "reference") === g.id),
    })).filter((entry) => entry.items.length > 0);
  }, [chapters]);

  const selectedChapter = useMemo(() => {
    const found = chapters.find(ch => ch.id === selectedId);
    if (found) return found;
    return chapters[0] ?? null;
  }, [chapters, selectedId]);

  if (!visible) return null;

  const groupLabel = (g: (typeof GUIDE_GROUPS)[number]) =>
    baseLang === "ms" ? g.ms : baseLang === "id" ? g.idLabel : baseLang === "es" ? g.es : g.en;

  return (
    <div className="fixed inset-0 z-[500] bg-black/85 flex items-stretch justify-stretch" data-guide-popup>
      <div className="bg-[#18181b] flex flex-col w-full h-full">
        {/* Header — bahasa ikut Settings (butang tukar bahasa dalam Guide dibuang) */}
        <div className="px-3 py-2 border-b border-[#2c2c32] flex items-center justify-between bg-[#202024] shrink-0 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Lightbulb size={14} className="text-[#4a90e2] shrink-0" />
            <span className="text-xs font-bold text-white truncate">{t("guide.title")}</span>
            <span className="text-[10px] text-[#888] shrink-0 hidden sm:inline">
              · {chapters.length} {t("guide.chapter")}
            </span>
          </div>
          <button onClick={onClose} className="text-[#888] hover:text-white p-1 shrink-0" aria-label={t("common.close")}>
            <X size={16} />
          </button>
        </div>

        {/* Body split: grouped topic sidebar (left) + readable content (right) */}
        <div className="flex-1 flex overflow-hidden min-h-0">
          {/* ===== LEFT: Grouped sidebar ===== */}
          <div className="w-52 sm:w-64 shrink-0 border-r border-[#2c2c32] flex flex-col bg-[#141417]">
            <div className="p-2 border-b border-[#242429] shrink-0">
              <div className="relative">
                <Search size={11} className="absolute left-2 top-1/2 -translate-y-1/2 text-[#666]" />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder={t("guide.search_placeholder")}
                  className="w-full bg-[#0e0e11] border border-[#2f2f36] pl-6 pr-2 py-1 text-[11px] text-white placeholder-[#666] outline-none focus:border-[#4a90e2]"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto py-1.5 min-h-0" data-guide-sidebar>
              {groupedChapters.map(({ group, items }) => (
                <div key={group.id} className="mb-2.5" data-guide-group={group.id}>
                  <div className="px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-[#71717a]">
                    {groupLabel(group)}
                  </div>
                  {items.map((ch) => {
                    const isSelected = selectedChapter?.id === ch.id;
                    const title = pickStr({ en: ch.titleEn, ms: ch.titleMs, id: ch.titleId, es: ch.titleEs }, lang);
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        data-guide-chapter={ch.id}
                        onClick={() => setSelectedId(ch.id)}
                        className={`w-full text-left px-3 py-1.5 transition-colors border-l-2 ${
                          isSelected
                            ? "bg-[#4a90e2]/15 border-[#4a90e2] text-white font-semibold"
                            : "border-transparent text-[#a1a1aa] hover:bg-[#1f1f24] hover:text-white"
                        }`}
                      >
                        <span className="block text-[11px] leading-snug">{title}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
              {groupedChapters.length === 0 && (
                <div className="text-center text-[#777] text-[11px] py-6">{t("guide.no_result")}</div>
              )}
            </div>
          </div>

          {/* ===== RIGHT: Readable content ===== */}
          <div className="flex-1 overflow-y-auto min-w-0">
            {selectedChapter ? (
              <div className="p-4 sm:p-6 max-w-3xl mx-auto">
                <div className="mb-4 pb-3 border-b border-[#2c2c32]">
                  <h2 className="text-base sm:text-lg font-bold text-white leading-snug">
                    {pickStr({ en: selectedChapter.titleEn, ms: selectedChapter.titleMs, id: selectedChapter.titleId, es: selectedChapter.titleEs }, lang)}
                  </h2>
                  <p className="text-[12px] text-[#9ca3af] mt-1">
                    {pickStr({ en: selectedChapter.pitchEn, ms: selectedChapter.pitchMs, id: selectedChapter.pitchId, es: selectedChapter.pitchEs }, lang)}
                  </p>
                </div>

                <div className="space-y-5">
                  {selectedChapter.sections.map((section, i) => {
                    const heading = pickStr({ en: section.headingEn, ms: section.headingMs, id: section.headingId, es: section.headingEs }, lang);
                    const body = pickStr({ en: section.bodyEn, ms: section.bodyMs, id: section.bodyId, es: section.bodyEs }, lang);
                    const notes = pickArr({ en: section.notesEn, ms: section.notesMs, id: section.notesId, es: section.notesEs }, lang);
                    return (
                      <div key={i}>
                        {heading && (
                          <h3 className="text-[13px] font-bold text-[#e4e4e7] mb-1.5">{heading}</h3>
                        )}
                        {body && (
                          <div className="text-[12.5px] text-[#c8c8d0] leading-relaxed mb-2.5 whitespace-pre-wrap">{renderGuideText(body)}</div>
                        )}
                        {section.code && <GuideCodeBlock snippet={section.code} />}
                        {notes && notes.length > 0 && (
                          <div className="bg-[#1d222b] border-l-2 border-[#4a90e2] px-3 py-2 space-y-1">
                            {notes.map((n, ni) => (
                              <div key={ni} className="text-[11.5px] text-[#b9d4f7] leading-relaxed">• {renderGuideText(n)}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center h-full text-[#777] text-xs">
                {t("guide.select_chapter")}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-3 py-2 border-t border-[#2c2c32] bg-[#202024] flex justify-end items-center shrink-0">
          <button onClick={onClose} className="px-3.5 py-1 bg-[#2e2e36] hover:bg-[#3a3a44] border border-[#3f3f48] text-white text-[11px] font-semibold">
            {t("common.close")}
          </button>
        </div>
      </div>
    </div>
  );
};
