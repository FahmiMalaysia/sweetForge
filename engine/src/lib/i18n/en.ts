/**
 * English translations — default fallback language.
 *
 * Setiap key yang wujud dalam sistem mesti ada entry `en` (wajib).
 * Bahasa lain (ms, id, es) boleh fallback ke `en` kalau key tak ada.
 *
 * Untuk tambah string baru, tambah key di sini + dalam fail bahasa lain.
 * Kalau fail bahasa lain tak ada key tersebut, ia akan fallback ke English.
 */
import type { TranslationDict } from "./types";

export const en: TranslationDict = {
  // ===== COMMON UI =====
  "common.save": { en: "Save" },
  "common.cancel": { en: "Cancel" },
  "common.close": { en: "Close" },
  "common.delete": { en: "Delete" },
  "common.confirm": { en: "Confirm" },
  "common.search": { en: "Search..." },
  "common.add": { en: "Add" },
  "common.edit": { en: "Edit" },
  "common.duplicate": { en: "Duplicate" },
  "common.copy": { en: "Copy" },
  "common.paste": { en: "Paste" },
  "common.reset": { en: "Reset" },
  "common.expand_all": { en: "Expand All" },
  "common.collapse_all": { en: "Collapse All" },

  // ===== EDITOR PANELS =====
  "editor.hierarchy": { en: "Hierarchy" },
  "editor.properties": { en: "Properties" },
  "editor.scene": { en: "Scene" },
  "editor.empty_scene": { en: "Empty scene" },
  "editor.add_node": { en: "Add Node" },
  "editor.objects_count": { en: "objects" },
  "editor.text_content": { en: "Text Content" },
  "editor.size": { en: "Size" },
  "editor.color": { en: "Color" },
  "editor.align": { en: "Align" },
  "editor.outline": { en: "Outline" },
  "editor.font": { en: "Font" },
  "editor.text_opacity": { en: "Text Opacity" },
  "editor.shadow_outline": { en: "Shadow / Outline" },
  "editor.transform": { en: "Transform" },
  "editor.rotation": { en: "Rotation" },
  "editor.opacity": { en: "Opacity" },
  "editor.z_order": { en: "Z-Order" },
  "editor.collision": { en: "Collision" },
  "editor.rigidbody": { en: "Rigidbody" },
  "editor.sprite": { en: "Sprite" },
  "editor.animation": { en: "Animation" },
  "editor.script": { en: "Script" },
  "editor.add_component": { en: "+ Comp" },
  "editor.component_readonly": { en: "Components are read-only — add/edit components in the source scene." },
  "editor.stretch_image": { en: "Stretch Image" },
  "editor.autoplay": { en: "Autoplay" },
  "editor.loop": { en: "Loop" },
  "editor.speed": { en: "Speed" },
  "editor.gravity": { en: "Gravity" },
  "editor.body_type": { en: "Body Type" },
  "editor.sensor_type": { en: "Sensor Type" },

  // ===== RUN / DEBUG =====
  "run.debug": { en: "Debug" },
  "run.run": { en: "Run" },
  "run.stop": { en: "Stop" },
  "run.runtime_errors": { en: "Runtime Errors" },
  "run.debug_console": { en: "Debug Console" },

  // ===== DRAWING EDITOR =====
  "draw.brush": { en: "Brush" },
  "draw.eraser": { en: "Eraser" },
  "draw.bucket": { en: "Bucket" },
  "draw.layers": { en: "Layers" },
  "draw.shapes": { en: "Shapes" },
  "draw.add_shape": { en: "Add Shape" },
  "draw.box": { en: "Box" },
  "draw.circle": { en: "Circle" },
  "draw.camera_mode": { en: "Camera Mode — Drawing Paused" },
  "draw.gestures": { en: "Gestures" },
  "draw.gesture_1finger": { en: "1 finger" },
  "draw.gesture_2fingers": { en: "2 fingers" },
  "draw.gesture_2finger_double_tap": { en: "2-finger double-tap" },
  "draw.gesture_3finger_swipe": { en: "3-finger swipe ←/→" },
  "draw.gesture_wheel": { en: "Scroll wheel" },
  "draw.gesture_1finger_desc": { en: "Draw / Select" },
  "draw.gesture_2fingers_desc": { en: "Pan + Pinch zoom" },
  "draw.gesture_2finger_double_tap_desc": { en: "Fit view" },
  "draw.gesture_3finger_swipe_desc": { en: "Undo / Redo" },
  "draw.gesture_wheel_desc": { en: "Zoom (desktop)" },

  // ===== SCRIPT EDITOR =====
  "script.editor_mode": { en: "Editor Mode" },
  "script.code": { en: "Code" },
  "script.visual": { en: "Visual" },
  "script.visual_mode_legacy": {
    en: "Visual mode is legacy. Recommended to use Code mode."
  },
  "script.guide": { en: "Guide" },
  "script.click_guide_full_list": {
    en: "Click Guide for the full list"
  },
  "script.visual_editor_removed": {
    en: "Visual script editor (legacy) has been removed."
  },
  "script.switch_to_code": { en: "Switch to Code Mode" },
  "script.migrate_nodes_to_code": { en: "Migrate Nodes to Code" },
  "script.local_vars": { en: "Local Vars" },
  "script.quick_start": { en: "Quick Start" },
  "script.variables": { en: "- Variables -" },
  "script.export_failed": { en: "Failed to download source code" },

  // ===== SCRIPTING GUIDE =====
  "guide.title": { en: "Scripting Guide" },
  "guide.search_placeholder": { en: "Search topics..." },
  "guide.chapter": { en: "Chapter" },
  "guide.quick_reference": { en: "Quick Reference" },
  "guide.note": { en: "Note" },
  "guide.notes": { en: "Notes" },
  "guide.example": { en: "Example" },
  "guide.select_chapter": { en: "Select a chapter on the left" },
  "guide.no_result": { en: "No result" },

  // ===== SOUND MANAGER =====
  "sound.title": { en: "Sound Manager" },
  "sound.upload": { en: "Upload" },
  "sound.no_sounds": { en: "No sounds uploaded yet." },
  "sound.download": { en: "Download" },
  "sound.delete": { en: "Delete" },

  // ===== SETTINGS =====
  "settings.title": { en: "Settings" },
  "settings.language": { en: "Language" },
  "settings.language_description": {
    en: "Changes editor UI language, not in-game text."
  },
  "settings.graphics_quality": { en: "Graphics Quality" },
  "settings.high": { en: "High" },
  "settings.medium": { en: "Medium" },
  "settings.low": { en: "Low" },

  // ===== ERROR MESSAGES =====
  "error.object_not_found": {
    en: "Object not found. Check object names in the Hierarchy panel."
  },
  "error.sound_not_found": {
    en: "Sound asset not found. Open Sound Manager to see available sounds."
  },
  "error.invalid_argument": {
    en: "Invalid argument. Check the required data type."
  },
  "error.out_of_range": {
    en: "Value out of range. Check the required bounds."
  },
  "error.storage_unavailable": {
    en: "Storage not available. In Android APK, enable setDomStorageEnabled(true) in Java."
  },
  "error.script_execution_failed": {
    en: "Script execution failed"
  },

  // ===== DELETE CONFIRM DIALOG =====
  "delete.title_object": { en: "Delete Object?" },
  "delete.title_shape": { en: "Delete Shape?" },
  "delete.title_scene": { en: "Delete Scene?" },
  "delete.title_layer": { en: "Delete Layer?" },
  "delete.title_generic": { en: "Delete?" },
  "delete.confirm_object": {
    en: "Are you sure you want to delete '{name}'?"
  },
  "delete.confirm_shape": {
    en: "Are you sure you want to delete this shape?"
  },
  "delete.confirm_scene": {
    en: "Are you sure you want to delete scene '{name}'?"
  },
  "delete.confirm_layer": {
    en: "Are you sure you want to delete layer '{name}'?"
  },
  "delete.warning_permanent": {
    en: "This action cannot be undone."
  },

  // ===== GAME SETTINGS =====
  "game_settings.title": { en: "Game Settings" },
  "game_settings.app_info": { en: "App Information" },
  "game_settings.app_name": { en: "App Name" },
  "game_settings.app_name_placeholder": { en: "My Awesome Game" },
  "game_settings.package_name": { en: "Package Name" },
  "game_settings.package_name_placeholder": { en: "com.yourcompany.mygame" },
  "game_settings.package_name_hint": {
    en: "Format: com.company.appname (lowercase, no spaces)"
  },
  "game_settings.version": { en: "Version" },
  "game_settings.version_placeholder": { en: "1.0.0" },
  "game_settings.app_icon": { en: "App Icon" },
  "game_settings.app_icon_hint": {
    en: "App icon image (512x512 px recommended). Will be displayed on Android home screen."
  },
  "game_settings.app_icon_upload": { en: "Upload Icon" },
  "game_settings.splash_screen": { en: "Splash Screen" },
  "game_settings.splash_hint": {
    en: "Image shown briefly when the app opens (before the game starts)."
  },
  "game_settings.splash_upload": { en: "Upload Splash" },
  "game_settings.startup_scene": { en: "Startup Scene" },
  "game_settings.startup_scene_hint": {
    en: "First scene when the exported game or Play (export) starts — usually the main menu. Run in the editor always starts the scene you are editing."
  },
  "game_settings.startup_scene_none": { en: "— Select Scene —" },
  "engine_settings.display_orientation": { en: "Display Orientation" },
  "engine_settings.display_mode": { en: "Display Mode" },
  "engine_settings.display_mode_cover": { en: "Cover · Fill Screen" },
  "engine_settings.display_mode_fit": { en: "Fit · Whole Canvas" },
  "game_settings.orientation": { en: "Screen Orientation" },
  "game_settings.orientation_hint": {
    en: "Device rotation lock. Auto follows the Display Orientation below."
  },
  "game_settings.display_orientation": { en: "Display Orientation" },
  "game_settings.display_orientation_hint": {
    en: "Game canvas used by the editor preview, Run and every export. Same setting as Engine Settings → Resolution Mode."
  },
  "game_settings.orientation_portrait": { en: "Portrait" },
  "game_settings.orientation_landscape": { en: "Landscape" },
  "game_settings.orientation_auto": { en: "Auto" },
  "game_settings.theme_color": { en: "Theme Color" },
  "game_settings.theme_color_hint": {
    en: "App's primary color (used for status bar, splash background, etc)."
  },
  "game_settings.export_info": {
    en: "This information will be used when exporting to APK."
  },
  "game_settings.saved": { en: "Settings saved!" },

  // ===== HOME PAGE =====
  "home.create_new": { en: "Create New" },
  "home.import": { en: "Import" },
  "home.export_package": { en: "Export Game Package" },
  "home.export_web": { en: "Export Game" },
  "home.convert_apk": { en: "Convert to APK (web)" },
  "home.export_info": {
    en: "This information will be used when exporting to APK."
  },
  "home.preflight_passed": {
    en: "Preflight passed. The .aegame.json package is ready for the standalone build pipeline."
  },

  // ===== ACCOUNT =====
  "account.title": { en: "Account" },
  "account.create_account": { en: "Create Account" },
  "account.sign_in": { en: "Sign In" },
  "account.username": { en: "Username" },
  "account.password": { en: "Password" },
  "account.email": { en: "Email" },
  "account.display_name": { en: "Display Name" },
  "account.member_since": { en: "Member since" },
  "account.verified": { en: "Verified Account" },
  "account.sign_out": { en: "Sign Out" },
  "account.storage_used": { en: "Storage Used" },
  "account.storage_quota": { en: "Storage Quota" },
  "account.tokens_balance": { en: "Tokens" },
  "account.captcha_required": { en: "Solving captcha..." },
  "account.captcha_failed": { en: "Captcha failed. Please try again." },
  "account.captcha_solving": { en: "Computing proof-of-work..." },
  "account.login_failed": { en: "Login failed. Check your credentials." },
  "account.signup_failed": { en: "Signup failed." },
  "account.username_taken": { en: "Username already taken" },
  "account.email_taken": { en: "Email already registered" },
  "account.guest_mode": { en: "Guest (sign in to save progress)" },
  "account.server_storage": { en: "Server + Local" },

  // ===== GIFT / REWARDS =====
  "gift.title": { en: "Rewards" },
  "gift.claimable_now": { en: "Claimable now" },
  "gift.no_claimable": { en: "No rewards to claim yet. Keep playing!" },
  "gift.claim": { en: "Claim" },
  "gift.claimed": { en: "Claimed" },
  "gift.locked": { en: "Locked" },
  "gift.tokens_earned": { en: "Tokens earned" },
  "gift.progress": { en: "Progress" },
  "gift.reward_publish_first": { en: "First Published Game" },
  "gift.reward_publish_first_desc": { en: "Publish your first game to the Explorer" },
  "gift.reward_publish_3": { en: "Prolific Developer" },
  "gift.reward_publish_3_desc": { en: "Publish 3 different games" },
  "gift.reward_publish_5": { en: "Game Studio" },
  "gift.reward_publish_5_desc": { en: "Publish 5 different games" },
  "gift.reward_play_2": { en: "Curious Explorer" },
  "gift.reward_play_2_desc": { en: "Play 2 different games in Explorer" },
  "gift.reward_play_5": { en: "Game Enthusiast" },
  "gift.reward_play_5_desc": { en: "Play 5 different games in Explorer" },
  "gift.reward_play_10": { en: "Game Connoisseur" },
  "gift.reward_play_10_desc": { en: "Play 10 different games in Explorer" },
  "gift.reward_install_first": { en: "First Install" },
  "gift.reward_install_first_desc": { en: "Install your first game from Explorer" },
  "gift.reward_comment_first": { en: "First Comment" },
  "gift.reward_comment_first_desc": { en: "Post your first comment on a game" },
  "gift.reward_vote_first": { en: "First Vote" },
  "gift.reward_vote_first_desc": { en: "Cast your first vote on a game" },
  "gift.reward_daily_login": { en: "Daily Login" },
  "gift.reward_daily_login_desc": { en: "Log in today" },

  // ===== TOKEN =====
  "token.name": { en: "Token" },
  "token.balance": { en: "Token Balance" },
  "token.earned": { en: "Earned" },
};
