/*
 * Adds the new `player.*` translation keys to:
 *   - The TranslationKeys interface
 *   - All 11 language dicts (en, ms, zh, es, fr, de, ja, ko, ru, pt, it)
 *
 * Each key gets a localized value per language. Idempotent: if a key already
 * exists in a dict, it is skipped for that dict.
 */
import fs from 'node:fs';

const FILE = '/home/z/my-project/game-hub-ui/i18n/translations.ts';
const src = fs.readFileSync(FILE, 'utf8');

// 1. Patch the TranslationKeys interface — insert new keys before `'footer.tagline':`
const interfaceBlock = `  // Game Player Overlay (executes installed game using the engine runtime)
  'player.launching': string;
  'player.exitHint': string;
  'player.loading': string;
  'player.launchFailed': string;
  'player.notInstalled': string;
  'player.corruptedZip': string;
  'player.runtimeFetchFailed': string;
  'player.close': string;
  'player.tapToFullscreen': string;

  // Footer
  'footer.brand': string;
  'footer.tagline': string;`;

let next = src.replace(
  /  \/\/ Footer\n  'footer\.brand': string;\n  'footer\.tagline': string;/,
  interfaceBlock,
);
if (next === src) {
  console.error('FATAL: could not find interface footer block to patch');
  process.exit(1);
}

// 2. Per-language values for each new key.
const translations = {
  en: {
    'player.launching': 'Launching…',
    'player.exitHint': 'Press ESC or Back to exit',
    'player.loading': 'Loading game…',
    'player.launchFailed': 'Could not launch game.',
    'player.notInstalled': 'This game is not installed. Install it first.',
    'player.corruptedZip': 'The installed game data is corrupted. Try reinstalling.',
    'player.runtimeFetchFailed': 'Could not load the latest game runtime from the server.',
    'player.close': 'Close',
    'player.tapToFullscreen': 'Tap to enter fullscreen',
  },
  ms: {
    'player.launching': 'Memulakan…',
    'player.exitHint': 'Tekan ESC atau Back untuk keluar',
    'player.loading': 'Memuatkan permainan…',
    'player.launchFailed': 'Tidak dapat memulakan permainan.',
    'player.notInstalled': 'Permainan ini belum dipasang. Pasang dahulu.',
    'player.corruptedZip': 'Data permainan yang dipasang rosak. Cuba pasang semula.',
    'player.runtimeFetchFailed': 'Tidak dapat memuatkan runtime terbaharu dari pelayan.',
    'player.close': 'Tutup',
    'player.tapToFullscreen': 'Tekan untuk skrin penuh',
  },
  zh: {
    'player.launching': '正在启动…',
    'player.exitHint': '按 ESC 或返回键退出',
    'player.loading': '正在加载游戏…',
    'player.launchFailed': '无法启动游戏。',
    'player.notInstalled': '此游戏尚未安装，请先安装。',
    'player.corruptedZip': '已安装的游戏数据已损坏，请重新安装。',
    'player.runtimeFetchFailed': '无法从服务器加载最新游戏运行时。',
    'player.close': '关闭',
    'player.tapToFullscreen': '点击进入全屏',
  },
  es: {
    'player.launching': 'Iniciando…',
    'player.exitHint': 'Pulsa ESC o Atrás para salir',
    'player.loading': 'Cargando juego…',
    'player.launchFailed': 'No se pudo iniciar el juego.',
    'player.notInstalled': 'Este juego no está instalado. Instálalo primero.',
    'player.corruptedZip': 'Los datos del juego instalado están corruptos. Prueba a reinstalar.',
    'player.runtimeFetchFailed': 'No se pudo cargar el runtime más reciente del servidor.',
    'player.close': 'Cerrar',
    'player.tapToFullscreen': 'Toca para pantalla completa',
  },
  fr: {
    'player.launching': 'Lancement…',
    'player.exitHint': 'Appuyez sur Échap ou Retour pour quitter',
    'player.loading': 'Chargement du jeu…',
    'player.launchFailed': 'Impossible de lancer le jeu.',
    'player.notInstalled': "Ce jeu n'est pas installé. Installez-le d'abord.",
    'player.corruptedZip': 'Les données du jeu installé sont corrompues. Réessayez de réinstaller.',
    'player.runtimeFetchFailed': 'Impossible de charger le runtime le plus récent depuis le serveur.',
    'player.close': 'Fermer',
    'player.tapToFullscreen': 'Touchez pour plein écran',
  },
  de: {
    'player.launching': 'Starten…',
    'player.exitHint': 'ESC oder Zurück drücken zum Beenden',
    'player.loading': 'Spiel wird geladen…',
    'player.launchFailed': 'Spiel konnte nicht gestartet werden.',
    'player.notInstalled': 'Dieses Spiel ist nicht installiert. Bitte zuerst installieren.',
    'player.corruptedZip': 'Die installierten Spieldaten sind beschädigt. Bitte neu installieren.',
    'player.runtimeFetchFailed': 'Die neueste Spiel-Laufzeit konnte nicht vom Server geladen werden.',
    'player.close': 'Schließen',
    'player.tapToFullscreen': 'Tippen für Vollbild',
  },
  ja: {
    'player.launching': '起動中…',
    'player.exitHint': 'ESC または戻るで終了',
    'player.loading': 'ゲームを読み込み中…',
    'player.launchFailed': 'ゲームを起動できませんでした。',
    'player.notInstalled': 'このゲームはインストールされていません。先にインストールしてください。',
    'player.corruptedZip': 'インストール済みのゲームデータが破損しています。再インストールしてください。',
    'player.runtimeFetchFailed': 'サーバーから最新のゲームランタイムを読み込めませんでした。',
    'player.close': '閉じる',
    'player.tapToFullscreen': 'タップして全画面へ',
  },
  ko: {
    'player.launching': '시작 중…',
    'player.exitHint': 'ESC 또는 뒤로 가기로 종료',
    'player.loading': '게임 로드 중…',
    'player.launchFailed': '게임을 시작할 수 없습니다.',
    'player.notInstalled': '이 게은 설치되지 않았습니다. 먼저 설치하세요.',
    'player.corruptedZip': '설치된 게임 데이터가 손상되었습니다. 다시 설치해 보세요.',
    'player.runtimeFetchFailed': '서버에서 최신 게임 런타임을 로드할 수 없습니다.',
    'player.close': '닫기',
    'player.tapToFullscreen': '탭하여 전체화면',
  },
  ru: {
    'player.launching': 'Запуск…',
    'player.exitHint': 'Нажмите ESC или Назад для выхода',
    'player.loading': 'Загрузка игры…',
    'player.launchFailed': 'Не удалось запустить игру.',
    'player.notInstalled': 'Эта игра не установлена. Сначала установите её.',
    'player.corruptedZip': 'Установленные данные игры повреждены. Попробуйте переустановить.',
    'player.runtimeFetchFailed': 'Не удалось загрузить последнюю версию среды выполнения с сервера.',
    'player.close': 'Закрыть',
    'player.tapToFullscreen': 'Нажмите для полноэкранного режима',
  },
  pt: {
    'player.launching': 'Iniciando…',
    'player.exitHint': 'Pressione ESC ou Voltar para sair',
    'player.loading': 'Carregando jogo…',
    'player.launchFailed': 'Não foi possível iniciar o jogo.',
    'player.notInstalled': 'Este jogo não está instalado. Instale primeiro.',
    'player.corruptedZip': 'Os dados do jogo instalado estão corrompidos. Tente reinstalar.',
    'player.runtimeFetchFailed': 'Não foi possível carregar o runtime mais recente do servidor.',
    'player.close': 'Fechar',
    'player.tapToFullscreen': 'Toque para tela cheia',
  },
  it: {
    'player.launching': 'Avvio…',
    'player.exitHint': 'Premi ESC o Indietro per uscire',
    'player.loading': 'Caricamento gioco…',
    'player.launchFailed': 'Impossibile avviare il gioco.',
    'player.notInstalled': 'Questo gioco non è installato. Installalo prima.',
    'player.corruptedZip': 'I dati del gioco installato sono danneggiati. Prova a reinstallare.',
    'player.runtimeFetchFailed': 'Impossibile caricare il runtime più recente dal server.',
    'player.close': 'Chiudi',
    'player.tapToFullscreen': 'Tocca per schermo intero',
  },
};

