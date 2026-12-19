/**
 * guideRewrittenChapters.ts (v1.7.0) — rombakan isi & susunan topik Guide.
 *
 * Prinsip:
 *  - Bahasa Melayu santai tapi tepat & profesional (bukan terjemahan literal
 *    Inggeris atau gaya robot).
 *  - Setiap topik ikut pola jelas: "Untuk apa?" → "Cara buat di Editor" →
 *    "Contoh kod pendek" → "Tip / masalah biasa".
 *  - Wheel dan Collision Layer dikeluarkan daripada Bab 5 menjadi topik
 *    tersendiri di bawah kumpulan "Topik Khusus", bersama topik baharu Tilemap.
 */

export type GuideGroupId = "basics" | "gameplay" | "special" | "debug" | "reference";

export interface GuideSection {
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
}

export interface GuideChapter {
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
  sections: GuideSection[];
}

export const GUIDE_GROUPS: { id: GuideGroupId; ms: string; en: string; idLabel: string; es: string }[] = [
  { id: "basics", ms: "Mula Di Sini", en: "Getting Started", idLabel: "Mulai Di Sini", es: "Para Empezar" },
  { id: "gameplay", ms: "Gameplay & Kawalan", en: "Gameplay & Controls", idLabel: "Gameplay & Kontrol", es: "Jugabilidad y Controles" },
  { id: "special", ms: "Topik Khusus", en: "Special Topics", idLabel: "Topik Khusus", es: "Temas Especiales" },
  { id: "debug", ms: "Debug & Baiki Masalah", en: "Debugging", idLabel: "Debug & Perbaikan", es: "Depuración" },
  { id: "reference", ms: "Rujukan API", en: "API Reference", idLabel: "Referensi API", es: "Referencia API" },
];

/** Susunan kumpulan & tajuk kemas bagi semua bab dalam Guide. */
export const CHAPTER_META: Record<string, { group: GuideGroupId; order: number; titleMs?: string; titleEn?: string }> = {
  // Mula Di Sini
  "mental-model":       { group: "basics", order: 1 },
  "hierarchy-panel":    { group: "basics", order: 2, titleMs: "Panel Hierarchy & Susunan Objek", titleEn: "Hierarchy Panel & Object Tree" },
  "syntax-101":         { group: "basics", order: 3 },
  "variables":          { group: "basics", order: 4 },
  "object-model":       { group: "basics", order: 5 },
  "events":             { group: "basics", order: 6 },
  // Gameplay & Kawalan
  "movement-physics":   { group: "gameplay", order: 10 },
  "input":              { group: "gameplay", order: 11, titleMs: "Input — Sentuh, Keyboard & Joystick", titleEn: "Input — Touch, Keyboard & Joystick" },
  "wait-functions":     { group: "gameplay", order: 12, titleMs: "Tunggu (wait) & Fungsi Sendiri (def)", titleEn: "Delays (wait) & Functions (def)" },
  "spawn-destroy":      { group: "gameplay", order: 13, titleMs: "Cipta & Padam Objek", titleEn: "Spawn & Destroy Objects" },
  "animation":          { group: "gameplay", order: 14, titleMs: "Animasi Sprite", titleEn: "Sprite Animation" },
  "camera-text-storage":{ group: "gameplay", order: 15, titleMs: "Kamera, Teks & Simpan Data", titleEn: "Camera, Text & Save Data" },
  "text-styling":       { group: "gameplay", order: 16, titleMs: "Teks & Typewriter", titleEn: "Text & Typewriter" },
  "audio":              { group: "gameplay", order: 17, titleMs: "Bunyi & Muzik", titleEn: "Audio & Music" },
  "scene-management":   { group: "gameplay", order: 18, titleMs: "Tukar & Preload Scene", titleEn: "Scene Switching & Streaming" },
  // Topik Khusus (termasuk 2 topik baharu yang diminta: Wheel & Collision Layer + Tilemap)
  "wheel-suspension":   { group: "special", order: 20 },
  "collision-layers":   { group: "special", order: 21 },
  "tilemap":            { group: "special", order: 22 },
  "component-api":      { group: "special", order: 22.5, titleMs: "Component & UI Control API", titleEn: "Component & UI Control API" },
  "parallax-tutorial":  { group: "special", order: 23, titleMs: "Parallax (Latar Belakang Berlapis)", titleEn: "Parallax Backgrounds" },
  "joystick-tutorial":  { group: "special", order: 24, titleMs: "Joystick Sentuh (Mobile)", titleEn: "Touch Joystick (Mobile)" },
  "drawing-editor":     { group: "special", order: 25, titleMs: "Editor Lukisan", titleEn: "Drawing Editor" },
  "resolution":         { group: "special", order: 26, titleMs: "Resolusi Game (Landscape / Portrait)", titleEn: "Game Resolution (Landscape / Portrait)" },
  "ads":                { group: "special", order: 27, titleMs: "Iklan (Ads & AdMob)", titleEn: "Ads & AdMob" },
  // Debug
  "debugging":          { group: "debug", order: 30 },
  // Rujukan API
  "quick-reference":        { group: "reference", order: 40, titleMs: "Rujukan Pantas", titleEn: "Quick Reference" },
  "complete-live-api":      { group: "reference", order: 41, titleMs: "Semua Fungsi & Event (Auto-Sync)", titleEn: "All Functions & Events (Auto-Synced)" },
  "complete-properties":    { group: "reference", order: 42, titleMs: "Semua Property Objek & Component", titleEn: "All Object & Component Properties" },
  "advanced-hidden-syntax": { group: "reference", order: 43, titleMs: "Sintaks Lanjutan", titleEn: "Advanced Syntax" },
};

const code = (s: string) => s.trim();

