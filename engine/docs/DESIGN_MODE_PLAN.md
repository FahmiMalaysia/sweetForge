# DESIGN MODE — Pelan Fasa 1 (Blueprint)

> Status: **PLAN — belum dilaksanakan.** Tunggu keputusan user (rujuk Seksyen 10).
> Prinsip utama user: *"ni bukan perubahan engine, tapi ni adalah benda yang baharu."*

---

## 1. Matlamat & Prinsip

Design Mode ialah **sistem baharu yang berasingan** di dalam editor SweetForge — bukan
pengubahsuaian enjin sedia ada:

- Data model sendiri (`uiDesign` doc + `DesignLayer`) — **tiada campur** dengan
  `objects`/`transform.visible` enjin.
- Renderer sendiri (pass canvas berasingan bila mode aktif).
- Panel sendiri (LAYERS menggantikan Hierarchy; Properties dapat seksyen style).
- Kalau buang Design Mode sepenuhnya, enjin sedia ada **tiada perubahan langsung**.
- Fasa 1 **tidak sentuh Run/Debug Run/Export** — hasil game kekal 1:1 seperti sekarang.

Tujuan jangka panjang: asas untuk **sistem design UI lebih kompleks** dan
**sistem animasi** (Fasa 3, gaya UMG Widget Animations).

---

## 2. Rujukan engine — apa diambil, apa ditinggalkan

| Engine | Yang diambil | Yang DITINGGALKAN (jangan tiru 100%) |
| --- | --- | --- |
| **Unreal UMG** | Designer canvas fokus (UI sahaja), Palette widget terhad, Details panel per-widget dengan kategori, ZOrder = susunan layer, Widget Animations (timeline track/keyframe — rujukan Fasa 3) | Graph/event wiring (enjin ada Script sendiri), anchor system penuh, workflow asset-editor berdedikasi per widget (kita guna mode in-editor) |
| **GameMaker UI Layers / Construct** | Flat layers + z-order, mata hide/show per layer, layer paling atas = paling depan | UI layers runtime API (Fasa 4 baru) |
| **Figma / Photoshop** | Style editor (radius, stroke, fill, shadow), panel Layers ringkas | Auto-layout, constraints, components/variants (jauh melebihi Fasa 1) |

Rujukan: UMG Quick Start (dev.epicgames.com — cipta Widget Blueprint → Designer +
Hierarchy + Details), GameMaker "UI Layers" manual, Construct z-order forum docs.

---

## 3. Konsep Data (benda baharu — berasingan 100%)

```ts
// src/lib/designMode.ts (BAHRU — tiada fail enjin diubah untuk types ini)

type DesignLayer = {
  id: string;            // "dl_" + nanoid
  name: string;          // editable
  type: "box" | "sprite";
  x: number; y: number; w: number; h: number;   // px, ruang design 2D
  visible: boolean;      // editor layer toggle (mata) — Fasa 1
  box?: BoxStyle;        // wajib bila type === "box"
  sprite?: { assetId: string }; // bila type === "sprite" (Fasa 1: image sahaja)
};

type BoxStyle = {
  fill: string;          // warna box (hex)
  radius: number;        // bucu — px, 0 = tajam
  strokeWidth: number;   // line halus — px, 0 = tiada line
  strokeColor: string;   // warna line
  shadows: Shadow[];     // BERAPA-BANYAK (keputusan user)
};

type Shadow = {
  id: string;
  enabled: boolean;      // boleh off tanpa buang
  offsetX: number; offsetY: number; blur: number; spread: number;
  color: string;
};

type UiDesignDoc = {
  version: 1;
  layers: DesignLayer[]; // index 0 = paling belakang; akhir array = paling depan
};
```

- Penyimpanan: **`scene.uiDesign?: UiDesignDoc`** — dokumen design per scene
  (setiap scene ada HUD/design sendiri, macam Unreal ada HUD, MainMenu, PauseMenu
  sebagai widget berasingan). Tiada design doc = scene tak guna Design Mode.
