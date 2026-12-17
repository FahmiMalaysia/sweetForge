/**
 * first-joystick-player/texts.ts — v6 MINIMAL.
 *
 * User tak suka banyak terangan. So:
 *   - Buang SEMUA body text (yang panjang)
 *   - Hanya hint (instruction) — satu ayat pendek
 *   - Untuk watch steps (auto-advance): hint pendek "Look at Hierarchy"
 *   - Untuk code step: hint + code sample (essential)
 */

import type { Localized, StepCopy } from "../types";

export const meta: Localized = {
  en: "Your first Joystick Player",
  ms: "Pemain Joystick Pertama Anda",
  id: "Pemain Joystick Pertamamu",
  es: "Tu primer Player con Joystick",
};

export const description: Localized = {
  en: "Build a player that moves with a joystick. About 3 minutes.",
  ms: "Bina pemain yang bergerak dengan joystick. Lebih kurang 3 minit.",
  id: "Buat pemain yang bergerak dengan joystick. Sekitar 3 menit.",
  es: "Crea un jugador que se mueva con joystick. Unos 3 minutos.",
};

export const labels = {
  next:      { en: "Next", ms: "Seterusnya", id: "Berikutnya", es: "Siguiente" } as Localized,
  finish:    { en: "Finish", ms: "Selesai", id: "Selesai", es: "Terminar" } as Localized,
  skip:      { en: "Skip tutorial", ms: "Langkau tutorial", id: "Lewati tutorial", es: "Saltar tutorial" } as Localized,
  skipStep:  { en: "Stuck? Skip step", ms: "Tersekat? Langkau", id: "Bingung? Lewati", es: "¿Atascado? Saltar" } as Localized,
  exit:      { en: "Exit tutorial", ms: "Keluar tutorial", id: "Keluar tutorial", es: "Salir del tutorial" } as Localized,
  skipConfirmTitle: { en: "Close this tutorial?", ms: "Tutup tutorial ini?", id: "Tutup tutorial ini?", es: "¿Cerrar este tutorial?" } as Localized,
  skipConfirmBody: {
    en: "You can replay it anytime from the Tutorial menu.",
    ms: "Anda boleh mengulangnya bila-bila masa dari menu Tutorial.",
    id: "Kamu bisa mengulanginya kapan saja dari menu Tutorial.",
    es: "Puedes repetirlo cuando quieras desde el menú Tutorial.",
  } as Localized,
  skipYes: { en: "Yes, close", ms: "Ya, tutup", id: "Ya, tutup", es: "Sí, cerrar" } as Localized,
  skipNo: { en: "Keep going", ms: "Teruskan", id: "Lanjutkan", es: "Seguir" } as Localized,
  congratsTitle: { en: "You did it!", ms: "Anda berjaya!", id: "Kamu berhasil!", es: "¡Lo lograste!" } as Localized,
  congratsBody: {
    en: "You built your first joystick player!",
    ms: "Anda berjaya bina pemain joystick pertama!",
    id: "Kamu berhasil membuat pemain joystick pertama!",
    es: "¡Creaste tu primer jugador con joystick!",
  } as Localized,
};

