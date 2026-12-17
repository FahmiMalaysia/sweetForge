/**
 * Español translations.
 *
 * Kalau key tak ada di sini, fallback ke `en` (English).
 */
import type { TranslationDict } from "./types";

export const es: TranslationDict = {
  // ===== COMMON UI =====
  "common.save": { en: "Save", es: "Guardar" },
  "common.cancel": { en: "Cancel", es: "Cancelar" },
  "common.close": { en: "Close", es: "Cerrar" },
  "common.delete": { en: "Delete", es: "Eliminar" },
  "common.confirm": { en: "Confirm", es: "Confirmar" },
  "common.search": { en: "Search...", es: "Buscar..." },
  "common.add": { en: "Add", es: "Añadir" },
  "common.edit": { en: "Edit", es: "Editar" },
  "common.duplicate": { en: "Duplicate", es: "Duplicar" },
  "common.copy": { en: "Copy", es: "Copiar" },
  "common.paste": { en: "Paste", es: "Pegar" },
  "common.reset": { en: "Reset", es: "Restablecer" },
  "common.expand_all": { en: "Expand All", es: "Expandir Todo" },
  "common.collapse_all": { en: "Collapse All", es: "Contraer Todo" },

  // ===== EDITOR PANELS =====
  "editor.hierarchy": { en: "Hierarchy", es: "Jerarquía" },
  "editor.properties": { en: "Properties", es: "Propiedades" },
  "editor.scene": { en: "Scene", es: "Escena" },
  "editor.empty_scene": { en: "Empty scene", es: "Escena vacía" },
  "editor.add_node": { en: "Add Node", es: "Añadir Nodo" },
  "editor.objects_count": { en: "objects", es: "objetos" },
  "editor.text_content": { en: "Text Content", es: "Contenido de Texto" },
  "editor.size": { en: "Size", es: "Tamaño" },
  "editor.color": { en: "Color", es: "Color" },
  "editor.align": { en: "Align", es: "Alinear" },
  "editor.outline": { en: "Outline", es: "Contorno" },
  "editor.font": { en: "Font", es: "Fuente" },
  "editor.text_opacity": { en: "Text Opacity", es: "Opacidad de Texto" },
  "editor.shadow_outline": { en: "Shadow / Outline", es: "Sombra / Contorno" },
  "editor.transform": { en: "Transform", es: "Transformar" },
  "editor.rotation": { en: "Rotation", es: "Rotación" },
  "editor.opacity": { en: "Opacity", es: "Opacidad" },
  "editor.z_order": { en: "Z-Order", es: "Orden Z" },
  "editor.collision": { en: "Collision", es: "Colisión" },
  "editor.rigidbody": { en: "Rigidbody", es: "Cuerpo Rígido" },
  "editor.sprite": { en: "Sprite", es: "Sprite" },
  "editor.animation": { en: "Animation", es: "Animación" },
  "editor.script": { en: "Script", es: "Script" },
  "editor.add_component": { en: "+ Comp", es: "+ Comp" },
  "editor.component_readonly": { en: "Components are read-only — add/edit components in the source scene.", es: "Componentes de solo lectura: añade o edita componentes en la escena fuente." },
  "editor.stretch_image": { en: "Stretch Image", es: "Estirar Imagen" },
  "editor.autoplay": { en: "Autoplay", es: "Reproducción automática" },
  "editor.loop": { en: "Loop", es: "Bucle" },
  "editor.speed": { en: "Speed", es: "Velocidad" },
  "editor.gravity": { en: "Gravity", es: "Gravedad" },
  "editor.body_type": { en: "Body Type", es: "Tipo de Cuerpo" },
  "editor.sensor_type": { en: "Sensor Type", es: "Tipo de Sensor" },

  // ===== RUN / DEBUG =====
  "run.debug": { en: "Debug", es: "Depurar" },
  "run.run": { en: "Run", es: "Ejecutar" },
  "run.stop": { en: "Stop", es: "Detener" },
  "run.runtime_errors": { en: "Runtime Errors", es: "Errores de Ejecución" },
  "run.debug_console": { en: "Debug Console", es: "Consola de Depuración" },

  // ===== SCRIPT EDITOR =====
  "script.editor_mode": { en: "Editor Mode", es: "Modo Editor" },
  "script.code": { en: "Code", es: "Código" },
  "script.visual": { en: "Visual", es: "Visual" },
  "script.visual_mode_legacy": {
    en: "Visual mode is legacy. Recommended to use Code mode.",
    es: "El modo visual es obsoleto. Se recomienda usar el modo Código."
  },
  "script.guide": { en: "Guide", es: "Guía" },
  "script.click_guide_full_list": {
    en: "Click Guide for the full list",
    es: "Haz clic en Guía para la lista completa"
  },
  "script.visual_editor_removed": {
    en: "Visual script editor (legacy) has been removed.",
    es: "El editor de scripts visual (obsoleto) ha sido eliminado."
  },
  "script.switch_to_code": { en: "Switch to Code Mode", es: "Cambiar a Modo Código" },
  "script.migrate_nodes_to_code": { en: "Migrate Nodes to Code", es: "Migrar Nodos a Código" },
  "script.local_vars": { en: "Local Vars", es: "Variables Locales" },
  "script.quick_start": { en: "Quick Start", es: "Inicio Rápido" },
  "script.variables": { en: "- Variables -", es: "- Variables -" },
  "script.export_failed": { en: "Failed to download source code", es: "Error al descargar el código fuente" },

  // ===== SCRIPTING GUIDE =====
  "guide.title": { en: "Scripting Guide", es: "Guía de Scripting" },
  "guide.search_placeholder": { en: "Search topics...", es: "Buscar temas..." },
  "guide.chapter": { en: "Chapter", es: "Capítulo" },
  "guide.quick_reference": { en: "Quick Reference", es: "Referencia Rápida" },
  "guide.note": { en: "Note", es: "Nota" },
  "guide.notes": { en: "Notes", es: "Notas" },
  "guide.example": { en: "Example", es: "Ejemplo" },
  "guide.select_chapter": {
    en: "Select a chapter on the left",
    es: "Selecciona un capítulo a la izquierda"
  },
  "guide.no_result": { en: "No result", es: "Sin resultados" },

  // ===== SOUND MANAGER =====
  "sound.title": { en: "Sound Manager", es: "Gestor de Sonido" },
  "sound.upload": { en: "Upload", es: "Subir" },
  "sound.no_sounds": { en: "No sounds uploaded yet.", es: "Aún no se han subido sonidos." },
  "sound.download": { en: "Download", es: "Descargar" },
  "sound.delete": { en: "Delete", es: "Eliminar" },

  // ===== SETTINGS =====
  "settings.title": { en: "Settings", es: "Configuración" },
  "settings.language": { en: "Language", es: "Idioma" },
  "settings.language_description": {
    en: "Changes editor UI language, not in-game text.",
    es: "Cambia el idioma de la UI del editor, no el texto del juego."
  },
  "settings.graphics_quality": { en: "Graphics Quality", es: "Calidad de Gráficos" },
  "settings.high": { en: "High", es: "Alto" },
  "settings.medium": { en: "Medium", es: "Medio" },
  "settings.low": { en: "Low", es: "Bajo" },

  // ===== ERROR MESSAGES =====
  "error.object_not_found": {
    en: "Object not found. Check object names in the Hierarchy panel.",
    es: "Objeto no encontrado. Verifica los nombres de objetos en el panel Jerarquía."
  },
  "error.sound_not_found": {
    en: "Sound asset not found. Open Sound Manager to see available sounds.",
    es: "Activo de sonido no encontrado. Abre el Gestor de Sonido para ver los sonidos disponibles."
  },
  "error.invalid_argument": {
    en: "Invalid argument. Check the required data type.",
    es: "Argumento inválido. Verifica el tipo de dato requerido."
  },
  "error.out_of_range": {
    en: "Value out of range. Check the required bounds.",
    es: "Valor fuera de rango. Verifica los límites requeridos."
  },
  "error.storage_unavailable": {
    en: "Storage not available. In Android APK, enable setDomStorageEnabled(true) in Java.",
    es: "Almacenamiento no disponible. En APK de Android, habilita setDomStorageEnabled(true) en Java."
  },
  "error.script_execution_failed": {
    en: "Script execution failed",
    es: "Ejecución de script fallida"
  },

  // ===== DELETE CONFIRM =====
  "delete.title_object": { en: "Delete Object?", es: "¿Eliminar Objeto?" },
  "delete.title_shape": { en: "Delete Shape?", es: "¿Eliminar Forma?" },
  "delete.title_scene": { en: "Delete Scene?", es: "¿Eliminar Escena?" },
  "delete.title_layer": { en: "Delete Layer?", es: "¿Eliminar Capa?" },
  "delete.title_generic": { en: "Delete?", es: "¿Eliminar?" },
  "delete.confirm_object": {
    en: "Are you sure you want to delete '{name}'?",
    es: "¿Estás seguro de que quieres eliminar '{name}'?"
  },
  "delete.confirm_shape": {
    en: "Are you sure you want to delete this shape?",
    es: "¿Estás seguro de que quieres eliminar esta forma?"
  },
  "delete.confirm_scene": {
    en: "Are you sure you want to delete scene '{name}'?",
    es: "¿Estás seguro de que quieres eliminar la escena '{name}'?"
  },
  "delete.confirm_layer": {
    en: "Are you sure you want to delete layer '{name}'?",
    es: "¿Estás seguro de que quieres eliminar la capa '{name}'?"
  },
  "delete.warning_permanent": {
    en: "This action cannot be undone.",
    es: "Esta acción no se puede deshacer."
  },

  // ===== GAME SETTINGS =====
  "game_settings.title": { en: "Game Settings", es: "Configuración del Juego" },
  "game_settings.app_info": { en: "App Information", es: "Información de la Aplicación" },
  "game_settings.app_name": { en: "App Name", es: "Nombre de la Aplicación" },
  "game_settings.app_name_placeholder": { en: "My Awesome Game", es: "My Awesome Game" },
  "game_settings.package_name": { en: "Package Name", es: "Nombre del Paquete" },
  "game_settings.package_name_placeholder": { en: "com.yourcompany.mygame", es: "com.yourcompany.mygame" },
  "game_settings.package_name_hint": {
    en: "Format: com.company.appname (lowercase, no spaces)",
    es: "Formato: com.company.appname (minúsculas, sin espacios)"
  },
  "game_settings.version": { en: "Version", es: "Versión" },
  "game_settings.version_placeholder": { en: "1.0.0", es: "1.0.0" },
  "game_settings.app_icon": { en: "App Icon", es: "Icono de la Aplicación" },
  "game_settings.app_icon_hint": {
    en: "App icon image (512x512 px recommended). Will be displayed on Android home screen.",
    es: "Imagen del icono de la aplicación (512x512 px recomendado). Se mostrará en la pantalla de inicio de Android."
  },
  "game_settings.app_icon_upload": { en: "Upload Icon", es: "Subir Icono" },
  "game_settings.splash_screen": { en: "Splash Screen", es: "Pantalla de Inicio" },
  "game_settings.splash_hint": {
    en: "Image shown briefly when the app opens (before the game starts).",
    es: "Imagen que se muestra brevemente cuando se abre la aplicación (antes de que comience el juego)."
  },
  "game_settings.splash_upload": { en: "Upload Splash", es: "Subir Splash" },
  "game_settings.startup_scene": { en: "Startup Scene", es: "Escena de Inicio" },
  "game_settings.startup_scene_hint": {
    en: "First scene when the exported game or Play (export) starts — usually the main menu. Run in the editor always starts the scene you are editing.",
    es: "Primera escena al iniciar el juego exportado o Play (export): normalmente el menú principal. Ejecutar en el editor siempre empieza en la escena que estás editando."
  },
  "game_settings.startup_scene_none": { en: "— Select Scene —", es: "— Seleccionar Escena —" },
  "engine_settings.display_orientation": { en: "Display Orientation", es: "Orientación de pantalla" },
  "engine_settings.display_mode": { en: "Display Mode", es: "Modo de pantalla" },
  "engine_settings.display_mode_cover": { en: "Cover · Fill Screen", es: "Cover · Pantalla completa" },
  "engine_settings.display_mode_fit": { en: "Fit · Whole Canvas", es: "Fit · Lienzo completo" },
  "game_settings.orientation": { en: "Screen Orientation", es: "Orientación de Pantalla" },
  "game_settings.orientation_hint": {
    en: "Device rotation lock. Auto follows the Display Orientation below.",
    es: "Bloqueo de rotación del dispositivo. Automático sigue la Orientación de Pantalla de abajo."
  },
  "game_settings.display_orientation": { en: "Display Orientation", es: "Orientación de Pantalla" },
  "game_settings.display_orientation_hint": {
    en: "Game canvas used by the editor preview, Run and every export. Same setting as Engine Settings → Resolution Mode.",
    es: "Lienzo del juego usado por la vista previa del editor, Run y todas las exportaciones. Igual que Configuración del Motor → Resolution Mode."
  },
  "game_settings.orientation_portrait": { en: "Portrait", es: "Retrato" },
  "game_settings.orientation_landscape": { en: "Landscape", es: "Paisaje" },
  "game_settings.orientation_auto": { en: "Auto", es: "Automático" },
  "game_settings.theme_color": { en: "Theme Color", es: "Color del Tema" },
  "game_settings.theme_color_hint": {
    en: "App's primary color (used for status bar, splash background, etc).",
    es: "Color principal de la aplicación (usado para la barra de estado, fondo de splash, etc)."
  },
  "game_settings.export_info": {
    en: "This information will be used when exporting to APK.",
    es: "Esta información se usará al exportar a APK."
  },
  "game_settings.saved": { en: "Settings saved!", es: "¡Configuración guardada!" },

  // ===== HOME PAGE =====
  "home.create_new": { en: "Create New", es: "Crear Nuevo" },
  "home.import": { en: "Import", es: "Importar" },
  "home.export_package": { en: "Export Game Package", es: "Exportar Paquete de Juego" },
  "home.export_web": { en: "Export Web ZIP", es: "Exportar Web ZIP" },
  "home.convert_apk": { en: "Convert to APK (web)", es: "Convertir a APK (web)" },
  "home.export_info": {
    en: "This information will be used when exporting to APK.",
    es: "Esta información se usará al exportar a APK."
  },
  "home.preflight_passed": {
    en: "Preflight passed. The .aegame.json package is ready for the standalone build pipeline.",
    es: "Verificación completada. El paquete .aegame.json está listo para el proceso de construcción independiente."
  },

  // ===== ACCOUNT =====
  "account.title": { en: "Account", es: "Cuenta" },
  "account.create_account": { en: "Create Account", es: "Crear Cuenta" },
  "account.sign_in": { en: "Sign In", es: "Iniciar Sesión" },
  "account.username": { en: "Username", es: "Nombre de Usuario" },
  "account.password": { en: "Password", es: "Contraseña" },
  "account.email": { en: "Email", es: "Correo" },
  "account.display_name": { en: "Display Name", es: "Nombre para Mostrar" },
  "account.member_since": { en: "Member since", es: "Miembro desde" },
  "account.verified": { en: "Verified Account", es: "Cuenta Verificada" },
  "account.sign_out": { en: "Sign Out", es: "Cerrar Sesión" },
  "account.storage_used": { en: "Storage Used", es: "Almacenamiento Usado" },
  "account.storage_quota": { en: "Storage Quota", es: "Cuota de Almacenamiento" },
  "account.tokens_balance": { en: "Tokens", es: "Fichas" },
  "account.captcha_required": { en: "Solving captcha...", es: "Resolviendo captcha..." },
  "account.captcha_failed": { en: "Captcha failed. Please try again.", es: "Captcha falló. Inténtalo de nuevo." },
  "account.captcha_solving": { en: "Computing proof-of-work...", es: "Calculando prueba de trabajo..." },
  "account.login_failed": { en: "Login failed. Check your credentials.", es: "Inicio de sesión fallido. Verifica tus credenciales." },
  "account.signup_failed": { en: "Signup failed.", es: "Registro fallido." },
  "account.username_taken": { en: "Username already taken", es: "Nombre de usuario ya tomado" },
  "account.email_taken": { en: "Email already registered", es: "Correo ya registrado" },
  "account.guest_mode": { en: "Guest (sign in to save progress)", es: "Invitado (inicia sesión para guardar progreso)" },
  "account.server_storage": { en: "Server + Local", es: "Servidor + Local" },

  // ===== GIFT / REWARDS =====
  "gift.title": { en: "Rewards", es: "Recompensas" },
  "gift.claimable_now": { en: "Claimable now", es: "Disponible ahora" },
  "gift.no_claimable": { en: "No rewards to claim yet. Keep playing!", es: "Sin recompensas aún. ¡Sigue jugando!" },
  "gift.claim": { en: "Claim", es: "Reclamar" },
  "gift.claimed": { en: "Claimed", es: "Reclamado" },
  "gift.locked": { en: "Locked", es: "Bloqueado" },
  "gift.tokens_earned": { en: "Tokens earned", es: "Fichas ganadas" },
  "gift.progress": { en: "Progress", es: "Progreso" },
  "gift.reward_publish_first": { en: "First Published Game", es: "Primer Juego Publicado" },
  "gift.reward_publish_first_desc": { en: "Publish your first game to the Explorer", es: "Publica tu primer juego en el Explorador" },
  "gift.reward_publish_3": { en: "Prolific Developer", es: "Desarrollador Prolífico" },
  "gift.reward_publish_3_desc": { en: "Publish 3 different games", es: "Publica 3 juegos diferentes" },
  "gift.reward_publish_5": { en: "Game Studio", es: "Estudio de Juegos" },
  "gift.reward_publish_5_desc": { en: "Publish 5 different games", es: "Publica 5 juegos diferentes" },
  "gift.reward_play_2": { en: "Curious Explorer", es: "Explorador Curioso" },
  "gift.reward_play_2_desc": { en: "Play 2 different games in Explorer", es: "Juega 2 juegos diferentes en el Explorador" },
  "gift.reward_play_5": { en: "Game Enthusiast", es: "Entusiasta de Juegos" },
  "gift.reward_play_5_desc": { en: "Play 5 different games in Explorer", es: "Juega 5 juegos diferentes en el Explorador" },
  "gift.reward_play_10": { en: "Game Connoisseur", es: "Experto en Juegos" },
  "gift.reward_play_10_desc": { en: "Play 10 different games in Explorer", es: "Juega 10 juegos diferentes en el Explorador" },
  "gift.reward_install_first": { en: "First Install", es: "Primera Instalación" },
  "gift.reward_install_first_desc": { en: "Install your first game from Explorer", es: "Instala tu primer juego del Explorador" },
  "gift.reward_comment_first": { en: "First Comment", es: "Primer Comentario" },
  "gift.reward_comment_first_desc": { en: "Post your first comment on a game", es: "Publica tu primer comentario en un juego" },
  "gift.reward_vote_first": { en: "First Vote", es: "Primer Voto" },
  "gift.reward_vote_first_desc": { en: "Cast your first vote on a game", es: "Emite tu primer voto en un juego" },
  "gift.reward_daily_login": { en: "Daily Login", es: "Inicio de Sesión Diario" },
  "gift.reward_daily_login_desc": { en: "Log in today", es: "Inicia sesión hoy" },

  // ===== TOKEN =====
  "token.name": { en: "Token", es: "Ficha" },
  "token.balance": { en: "Token Balance", es: "Saldo de Fichas" },
  "token.earned": { en: "Earned", es: "Ganado" },
};