/** Bab-bab yang ditulis semula dalam bahasa manusia + topik baharu Tilemap. */
export const REWRITTEN_CHAPTERS: Record<string, GuideChapter> = {
  "mental-model": {
    id: "mental-model",
    group: "basics",
    titleMs: "Cara Engine Ini Kerja",
    titleEn: "How This Engine Works",
    pitchMs: "Faham susunan game dalam 2 minit — dari Scene sampai ke kod yang jalan.",
    pitchEn: "Understand the engine structure in 2 minutes — from Scenes down to the code that runs.",
    sections: [
      {
        headingMs: "Susunan asas: Game → Scene → Objek → Component",
        headingEn: "The basic hierarchy: Game → Scene → Object → Component",
        bodyMs: "Bayangkan projek game macam sebuah buku. Setiap Scene ialah satu bab (contoh: Main Menu, Level 1, Game Over). Di dalam Scene ada Objek (pemain, musuh, lantai, butang). Untuk bagi objek buat kerja, awak tambah Component padanya — Sprite untuk gambar, Collision untuk kotak langgar, Rigidbody untuk fizik/graviti, dan Script untuk logik.",
        bodyEn: "Think of a game like a book. Each Scene is a page or level (Main Menu, Level 1, Game Over). Inside a Scene you place Objects (player, enemy, floor, buttons). To give an object behaviour, attach Components — Sprite for visuals, Collision for hitboxes, Rigidbody for physics/gravity, and Script for logic.",
        code: code(`
Game
  Scene: "Level 1"
    Object: "player"
      Component: sprite, collision, rigidbody, script
      Script:
        on run: ...
        on tick: ...
`),
      },
      {
        headingMs: "Parent & Child (Objek di dalam Objek)",
        headingEn: "Parent & Child objects",
        bodyMs: "Awak boleh seret satu objek masuk ke dalam objek lain di panel Hierarchy. Objek luar jadi Parent, yang di dalam jadi Child. Bila Parent bergerak, Child ikut sekali — contoh paling biasa ialah tayar sebagai anak kereta, atau bar nyawa di atas kepala musuh.",
        bodyEn: "You can drag one object onto another in the Hierarchy panel. The outer one is the Parent and the inner one is the Child. When the Parent moves, its Children follow — useful for car wheels, weapons, or HP bars above an enemy.",
        code: code(`
car            # Parent
  tire_front   # Child (moves with car)
  tire_back    # Child
`),
      },
      {
        headingMs: "Kod hanya jalan bila ada Event",
        headingEn: "Code only runs inside Events",
        bodyMs: "Engine ini guna gaya event. Maksudnya, awak tak tulis satu gelung `while True` besar untuk game. Sebaliknya awak pilih BILA kod patut jalan: `on run:` jalan sekali masa game mula, `on tick:` jalan setiap bingkai (~60 kali sesaat), dan `on collision_enter(...)` jalan masa dua objek mula berlanggar.",
        bodyEn: "Scripts are event-driven. Instead of writing your own main loop, you tell the engine WHEN code should run: `on run:` runs once at startup, `on tick:` runs every frame (~60 times/sec), and `on collision_enter(...)` runs when two objects touch.",
        code: code(`
on run:
    g.score = 0

on tick:
    if key_down("right"):
        velocity(vx=250)
`),
      },
    ],
  },

  "syntax-101": {
    id: "syntax-101",
    group: "basics",
    titleMs: "Asas Skrip (Syntax)",
    titleEn: "Script Basics (Syntax)",
    pitchMs: "Cara tulis skrip gaya Python yang ringkas — sama dalam mod Code dan Blockscript.",
    pitchEn: "Simple Python-like syntax — identical across Code mode and Blockscript.",
    sections: [
      {
        headingMs: "Jarak 4 ruang (Indent) menentukan isi blok",
        headingEn: "Indentation (4 spaces) defines a block",
        bodyMs: "Selepas tanda titik bertindih (`:`), baris di bawahnya mesti dijarakkan ke kanan (4 ruang / 1 Tab). Itulah cara engine tahu baris mana yang duduk di dalam `on tick:` atau `if`. Kalau jaraknya salah, engine akan tunjuk ralat sintaks.",
        bodyEn: "After a colon (`:`), indent the lines inside by 4 spaces (or 1 Tab). That is how the engine knows which lines belong inside `on tick:` or `if`. Wrong indentation causes a syntax error.",
        code: code(`
on tick:
    if g.score >= 10:
        print("You win!")
        load_scene("WinScene")
`),
      },
      {
        headingMs: "Komen, Nombor, Teks & True/False",
        headingEn: "Comments, Numbers, Text & Booleans",
        bodyMs: "Tanda `#` ialah nota untuk manusia — engine tak akan jalankan baris tu. Teks mesti duduk dalam petikan (`\"hello\"`), nombor tak perlu petikan (`10`, `3.5`), dan nilai betul/salah mesti huruf besar di depan (`True`, `False`).",
        bodyEn: "Anything after `#` is a note for humans and ignored by the engine. Wrap text in quotes (`\"hello\"`), write numbers bare (`10`, `3.5`), and capitalize booleans (`True`, `False`).",
        code: code(`
# This line is a comment
hp = 100
speed = 250.5
name = "Hero"
alive = True
items = ["sword", "shield"]
`),
      },
      {
        headingMs: "Perbandingan & Syarat (if / elif / else)",
        headingEn: "Comparisons & Conditions (if / elif / else)",
        bodyMs: "Untuk banding dua nilai, guna DUA tanda sama (`==`), bukan satu (`=`). Tanda satu `=` ialah untuk simpan nilai. Awak boleh gabung syarat dengan `and` / `or` (atau `&&` / `||`).",
        bodyEn: "Use double equals (`==`) to compare values — single `=` assigns a value. Combine conditions with `and` / `or` (or `&&` / `||`).",
        code: code(`
if hp <= 0:
    print("Game Over")
elif hp < 30:
    print("Low HP!")
else:
    print("Still strong")

if key_down("right") or key_down("D"):
    velocity(vx=250)
`),
      },
    ],
  },

  "variables": {
    id: "variables",
    group: "basics",
    titleMs: "Simpan Data (Variables)",
    titleEn: "Storing Data (Variables)",
    pitchMs: "Beza antara `g.` (kongsi semua objek), `l.` (objek ini saja), dan `self.props.`.",
    pitchEn: "The difference between `g.` (shared everywhere), `l.` (this object only), and `self.props.`.",
    sections: [
      {
        headingMs: "g.nama — Data Global (semua objek boleh baca & ubah)",
        headingEn: "g.name — Global (shared by every object)",
        bodyMs: "Guna `g.` untuk benda yang seluruh game perlu tahu — contohnya markah, duit syiling, atau status game tamat. Bila skrip syiling tambah `g.coins += 1`, skrip teks HUD boleh terus baca `g.coins` untuk tunjuk di skrin.",
        bodyEn: "Use `g.` for values the whole game shares — score, coins, game state. When a coin script does `g.coins += 1`, your HUD text script can immediately read `g.coins`.",
        code: code(`
on run:
    g.score = 0

on collision_enter("coin"):
    g.score += 10
    set_text_obj("ScoreText", "Score: " + str(g.score))
`),
      },
      {
        headingMs: "l.nama — Data Local (ingat dalam objek ini sahaja)",
        headingEn: "l.name — Local (belongs to this object only)",
        bodyMs: "Guna `l.` untuk data peribadi objek tu sendiri, contohnya nyawa musuh atau kiraan lompat. Kalau awak klon 10 musuh dengan `create()`, setiap musuh ada `l.hp` sendiri — pukul satu musuh tak kacau nyawa musuh lain.",
        bodyEn: "Use `l.` for data private to one object, such as an enemy's HP or jump count. If you clone 10 enemies with `create()`, each one keeps its own `l.hp`.",
        code: code(`
on load:
    l.hp = 3

on collision_enter("bullet"):
    l.hp -= 1
    if l.hp <= 0:
        destroy()
`),
      },
      {
        headingMs: "self.props.nama — Data yang objek lain boleh intai",
        headingEn: "self.props.name — Custom properties readable by other objects",
        bodyMs: "Sama macam `l.`, setiap objek ada salinan sendiri — bezanya, skrip objek lain boleh baca atau ubah nilai itu guna `get_property` / `set_property`.",
        bodyEn: "Like `l.`, each instance has its own copy — except other objects can also read or change it using `get_property` / `set_property`.",
        code: code(`
on load:
    self.props.damage = 25
`),
      },
    ],
  },

  "object-model": {
    id: "object-model",
    group: "basics",
    titleMs: "Akses Objek & Component",
    titleEn: "Working with Objects & Components",
    pitchMs: "Cara ubah posisi, saiz, warna, dan kawal objek lain dari dalam skrip.",
    pitchEn: "Read and change position, size, visibility, and target other objects from script.",
    sections: [
      {
        headingMs: "Ubah diri sendiri (`self`) atau objek lain ikut nama",
        headingEn: "Edit yourself (`self`) or another object by name",
        bodyMs: "Dalam skrip yang diletak pada sesuatu objek, `self` merujuk kepada objek itu sendiri. Untuk baca atau tukar posisi/putaran, awak boleh guna `self.x`, `self.y`, `self.rot`, atau panggil fungsi macam `transform(...)` dan `velocity(...)`. Untuk kawal objek lain, guna versi `_obj` dan masukkan namanya.",
        bodyEn: "Inside an object's script, `self` refers to that object. You can read/write `self.x`, `self.y`, `self.rot` directly or call helpers like `transform(...)` and `velocity(...)`. To control another object, use the `_obj` variant with its name.",
        code: code(`
on tick:
    self.rot += 2
    transform_obj("Door", y=-120)
    set_visible("HintText", False)
`),
      },
      {
        headingMs: "Tag (`#`) & Laluan Child (`parent.child`)",
        headingEn: "Tags (`#`) & Child paths (`parent.child`)",
        bodyMs: "Kalau banyak objek kongsi peranan sama (contohnya 20 musuh), bagi semua tag `enemy` dan guna `#enemy`. Untuk capai objek anak di dalam objek lain, sambung nama dengan titik seperti `car.tire_front`.",
        bodyEn: "When many objects share a role (like 20 enemies), tag them `enemy` and target `#enemy`. To reach a nested child object, join names with a dot such as `car.tire_front`.",
        code: code(`
on collision_enter("#enemy"):
    print("Hit an enemy!")

on run:
    set_text_obj("HUD.ScoreLabel", "0")
`),
      },
      {
        headingMs: "Tukar Sprite melalui Kod (`set_sprite` & `set_sprite_obj`)",
        headingEn: "Change Sprite from Code (`set_sprite` & `set_sprite_obj`)",
        bodyMs: "Untuk tukar gambar Sprite semasa game berjalan, muat naik gambar ke panel **Resources** dulu, kemudian panggil `set_sprite(\"nama_gambar\")` (tak perlu tulis `.png` pun boleh). Untuk tukar sprite objek lain, guna `set_sprite_obj(\"NamaObjek\", \"nama_gambar\")`. Awak juga boleh tukar warna, `tint`, `stretch`, dan `tile` dalam panggilan yang sama.",
        bodyEn: "To swap a Sprite image at runtime, upload the image to **Resources** first, then call `set_sprite(\"image_name\")` (file extension is optional). To change another object's sprite, use `set_sprite_obj(\"ObjectName\", \"image_name\")`. You can also change `color`, `tint`, `stretch`, and `tile` in the same call.",
        code: code(`
# Change this object's sprite image (by asset name in Resources)
on key("Space"):
    set_sprite("hero_jump.png")

# Extension is optional; tint/color/stretch/tile also work
on collision_enter("enemy"):
    set_sprite("hero_hurt", color="#ff4444", tint=True)
    wait(0.2)
    set_sprite("hero_idle", tint=False)

# Change another object's sprite by name
on obj_touch("down", "SwitchBtn"):
    set_sprite_obj("Door", "door_open.png")
`),
      },
    ],
  },

  "events": {
    id: "events",
    group: "basics",
    titleMs: "Event — Bila Kod Awak Jalan",
    titleEn: "Events — When Your Code Runs",
    pitchMs: "Senarai event utama: mula game, setiap bingkai, sentuhan, keyboard, dan perlanggaran.",
    pitchEn: "The main events: startup, every frame, touch, keyboard, and collisions.",
    sections: [
      {
        headingMs: "Event Kitaran Hidup (Lifecycle)",
        headingEn: "Lifecycle Events",
        bodyMs: "`on run:` jalan sekali bila scene bermula. `on load:` jalan bila objek itu muncul (termasuk klon yang dicipta dengan `create()`). `on tick:` jalan berterusan setiap bingkai (~60 kali sesaat) — letak kawalan pergerakan di sini.",
        bodyEn: "`on run:` runs once when the scene starts. `on load:` runs when an object enters the scene (including clones from `create()`). `on tick:` runs every frame (~60 times/sec) — put continuous movement here.",
        code: code(`
on run:
    g.speed = 250

on load:
    l.hp = 100

on tick:
    # runs every frame
    pass
`),
      },
      {
        headingMs: "Event Sentuhan, Keyboard & Perlanggaran",
        headingEn: "Touch, Keyboard & Collision Events",
        bodyMs: "Pilih event ikut apa yang pemain buat. Untuk butang di skrin, guna `on obj_touch(\"down\", \"NamaButang\"):`. Untuk kesan bila kena musuh atau syiling, guna `on collision_enter(\"NamaObjek\"):`.",
        bodyEn: "Pick the event matching the interaction. For on-screen buttons use `on obj_touch(\"down\", \"ButtonName\"):`. For hitting enemies or pickups use `on collision_enter(\"ObjectName\"):`.",
        code: code(`
on obj_touch("down", "BtnJump"):
    if is_grounded():
        velocity(vy=-650)

on key("Space"):
    if is_grounded():
        velocity(vy=-650)

on collision_enter("coin"):
    g.score += 1
    destroy_obj("coin")
`),
      },
    ],
  },

  "movement-physics": {
    id: "movement-physics",
    group: "gameplay",
    titleMs: "Gerakan & Fizik",
    titleEn: "Movement & Physics",
    pitchMs: "Cara gerakkan objek dengan Rigidbody, graviti, lompatan, dan daya (force).",
    pitchEn: "Move objects with Rigidbody, gravity, jumping, and forces.",
    sections: [
      {
        headingMs: "Tambah Rigidbody + Collision dulu",
        headingEn: "Add Rigidbody + Collision first",
        bodyMs: "Kalau nak objek jatuh ikut graviti dan melanggar lantai, tambah dua komponen di Properties: **Collision** (kotak/bulat/poligon) dan **Rigidbody**.\n• **Dynamic** = jatuh ikut graviti & boleh ditolak (pemain, kotak, kereta).\n• **Static** = tak bergerak langsung (lantai, dinding).\n• **Kinematic** = hanya bergerak bila skrip bagi halaju, tak jatuh graviti (platform bergerak).",
        bodyEn: "For gravity and solid collisions, attach **Collision** (box/circle/polygon) and **Rigidbody** in the Properties panel.\n• **Dynamic** = affected by gravity & pushes (player, crates, cars).\n• **Static** = never moves (floors, walls).\n• **Kinematic** = moves only via script velocity, ignores gravity (moving platforms).",
      },
      {
        headingMs: "Sistem koordinat: X kanan, Y KE BAWAH",
        headingEn: "Coordinate system: X right, Y DOWN",
        bodyMs: "Engine ni guna koordinat SKRIN, sama macam Scratch & Godot 2D: **X positif = kanan, Y positif = KE BAWAH**. Jadi **Y negatif = ke atas** (contoh: lompat → `vy = -650`), **Y positif = ke bawah** (jatuh). Objek di (100, 50) bermaksud 100px ke kanan dan 50px ke BAWAH dari pusat dunia. Rotasi positif = ikut arah jam (jam pusingan ke kanan). Ingat rule ni bila tulis `set_position()`, `velocity()`, `transform()` dan `create()` — semua ikut konvensyen sama.",
        bodyEn: "This engine uses SCREEN coordinates like Scratch & Godot 2D: **+X = right, +Y = DOWN**. So **negative Y = up** (jump → `vy = -650`) and **positive Y = down** (falling). Object at (100, 50) means 100px right and 50px DOWN from the world center. Positive rotation = clockwise. Apply this rule to `set_position()`, `velocity()`, `transform()` and `create()` — they all share the same convention.",
      },
      {
        headingMs: "Gerak & Lompat guna velocity() + is_grounded()",
        headingEn: "Move & Jump with velocity() + is_grounded()",
        bodyMs: "Dalam engine ini, paksi **Y menunjuk ke bawah** (nilai negatif = naik ke atas, nilai positif = turun ke bawah). Jadi untuk lompat, bagi `vy` negatif (contoh `-650`). Semak `is_grounded()` dulu supaya pemain tak boleh lompat di udara berkali-kali.",
        bodyEn: "In this engine **+Y points down** (negative = up, positive = down). To jump, give a negative `vy` like `-650`. Check `is_grounded()` first so the player can't mid-air jump infinitely.",
        code: code(`
on tick:
    if key_down("right"):
        velocity(vx=280)
    elif key_down("left"):
        velocity(vx=-280)
    else:
        velocity(vx=0)

on key("Space"):
    if is_grounded():
        velocity(vy=-650)
`),
      },
      {
        headingMs: "Tolakan daya (`apply_force`) & Graviti khas (`set_gravity`)",
        headingEn: "Forces (`apply_force`) & Per-object gravity (`set_gravity`)",
        bodyMs: "Kalau nak gerakan licin macam roket atau bola yang ada momentum, guna `apply_force(fx, fy)`. Untuk buat objek terapung atau jatuh perlahan (macam di bulan), tukar graviti objek dengan `set_gravity(0.3)` — `0` maksudnya langsung tiada graviti.",
        bodyEn: "For smooth momentum like rockets or balls, use `apply_force(fx, fy)`. To make an object float or fall slower (moon gravity), use `set_gravity(0.3)` — `0` disables gravity on that object.",
        code: code(`
on run:
    set_gravity(0.5)

on tick:
    if key_down("up"):
        apply_force(0, -1200)
`),
      },
    ],
  },

  // =========================================================================
  // TEKS & TYPEWRITER (v2.0.0 — gaya Godot RichTextLabel + TMPro)
  // =========================================================================
  "text-styling": {
    id: "text-styling",
    group: "gameplay",
    titleMs: "Teks & Typewriter",
    titleEn: "Text & Typewriter",
    pitchMs: "Objek Text (+ ADD → Text), BBCode ([color], [wave], [shake], [pause]), pra-susun tanpa lompat baris, dan 10 kesan typewriter.",
    pitchEn: "Text objects (+ ADD → Text), BBCode ([color], [wave], [shake], [pause]), zero-jump pre-layout, and 10 typewriter effects.",
    sections: [
      {
        headingMs: "1. Tambah objek Text (+ ADD → Text)",
        headingEn: "1. Add a Text object (+ ADD → Text)",
        bodyMs: "Klik **+ ADD → Text** untuk bina objek teks terus (tak perlu tambah Cube atau buang Sprite). Pilih objek Text itu dalam Hierarchy, kemudian laras di panel **Properties**:\n• **Align X** (`L / C / R / J`) & **Align Y** (`Top / Mid / Bot`).\n• **Wrap** (`Word Wrap`, `No Wrap`, `Clip`), **Line Height**, **Letter Spacing**.\n• **Visible Chars** (`-1` = tunjuk semua; `0..N` = tunjuk N huruf pertama **tanpa teks berganjak atau melompat baris** — seperti Godot `visible_characters`).\n• **BBCode** = tag yang membalut sebahagian teks. Contoh `[b]tebal[/b]`: `b` bermaksud *bold* dan `[/b]` menamatkan gaya tebal. `[color=#ffdf4d]emas[/color]` memberi warna kuning; `[wave]bergerak[/wave]` menggerakkan huruf. Buka bahagian **BBCode tags** dalam Properties untuk lihat semua tag dan maksudnya.\n• **Translation Key** ialah ID untuk cari ayat terjemahan mengikut bahasa pemain. Tambah ID yang sama dalam **Game Settings → Localization → Languages → Strings**. Contoh: key `dialog.greeting` boleh ada ayat BM dan ayat EN. Kalau terjemahan untuk bahasa pemain tiada, **Text Content** menjadi ayat gantian. Kalau awak cuma mahu satu bahasa, biarkan Translation Key kosong." ,
        bodyEn: "Click **+ ADD → Text** to create a dedicated text object. Select it in Hierarchy, then edit it in the **Properties** panel:\n• **Align X** (`L / C / R / J`) and **Align Y** (`Top / Mid / Bot`).\n• **Wrap** (`Word Wrap`, `No Wrap`, `Clip`), **Line Height**, and **Letter Spacing**.\n• **Visible Chars** (`-1` = show all; `0..N` = reveal the first N chars **without shifting text or jumping lines**, like Godot `visible_characters`).\n• **BBCode** means tags around part of your text. Example `[b]bold[/b]`: `b` starts bold and `[/b]` turns it off. `[color=#ffdf4d]gold[/color]` changes color; `[wave]moving[/wave]` animates letters. Open **BBCode tags** in Properties for a full list and explanations.\n• **Translation Key** is an ID used to look up text in the player's language. Add the same ID under **Game Settings → Localization → Languages → Strings**. Example: key `dialog.greeting` can have a Malay and an English translation. If the player's language has no translation for that key, **Text Content** is used instead. Leave Translation Key empty if you only need one language." ,
      },
      {
        headingMs: "2. Tag BBCode (warna, tebal, animasi & jeda dalam dialog)",
        headingEn: "2. BBCode tags (colors, styles, effects & inline pauses)",
        bodyMs: "BBCode ialah tag kecil yang membalut teks. Tag pembuka `[b]` mula gaya; tag penutup `[/b]` tamatkan gaya. Tag ini cuma mengubah rupa teks — bukan kod skrip. **Gaya:** `[b]tebal[/b]`, `[i]condong[/i]`, `[u]garis bawah[/u]`, `[color=#ffdf4d]kuning[/color]`, `[size=28]besar[/size]`. **Animasi huruf (berjalan semasa & selepas taip):** `[wave]berombak[/wave]`, `[shake]bergegar[/shake]`, `[rainbow]pelangi[/rainbow]`, `[pulse]berdenyut[/pulse]`. **Tag masa (ada kesan hanya semasa typewriter):** `[pause=0.5]` berhenti seketika 0.5 saat; `[speed=2.0]` taip 2 kali lebih laju daripada kelajuan semasa. Pastikan `Enable BBCode` dihidupkan dalam Properties." ,
        bodyEn: "BBCode is a small tag that wraps part of your text. An opening tag like `[b]` starts a style; the closing tag `[/b]` ends it. These tags change how text looks — they are not script code. **Styles:** `[b]bold[/b]`, `[i]italic[/i]`, `[u]underline[/u]`, `[color=#ffdf4d]gold[/color]`, `[size=28]big[/size]`. **Letter animations (keep animating after typing):** `[wave]...[/wave]`, `[shake]...[/shake]`, `[rainbow]...[/rainbow]`, `[pulse]...[/pulse]`. **Timing tags (only while typewriting):** `[pause=0.5]` waits half a second; `[speed=2.0]` types twice as fast. Make sure **Enable BBCode** is on in Properties." ,
        code: code(`
# If this script is attached to the Dialog Text object itself, type on self:
on run:
    text_write("Wait...[pause=0.5] [color=#ffdf4d][wave]Hero[/wave][/color] is [shake]here[/shake]!",
        cps=35,
        effect="fade_char",
        pause_punct=True,
        on_complete="g.dialog_done")

# If the script is on another object, pass the exact Text object's Hierarchy name:
text_write("Dialog", "Hello from another script!", cps=35, effect="char")

# Optional sound: upload a sound named blip to Resources first
text_write("Type sound", "Blip!", cps=35, sound="blip", sound_every=2)
`),
      },
      {
        headingMs: "3. 10 Kesan Typewriter (`effect=\"...\"`)",
        headingEn: "3. 10 Typewriter Effects (`effect=\"...\"`)",
        bodyMs: "Semua kesan pra-susun teks penuh dahulu supaya teks **tak lagi muncul dari tengah atau melompat turun baris**:\n• **`\"char\"`** — huruf demi huruf klasik.\n• **`\"fade_char\"`** — setiap huruf muncul *fade-in* lembut satu demi satu.\n• **`\"pop\"`** — setiap huruf melantun kecil bila muncul.\n• **`\"word\"`** — muncul perkataan demi perkataan.\n• **`\"line\"`** — muncul baris demi baris.\n• **`\"scramble\"`** — *hacker decode* (aksara rawak terkunci jadi teks sebenar).\n• **`\"glitch\"`** — 1–2 simbol rawak berkelip di hadapan.\n• **`\"reverse\"`** — muncul dari kanan ke kiri.\n• **`\"fade\"`** — seluruh teks *fade-in* serentak.\n• **`\"erase\"`** — padam huruf ke belakang sehingga kosong.",
        bodyEn: "Text is pre-laid out from frame 0 so words **never jump lines or creep from the center**:\n• **`\"char\"`** — classic letter-by-letter.\n• **`\"fade_char\"`** — smooth per-character fade-in.\n• **`\"pop\"`** — per-character scale bounce.\n• **`\"word\"`** — word-by-word reveal.\n• **`\"line\"`** — line-by-line reveal.\n• **`\"scramble\"`** — hacker decode effect.\n• **`\"glitch\"`** — flickering glitch chars ahead.\n• **`\"reverse\"`** — right-to-left reveal.\n• **`\"fade\"`** — whole-text opacity fade.\n• **`\"erase\"`** — backspaces down to empty.",
        code: code(`
on key("1"):
    text_write("Dialog", "Smooth fade per letter!", cps=40, effect="fade_char")

on key("2"):
    text_write("Dialog", "Bouncy pop text!", cps=30, effect="pop")

on key("3"):
    text_write("Dialog", "ACCESS GRANTED // 04", duration=1.6, effect="scramble")

on key("4"):
    text_write("Dialog", "Word by word reveal.", cps=25, effect="word")
`),
      },
      {
        headingMs: "4. Kawal dari Skrip (`set_text_visible`, `text_skip`, `is_text_writing`)",
        headingEn: "4. Script Controls (`set_text_visible`, `text_skip`, `is_text_writing`)",
        bodyMs: "Corak paling popular untuk dialog game: ketik sekali semasa tengah menaip → terus habiskan (`text_skip`), ketik kali kedua → masuk dialog seterusnya!",
        bodyEn: "Classic RPG dialogue pattern: tap once while typing to reveal the whole line (`text_skip`), tap again once finished to advance to the next line!",
        code: code(`
on screen_touch("down"):
    if is_text_writing("Dialog"):
        text_skip("Dialog")
    else:
        text_write("Dialog", "Next line of dialogue!", cps=35, effect="fade_char")

# Manual Godot-style character reveal:
on key("V"):
    set_text_visible("Dialog", chars=8)
    set_text_visible("Dialog", ratio=0.5)

# Pause / Resume / Style:
on key("P"):
    text_pause("Dialog")
    text_resume("Dialog")
    set_text_obj("ScoreText", "Score: " + str(g.score))
    style_text(color="#ffffff", font_size=24, align="left", shadow=True)
    set_text_opacity(1.0)
`),
      },
    ],
  },

  // =========================================================================
  // TOPIK KHUSUS #1 — TAYAR & SUSPENSI KERETA (WHEEL)
  // Dikeluarkan daripada Bab 5 jadi topik tersendiri + bahasa manusia!
  // =========================================================================
  "wheel-suspension": {
    id: "wheel-suspension",
    group: "special",
    titleMs: "Tayar & Suspensi Kereta (Wheel)",
    titleEn: "Car Wheels & Suspension (Wheel)",
    pitchMs: "Cara pasang tayar pada badan kereta, kunci arah X/Y, had min/max keras, dan kawal motor.",
    pitchEn: "Attach wheels to a car body, lock X/Y movement, set hard min/max limits, and drive the motor.",
    sections: [
      {
        headingMs: "1. Susun objek betul-betul: komponen Wheel duduk pada TAYAR",
        headingEn: "1. Correct setup: wheel component on the TIRE, not on the body",
        bodyMs: "Ini kesilapan paling kerap berlaku: komponen **Wheel** mesti diletakkan pada objek **TAYAR**, BUKAN pada badan kereta.\n\nLangkah setup di Editor:\n1. Badan kereta: tambah **Collision** + **Rigidbody (Dynamic)**.\n2. Tayar depan & belakang: jadikan **Child** (anak) kepada badan kereta di panel Hierarchy.\n3. Pada setiap tayar: tambah **Collision (Circle)** + **Rigidbody (Dynamic)** + **Wheel**.\n4. Biarkan **Target chassis = Parent (auto)** — tayar terus bersambung pada badan kereta tanpa perlu tulis satu baris kod pun.",
        bodyEn: "The most common mistake is putting the **Wheel** component on the car body — always put the wheel component on the TIRE, not on the body.\n\nEditor setup:\n1. Car body: add **Collision** + **Rigidbody (Dynamic)**.\n2. Front & back tires: make them **Children** of the car body in the Hierarchy.\n3. On each tire: add **Collision (Circle)** + **Rigidbody (Dynamic)** + **Wheel**.\n4. Leave **Target chassis = Parent (auto)** — the tire attaches automatically with zero code.",
        code: code(`
# Hierarchy layout:
#   car          -> Collision (box/polygon) + Rigidbody (Dynamic)
#     tire_front -> Collision (Circle) + Rigidbody (Dynamic) + Wheel
#     tire_back  -> Collision (Circle) + Rigidbody (Dynamic) + Wheel
`),
      },
      {
        headingMs: "2. Suis Move Y / Move X — arah mana tayar boleh gerak",
        headingEn: "2. Move Y / Move X — which way the wheel can move",
        bodyMs: "Di bahagian **Allowed movement** dalam komponen Wheel, ada dua suis yang ikut putaran badan kereta:\n• **Move Y (lalai ON):** benarkan tayar naik dan turun (suspensi). `min` negatif = naik ke atas, `max` positif = turun ke bawah.\n• **Move X (lalai OFF):** benarkan tayar gerak kiri dan kanan. Bila **OFF**, tayar dikunci ketat supaya tak lari ke depan/belakang.\n• Untuk kereta biasa: **Move Y ON, Move X OFF**.\n• Kalau dua-dua **OFF**, tayar terkunci di tempatnya dan hanya berpusing.\n• Kalau dua-dua **ON**, tayar bebas melantun dalam satu kotak min/max.",
        bodyEn: "Under **Allowed movement** on the Wheel component, two switches follow the car body's rotation:\n• **Move Y (ON by default):** lets the tire move up and down. Negative `min` = up, positive `max` = down.\n• **Move X (OFF by default):** lets the tire slide left and right. When **OFF**, the tire is locked horizontally.\n• Normal car tire: **Move Y ON, Move X OFF**.\n• Both **OFF**: locked on its axle (spins only). Both **ON**: free inside a min/max box.",
        code: code(`
# Script example (if you prefer code):
# Normal car tire — 4px up, 12px down, left/right locked:
wheel_joint("tire_front", "car", move_x=False, move_y=True, travel_min=-4, travel_max=12)
`),
      },
      {
        headingMs: "3. Had keras Min/Max & Panduan Hijau di Kanvas",
        headingEn: "3. Hard Min/Max limits & the Green Guide on Canvas",
        bodyMs: "Nombor `0` ialah kedudukan asal tayar yang awak letak di Editor. Had `min/max` ini ialah **had keras** — selepas setiap langkah fizik, tayar dipaksa kekal di dalam julat itu. Jadi walau kereta jatuh tinggi atau melantun kuat, tayar takkan terlepas keluar daripada had yang awak tetapkan.\n\nNak nampak tepat di mana had itu? Sentuh atau edit mana-mana medan dalam bahagian **Wheel** di Properties — panduan hijau akan muncul terus di kanvas (bulatan biru = `min`, jingga = `max`). Awak boleh seret petak kecil di hujungnya untuk laras had tanpa meneka. Panduan akan hilang balik bila awak sentuh benda lain supaya tak ganggu edit objek.",
        bodyEn: "`0` is where you placed the tire in the Editor. The `min/max` values are **hard limits** — clamped after every physics step, so even on huge drops or hard bounces the tire never leaves the range you set.\n\nTo see the exact range on the canvas, touch or edit any field inside the **Wheel** section in the Properties — a green guide appears (blue circle = `min`, orange = `max`) with draggable square handles. Touching anything else hides it again.",
      },
      {
        headingMs: "4. Stiffness (Hertz) & Damping — lembut atau keras?",
        headingEn: "4. Stiffness (Hertz) & Damping — soft or stiff?",
        bodyMs: "• **Stiffness (Hz / Hertz):** kekerasan spring suspensi. Nombor kecil (`2–3`) = spring lembut macam trak atau bot; nombor sederhana (`4–6`) = kereta biasa; nombor besar (`8–12`) = kereta lumba yang tegap. Kalau badan kereta berat dan nampak 'duduk' terus ke atas had min, naikkan Stiffness.\n• **Damping (`0` hingga `1`):** penyerap hentak (absorber). `0` = melantun-lantun tak berhenti; `0.5–0.7` = sedap untuk kereta biasa; `1.0` = mati terus tanpa lantun.",
        bodyEn: "• **Stiffness (Hertz):** how stiff the spring is. `2–3` = soft/bouncy truck, `4–6` = normal car, `8–12` = firm race car. If a heavy car sits compressed at the top limit, increase Stiffness.\n• **Damping (`0` to `1`):** shock absorber. `0` = endless bounce, `0.5–0.7` = balanced car feel, `1.0` = stops dead with no overshoot.",
      },
      {
        headingMs: "5. Gerakkan kereta dengan Motor (`set_wheel_motor`)",
        headingEn: "5. Driving the car (`set_wheel_motor` & `set_wheel_limits`)",
        bodyMs: "Setup suspensi buat di Properties, tapi gas/brek dikawal dari skrip dengan `set_wheel_motor(nama, speed, max_torque)`:\n• `speed` = kelajuan sasaran dalam `px/s` (positif = maju ke kanan, negatif = undur ke kiri, `0` = brek/berhenti).\n• `max_torque` = kekuatan pusingan tayar dalam **N·m** (biasanya `20–80`; `0` = lepas minyak / meluncur bebas).\n• Nak ubah had suspensi masa game tengah jalan (contoh: mod rendah / turbo)? Panggil `set_wheel_limits()`.",
        bodyEn: "Set up suspension in the Properties, then drive it from script using `set_wheel_motor(name, speed, max_torque)`:\n• `speed` = target ground speed in `px/s` (positive = right, negative = left, `0` = brake).\n• `max_torque` = motor strength in **N·m** (typically `20–80`; `0` = coast freely).\n• Need to change suspension limits mid-game? Call `set_wheel_limits()`.",
        code: code(`
on tick:
    if key_down("right"):
        set_wheel_motor("tire_front", speed=400, max_torque=50)
        set_wheel_motor("tire_back", speed=400, max_torque=50)
    elif key_down("left"):
        set_wheel_motor("tire_front", speed=-300, max_torque=50)
        set_wheel_motor("tire_back", speed=-300, max_torque=50)
    else:
        # Coast freely
        set_wheel_motor("tire_front", speed=0, max_torque=0)
        set_wheel_motor("tire_back", speed=0, max_torque=0)

on key("Shift"):
    set_wheel_limits("tire_front", min=-2, max=6)
`),
      },
      {
        headingMs: "6. Tip Debug & Masalah Biasa",
        headingEn: "6. Debugging Tips & Common Issues",
        bodyMs: "• **Tayar jatuh lebih laju daripada kereta?** Dah dibaiki — tayar yang bersambung automatik ikut graviti badan kereta dan had keras mengepit posisi tayar setiap langkah fizik.\n• **Nak sahkan dalam Debug Run:** buka **Settings → Debug Visualisation → Wheel Limits & Links (tire → car)** untuk lihat trek hijau + label `tayar → kereta` secara langsung semasa main.\n• **Paksi lama (`axis_x` / `axis_y`):** masih disokong untuk skrip lama, tapi untuk projek baharu guna `move_x` / `move_y`.",
        bodyEn: "• **Tire falling faster than the car?** Fixed — attached wheels inherit the chassis gravity scale and hard limits clamp the tire on every physics step.\n• **Verify live in Debug Run:** turn on **Settings → Debug Visualisation → Wheel Limits & Links (tire → car)** to see the live track and link label.\n• **Legacy `axis_x` / `axis_y`:** still supported for older scripts, but prefer `move_x` / `move_y` in new projects.",
      },
    ],
  },

  // =========================================================================
  // TOPIK KHUSUS #2 — COLLISION LAYER & MASK
  // Dikeluarkan daripada Bab 5 jadi topik tersendiri + bahasa manusia!
  // =========================================================================
  "collision-layers": {
    id: "collision-layers",
    group: "special",
    titleMs: "Collision Layer & Mask",
    titleEn: "Collision Layers & Masks",
    pitchMs: "Tentukan siapa boleh langgar siapa — contoh: peluru pemain tak kena pemain, hantu tembus dinding.",
    pitchEn: "Control who collides with whom — e.g. player bullets ignore the player, ghosts pass through walls.",
    sections: [
      {
        headingMs: "1. Konsep mudah (2 soalan saja)",
        headingEn: "1. Simple concept (just 2 questions)",
        bodyMs: "Setiap objek ber-Collision (Box, Circle, atau Polygon) ada dua tetapan:\n• **Layer (Saya kumpulan mana?):** pilih satu nombor kumpulan dari `1` sampai `32`.\n• **Mask (Saya nak langgar kumpulan mana?):** tanda kumpulan mana yang objek ini boleh berlanggar.\n\n**Syarat mudah:** Objek A dan B hanya akan berlanggar kalau **A tanda kumpulan B** DAN **B tanda kumpulan A**. Kalau salah satu tak tanda, mereka terus menembusi satu sama lain.",
        bodyEn: "Every object with a Collision component (Box, Circle, or Polygon) has two settings:\n• **Layer (Which group am I in?):** pick a group number from `1` to `32`.\n• **Mask (Which groups do I collide with?):** tick the groups this object should hit.\n\n**Simple rule:** Object A and Object B only collide if **A's mask includes B's layer** AND **B's mask includes A's layer**. Otherwise they pass straight through each other.",
      },
      {
        headingMs: "2. Cara set di Properties (paling senang — klik saja)",
        headingEn: "2. Setting it in the Properties (just click)",
        bodyMs: "1. Pilih objek di Hierarchy.\n2. Buka komponen **Collision** di panel kanan.\n3. Klik nombor pada **Layer** untuk pilih kumpulan objek ini.\n4. Klik kotak-kotak pada **Mask** untuk tanda kumpulan mana yang ia boleh langgar (lalai: semua ditanda).",
        bodyEn: "1. Select the object in the Hierarchy.\n2. Expand its **Collision** component in the right panel.\n3. Click a number under **Layer** for this object's group.\n4. Toggle the boxes under **Mask** for every group it should collide with (all enabled by default).",
      },
      {
        headingMs: "3. Contoh susunan kumpulan dalam game sebenar",
        headingEn: "3. Real game example setup",
        bodyMs: "Katakan awak buat game tembak-menembak:\n• **Layer 1 = Lantai & Dinding** → Mask: semua.\n• **Layer 2 = Pemain** → Mask: Lantai (1) + Musuh (3). *(Tak tanda Peluru Pemain 4 supaya tak tertembak diri sendiri!)*\n• **Layer 3 = Musuh** → Mask: Lantai (1) + Pemain (2) + Peluru Pemain (4).\n• **Layer 4 = Peluru Pemain** → Mask: Lantai (1) + Musuh (3).\n\nHasilnya: peluru pemain keluar dari badan pemain tanpa tersangkut, tapi terus kena musuh dan dinding!",
        bodyEn: "Example for a shooter game:\n• **Layer 1 = Walls & Ground** → Mask: all.\n• **Layer 2 = Player** → Mask: Walls (1) + Enemies (3). *(Ignores Player Bullets 4!)*\n• **Layer 3 = Enemies** → Mask: Walls (1) + Player (2) + Player Bullets (4).\n• **Layer 4 = Player Bullets** → Mask: Walls (1) + Enemies (3).\n\nResult: bullets leave the player cleanly without colliding, yet hit walls and enemies.",
      },
      {
        headingMs: "4. Tukar semasa game berjalan (guna Skrip)",
        headingEn: "4. Changing layers at runtime (Script)",
        bodyMs: "Kalau nak buat kuasa sementara macam **kebal (invincible)** atau **mod hantu tembus dinding**, awak boleh tukar layer/mask dalam skrip. Dalam skrip, `mask` ialah jumlah nilai bit setiap layer (`layer 1 = 1`, `layer 2 = 2`, `layer 3 = 4`, `layer 4 = 8` — contoh nak langgar layer 1 & 3 saja: `1 + 4 = 5`).",
        bodyEn: "For temporary powers like **invincibility** or **ghost mode**, change layers from script. In script, `mask` is the bitmask sum (`layer 1 = 1`, `layer 2 = 2`, `layer 3 = 4`, `layer 4 = 8` — e.g. layers 1 + 3 = `5`).",
        code: code(`
# Ghost mode: collide only with ground (layer 1), ignore enemies (layer 3)
on key("G"):
    set_collision_layer("player", layer=2, mask=1)
    wait(3)
    # Restore (ground 1 + enemies 3 -> 1 + 4 = 5)
    set_collision_layer("player", layer=2, mask=5)

# Read current layer & mask:
cur_layer = get_collision_layer("player")
cur_mask = get_collision_mask("player")
`),
      },
    ],
  },

  // =========================================================================
  // TOPIK KHUSUS #3 — TILEMAP (BARU!)
  // =========================================================================
  "tilemap": {
    id: "tilemap",
    group: "special",
    titleMs: "Tilemap — Lukis Peta & Level",
    titleEn: "Tilemap — Paint Levels & Maps",
    pitchMs: "Bina level besar dengan pantas daripada satu gambar tileset — siap Patterns, Autotile, Animasi & Collision cerun.",
    pitchEn: "Build large levels fast from a tileset image — with Patterns, Autotile, Animations & slope collisions.",
    sections: [
      {
        headingMs: "1. Buat objek Tilemap & pilih Tileset",
        headingEn: "1. Create a Tilemap & pick a Tileset",
        bodyMs: "1. Tekan **+ ADD → Tilemap**. Satu objek Tilemap = satu lapisan (nak lapisan latar, tanah, dan hiasan depan? Tambah 3 objek Tilemap dan susun ikut nilai **Z**).\n2. Di panel kanan, klik **Choose tileset image** dan pilih gambar petak awak.\n3. Tetapkan **Tile size in the image** (saiz satu petak dalam gambar asal, contoh `16×16`) dan **Cell size in the game** (saiz yang dilukis dalam game, contoh `32×32`).\n4. Tekan **Paint tiles** — panel kanan akan sorok automatik supaya kanvas luas (awak bebas tekan **Show Panel** semula bila-bila masa).",
        bodyEn: "1. Click **+ ADD → Tilemap**. One Tilemap object = one layer (add multiple Tilemaps and order by **Z** for background, ground, and foreground).\n2. In the right panel, click **Choose tileset image**.\n3. Set **Tile size in the image** (source grid size, e.g. `16×16`) and **Cell size in the game** (world grid size, e.g. `32×32`).\n4. Click **Paint tiles** — the right panel auto-hides for more canvas room (tap **Show Panel** anytime to reopen it).",
      },
      {
        headingMs: "2. Alat lukis & Kawalan Skrin Sentuh",
        headingEn: "2. Painting tools & Touchscreen controls",
        bodyMs: "• **Brush:** cat satu petak, atau seret beberapa petak pada tileset untuk cap sekali gus.\n• **Rect:** seret untuk isi segi empat besar.\n• **Fill:** isi baldi kawasan bersambung.\n• **Pipet:** ketik petak di kanvas untuk salin petak (termasuk arah pusing/terbalik).\n• **Erase:** padam cara **Single**, **Rect** (segi empat), atau **Bucket**.\n• **Pusing & Terbalik (`0°`, `H`, `V`):** pusing 90° atau terbalikkan petak/corak sebelum cap.\n• **Skrin sentuh:** 1 jari = lukis, 2 jari = zoom & gerak kanvas tanpa melukis petak sesat. Tepi kanan & atas palette boleh diseret untuk ubah saiz.",
        bodyEn: "• **Brush:** paint a single tile, or drag across the tileset for a multi-tile stamp.\n• **Rect:** drag to fill a rectangle.\n• **Fill:** bucket flood-fill a connected region.\n• **Pipet:** tap any painted tile on canvas to pick it (with its rotation/flip).\n• **Erase:** erase in **Single**, **Rect** (rectangle), or **Bucket** mode.\n• **Rotate & Flip (`0°`, `H`, `V`):** rotate 90° or flip tiles/patterns before stamping.\n• **Touchscreen:** 1 finger paints, 2 fingers zoom & pan without stray strokes. Drag the right/top edge of the palette to resize it.",
      },
      {
        headingMs: "3. Patterns, Autotile 3×3 & Petak Beranimasi",
        headingEn: "3. Patterns, 3×3 Autotile & Animated Tiles",
        bodyMs: "• **Patterns:** tukar ke tab **Patterns** → tekan **+** → seret pilih berbilang petak pada tileset (contoh: pokok 2×3 atau rumah 4×3) → tekan **Done**. Lepas tu ketik corak itu untuk cap berulang kali.\n• **Autotile (`Auto`):** tekan **+ 3×3 Terrain** → ketik bucu kiri-atas blok 3×3 tanah awak → **Done**. Masa melukis atau memadam, bucu dan tepi tanah bertukar automatik!\n• **Animasi (`Anim`):** pilih alat **Anim** → ketik 2 atau lebih petak mengikut urutan bingkai (contoh: air mengalir) → tetapkan FPS → **Save**.",
        bodyEn: "• **Patterns:** switch to the **Patterns** tab → click **+** → drag across multiple tiles in the tileset (e.g. a 2×3 tree) → **Done**. Tap a saved pattern to stamp it.\n• **Autotile (`Auto`):** click **+ 3×3 Terrain** → tap the top-left of a 3×3 terrain block → **Done**. Painting and erasing automatically picks corners and edges.\n• **Animated tiles (`Anim`):** choose **Anim** → tap 2+ tiles in frame order (e.g. water) → set FPS → **Save**.",
      },
      {
        headingMs: "4. Collision Petak & Cerun",
        headingEn: "4. Tile Collision & Slopes",
        bodyMs: "Collision diset pada **petak dalam tileset**, bukan satu-satu di peta. Pilih alat **Coll** dan ketik petak pada tileset untuk kitar bentuknya: **tiada → pejal → cerun ◢ → cerun ◣**.\n\nEngine akan gabungkan petak pejal yang bersebelahan menjadi satu segi empat besar secara automatik — jadi pemain atau tayar kereta boleh meluncur licin tanpa tersangkut di sambungan petak. Cerun yang awak pusing/terbalik juga ikut berpusing dalam fizik.",
        bodyEn: "Collision is set per **tile in the tileset**, not per cell. Pick **Coll** and tap tiles in the tileset to cycle: **none → solid → slope ◢ → slope ◣**.\n\nAdjacent solid tiles are automatically merged into large rectangles so players and wheels glide cleanly with no seam snags. Flipped/rotated slopes also adapt their physics shape automatically.",
      },
    ],
  },

  // =========================================================================
  // DEBUG RUN & KESAN RALAT
  // =========================================================================
  "debugging": {
    id: "debugging",
    group: "debug",
    titleMs: "Debug Run & Cara Kesan Ralat",
    titleEn: "Debug Run & Finding Bugs",
    pitchMs: "Cara baca ralat dalam Debug Console, pantau nilai secara langsung, dan faham garisan debug.",
    pitchEn: "Read errors cleanly in Debug Run, watch live values, and use debug overlays.",
    sections: [
      {
        headingMs: "Beza RUN vs DEBUG RUN",
        headingEn: "RUN vs DEBUG RUN",
        bodyMs: "• **RUN:** main game betul-betul macam versi export / APK (bersih, tiada garisan debug atau konsol).\n• **DEBUG RUN:** buka konsol di kiri atas + garisan collision kuning. Kalau ada ralat dalam skrip, kad **ERR** (merah) atau **WARN** (kuning) terus muncul dengan teks jelas. Tekan ikon **Wide** untuk lebarkan konsol kalau mesej panjang, atau **Copy** untuk salin ralat.",
        bodyEn: "• **RUN:** plays the exact export/APK bundle with no debug overlays.\n• **DEBUG RUN:** opens the top-left console and yellow collision outlines. Script problems appear as clear **ERR** / **WARN** entries with full word-wrap, a **Wide** button for long messages, and one-tap **Copy**.",
      },
      {
        headingMs: "Pantau nilai setiap frame dengan print_debug()",
        headingEn: "Watch live values with print_debug()",
        bodyMs: "Kalau nak tengok nilai yang selalu berubah (contoh: kelajuan, posisi, nyawa), jangan guna `print()` dalam `on tick:` sebab konsol akan penuh beribu baris. Guna `print_debug(label, nilai)` — ia kemas kini satu baris tetap di tab **Watch**.",
        bodyEn: "To inspect values that change every frame (speed, position, HP), avoid spamming `print()` inside `on tick:`. Use `print_debug(label, value)` instead — it updates a single live row under the **Watch** tab.",
        code: code(`
on tick:
    print_debug("vx", get_velocity_x())
    print_debug("grounded", is_grounded())

on collision_enter("goal"):
    print("Reached goal! Score =", g.score)
`),
      },
      {
        headingMs: "Suis paparan debug di Settings",
        headingEn: "Debug Visualisation toggles in Settings",
        bodyMs: "Buka **Menu Projek → Settings → Debug Visualisation** untuk hidup/matikan:\n• **World Origin Axes** — paksi tengah dunia `(0,0)`.\n• **Camera Frame** — bingkai kawasan kamera.\n• **Wheel Limits & Links (tire → car)** — panduan had tayar & nama sambungan.",
        bodyEn: "Open **Project Menu → Settings → Debug Visualisation** to toggle:\n• **World Origin Axes** — world `(0,0)` axes.\n• **Camera Frame** — camera viewport bounds.\n• **Wheel Limits & Links (tire → car)** — live wheel travel track & link labels.",
      },
    ],
  },

  "component-api": {
    id: "component-api",
    group: "special",
    titleMs: "Component & UI Control API",
    titleEn: "Component & UI Control API",
    pitchMs: "Kawal 100% property component dan UI Control melalui kod — gaya sama macam transform(). Semua kwargs dibaca dari registry skema, jadi property baharu automatik boleh dikawal.",
    pitchEn: "Control 100% of component and UI Control properties from code — same style as transform(). All kwargs come from the schema registry, so future properties are automatically scriptable.",
    sections: [
      {
        headingMs: "1. Gaya transform() untuk semua component",
        headingEn: "The transform() style for every component",
        bodyMs: "Setiap component ada fungsi keluarga sendiri, ikut corak yang sama dengan `transform()`:\n• `sprite(...)` untuk diri sendiri, `sprite_obj(\"nama\", ...)` untuk objek lain.\n• Semua kwargs boleh dicampur — hanya yang awak beri yang berubah.\n• Component yang TAK WUJUD dicipta automatik (macam set_text).\n• Fungsi lama (set_sprite, style_text, set_rigidbody, set_collision, set_text) kekal berfungsi.",
        bodyEn: "Every component gets its own function family, same pattern as `transform()`:\n• `sprite(...)` for self, `sprite_obj(\"name\", ...)` for another object.\n• Mix any kwargs — only what you pass changes.\n• A MISSING component is auto-created (like set_text).\n• Legacy functions (set_sprite, style_text, set_rigidbody, set_collision, set_text) keep working.",
        code: code(`
# SPRITE — color, image, tint, stretch, tile
sprite(color="#ff0000", image="hero.png", tint="#8cf", stretch=False, tile=True, tile_scale=2)
sprite_obj("player", color="#ff0000")

# RIGIDBODY — fizik
rigidbody(mass=2, gravity=1, bodyType="dynamic", sensorType="solid", freezeRotation=False, restitution=0.5, friction=0.3)
rigidbody_obj("crate", mass=5)

# COLLISION — bentuk langgar
collision(shape="box", width=50, height=20, offsetX=0, offsetY=0, layer=1, mask=65535)
collision_obj("wall", "circle", width=30)   # shape boleh jadi positional

# TEXT — semua property teks
text(value="Hello", color="#fff", size=24, font="Arial", align="center", valign="middle", wrap="wrap", line_height=1.25, letter_spacing=0, shadow=True, outline=2, outline_color="#000", bbcode=True, visible_chars=-1, opacity=1)
text_obj("labelNama", value=g.player_name, size=18)

# ANIMATION
animation(clip="walk", autoplay=True, loop=True, speed=1, fps=12, playing=True)
animation_obj("player", clip="idle", loop=True)
`),
      },
      {
        headingMs: "2. UI Control — 100% property dari Properties panel",
        headingEn: "UI Control — 100% of the Properties panel",
        bodyMs: "Objek UI Control (toggle, text input, dropdown, tab, tooltip) kini BOLEH dikawal penuh melalui kod. Nama kwargs SAMA dengan field dalam panel Properties. Objek tanpa UI control akan dapat config lalai automatik.",
        bodyEn: "UI Control objects (toggle, text input, dropdown, tab, tooltip) are now fully scriptable. Kwargs names MATCH the Properties panel fields. Objects without a UI control get a default config automatically.",
        code: code(`
ui_control(label="Music", value=True, cornerRadius=12, accentColor="#7c6cff")
ui_control_obj("btnStart", label="GO", fontSize=32, backgroundColor="#1e1e2e")
ui_control_by_id("abc123", opacity=0.5)

# Senarai penuh property (kwargs = nama field Properties):
#   self.uiControl.kind            toggle/text_input/dropdown/tab/tooltip
#   self.uiControl.label           self.uiControl.value
#   self.uiControl.placeholder     self.uiControl.placeholderColor
#   self.uiControl.menuBackgroundColor   self.uiControl.menuTextColor
#   self.uiControl.options         self.uiControl.targetObjectId
#   self.uiControl.disabled        self.uiControl.backgroundColor
#   self.uiControl.textColor       self.uiControl.borderColor
#   self.uiControl.borderWidth     self.uiControl.cornerRadius
#   self.uiControl.padding         self.uiControl.fontFamily
#   self.uiControl.fontSize        self.uiControl.fontWeight
#   self.uiControl.textAlign       self.uiControl.contentGap
#   self.uiControl.toggleWidth     self.uiControl.toggleHeight
#   self.uiControl.toggleKnobSize  self.uiControl.toggleRadius
#   self.uiControl.toggleInset     self.uiControl.knobColor
#   self.uiControl.tabIndicatorSize  self.uiControl.opacity
#   self.uiControl.hoverColor      self.uiControl.activeColor
#   self.uiControl.disabledColor   self.uiControl.accentColor

# Nilai semasa — baca & tulis:
if ui_value("btnMusic") == True:
    play_sound("music", 1.0)
set_ui_value("btnMusic", False)
set_ui_value(True)          # self
`),
      },
      {
        headingMs: "3. Events UI — aliran text input > enter",
        headingEn: "UI events — the text input > enter flow",
        bodyMs: "Empat event baharu untuk UI Control: `ui_change` (nilai berubah), `ui_submit` (text input ditekan Enter/Done), `ui_focus` dan `ui_blur`. Filter ialah NAMA objek control. Gunakan `close_keyboard()` untuk tutup keyboard device. Globals `ui_control_name` dan `ui_control_value` memberi control yang mencetuskan event.",
        bodyEn: "Four new UI events: `ui_change` (value changed), `ui_submit` (text input Enter/Done), `ui_focus` and `ui_blur`. The filter is the control OBJECT NAME. Use `close_keyboard()` to dismiss the device keyboard. Globals `ui_control_name` and `ui_control_value` tell you which control fired.",
        code: code(`
on ui_change("button"):
    if ui_value("button") == True:
        play_sound("music", 1.0)
    else:
        stop_sound("music")

on ui_submit("input"):
    nama = ui_value("input")
    set_text_obj("labelNama", nama)
    set_ui_value("input", "")         # clear
    close_keyboard()                  # tutup keyboard device

on ui_focus("input"):
    ui_control_obj("input", borderColor="#7c6cff")

on ui_blur("input"):
    ui_control_obj("input", borderColor="#444444")
`),
      },
      {
        headingMs: "4. Component lifecycle — add / delete / check",
        headingEn: "Component lifecycle — add / delete / check",
        bodyMs: "Script kini boleh tambah, padam dan semak component secara runtime:\n• `add_component(target, jenis, kwargs...)` — idempotent: kalau component dah ada, ia di-adjust sahaja. Jenis: sprite, rigidbody, collision, text, animation, wheel, ui.\n• `remove_component(target, jenis)` — padam component pertama jenis itu.\n• `has_component`, `component_obj`, `component_count` untuk semak.\n• `component_obj` pulang None kalau tiada — sesuai untuk check `if c != None:`. Perubahan runtime adalah SEMENTARA — kembali seperti asal bila Stop.",
        bodyEn: "Scripts can now add, remove and inspect components at runtime:\n• `add_component(target, type, kwargs...)` — idempotent: an existing component is adjusted, not duplicated. Types: sprite, rigidbody, collision, text, animation, wheel, ui.\n• `remove_component(target, type)` — removes the first component of that type.\n• `has_component`, `component_obj`, `component_count` for checks.\n• `component_obj` returns None when missing — great for `if c != None:` checks. Runtime changes are TEMPORARY — the editor scene is restored on Stop.",
        code: code(`
add_component("player", "rigidbody", mass=2)
add_component("enemy", "collision", shape="box", width=40)
add_component("hud", "text", value="HP: 3", size=20)
add_component("cube", "sprite", color="#ff0000")
add_component("panel", "ui", backgroundColor="#222222")   # uiControl

if has_component("player", "collision") == False:
    add_component("player", "collision", shape="circle", width=30)

c = component_obj("player", "collision")
if c != None:
    set(c, width=120, height=40)
    w = get(c, "width")

remove_component("player", "rigidbody")
print(component_count("player"))
`),
      },
      {
        headingMs: "5. Property baharu automatik boleh dikawal",
        headingEn: "New properties are automatically scriptable",
        bodyMs: "Semua kwargs di atas dibaca dari REGISTRY SKEMA (scriptApiRegistry.ts) — sumber kebenaran yang sama dengan panel Properties. Bila pembangun projek tambah ciri baharu pada component/UI Control, cukup daftarkan sekali dalam PROPERTY_GROUPS — syntax, autocomplete dan guide hidup sendiri; test coverage akan gagal kalau tertinggal. Path generik turut divalidasi: typo macam `set_property(\"player\", \"collsion.width\", 10)` kini beri amaran dengan cadangan, bukan cipta data sampah secara senyap.",
        bodyEn: "All kwargs above are read from the SCHEMA REGISTRY (scriptApiRegistry.ts) — the same source of truth as the Properties panel. When a maintainer adds a new component/UI feature, one PROPERTY_GROUPS entry lights up the syntax, autocomplete and guide; the coverage test fails if it is missed. Generic paths are validated too: typos like `set_property(\"player\", \"collsion.width\", 10)` now warn with a suggestion instead of silently creating junk data.",
        code: code(`
# Generic paths — kini divalidasi lawan registry:
set_property("player", "uiControl.cornerRadius", 8)
set_property("player", "transform.visible", False)
set_property("player", "sprite.tileScale", 2)
baca = get_property("btnStart", "uiControl.value")

# Property lain-lain component (contoh penuh):
#   self.transform.visible    self.sprite.tint      self.sprite.tile
#   self.sprite.tileScale     self.sprite.tileOffsetX   self.sprite.tileOffsetY
#   self.rigidbody.mass       self.rigidbody.freezeRotation
#   self.rigidbody.restitution  self.rigidbody.friction
#   self.collision.layer      self.collision.mask
#   self.text.valign          self.text.wrap        self.text.lineHeight
#   self.text.letterSpacing   self.text.bbcode      self.text.visibleChars
#   self.text.opacity         self.animation.frames
#   self.sprite.assetUrl      self.sprite.stretch   self.sprite.color
#   self.rigidbody.gravity    self.rigidbody.bodyType  self.rigidbody.sensorType
#   self.collision.collisionType  self.collision.width  self.collision.height
#   self.collision.offsetX    self.collision.offsetY   self.collision.points
#   self.text.text            self.text.color       self.text.fontSize
#   self.text.fontFamily      self.text.align       self.text.shadow
#   self.text.outlineWidth    self.text.outlineColor
#   self.animation.clipId     self.animation.autoplay  self.animation.playing
#   self.animation.loop       self.animation.speed  self.animation.fps
#   self.position.x           self.position.y       self.scale.x
#   self.size.y               self.velocity.vx      self.velocity.vy
#   self.velocity.vrot        self.props.hp         self.props.damage
#   self.props.item_id        self.transform.x      self.transform.y
#   self.transform.sX         self.transform.sY     self.transform.rot
#   self.transform.opacity    self.transform.z      self.transform.ui
#   self.transform.anchor
`),
      },
    ],
  },
};