- Flat sahaja — **tiada parent-child**. Z-order = kedudukan dalam senarai.
- Serialize ikut persistence project sedia ada (auto ikut save/load/backup).

---

## 4. CARA AKSES MODE (soalan user — beri pilihan)

Top bar dah sesat (Back, Project Menu, Resources, Fullscreen, Grid, Collaborate,
Scene, Add, RUN, Debug Run, Hide Panel) — user larang tambah butang di situ.

| Pilihan | Bagaimana | + | − |
| --- | --- | --- | --- |
| **A. Toggle di header panel Hierarchy/Layers** ⭐ syor | Header panel kanan "HIERARCHY" dapat ikon toggle kecil (ikon layers). Tap → panel jadi "LAYERS" + editor bertukar ke Design Mode. Dalam Design Mode, toggle sama jadi butang balik. | Tak sentuh top bar; 1 tap; discoverable (panel jelas nampak); panel yang berubah identiti memegang suis — paling semula jadi; analogi terus dgn tab Designer UMG | Header panel kecil — perlu sentuh yang halus |
| **B. Dalam dropdown scene selector** | Pill scene atas bar → dropdown dapat seksyen "Mode: Edit \| Design". | Guna affordance sedia ada; sesuai jika design doc per scene | 2 tap; tersembunyi sikit; campur konsep scene vs mode |
| **C. Project Menu (⋯)** | Item menu "Design Mode". | Paling murah implement | Paling tersembunyi — user baru tak jumpa |
| **D. Butang terapung (FAB) kanan-bawah canvas** | Bulatan floating icon brush, tap → Design Mode; dalam mode jadi butang "← Edit". | Thumb-reach, mobile-friendly | Boleh bertindih objek/kawalan viewport sedia ada; menutup kanvas |

**Syor: Pilihan A.** Sebab: paling hampir dengan filosofi Unreal (Designer tab
berada dalam editor widget itu sendiri), kos UI paling rendah, dan panel Hierarchy
memang akan bertukar identiti kepada LAYERS — suis di situ jujur kepada apa yang
berlaku.

---

## 5. Shell Design Mode (apa yang berubah / disembunyi)

KEKAL:
- Kanvas (render pass design — lihat Seksyen 7), kamera/zoom, grid snap.
- Panel Properties (kandungan bertukar — Seksyen 6).
- Butang +ADD (kandungan bertukar — di bawah).

BERTUKAR:
- Hierarchy → **LAYERS**: senarai flat ikut z-order, mata hide/show per layer,
  rename, drag-reorder. **Tiada** Expand All, **tiada** tree/indent, **tiada**
  long-press popup sedia ada (Hide editor-only enjin tak relevan di sini — layer
  punya mata sendiri).
- +ADD → modal mini: **Box** dan **Sprite sahaja**. Tiada search, tiada kategori,
  tiada destination picker (flat — semua layer root). Widget column (Joystick,
  Bar, HP Bar) hidden.

DISEMBUNYI (hidden bila Design Mode aktif):
- Resources, Sound Manager, Debug Run + debug console, RUN (Fasa 1 — tiada apa
  nak run; open question #3), FloatingToolbar (Free Select/Position/Scale/Rotate —
  direct manipulation di kanvas cukup), UI lain ikut senyap.

Interaksi kanvas (guna pattern sedia ada): tap pilih layer, drag pindah,
pinch/zoom kamera, handle resize (reuse selection handles enjin jika boleh —
kalau tak, handles ringkas sendiri).

---

## 6. Properties — Design Layer

Struktur gaya Unreal Details panel (kategori collapsible):

