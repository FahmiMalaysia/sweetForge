/**
 * Bahasa Indonesia translations.
 *
 * Kalau key tak ada di sini, fallback ke `en` (English).
 */
import type { TranslationDict } from "./types";

export const id: TranslationDict = {
  // ===== COMMON UI =====
  "common.save": { en: "Save", id: "Simpan" },
  "common.cancel": { en: "Cancel", id: "Batal" },
  "common.close": { en: "Close", id: "Tutup" },
  "common.delete": { en: "Delete", id: "Hapus" },
  "common.confirm": { en: "Confirm", id: "Konfirmasi" },
  "common.search": { en: "Search...", id: "Cari..." },
  "common.add": { en: "Add", id: "Tambah" },
  "common.edit": { en: "Edit", id: "Edit" },
  "common.duplicate": { en: "Duplicate", id: "Duplikat" },
  "common.copy": { en: "Copy", id: "Salin" },
  "common.paste": { en: "Paste", id: "Tempel" },
  "common.reset": { en: "Reset", id: "Reset" },
  "common.expand_all": { en: "Expand All", id: "Perluas Semua" },
  "common.collapse_all": { en: "Collapse All", id: "Lipat Semua" },

  // ===== EDITOR PANELS =====
  "editor.hierarchy": { en: "Hierarchy", id: "Hierarki" },
  "editor.properties": { en: "Properties", id: "Properti" },
  "editor.scene": { en: "Scene", id: "Scene" },
  "editor.empty_scene": { en: "Empty scene", id: "Scene kosong" },
  "editor.add_node": { en: "Add Node", id: "Tambah Node" },
  "editor.objects_count": { en: "objects", id: "objek" },
  "editor.text_content": { en: "Text Content", id: "Konten Teks" },
  "editor.size": { en: "Size", id: "Ukuran" },
  "editor.color": { en: "Color", id: "Warna" },
  "editor.align": { en: "Align", id: "Sejajarkan" },
  "editor.outline": { en: "Outline", id: "Garis luar" },
  "editor.font": { en: "Font", id: "Font" },
  "editor.text_opacity": { en: "Text Opacity", id: "Opasitas Teks" },
  "editor.shadow_outline": { en: "Shadow / Outline", id: "Bayangan / Garis luar" },
  "editor.transform": { en: "Transform", id: "Transformasi" },
  "editor.rotation": { en: "Rotation", id: "Rotasi" },
  "editor.opacity": { en: "Opacity", id: "Opasitas" },
  "editor.z_order": { en: "Z-Order", id: "Urutan Z" },
  "editor.collision": { en: "Collision", id: "Tabrakan" },
  "editor.rigidbody": { en: "Rigidbody", id: "Benda Kaku" },
  "editor.sprite": { en: "Sprite", id: "Sprite" },
  "editor.animation": { en: "Animation", id: "Animasi" },
  "editor.script": { en: "Script", id: "Skrip" },
  "editor.add_component": { en: "+ Comp", id: "+ Komponen" },
  "editor.component_readonly": { en: "Components are read-only — add/edit components in the source scene.", id: "Komponen hanya-baca — tambah/ubah komponen di source scene." },
  "editor.stretch_image": { en: "Stretch Image", id: "Regangkan Gambar" },
  "editor.autoplay": { en: "Autoplay", id: "Putar otomatis" },
  "editor.loop": { en: "Loop", id: "Ulang" },
  "editor.speed": { en: "Speed", id: "Kecepatan" },
  "editor.gravity": { en: "Gravity", id: "Gravitasi" },
  "editor.body_type": { en: "Body Type", id: "Jenis Benda" },
  "editor.sensor_type": { en: "Sensor Type", id: "Jenis Sensor" },

  // ===== RUN / DEBUG =====
  "run.debug": { en: "Debug", id: "Debug" },
  "run.run": { en: "Run", id: "Jalankan" },
  "run.stop": { en: "Stop", id: "Berhenti" },
  "run.runtime_errors": { en: "Runtime Errors", id: "Error Runtime" },
  "run.debug_console": { en: "Debug Console", id: "Konsol Debug" },

  // ===== SCRIPT EDITOR =====
  "script.editor_mode": { en: "Editor Mode", id: "Mode Editor" },
  "script.code": { en: "Code", id: "Kode" },
  "script.visual": { en: "Visual", id: "Visual" },
  "script.visual_mode_legacy": {
    en: "Visual mode is legacy. Recommended to use Code mode.",
    id: "Mode visual adalah lama. Disarankan guna Mode Kode."
  },
  "script.guide": { en: "Guide", id: "Panduan" },
  "script.click_guide_full_list": {
    en: "Click Guide for the full list",
    id: "Klik Panduan untuk daftar lengkap"
  },
  "script.visual_editor_removed": {
    en: "Visual script editor (legacy) has been removed.",
    id: "Editor skrip visual (lama) telah dihapus."
  },
  "script.switch_to_code": { en: "Switch to Code Mode", id: "Beralih ke Mode Kode" },
  "script.migrate_nodes_to_code": { en: "Migrate Nodes to Code", id: "Migrasi Node ke Kode" },
  "script.local_vars": { en: "Local Vars", id: "Variabel Lokal" },
  "script.quick_start": { en: "Quick Start", id: "Mulai Cepat" },
  "script.variables": { en: "- Variables -", id: "- Variabel -" },
  "script.export_failed": { en: "Failed to download source code", id: "Gagal mengunduh kode sumber" },

  // ===== SCRIPTING GUIDE =====
  "guide.title": { en: "Scripting Guide", id: "Panduan Skrip" },
  "guide.search_placeholder": { en: "Search topics...", id: "Cari topik..." },
  "guide.chapter": { en: "Chapter", id: "Bab" },
  "guide.quick_reference": { en: "Quick Reference", id: "Referensi Cepat" },
  "guide.note": { en: "Note", id: "Catatan" },
  "guide.notes": { en: "Notes", id: "Catatan" },
  "guide.example": { en: "Example", id: "Contoh" },
  "guide.select_chapter": {
    en: "Select a chapter on the left",
    id: "Pilih bab di sebelah kiri"
  },
  "guide.no_result": { en: "No result", id: "Tidak ada hasil" },

  // ===== SOUND MANAGER =====
  "sound.title": { en: "Sound Manager", id: "Pengelola Suara" },
  "sound.upload": { en: "Upload", id: "Unggah" },
  "sound.no_sounds": { en: "No sounds uploaded yet.", id: "Belum ada suara diunggah." },
  "sound.download": { en: "Download", id: "Unduh" },
  "sound.delete": { en: "Delete", id: "Hapus" },

  // ===== SETTINGS =====
  "settings.title": { en: "Settings", id: "Pengaturan" },
  "settings.language": { en: "Language", id: "Bahasa" },
  "settings.language_description": {
    en: "Changes editor UI language, not in-game text.",
    id: "Mengubah bahasa UI editor, bukan teks dalam game."
  },
  "settings.graphics_quality": { en: "Graphics Quality", id: "Kualitas Grafis" },
  "settings.high": { en: "High", id: "Tinggi" },
  "settings.medium": { en: "Medium", id: "Sedang" },
  "settings.low": { en: "Low", id: "Rendah" },

  // ===== ERROR MESSAGES =====
  "error.object_not_found": {
    en: "Object not found. Check object names in the Hierarchy panel.",
    id: "Objek tidak ditemukan. Periksa nama objek di panel Hierarki."
  },
  "error.sound_not_found": {
    en: "Sound asset not found. Open Sound Manager to see available sounds.",
    id: "Aset suara tidak ditemukan. Buka Pengelola Suara untuk melihat suara yang tersedia."
  },
  "error.invalid_argument": {
    en: "Invalid argument. Check the required data type.",
    id: "Argumen tidak valid. Periksa tipe data yang diperlukan."
  },
  "error.out_of_range": {
    en: "Value out of range. Check the required bounds.",
    id: "Nilai di luar jangkauan. Periksa batas yang diperlukan."
  },
  "error.storage_unavailable": {
    en: "Storage not available. In Android APK, enable setDomStorageEnabled(true) in Java.",
    id: "Penyimpanan tidak tersedia. Di APK Android, aktifkan setDomStorageEnabled(true) di Java."
  },
  "error.script_execution_failed": {
    en: "Script execution failed",
    id: "Eksekusi skrip gagal"
  },

  // ===== DELETE CONFIRM =====
  "delete.title_object": { en: "Delete Object?", id: "Hapus Objek?" },
  "delete.title_shape": { en: "Delete Shape?", id: "Hapus Bentuk?" },
  "delete.title_scene": { en: "Delete Scene?", id: "Hapus Scene?" },
  "delete.title_layer": { en: "Delete Layer?", id: "Hapus Lapisan?" },
  "delete.title_generic": { en: "Delete?", id: "Hapus?" },
  "delete.confirm_object": {
    en: "Are you sure you want to delete '{name}'?",
    id: "Apakah Anda yakin ingin menghapus '{name}'?"
  },
  "delete.confirm_shape": {
    en: "Are you sure you want to delete this shape?",
    id: "Apakah Anda yakin ingin menghapus bentuk ini?"
  },
  "delete.confirm_scene": {
    en: "Are you sure you want to delete scene '{name}'?",
    id: "Apakah Anda yakin ingin menghapus scene '{name}'?"
  },
  "delete.confirm_layer": {
    en: "Are you sure you want to delete layer '{name}'?",
    id: "Apakah Anda yakin ingin menghapus lapisan '{name}'?"
  },
  "delete.warning_permanent": {
    en: "This action cannot be undone.",
    id: "Tindakan ini tidak dapat dibatalkan."
  },

  // ===== GAME SETTINGS =====
  "game_settings.title": { en: "Game Settings", id: "Pengaturan Game" },
  "game_settings.app_info": { en: "App Information", id: "Informasi Aplikasi" },
  "game_settings.app_name": { en: "App Name", id: "Nama Aplikasi" },
  "game_settings.app_name_placeholder": { en: "My Awesome Game", id: "My Awesome Game" },
  "game_settings.package_name": { en: "Package Name", id: "Nama Paket" },
  "game_settings.package_name_placeholder": { en: "com.yourcompany.mygame", id: "com.yourcompany.mygame" },
  "game_settings.package_name_hint": {
    en: "Format: com.company.appname (lowercase, no spaces)",
    id: "Format: com.company.appname (huruf kecil, tanpa spasi)"
  },
  "game_settings.version": { en: "Version", id: "Versi" },
  "game_settings.version_placeholder": { en: "1.0.0", id: "1.0.0" },
  "game_settings.app_icon": { en: "App Icon", id: "Ikon Aplikasi" },
  "game_settings.app_icon_hint": {
    en: "App icon image (512x512 px recommended). Will be displayed on Android home screen.",
    id: "Gambar ikon aplikasi (512x512 px disarankan). Akan ditampilkan di home screen Android."
  },
  "game_settings.app_icon_upload": { en: "Upload Icon", id: "Unggah Ikon" },
  "game_settings.splash_screen": { en: "Splash Screen", id: "Layar Pembuka" },
  "game_settings.splash_hint": {
    en: "Image shown briefly when the app opens (before the game starts).",
    id: "Gambar yang ditampilkan sebentar saat aplikasi dibuka (sebelum game dimulai)."
  },
  "game_settings.splash_upload": { en: "Upload Splash", id: "Unggah Splash" },
  "game_settings.startup_scene": { en: "Startup Scene", id: "Scene Awal" },
  "game_settings.startup_scene_hint": {
    en: "First scene when the exported game or Play (export) starts — usually the main menu. Run in the editor always starts the scene you are editing.",
    id: "Scene pertama saat game ekspor atau Play (export) dimulai — biasanya menu utama. Run di editor selalu mulai dari scene yang sedang diedit."
  },
  "game_settings.startup_scene_none": { en: "— Select Scene —", id: "— Pilih Scene —" },
  "engine_settings.display_orientation": { en: "Display Orientation", id: "Orientasi Tampilan" },
  "engine_settings.display_mode": { en: "Display Mode", id: "Mode Tampilan" },
  "engine_settings.display_mode_cover": { en: "Cover · Fill Screen", id: "Cover · Layar Penuh" },
  "engine_settings.display_mode_fit": { en: "Fit · Whole Canvas", id: "Fit · Seluruh Kanvas" },
  "game_settings.orientation": { en: "Screen Orientation", id: "Orientasi Layar" },
  "game_settings.orientation_hint": {
    en: "Device rotation lock. Auto follows the Display Orientation below.",
    id: "Kunci rotasi perangkat. Auto mengikuti Orientasi Tampilan di bawah."
  },
  "game_settings.display_orientation": { en: "Display Orientation", id: "Orientasi Tampilan" },
  "game_settings.display_orientation_hint": {
    en: "Game canvas used by the editor preview, Run and every export. Same setting as Engine Settings → Resolution Mode.",
    id: "Kanvas game yang dipakai pratinjau editor, Run dan semua ekspor. Sama dengan Pengaturan Mesin → Resolution Mode."
  },
  "game_settings.orientation_portrait": { en: "Portrait", id: "Potret" },
  "game_settings.orientation_landscape": { en: "Landscape", id: "Lanskap" },
  "game_settings.orientation_auto": { en: "Auto", id: "Otomatis" },
  "game_settings.theme_color": { en: "Theme Color", id: "Warna Tema" },
  "game_settings.theme_color_hint": {
    en: "App's primary color (used for status bar, splash background, etc).",
    id: "Warna utama aplikasi (digunakan untuk status bar, background splash, dll)."
  },
  "game_settings.export_info": {
    en: "This information will be used when exporting to APK.",
    id: "Informasi ini akan digunakan saat ekspor ke APK."
  },
  "game_settings.saved": { en: "Settings saved!", id: "Pengaturan disimpan!" },

  // ===== HOME PAGE =====
  "home.create_new": { en: "Create New", id: "Buat Baru" },
  "home.import": { en: "Import", id: "Impor" },
  "home.export_package": { en: "Export Game Package", id: "Ekspor Paket Game" },
  "home.export_web": { en: "Export Game", id: "Ekspor Web ZIP" },
  "home.convert_apk": { en: "Convert to APK (web)", id: "Ubah ke APK (web)" },
  "home.export_info": {
    en: "This information will be used when exporting to APK.",
    id: "Informasi ini akan digunakan saat ekspor ke APK."
  },
  "home.preflight_passed": {
    en: "Preflight passed. The .aegame.json package is ready for the standalone build pipeline.",
    id: "Pemeriksaan lulus. Paket .aegame.json siap untuk alur build mandiri."
  },

  // ===== ACCOUNT =====
  "account.title": { en: "Account", id: "Akun" },
  "account.create_account": { en: "Create Account", id: "Buat Akun" },
  "account.sign_in": { en: "Sign In", id: "Masuk" },
  "account.username": { en: "Username", id: "Nama Pengguna" },
  "account.password": { en: "Password", id: "Kata Sandi" },
  "account.email": { en: "Email", id: "Email" },
  "account.display_name": { en: "Display Name", id: "Nama Tampilan" },
  "account.member_since": { en: "Member since", id: "Anggota sejak" },
  "account.verified": { en: "Verified Account", id: "Akun Terverifikasi" },
  "account.sign_out": { en: "Sign Out", id: "Keluar" },
  "account.storage_used": { en: "Storage Used", id: "Penyimpanan Digunakan" },
  "account.storage_quota": { en: "Storage Quota", id: "Kuota Penyimpanan" },
  "account.tokens_balance": { en: "Tokens", id: "Token" },
  "account.captcha_required": { en: "Solving captcha...", id: "Menyelesaikan captcha..." },
  "account.captcha_failed": { en: "Captcha failed. Please try again.", id: "Captcha gagal. Silakan coba lagi." },
  "account.captcha_solving": { en: "Computing proof-of-work...", id: "Menghitung bukti kerja..." },
  "account.login_failed": { en: "Login failed. Check your credentials.", id: "Masuk gagal. Periksa kredensial Anda." },
  "account.signup_failed": { en: "Signup failed.", id: "Pendaftaran gagal." },
  "account.username_taken": { en: "Username already taken", id: "Nama pengguna sudah diambil" },
  "account.email_taken": { en: "Email already registered", id: "Email sudah terdaftar" },
  "account.guest_mode": { en: "Guest (sign in to save progress)", id: "Tamu (masuk untuk simpan kemajuan)" },
  "account.server_storage": { en: "Server + Local", id: "Server + Lokal" },

  // ===== GIFT / REWARDS =====
  "gift.title": { en: "Rewards", id: "Hadiah" },
  "gift.claimable_now": { en: "Claimable now", id: "Bisa diklaim sekarang" },
  "gift.no_claimable": { en: "No rewards to claim yet. Keep playing!", id: "Belum ada hadiah untuk diklaim. Teruslah bermain!" },
  "gift.claim": { en: "Claim", id: "Klaim" },
  "gift.claimed": { en: "Claimed", id: "Diklaim" },
  "gift.locked": { en: "Locked", id: "Terkunci" },
  "gift.tokens_earned": { en: "Tokens earned", id: "Token diperoleh" },
  "gift.progress": { en: "Progress", id: "Kemajuan" },
  "gift.reward_publish_first": { en: "First Published Game", id: "Game Pertama Diterbitkan" },
  "gift.reward_publish_first_desc": { en: "Publish your first game to the Explorer", id: "Terbitkan game pertama ke Explorer" },
  "gift.reward_publish_3": { en: "Prolific Developer", id: "Pengembang Prolifik" },
  "gift.reward_publish_3_desc": { en: "Publish 3 different games", id: "Terbitkan 3 game berbeda" },
  "gift.reward_publish_5": { en: "Game Studio", id: "Studio Game" },
  "gift.reward_publish_5_desc": { en: "Publish 5 different games", id: "Terbitkan 5 game berbeda" },
  "gift.reward_play_2": { en: "Curious Explorer", id: "Penjelajah Ingin Tahu" },
  "gift.reward_play_2_desc": { en: "Play 2 different games in Explorer", id: "Main 2 game berbeda di Explorer" },
  "gift.reward_play_5": { en: "Game Enthusiast", id: "Penggemar Game" },
  "gift.reward_play_5_desc": { en: "Play 5 different games in Explorer", id: "Main 5 game berbeda di Explorer" },
  "gift.reward_play_10": { en: "Game Connoisseur", id: "Ahli Game" },
  "gift.reward_play_10_desc": { en: "Play 10 different games in Explorer", id: "Main 10 game berbeda di Explorer" },
  "gift.reward_install_first": { en: "First Install", id: "Instalasi Pertama" },
  "gift.reward_install_first_desc": { en: "Install your first game from Explorer", id: "Pasang game pertama dari Explorer" },
  "gift.reward_comment_first": { en: "First Comment", id: "Komentar Pertama" },
  "gift.reward_comment_first_desc": { en: "Post your first comment on a game", id: "Kirim komentar pertama pada game" },
  "gift.reward_vote_first": { en: "First Vote", id: "Suara Pertama" },
  "gift.reward_vote_first_desc": { en: "Cast your first vote on a game", id: "Berikan suara pertama pada game" },
  "gift.reward_daily_login": { en: "Daily Login", id: "Masuk Harian" },
  "gift.reward_daily_login_desc": { en: "Log in today", id: "Masuk hari ini" },

  // ===== TOKEN =====
  "token.name": { en: "Token", id: "Token" },
  "token.balance": { en: "Token Balance", id: "Saldo Token" },
  "token.earned": { en: "Earned", id: "Diperoleh" },
};