export const steps: Record<string, StepCopy> = {
  intro: {
    hint: {
      en: "Press Next to start the tutorial.",
      ms: "Tekan Seterusnya untuk mula tutorial.",
      id: "Tekan Berikutnya untuk mulai tutorial.",
      es: "Pulsa Siguiente para empezar el tutorial.",
    },
  },
  "ensure-node": {
    hint: {
      en: "Click the empty area in the Hierarchy panel to add a Node.",
      ms: "Klik kawasan kosong dalam panel Hierarchy untuk tambah Node.",
      id: "Klik area kosong di panel Hierarchy untuk tambah Node.",
      es: "Clic en el área vacía del panel Jerarquía para añadir un Node.",
    },
  },
  "open-add": {
    hint: {
      en: "Click the Add button.",
      ms: "Klik butang Add.",
      id: "Klik tombol Add.",
      es: "Clic en el botón Add.",
    },
  },
  "pick-cube": {
    hint: {
      en: "Click Cube in the popup.",
      ms: "Klik Cube dalam popup.",
      id: "Klik Cube di popup.",
      es: "Clic en Cube en la ventana.",
    },
  },
  "watch-hierarchy": {
    hint: {
      en: "Look at the Hierarchy panel…",
      ms: "Lihat panel Hierarchy…",
      id: "Lihat panel Hierarchy…",
      es: "Mira el panel Jerarquía…",
    },
  },
  rename: {
    hint: {
      en: "Type \"player\" in the Name field (case doesn't matter).",
      ms: "Taip \"player\" dalam medan Name (huruf besar/kecil tak menjadi).",
      id: "Ketik \"player\" di kolom Name (huruf besar/kecil tak apa).",
      es: "Escribe \"player\" en el campo Name (no importa mayúsculas).",
    },
  },
  "open-comp": {
    hint: {
      en: "Click the + Comp button.",
      ms: "Klik butang + Comp.",
      id: "Klik tombol + Comp.",
      es: "Clic en + Comp.",
    },
  },
  "pick-rb": {
    hint: {
      en: "Click Rigidbody in the list.",
      ms: "Klik Rigidbody dalam senarai.",
      id: "Klik Rigidbody di daftar.",
      es: "Clic en Rigidbody en la lista.",
    },
  },
  "select-player": {
    hint: {
      en: "Click the Player in the Hierarchy.",
      ms: "Klik Player dalam Hierarchy.",
      id: "Klik Player di Hierarchy.",
      es: "Clic en Player en la Jerarquía.",
    },
  },
  "open-add-2": {
    hint: {
      en: "Click the Add button.",
      ms: "Klik butang Add.",
      id: "Klik tombol Add.",
      es: "Clic en el botón Add.",
    },
  },
  "set-floor-root": {
    hint: {
      en: "Choose Scene root so the floor is separate from the Player.",
      ms: "Pilih Scene root supaya lantai terpisah daripada Player.",
      id: "Pilih Scene root supaya lantai terpisah dari Player.",
      es: "Elige Scene root para que el suelo quede separado del Player.",
    },
  },
  "pick-cube-2": {
    hint: {
      en: "Click Cube in the popup.",
      ms: "Klik Cube dalam popup.",
      id: "Klik Cube di popup.",
      es: "Clic en Cube en la ventana.",
    },
  },
  "watch-hierarchy-2": {
    hint: {
      en: "Look at the Hierarchy panel…",
      ms: "Lihat panel Hierarchy…",
      id: "Lihat panel Hierarchy…",
      es: "Mira el panel Jerarquía…",
    },
  },
  "rename-2": {
    hint: {
      en: "Type \"floor\" in the Name field.",
      ms: "Taip \"floor\" dalam medan Name.",
      id: "Ketik \"floor\" di kolom Name.",
      es: "Escribe \"floor\" en el campo Name.",
    },
  },
  resize: {
    hint: {
      en: "Set the Width (W) to 200 or more.",
      ms: "Tetapkan Width (W) kepada 200 atau lebih.",
      id: "Atur Width (W) ke 200 atau lebih.",
      es: "Pon el Width (W) en 200 o más.",
    },
  },
  "set-floor-y": {
    hint: {
      en: "Set the floor's Y position to 200.",
      ms: "Tetapkan kedudukan Y lantai kepada 200.",
      id: "Atur posisi Y lantai ke 200.",
      es: "Establece la posición Y del suelo en 200.",
    },
  },
  "rb-2-open": {
    hint: {
      en: "Click the + Comp button on the floor.",
      ms: "Klik butang + Comp pada lantai.",
      id: "Klik tombol + Comp di lantai.",
      es: "Clic en + Comp en el suelo.",
    },
  },
  "rb-2-pick": {
    hint: {
      en: "Click Rigidbody in the list.",
      ms: "Klik Rigidbody dalam senarai.",
      id: "Klik Rigidbody di daftar.",
      es: "Clic en Rigidbody en la lista.",
    },
  },
  static: {
    hint: {
      en: "Set Rigidbody Type to Static.",
      ms: "Tetapkan Rigidbody Type kepada Static.",
      id: "Atur Rigidbody Type ke Static.",
      es: "Pon Rigidbody Type en Static.",
    },
  },
  "open-add-3": {
    hint: {
      en: "Click the Add button.",
      ms: "Klik butang Add.",
      id: "Klik tombol Add.",
      es: "Clic en el botón Add.",
    },
  },
  "set-joy-root": {
    hint: {
      en: "Choose Scene root so the joystick stays independent of the floor.",
      ms: "Pilih Scene root supaya joystick tidak menjadi anak lantai.",
      id: "Pilih Scene root supaya joystick tidak menjadi anak lantai.",
      es: "Elige Scene root para que el joystick no quede dentro del suelo.",
    },
  },
  "pick-joy": {
    hint: {
      en: "Find Joystick under the Widgets section and click it.",
      ms: "Cari Joystick di bahagian Widgets dan klik.",
      id: "Cari Joystick di bagian Widgets dan klik.",
      es: "Busca Joystick en Widgets y haz clic.",
    },
  },
  "joy-anchor": {
    hint: {
      en: "Click cell 7 (bottom-left, ↙) in the anchor grid.",
      ms: "Klik sel 7 (kiri bawah, ↙) dalam grid anchor.",
      id: "Klik sel 7 (kiri bawah, ↙) di grid anchor.",
      es: "Clic en celda 7 (↙) en la cuadrícula.",
    },
  },
  "joy-pos": {
    hint: {
      en: "Drag the joystick to a thumb spot. Click Next when ready.",
      ms: "Seret joystick ke tempat ibu jari. Klik Seterusnya bila sedia.",
      id: "Seret joystick ke posisi ibu jari. Klik Berikutnya saat sedia.",
      es: "Arrastra el joystick a un punto cómodo. Pulsa Siguiente.",
    },
  },
  "joy-ui": {
    hint: {
      en: "Click UI Layer until it shows ON.",
      ms: "Klik UI Layer sehingga tunjuk ON.",
      id: "Klik UI Layer sampai tunjuk ON.",
      es: "Clic UI Layer hasta que diga ON.",
    },
  },
  "select-player-script": {
    hint: {
      en: "Click the Player in the Hierarchy.",
      ms: "Klik Player dalam Hierarchy.",
      id: "Klik Player di Hierarchy.",
      es: "Clic en Player en la Jerarquía.",
    },
  },
  "open-add-4": {
    hint: {
      en: "Click the Add button.",
      ms: "Klik butang Add.",
      id: "Klik tombol Add.",
      es: "Clic en el botón Add.",
    },
  },
  "pick-script": {
    hint: {
      en: "Click Script in the popup.",
      ms: "Klik Script dalam popup.",
      id: "Klik Script di popup.",
      es: "Clic en Script en la ventana.",
    },
  },
  "open-editor": {
    hint: {
      en: "Click Open Editor.",
      ms: "Klik Open Editor.",
      id: "Klik Open Editor.",
      es: "Clic en Open Editor.",
    },
  },
  "write-code": {
    hint: {
      en: "Type this code. If the widget uses a numbered prefix (for example, joy2_x), use that same prefix for joy_on and joy_x.",
      ms: "Taip kod ini. Jika widget guna awalan bernombor (contohnya joy2_x), gunakan awalan yang sama untuk joy_on dan joy_x.",
      id: "Ketik kode ini. Jika widget memakai awalan bernomor (misalnya joy2_x), gunakan awalan yang sama untuk joy_on dan joy_x.",
      es: "Escribe este código. Si el widget usa un prefijo numerado (por ejemplo, joy2_x), usa el mismo para joy_on y joy_x.",
    },
  },
  run: {
    hint: {
      en: "Click RUN to playtest.",
      ms: "Klik RUN untuk mencuba.",
      id: "Klik RUN untuk mencoba.",
      es: "Clic en RUN para probar.",
    },
  },
};