// 3. For each language dict, insert the new keys just before the `'footer.tagline'` line.
// We rely on the fact that every language dict ends with:
//   'footer.brand': '<localized>',
//   'footer.tagline': '<localized>',
// };
const langs = Object.keys(translations);
for (const lang of langs) {
  const dict = translations[lang];
  const lines = [];
  for (const [k, v] of Object.entries(dict)) {
    const escaped = String(v).replace(/'/g, "\\'");
    lines.push(`  '${k}': '${escaped}',`);
  }
  const insertBlock = lines.join('\n') + '\n';

  // Find the `'footer.brand': '<...>',` line within the <lang> dict.
  // Strategy: match the start of dict `const <lang>: Dict = {` and find the next
  // `'footer.brand':` after it, then insert BEFORE that line.
  const dictStartIdx = next.indexOf(`const ${lang}: Dict = {`);
  if (dictStartIdx === -1) {
    console.error(`FATAL: could not find dict start for ${lang}`);
    process.exit(1);
  }
  const footerIdx = next.indexOf("'footer.brand':", dictStartIdx);
  if (footerIdx === -1) {
    console.error(`FATAL: could not find 'footer.brand' for ${lang}`);
    process.exit(1);
  }
  // Skip if the new keys are already present (idempotency).
  const alreadyIdx = next.indexOf("'player.launching':", dictStartIdx);
  if (alreadyIdx !== -1 && alreadyIdx < footerIdx) {
    console.log(`Skipping ${lang} — player keys already present`);
    continue;
  }
  next = next.slice(0, footerIdx) + insertBlock + next.slice(footerIdx);
}

fs.writeFileSync(FILE, next);
console.log('Done. Wrote', Object.keys(translations).length, 'language dicts.');
