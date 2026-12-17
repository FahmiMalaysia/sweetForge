/**
 * Feature flags untuk Applet Engine.
 *
 * Centralized supaya senang toggle tanpa kacau code lain.
 * Bila teamwork dah matang, tukar COLLAB_ENABLED → true.
 */

// Collaboration / Teamwork — CLOSED (2026-11-08, security decision).
// Laporan semakan keselamatan jumpa masalah serius dalam sistem ini:
//   - Relay server tiada authentication, /health bocorkan room codes
//   - Room code guna Math.random() (boleh dijangka)
//   - Permission hanya disemak di client — pengguna boleh escalate jadi host
//   - LAN server bind 0.0.0.0:7777 tanpa password
// Sebab tu Collaboration DITUTUP penuh: semua entry points UI tak render,
// URL `?room=XXX` diabaikan (auto-join disabled), dan relay script
// (scripts/collab-relay.mjs) telah dipadam.
// Bila nak buka semula: kena re-design dulu — token room selamat, auth
// server-side untuk setiap tindakan, room code kripto-rawak, dan LAN
// server dengan authentication. Jangan flip flag ini sebelum itu.
export const COLLAB_ENABLED = false;

// Homepage hamburger menu (3-bar icon, top-left) yang buka side panel
// Create/Explore. Hidden sehingga panel tu stabil — bila nak enable
// semula, tukar ke true.
// Hidden sekarang sebab user tak nak orang tekan (no server yet).
export const HOME_SIDE_MENU_ENABLED = false;

// Side panel navigation buttons yang pergi ke page lain (Explore, Account,
// Tool, Inbox). Hidden sementara sebab user belum ada server — bila dah
// ada server, tukar ke true untuk pulihkan semua navigation entries.
// Code masih ada (hidden, bukan delete) — cuma tak render.
export const HOME_SIDE_NAV_OTHER_PAGES_ENABLED = false;

// Gift / Rewards button (icon hadiah) di header homepage.
// Hidden sementara sebab user belum ada server — bila dah ada server,
// tukar ke true untuk pulihkan.
export const GIFT_BUTTON_ENABLED = false;

// Server URL field dalam Settings modal homepage.
// Hidden sementara sebab user belum ada server — bila dah ada server,
// tukar ke true untuk pulihkan.
export const SERVER_URL_SETTINGS_ENABLED = false;

// Publish ke GameHub server — kawal semua entry points Publish
// (button Publish dalam dropdown project card di homepage).
// Server storage masih jalan di belakang (Play pages), cuma UI
// publish yang disembunyikan.
// Hidden sementara sebab user belum ada server — bila dah ada server,
// tukar ke true untuk pulihkan.
export const PUBLISH_UI_ENABLED = false;

// Scratch-style Visual Script editor ("Script Blocks"). AKTIF (2026-12-15):
// diminta pengguna melalui menu "+ Add" → "Script Blocks". Editor ini bukan
// format baharu — setiap blok menjana sumber Python-like yang sama dengan
// Code mode (ScriptComponent.code), jadi parser/bytecode/export tidak berubah.
// Kod lama kekal boleh edit dalam Code mode; blok Advanced Python menampung
// sintaks tanpa blok khusus.
export const VISUAL_SCRIPT_UI_ENABLED = true;

// Bila false, semua teamwork components return null dan button entry
// points tak render. URL `?room=XXX` diabaikan (auto-join disabled).