**Box:**
- **Transform** — X, Y, W, H (numeric input, pattern sedia ada).
- **Fill** — warna box (color picker sedia ada).
- **Bucu (Corner)** — radius: slider 0–100 px + numeric input.
- **Line (Stroke)** — width: slider/numeric 0–20 px (0 = tiada); warna line: color picker.
- **Shadow** — senarai shadow (berapa-banyak, keputusan user):
  - Butang **"+ Add Shadow"** → tambah item shadow baru.
  - Setiap item: baris ringkas (preview titik + enable toggle + delete),
    expand → edit Offset X, Offset Y, Blur, Spread, Warna.

**Sprite:**
- Transform + image picker (dari Resources) — Fasa 1. (Tint/opacity: open question #4.)

---

## 7. Renderer

- Fail baharu `src/lib/designRenderer.ts` — fungsi `renderDesignDoc(ctx, doc,
  selectedId, hiddenIds)`; dipanggil dari pass render viewport **HANYA bila
  `designMode === true`** (pass enjin sedia ada langsung tak diubah).
- Box: `ctx.beginPath(); ctx.roundRect(...)` → fill → stroke; shadow: set
  `ctx.shadowColor/Blur/OffsetX/OffsetY` sebelum fill. **Nota**: Canvas2D tiada
  `spread` native — emulasi (stroke tebal sementara bila spread > 0) atau dok
  sebagai "approx".
- Susunan lukis: index 0 dahulu (belakang) → akhir (depan). Layer `visible=false`
  dilangkau.

---

## 8. Fasa

- **Fasa 1 (plan ini)** — akses mode (Seksyen 4), shell (Seksyen 5), data model,
  renderer, Properties style editor, persistence, tests. Tiada sentuh Run/Export.
- **Fasa 2** — kemahiran design: multi-select, align/distribute, lock layer,
  duplicate, opacity per layer, units px/%.
- **Fasa 3** — **Sistem Animasi** (matlamat asal user): timeline per layer gaya
  UMG Widget Animations — track + keyframe untuk position/scale/rotation/opacity/
  fill/radius/stroke/shadow; preview dalam design canvas; trigger dari game
  melalui Script API.
- **Fasa 4** — integrasi game: render `uiDesign` dalam Run/export sebagai HUD
  overlay + binding data (contoh: layer Bar terikat kepada HP).

---

## 9. Nota teknikal implementasi (Fasa 1)

Fail BAHRU (tiada fail enjin diubah untuk logik design):
- `src/lib/designMode.ts` — types + helpers (createLayer, reorder, hit-test).
- `src/lib/designRenderer.ts` — renderer canvas.
- `src/app/components/panels/DesignLayersPanel.tsx` — panel LAYERS flat.
- `src/app/components/panels/DesignProperties.tsx` — editor style Box/Sprite.

Fail enjin DISENTUH minimal (conditional rendering sahaja):
- `GameEngineApp.tsx` — state `designMode` (lifted, survive run/stop macam
  `editorHiddenIds`), toggle header panel, render panel/pass design bila aktif.
- `HierarchyPanel.tsx` — tiada perubahan logik; DesignLayersPanel adalah panel
  berasingan yang menggantikannya bila mode aktif.
- `AddObjectMenu.tsx` — terima prop `designMode?: boolean` → tapis item ke
  Box/Sprite, sorok search + destination + widgets column. Atau modal mini
  berasingan (nilaikan masa implement).

Tests (vitest): unit designMode (create/reorder/hit-test), renderer math,
wiring guard (Design Mode fail — pastikan `uiDesign` tak bocor ke collectRun
objects / export package), i18n ikut `docs/I18N.md`.

---

## 10. Open questions — perlu keputusan user

1. **Akses mode**: Pilihan A / B / C / D? (Syor: **A** — toggle header panel.)
2. Design doc **per scene** (syor) atau satu global untuk project?
3. Butang **RUN** dalam Design Mode: hide (syor Fasa 1) atau kekal?
4. **Sprite** Fasa 1: cukup image + transform sahaja?
5. Unit: **px sahaja** (syor Fasa 1) atau px + %?
