/**
 * Bahasa Melayu translations.
 *
 * Kalau key tak ada di sini, fallback ke `en` (English).
 */
import type { TranslationDict } from "./types";

export const ms: TranslationDict = {
  // ===== COMMON UI =====
  "common.save": { en: "Save", ms: "Simpan" },
  "common.cancel": { en: "Cancel", ms: "Batal" },
  "common.close": { en: "Close", ms: "Tutup" },
  "common.delete": { en: "Delete", ms: "Padam" },
  "common.confirm": { en: "Confirm", ms: "Sahkan" },
  "common.search": { en: "Search...", ms: "Cari..." },
  "common.add": { en: "Add", ms: "Tambah" },
  "common.edit": { en: "Edit", ms: "Edit" },
  "common.duplicate": { en: "Duplicate", ms: "Duplikasi" },
  "common.copy": { en: "Copy", ms: "Salin" },
  "common.paste": { en: "Paste", ms: "Tampal" },
  "common.reset": { en: "Reset", ms: "Reset" },
  "common.expand_all": { en: "Expand All", ms: "Kembang Semua" },
  "common.collapse_all": { en: "Collapse All", ms: "Lipat Semua" },

  // ===== EDITOR PANELS =====
  "editor.hierarchy": { en: "Hierarchy", ms: "Hierarki" },
  "editor.properties": { en: "Properties", ms: "Sifat" },
  "editor.scene": { en: "Scene", ms: "Scene" },
  "editor.empty_scene": { en: "Empty scene", ms: "Scene kosong" },
  "editor.add_node": { en: "Add Node", ms: "Tambah Node" },
  "editor.objects_count": { en: "objects", ms: "objek" },
  "editor.text_content": { en: "Text Content", ms: "Kandungan Teks" },
  "editor.size": { en: "Size", ms: "Saiz" },
  "editor.color": { en: "Color", ms: "Warna" },
  "editor.align": { en: "Align", ms: "Jajaran" },
  "editor.outline": { en: "Outline", ms: "Garis luar" },
  "editor.font": { en: "Font", ms: "Fon" },
  "editor.text_opacity": { en: "Text Opacity", ms: "Kelutsinaran Teks" },
  "editor.shadow_outline": { en: "Shadow / Outline", ms: "Bayang / Garis luar" },
  "editor.transform": { en: "Transform", ms: "Transformasi" },
  "editor.rotation": { en: "Rotation", ms: "Putaran" },
  "editor.opacity": { en: "Opacity", ms: "Kelutsinaran" },
  "editor.z_order": { en: "Z-Order", ms: "Susunan Z" },
  "editor.collision": { en: "Collision", ms: "Perlanggaran" },
  "editor.rigidbody": { en: "Rigidbody", ms: "Badan Kaku" },
  "editor.sprite": { en: "Sprite", ms: "Sprite" },
  "editor.animation": { en: "Animation", ms: "Animasi" },
  "editor.script": { en: "Script", ms: "Skrip" },
  "editor.add_component": { en: "+ Comp", ms: "+ Komponen" },
  "editor.component_readonly": { en: "Components are read-only — add/edit components in the source scene.", ms: "Komponen read-only — tambah/ubah komponen dalam source scene." },
  "editor.stretch_image": { en: "Stretch Image", ms: "Regang Gambar" },
  "editor.autoplay": { en: "Autoplay", ms: "Auto main" },
  "editor.loop": { en: "Loop", ms: "Ulang" },
  "editor.speed": { en: "Speed", ms: "Kelajuan" },
  "editor.gravity": { en: "Gravity", ms: "Graviti" },
  "editor.body_type": { en: "Body Type", ms: "Jenis Badan" },
  "editor.sensor_type": { en: "Sensor Type", ms: "Jenis Sensor" },

  // ===== RUN / DEBUG =====
  "run.debug": { en: "Debug", ms: "Debug" },
  "run.run": { en: "Run", ms: "Main" },
  "run.stop": { en: "Stop", ms: "Henti" },
  "run.runtime_errors": { en: "Runtime Errors", ms: "Ralat Runtime" },
  "run.debug_console": { en: "Debug Console", ms: "Konsol Debug" },

  // ===== SCRIPT EDITOR =====
  "script.editor_mode": { en: "Editor Mode", ms: "Mod Editor" },
  "script.code": { en: "Code", ms: "Kod" },
  "script.visual": { en: "Visual", ms: "Visual" },
  "script.visual_mode_legacy": {
    en: "Visual mode is legacy. Recommended to use Code mode.",
    ms: "Mod visual adalah warisan. Disyorkan guna Mod Kod."
  },
  "script.guide": { en: "Guide", ms: "Panduan" },
  "script.click_guide_full_list": {
    en: "Click Guide for the full list",
    ms: "Klik Panduan / Guide untuk senarai penuh"
  },
  "script.visual_editor_removed": {
    en: "Visual script editor (legacy) has been removed.",
    ms: "Editor skrip visual (warisan) telah dibuang."
  },
  "script.switch_to_code": { en: "Switch to Code Mode", ms: "Tukar ke Mod Kod" },
  "script.migrate_nodes_to_code": { en: "Migrate Nodes to Code", ms: "Migrasi Node ke Kod" },
  "script.local_vars": { en: "Local Vars", ms: "Pemboleh Ubah Setempat" },
  "script.quick_start": { en: "Quick Start", ms: "Mula Pantas" },
  "script.variables": { en: "- Variables -", ms: "- Pemboleh Ubah -" },
  "script.export_failed": { en: "Failed to download source code", ms: "Gagal muat turun kod sumber" },

  // ===== SCRIPTING GUIDE =====
  "guide.title": { en: "Scripting Guide", ms: "Panduan Skrip" },
  "guide.search_placeholder": { en: "Search topics...", ms: "Cari topik..." },
  "guide.chapter": { en: "Chapter", ms: "Bab" },
  "guide.quick_reference": { en: "Quick Reference", ms: "Rujukan Pantas" },
  "guide.note": { en: "Note", ms: "Nota" },
  "guide.notes": { en: "Notes", ms: "Nota" },
  "guide.example": { en: "Example", ms: "Contoh" },
  "guide.select_chapter": {
    en: "Select a chapter on the left",
    ms: "Pilih bab di sebelah kiri"
  },
  "guide.no_result": { en: "No result", ms: "Tiada hasil" },

  // ===== SOUND MANAGER =====
  "sound.title": { en: "Sound Manager", ms: "Pengurus Bunyi" },
  "sound.upload": { en: "Upload", ms: "Muat naik" },
  "sound.no_sounds": { en: "No sounds uploaded yet.", ms: "Belum ada bunyi dimuat naik." },
  "sound.download": { en: "Download", ms: "Muat turun" },
  "sound.delete": { en: "Delete", ms: "Padam" },

  // ===== SETTINGS =====
  "settings.title": { en: "Settings", ms: "Tetapan" },
  "settings.language": { en: "Language", ms: "Bahasa" },
  "settings.language_description": {
    en: "Changes editor UI language, not in-game text.",
    ms: "Tukar bahasa UI editor, bukan teks dalam game."
  },
  "settings.graphics_quality": { en: "Graphics Quality", ms: "Kualiti Grafik" },
  "settings.high": { en: "High", ms: "Tinggi" },
  "settings.medium": { en: "Medium", ms: "Sederhana" },
  "settings.low": { en: "Low", ms: "Rendah" },

  // ===== ERROR MESSAGES =====
  "error.object_not_found": {
    en: "Object not found. Check object names in the Hierarchy panel.",
    ms: "Objek tidak dijumpai. Semak nama objek dalam panel Hierarki."
  },
  "error.sound_not_found": {
    en: "Sound asset not found. Open Sound Manager to see available sounds.",
    ms: "Aset bunyi tidak dijumpai. Buka Pengurus Bunyi untuk melihat bunyi yang ada."
  },
  "error.invalid_argument": {
    en: "Invalid argument. Check the required data type.",
    ms: "Argumen tidak sah. Semak jenis data yang diperlukan."
  },
  "error.out_of_range": {
    en: "Value out of range. Check the required bounds.",
    ms: "Nilai di luar julat. Semak had yang diperlukan."
  },
  "error.storage_unavailable": {
    en: "Storage not available. In Android APK, enable setDomStorageEnabled(true) in Java.",
    ms: "Storan tidak tersedia. Dalam APK Android, aktifkan setDomStorageEnabled(true) dalam Java."
  },
  "error.script_execution_failed": {
    en: "Script execution failed",
    ms: "Pelaksanaan skrip gagal"
  },

  // ===== DELETE CONFIRM =====
  "delete.title_object": { en: "Delete Object?", ms: "Padam Objek?" },
  "delete.title_shape": { en: "Delete Shape?", ms: "Padam Bentuk?" },
  "delete.title_scene": { en: "Delete Scene?", ms: "Padam Scene?" },
  "delete.title_layer": { en: "Delete Layer?", ms: "Padam Lapisan?" },
  "delete.title_generic": { en: "Delete?", ms: "Padam?" },
  "delete.confirm_object": {
    en: "Are you sure you want to delete '{name}'?",
    ms: "Adakah anda pasti mahu memadam '{name}'?"
  },
  "delete.confirm_shape": {
    en: "Are you sure you want to delete this shape?",
    ms: "Adakah anda pasti mahu memadam bentuk ini?"
  },
  "delete.confirm_scene": {
    en: "Are you sure you want to delete scene '{name}'?",
    ms: "Adakah anda pasti mahu memadam scene '{name}'?"
  },
  "delete.confirm_layer": {
    en: "Are you sure you want to delete layer '{name}'?",
    ms: "Adakah anda pasti mahu memadam lapisan '{name}'?"
  },
  "delete.warning_permanent": {
    en: "This action cannot be undone.",
    ms: "Tindakan ini tidak boleh diundur."
  },

  // ===== GAME SETTINGS =====
  "game_settings.title": { en: "Game Settings", ms: "Tetapan Game" },
  "game_settings.app_info": { en: "App Information", ms: "Maklumat Aplikasi" },
  "game_settings.app_name": { en: "App Name", ms: "Nama Aplikasi" },
  "game_settings.app_name_placeholder": { en: "My Awesome Game", ms: "My Awesome Game" },
  "game_settings.package_name": { en: "Package Name", ms: "Nama Pakej" },
  "game_settings.package_name_placeholder": { en: "com.yourcompany.mygame", ms: "com.yourcompany.mygame" },
  "game_settings.package_name_hint": {
    en: "Format: com.company.appname (lowercase, no spaces)",
    ms: "Format: com.company.appname (huruf kecil, tiada ruang)"
  },
  "game_settings.version": { en: "Version", ms: "Versi" },
  "game_settings.version_placeholder": { en: "1.0.0", ms: "1.0.0" },
  "game_settings.app_icon": { en: "App Icon", ms: "Ikon Aplikasi" },
  "game_settings.app_icon_hint": {
    en: "App icon image (512x512 px recommended). Will be displayed on Android home screen.",
    ms: "Gambar ikon aplikasi (512x512 px disyorkan). Akan dipaparkan di home screen Android."
  },
  "game_settings.app_icon_upload": { en: "Upload Icon", ms: "Muat Naik Ikon" },
  "game_settings.splash_screen": { en: "Splash Screen", ms: "Skrin Pembuka" },
  "game_settings.splash_hint": {
    en: "Image shown briefly when the app opens (before the game starts).",
    ms: "Gambar yang dipaparkan seketika semasa app dibuka (sebelum game mula)."
  },
  "game_settings.splash_upload": { en: "Upload Splash", ms: "Muat Naik Splash" },
  "game_settings.startup_scene": { en: "Startup Scene", ms: "Scene Permulaan" },
  "game_settings.startup_scene_hint": {
    en: "First scene when the exported game or Play (export) starts — usually the main menu. Run in the editor always starts the scene you are editing.",
    ms: "Scene pertama bila game export atau Play (export) dimula — biasanya menu utama. Run dalam engine mula pada scene yang sedang diedit."
  },
  "game_settings.startup_scene_none": { en: "— Select Scene —", ms: "— Pilih Scene —" },
  "engine_settings.display_orientation": { en: "Display Orientation", ms: "Orientasi Paparan" },
  "engine_settings.display_mode": { en: "Display Mode", ms: "Mod Paparan" },
  "engine_settings.display_mode_cover": { en: "Cover · Fill Screen", ms: "Cover · Skrin Penuh" },
  "engine_settings.display_mode_fit": { en: "Fit · Whole Canvas", ms: "Fit · Seluruh Kanvas" },
  "game_settings.orientation": { en: "Screen Orientation", ms: "Orientasi Skrin" },
  "game_settings.orientation_hint": {
    en: "Device rotation lock. Auto follows the Display Orientation below.",
    ms: "Kunci putaran peranti. Auto mengikut Orientasi Paparan di bawah."
  },
  "game_settings.display_orientation": { en: "Display Orientation", ms: "Orientasi Paparan" },
  "game_settings.display_orientation_hint": {
    en: "Game canvas used by the editor preview, Run and every export. Same setting as Engine Settings → Resolution Mode.",
    ms: "Kanvas game yang digunakan oleh pratonton editor, Run dan semua export. Sama dengan Tetapan Enjin → Resolution Mode."
  },
  "game_settings.orientation_portrait": { en: "Portrait", ms: "Potret" },
  "game_settings.orientation_landscape": { en: "Landscape", ms: "Landskap" },
  "game_settings.orientation_auto": { en: "Auto", ms: "Auto" },
  "game_settings.theme_color": { en: "Theme Color", ms: "Warna Tema" },
  "game_settings.theme_color_hint": {
    en: "App's primary color (used for status bar, splash background, etc).",
    ms: "Warna utama aplikasi (digunakan untuk status bar, splash background, dll)."
  },
  "game_settings.export_info": {
    en: "This information will be used when exporting to APK.",
    ms: "Maklumat ini akan digunakan semasa export ke APK."
  },
  "game_settings.saved": { en: "Settings saved!", ms: "Tetapan disimpan!" },

  // ===== HOME PAGE =====
  "home.create_new": { en: "Create New", ms: "Buat Baharu" },
  "home.import": { en: "Import", ms: "Import" },
  "home.export_package": { en: "Export Game Package", ms: "Export Pakej Permainan" },
  "home.export_web": { en: "Export Game", ms: "Export Game" },
  "home.convert_apk": { en: "Convert to APK (web)", ms: "Tukar ke APK (web)" },
  "home.export_info": {
    en: "This information will be used when exporting to APK.",
    ms: "Maklumat ini akan digunakan semasa export ke APK."
  },
  "home.preflight_passed": {
    en: "Preflight passed. The .aegame.json package is ready for the standalone build pipeline.",
    ms: "Pemeriksaan lulus. Pakej .aegame.json sedia untuk saluran bina."
  },

  // ===== ACCOUNT =====
  "account.title": { en: "Account", ms: "Akaun" },
  "account.create_account": { en: "Create Account", ms: "Daftar Akaun" },
  "account.sign_in": { en: "Sign In", ms: "Log Masuk" },
  "account.username": { en: "Username", ms: "Nama Pengguna" },
  "account.password": { en: "Password", ms: "Kata Laluan" },
  "account.email": { en: "Email", ms: "E-mel" },
  "account.display_name": { en: "Display Name", ms: "Nama Paparan" },
  "account.member_since": { en: "Member since", ms: "Ahli sejak" },
  "account.verified": { en: "Verified Account", ms: "Akaun Disahkan" },
  "account.sign_out": { en: "Sign Out", ms: "Log Keluar" },
  "account.storage_used": { en: "Storage Used", ms: "Storan Digunakan" },
  "account.storage_quota": { en: "Storage Quota", ms: "Kuota Storan" },
  "account.tokens_balance": { en: "Tokens", ms: "Token" },
  "account.captcha_required": { en: "Solving captcha...", ms: "Selesaikan captcha..." },
  "account.captcha_failed": { en: "Captcha failed. Please try again.", ms: "Captcha gagal. Sila cuba lagi." },
  "account.captcha_solving": { en: "Computing proof-of-work...", ms: "Mengira bukti kerja..." },
  "account.login_failed": { en: "Login failed. Check your credentials.", ms: "Log masuk gagal. Semak kata laluan." },
  "account.signup_failed": { en: "Signup failed.", ms: "Pendaftaran gagal." },
  "account.username_taken": { en: "Username already taken", ms: "Nama pengguna telah diambil" },
  "account.email_taken": { en: "Email already registered", ms: "E-mel telah didaftarkan" },
  "account.guest_mode": { en: "Guest (sign in to save progress)", ms: "Tetamu (log masuk untuk simpan kemajuan)" },
  "account.server_storage": { en: "Server + Local", ms: "Pelayan + Tempatan" },

  // ===== GIFT / REWARDS =====
  "gift.title": { en: "Rewards", ms: "Ganjaran" },
  "gift.claimable_now": { en: "Claimable now", ms: "Boleh dituntut sekarang" },
  "gift.no_claimable": { en: "No rewards to claim yet. Keep playing!", ms: "Tiada ganjaran untuk dituntut. Teruskan bermain!" },
  "gift.claim": { en: "Claim", ms: "Tuntut" },
  "gift.claimed": { en: "Claimed", ms: "Dituntut" },
  "gift.locked": { en: "Locked", ms: "Terkunci" },
  "gift.tokens_earned": { en: "Tokens earned", ms: "Token diperoleh" },
  "gift.progress": { en: "Progress", ms: "Kemajuan" },
  "gift.reward_publish_first": { en: "First Published Game", ms: "Game Pertama Diterbitkan" },
  "gift.reward_publish_first_desc": { en: "Publish your first game to the Explorer", ms: "Terbitkan game pertama ke Explorer" },
  "gift.reward_publish_3": { en: "Prolific Developer", ms: "Pembangun Prolifik" },
  "gift.reward_publish_3_desc": { en: "Publish 3 different games", ms: "Terbitkan 3 game berbeza" },
  "gift.reward_publish_5": { en: "Game Studio", ms: "Studio Game" },
  "gift.reward_publish_5_desc": { en: "Publish 5 different games", ms: "Terbitkan 5 game berbeza" },
  "gift.reward_play_2": { en: "Curious Explorer", ms: "Peneroka Ingin Tahu" },
  "gift.reward_play_2_desc": { en: "Play 2 different games in Explorer", ms: "Main 2 game berbeza di Explorer" },
  "gift.reward_play_5": { en: "Game Enthusiast", ms: "Peminat Game" },
  "gift.reward_play_5_desc": { en: "Play 5 different games in Explorer", ms: "Main 5 game berbeza di Explorer" },
  "gift.reward_play_10": { en: "Game Connoisseur", ms: "Pakar Game" },
  "gift.reward_play_10_desc": { en: "Play 10 different games in Explorer", ms: "Main 10 game berbeza di Explorer" },
  "gift.reward_install_first": { en: "First Install", ms: "Pemasangan Pertama" },
  "gift.reward_install_first_desc": { en: "Install your first game from Explorer", ms: "Pasang game pertama dari Explorer" },
  "gift.reward_comment_first": { en: "First Comment", ms: "Komen Pertama" },
  "gift.reward_comment_first_desc": { en: "Post your first comment on a game", ms: "Hantar komen pertama pada game" },
  "gift.reward_vote_first": { en: "First Vote", ms: "Undi Pertama" },
  "gift.reward_vote_first_desc": { en: "Cast your first vote on a game", ms: "Berikan undi pertama pada game" },
  "gift.reward_daily_login": { en: "Daily Login", ms: "Log Masuk Harian" },
  "gift.reward_daily_login_desc": { en: "Log in today", ms: "Log masuk hari ini" },

  // ===== TOKEN =====
  "token.name": { en: "Token", ms: "Token" },
  "token.balance": { en: "Token Balance", ms: "Baki Token" },
  "token.earned": { en: "Earned", ms: "Diperoleh" },
};
