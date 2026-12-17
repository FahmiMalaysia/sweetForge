#!/usr/bin/env python3
"""
convert.py — convert a SweetForge web-export ZIP into a signed, installable APK.

Usage:
  python3 convert.py --zip upload.zip --out game.apk [--app-name "My Game"]

Pipeline (no Gradle — ~5-10s per conversion):
  1. Locate the game export folder inside the ZIP
     (directory containing index.html + manifest.webmanifest / game-runtime.js).
  2. Read metadata: app name, orientation, version, theme color
     (manifest.webmanifest / README.txt) and launcher icon (app-icon.png).
  3. aapt2 compile + link: AndroidManifest + resources -> base.apk
     (--rename-manifest-package gives each game its own application id).
  4. Inject the prebuilt classes.dex (WebView host) and the game files
     under assets/www/ directly into the APK zip.
  5. zipalign + apksigner sign (local keystore, auto-generated on first run).

Environment:
  ANDROID_SDK_ROOT     default /home/z/my-project/tools/android-sdk
  SWEETFORGE_KS_PASS   keystore password (default: sweetforge-local-signing)

Output:
  Writes the APK to --out and prints a JSON summary line on stdout:
    {"result":"ok","app_name":...,"package":...,"orientation":...,...}
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
SDK = os.environ.get("ANDROID_SDK_ROOT", "/home/z/my-project/tools/android-sdk")
BT = os.path.join(SDK, "build-tools", "34.0.0")
AAPT2 = os.path.join(BT, "aapt2")
ZIPALIGN = os.path.join(BT, "zipalign")
APKSIGNER = os.path.join(BT, "apksigner")
PLATFORM_JAR = os.path.join(SDK, "platforms", "android-34", "android.jar")

DEX = os.path.join(HERE, "out", "classes.dex")
KEYSTORE = os.path.join(HERE, "out", "sweetforge.ks")
DEFAULT_ICON = os.path.join(HERE, "out", "default_icon.png")
KS_PASS = os.environ.get("SWEETFORGE_KS_PASS", "sweetforge-local-signing")
KS_ALIAS = "sweetforge"

MANIFEST_TPL = os.path.join(HERE, "AndroidManifest.xml")
STRINGS_TPL = os.path.join(HERE, "res", "values", "strings.xml")

MAX_ASSET_FILES = 5000
# ANTI-STALE KERNEL: snapshot engine semasa (untuk banding dengan runtime
# dalam ZIP). Jika ZIP membawa runtime lebih lama daripada engine semasa,
# parser Python-like dalam APK boleh lebih tua → "bug di APK tapi tak
# wujud di engine". Path ini sah semasa convert.py dijalankan dari repo
# engine (scripts/apk/ -> ../../public/export-runtime.js).
ENGINE_RUNTIME_JS = os.path.normpath(os.path.join(HERE, "..", "..", "public", "export-runtime.js"))
STAMP_RE = re.compile(r"build \d{4}-\d{2}-\d{2} \d{2}:\d{2}(?: \([0-9a-f]+\))?")
ORIENTATION_MAP = {
    # KUNCI ORIENTASI DEV (permintaan user: "buang auto rotation di apk",
    # "ia sepatutnya kunci atau kunci default yang diset oleh dev"):
    # landscape/portrait = KUNCI TETAP — sensor MATI, fon tegak tak akan
    # flip APK landscape lagi. Hanya "any" yang auto-rotate.
    "landscape": "landscape",
    "landscape-primary": "landscape",
    "landscape-secondary": "reverseLandscape",
    "portrait": "portrait",
    "portrait-primary": "portrait",
    "portrait-secondary": "reversePortrait",
    "natural": "portrait",
    "any": "fullSensor",
    "default": "sensorLandscape",
    "": "sensorLandscape",
}


def die(msg):
    print("ERROR: " + msg, file=sys.stderr)
    sys.exit(2)


def run(cmd, desc):
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
    except subprocess.TimeoutExpired:
        die("%s timed out" % desc)
    if proc.returncode != 0:
        tail = (proc.stderr or proc.stdout or "")[-1500:].strip()
        die("%s failed (exit %d):\n%s" % (desc, proc.returncode, tail))


def normalize_name(name):
    n = name.replace("\\", "/").lstrip("/")
    while n.startswith("./"):
        n = n[2:]
    return n


# FIX (MANUAL RE-ZIP, v1.4.6): ZIP yang dibina manual pada Android/macOS
# selalu membawa fail sistem yang mengacaukan pengesanan folder game
# (__MACOSX/ AppleDouble, .DS_Store, Thumbs.db). Tapis keluar supaya
# find_game_dir tak tersilap skor dan saiz www/ tak bengkak.
JUNK_TOKENS = ("__MACOSX/", ".DS_Store", "Thumbs.db", "desktop.ini")


def is_junk(name):
    lowered = name.lower()
    if lowered.startswith("__macosx/"):
        return True
    base = name.rsplit("/", 1)[-1]
    if base.startswith("._") or base in (".DS_Store", "Thumbs.db", "desktop.ini"):
        return True
    for token in JUNK_TOKENS:
        if token.lower() in lowered:
            return True
    return False


def find_game_dir(file_names):
    """Score every directory by web-export markers; the directory holding
    index.html together with manifest.webmanifest / game-runtime.js wins."""
    scores = {}
    for name in file_names:
        if is_junk(name):
            continue
        parent = name[: name.rfind("/")] if "/" in name else ""
        base = name.rsplit("/", 1)[-1].lower()
        score = scores.get(parent, 0)
        if base == "index.html":
            score += 10
        elif base == "manifest.webmanifest":
            score += 5
        elif base in ("game-runtime.js", "game-package.js", "capacitor-stubs.js",
                      "service-worker.js"):
            score += 3
        elif base == "app-icon.png":
            score += 2
        elif base == "readme.txt":
            score += 1
        scores[parent] = score
    if not scores:
        die("ZIP is empty.")
    best_dir = max(scores, key=lambda d: scores[d])
    if scores[best_dir] < 10:
        # FIX (CLARITY): papar kandungan ZIP supaya dev nampak sendiri apa
        # yang hilang (contoh: re-zip manual tanpa index.html).
        tops = sorted({n for n in file_names if not is_junk(n)})[:12]
        shown = "\n  ".join(tops)
        die("No game export found in the ZIP (need a folder containing "
            "index.html; manifest.webmanifest or game-runtime.js identify "
            "it unambiguously).\n"
            "First entries found in your ZIP:\n  " + shown + "\n"
            "Tip: when re-zipping manually on Android, select ALL exported "
            "files (the whole folder with index.html inside), not just some.")
    return best_dir


def read_metadata(zf, prefix):
    meta = {"name": None, "orientation": "", "version": None, "theme": None}

    # 1) manifest.webmanifest — primary source (baked from Game Settings)
    wm_path = prefix + "manifest.webmanifest"
    try:
        wm = json.loads(zf.read(wm_path).decode("utf-8", "replace"))
        if isinstance(wm.get("name"), str):
            meta["name"] = wm["name"].strip()
        meta["orientation"] = str(wm.get("orientation", "") or "").strip()
        meta["theme"] = wm.get("theme_color") or wm.get("background_color")
    except (KeyError, ValueError):
        pass

    # 2) README.txt — package/version/orientation notes from the exporter
    try:
        readme = zf.read(prefix + "README.txt").decode("utf-8", "replace")
        m = re.search(r"^Game:\s*(.+)$", readme, re.M)
        if m and not meta["name"]:
            meta["name"] = m.group(1).strip()
        m = re.search(r"^Version:\s*([\w.\-]+)$", readme, re.M)
        if m:
            meta["version"] = m.group(1)
        m = re.search(r"^Orientation:\s*(\S+)$", readme, re.M)
        if m and not meta["orientation"]:
            meta["orientation"] = m.group(1).strip()
    except (KeyError, ValueError):
        pass

    # 3) <title> fallback
    if not meta["name"]:
        try:
            html = zf.read(prefix + "index.html").decode("utf-8", "replace")[:20000]
            m = re.search(r"<title>([^<]{1,80})</title>", html)
            if m:
                meta["name"] = m.group(1).strip()
        except (KeyError, ValueError):
            pass
    return meta


PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


def _is_png(b):
    return b[:8] == PNG_MAGIC


# FIX ICON-PARITY: export lama (pra-v1.4) menulis bytes WebP ke fail bernama
# app-icon.png — pengesahan PNG-sahaja membuat icon jatuh ke default icon dan
# tak sama dengan paparan Game Settings. Android BitmapFactory decodes
# PNG/WebP/JPEG ikut KANDUNGAN (bukan extension), jadi ketiga-tiga format
# diterima di sini; build_icon() menukar ke PNG sebenar melalui PIL.
_WEBP_MAGIC = (b"RIFF", b"WEBP")
_JPEG_MAGIC = b"\xff\xd8\xff"

def _sniff_image(b):
    """PNG / WebP / JPEG sebenar (magic bytes) → True."""
    if not b or len(b) < 12:
        return False
    if b[:8] == PNG_MAGIC:
        return True
    if b[:4] == _WEBP_MAGIC[0] and b[8:12] == _WEBP_MAGIC[1]:
        return True
    if b[:3] == _JPEG_MAGIC:
        return True
    return False


def read_icon(zf, prefix):
    """Icon launcher — PNG SEBENAR sahaja.

    Export engine ≥ v1.4.0 re-encode icon ke PNG (canvas) sebelum tulis
    app-icon.png, jadi sumber #1 selalu sah. Untuk export lama yang tulis
    bytes WebP ke app-icon.png, sumber #3 (mipmap android-override) masih
    boleh menyelamatkan kalau ada.
    """
    # 1) app-icon.png / icon.png sebelah index.html (export engine ≥ 2026-12).
    #    Sniff ikut kandungan — PNG (v1.4+) ATAU WebP/JPEG (export lama).
    for cand in ("app-icon.png", "icon.png"):
        try:
            b = zf.read(prefix + cand)
            if _sniff_image(b):
                return b
        except KeyError:
            continue
    # 2) Fallback: app-icon.png di akar ZIP.
    for cand in ("app-icon.png", "/app-icon.png"):
        try:
            b = zf.read(cand)
            if _sniff_image(b):
                return b
        except KeyError:
            continue
    # 3) Fallback terakhir: icon yang DITANAM ke fail android oleh export
    #    (android-override/app/src/main/res/mipmap-*/ic_launcher.png) —
    #    ambil density terbesar (xxxhdpi 192px) sebagai sumber.
    mipmap_dirs = ("mipmap-xxxhdpi", "mipmap-xxhdpi", "mipmap-xhdpi",
                   "mipmap-hdpi", "mipmap-mdpi")
    for base in ("", "/"):
        for d in mipmap_dirs:
            for name in ("ic_launcher.png", "ic_launcher_round.png"):
                try:
                    b = zf.read(f"{base}android-override/app/src/main/res/{d}/{name}")
                    if _sniff_image(b):
                        return b
                except KeyError:
                    continue
    return None


def read_splash(zf, prefix):
    """SPLASH NATIVE (v1.4.0): baca splash-config.json + bitmaps dari export
    ZIP (ditulis oleh buildClientWebExport). Pulangkan (json_bytes, files)
    di mana files = dict nama-fail → bytes (PNG) untuk assets/ APK; (None,
    None) bila ZIP tiada splash config (export lama / splash tak aktif)."""
    try:
        cfg_raw = json.loads(zf.read(prefix + "splash-config.json").decode("utf-8", "replace"))
    except (KeyError, ValueError):
        return None, None
    if not isinstance(cfg_raw, dict):
        return None, None

    # Bitmap logo: fail re-encode v1.4 → undur splash.png (v1.3) → app-icon
    # (mod icon). Bitmap bg: splash-bg.png sahaja.
    logo = None
    for cand in ("splash-logo.png", "splash.png", "app-icon.png"):
        try:
            b = zf.read(prefix + cand)
            if _sniff_image(b):
                logo = b
                break
        except KeyError:
            continue
    bg = None
    try:
        b = zf.read(prefix + "splash-bg.png")
        if _sniff_image(b):
            bg = b
    except KeyError:
        pass

    # Kunci ref imej ikut bitmap yang BETUL-BETUL ada (native decode fail
    # ini daripada assets/ — jangan janji fail yang tak wujud).
    logo_cfg = cfg_raw.get("logo")
    if isinstance(logo_cfg, dict):
        logo_cfg["imageFile"] = "logo" if logo else None
    bg_cfg = cfg_raw.get("bg")
    if isinstance(bg_cfg, dict):
        bg_cfg["imageFile"] = "bg" if bg else None

    json_bytes = json.dumps(cfg_raw).encode("utf-8")
    files = {"splash.json": json_bytes}
    if logo:
        files["splash_logo.png"] = logo
    if bg:
        files["splash_bg.png"] = bg
    return json_bytes, files


def read_runtime_stamp(zf, prefix):
    """Cap versi runtime di dalam ZIP (dari game-runtime.js; fallback ke
    index.html yang inline runtime yang sama). Pulangkan None jika ZIP terlalu
    lama (pra-P10) sehingga runtime langsung tiada cap."""
    for cand in ("game-runtime.js", "index.html"):
        try:
            text = zf.read(prefix + cand).decode("utf-8", "replace")
        except KeyError:
            continue
        m = STAMP_RE.search(text)
        if m:
            return m.group(0)
    return None


def stamp_key(stamp):
    """Parse 'build YYYY-MM-DD HH:MM (...)' -> tuple boleh banding, atau None."""
    if not stamp:
        return None
    m = re.match(r"build (\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})", stamp)
    if not m:
        return None
    return tuple(int(g) for g in m.groups())


def read_engine_runtime_stamp():
    """Cap versi runtime engine SEMASA (snapshot public/export-runtime.js
    pada mesin penukar). None jika fail tiada (contoh penukar berjalan di
    luar repo engine)."""
    try:
        with open(ENGINE_RUNTIME_JS, "r", encoding="utf-8", errors="replace") as f:
            m = STAMP_RE.search(f.read())
        return m.group(0) if m else None
    except OSError:
        return None


def slugify(text, fallback="game"):
    s = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode()
    s = re.sub(r"[^a-z0-9]+", "", s.lower())
    return s[:24] or fallback


def build_icon(res_dir, icon_bytes):
    os.makedirs(os.path.join(res_dir, "drawable"), exist_ok=True)
    out_png = os.path.join(res_dir, "drawable", "ic_app.png")
    if icon_bytes:
        try:
            from PIL import Image
            import io as _io
            img = Image.open(_io.BytesIO(icon_bytes)).convert("RGBA")
            w, h = img.size
            side = min(w, h)
            img = img.crop(((w - side) // 2, (h - side) // 2,
                            (w + side) // 2, (h + side) // 2))
            img = img.resize((512, 512), Image.LANCZOS)
            img.save(out_png, "PNG")
            return "game icon"
        except Exception:
            pass
        # PIL missing/unreadable icon — fall back to raw bytes if PNG-plausible
        if icon_bytes[:8] == b"\x89PNG\r\n\x1a\n" and len(icon_bytes) < 4 * 1024 * 1024:
            with open(out_png, "wb") as f:
                f.write(icon_bytes)
            return "game icon (raw)"
    shutil.copyfile(DEFAULT_ICON, out_png)
    return "default icon"


def inject_into_apk(base_apk, www_dir, extra_assets=None):
    with zipfile.ZipFile(base_apk, "a", zipfile.ZIP_DEFLATED) as z:
        z.write(DEX, "classes.dex", compress_type=zipfile.ZIP_DEFLATED)
        # SPLASH NATIVE: assets/splash.json + bitmaps (bukan dalam www/ —
        # MainActivity baca terus melalui AssetManager).
        for name, data in (extra_assets or {}).items():
            if data:
                z.writestr("assets/" + name, data, compress_type=zipfile.ZIP_DEFLATED)
        count = 0
        for root, _dirs, files in os.walk(www_dir):
            for fn in sorted(files):
                full = os.path.join(root, fn)
                arc = "assets/www/" + os.path.relpath(full, www_dir).replace(os.sep, "/")
                z.write(full, arc, compress_type=zipfile.ZIP_DEFLATED)
                count += 1
                if count > MAX_ASSET_FILES:
                    die("Export has more than %d files — too large to package." % MAX_ASSET_FILES)


def ensure_build_pieces():
    missing = [p for p in (AAPT2, ZIPALIGN, APKSIGNER, PLATFORM_JAR) if not os.path.isfile(p)]
    if missing:
        die("Android SDK pieces missing under %s:\n  %s\n"
            "Download platform-34-ext7_r03.zip + build-tools_r34-linux.zip from "
            "dl.google.com/android/repository and unpack them there."
            % (SDK, "\n  ".join(missing)))
    if not os.path.isfile(DEX):
        # one-time: compile MainActivity + generate icon/keystore
        script = os.path.join(HERE, "build-template.sh")
        run(["bash", script], "build-template.sh (one-time template build)")
    if not os.path.isfile(DEFAULT_ICON):
        run(["python3", os.path.join(HERE, "make_default_icon.py"), DEFAULT_ICON],
            "default icon generation")


def ensure_keystore():
    if os.path.isfile(KEYSTORE):
        return
    keytool = shutil.which("keytool")
    if not keytool:
        die("keytool not found (install a JRE).")
    run([keytool, "-genkeypair", "-keystore", KEYSTORE, "-alias", KS_ALIAS,
         "-keyalg", "RSA", "-keysize", "2048", "-validity", "10950",
         "-storepass", KS_PASS, "-keypass", KS_PASS,
         "-dname", "CN=SweetForge Local Signing,O=SweetForge,C=MY"],
        "keystore generation")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip", required=True, help="uploaded export ZIP")
    ap.add_argument("--out", required=True, help="output APK path")
    ap.add_argument("--app-name", default=None, help="override app label")
    args = ap.parse_args()

    zip_path = os.path.abspath(args.zip)
    out_path = os.path.abspath(args.out)
    if not os.path.isfile(zip_path):
        die("ZIP not found: %s" % zip_path)

    ensure_build_pieces()
    ensure_keystore()

    with zipfile.ZipFile(zip_path) as zf:
        names = [normalize_name(i.filename) for i in zf.infolist() if not i.is_dir()]
        names = [n for n in names if n and not n.endswith("/")]
        game_dir = find_game_dir(names)
        prefix = game_dir + "/" if game_dir else ""
        game_files = [n for n in names if n.startswith(prefix) and not is_junk(n)]
        if prefix + "index.html" not in game_files:
            die("index.html missing in the detected game folder '%s'." % (game_dir or "<root>"))
        meta = read_metadata(zf, prefix)
        icon_bytes = read_icon(zf, prefix)
        splash_json, splash_files = read_splash(zf, prefix)
        # ANTI-STALE KERNEL: kenal pasti versi runtime yang dibawa ZIP dan
        # banding dengan snapshot engine semasa supaya penukar boleh beri
        # amaran jelas sebelum APK lama dipasang.
        runtime_zip = read_runtime_stamp(zf, prefix)
        runtime_engine = read_engine_runtime_stamp()
        # ANTI-STALE KERNEL (v1.4.6): banding ikut TARikh, bukan sama persis.
        # Dahulu: runtime_match = (runtime_zip == runtime_engine) — export
        # baru DARI engine semasa pun dihukum "OLD runtime" sebab stamp
        # tak pernah sama aksara-demi-aksara dengan snapshot penukar.
        # Kini: amaran HANYA bila stamp ZIP lebih LAMA daripada snapshot
        # engine penukar (betul-betul lapuk). ZIP lebih baru atau sama = OK.
        zip_key = stamp_key(runtime_zip)
        engine_key = stamp_key(runtime_engine)
        if engine_key is None:
            runtime_match = None
        elif zip_key is None:
            runtime_match = None
        else:
            runtime_match = zip_key >= engine_key

    app_name = (args.app_name or meta.get("name") or "SweetForge Game").strip()[:60] \
        or "SweetForge Game"
    package = "com.sweetforge.game." + slugify(args.app_name or meta.get("name") or "")
    version_name = meta.get("version") or "1.0.0"
    if not re.match(r"^[\w.\-]{1,20}$", version_name):
        version_name = "1.0.0"
    orientation = ORIENTATION_MAP.get(meta.get("orientation", "").lower(), "fullSensor")

    work = tempfile.mkdtemp(prefix="apk-build-")
    try:
        # --- extract game files under www/ ---
        www = os.path.join(work, "www")
        with zipfile.ZipFile(zip_path) as zf:
            for name in game_files:
                rel = name[len(prefix):]
                if not rel:
                    continue
                dest = os.path.normpath(os.path.join(www, rel))
                if not dest.startswith(os.path.normpath(www) + os.sep):
                    die("unsafe path inside ZIP: %s" % name)
                os.makedirs(os.path.dirname(dest), exist_ok=True)
                with zf.open(name) as src, open(dest, "wb") as dst:
                    shutil.copyfileobj(src, dst)

        # --- resources: strings + icon ---
        res_dir = os.path.join(work, "res")
        os.makedirs(os.path.join(res_dir, "values"), exist_ok=True)
        from xml.sax.saxutils import escape
        with open(STRINGS_TPL, "r", encoding="utf-8") as f:
            strings = f.read()
        strings = re.sub(r'(<string name="app_name">)[^<]*(</string>)',
                         lambda m: m.group(1) + escape(app_name) + m.group(2), strings)
        with open(os.path.join(res_dir, "values", "strings.xml"), "w", encoding="utf-8") as f:
            f.write(strings)
        icon_kind = build_icon(res_dir, icon_bytes)

        # --- manifest with per-game orientation ---
        with open(MANIFEST_TPL, "r", encoding="utf-8") as f:
            manifest_text = f.read()
        manifest_text = manifest_text.replace("__ORIENTATION__", orientation)
        manifest_file = os.path.join(work, "AndroidManifest.xml")
        with open(manifest_file, "w", encoding="utf-8") as f:
            f.write(manifest_text)

        # --- aapt2 compile + link ---
        res_zip = os.path.join(work, "res.zip")
        base_apk = os.path.join(work, "base.apk")
        run([AAPT2, "compile", "--dir", res_dir, "-o", res_zip], "aapt2 compile")
        run([AAPT2, "link",
             "-o", base_apk,
             "-I", PLATFORM_JAR,
             "--manifest", manifest_file,
             "-R", res_zip,
             "--auto-add-overlay",
             "--rename-manifest-package", package,
             "--version-code", "1",
             "--version-name", version_name,
             "--min-sdk-version", "21",
             "--target-sdk-version", "34"], "aapt2 link")

        # --- dex + assets (splash native assets disertakan sekali) ---
        inject_into_apk(base_apk, www, extra_assets=splash_files)

        # --- align + sign ---
        aligned = os.path.join(work, "aligned.apk")
        run([ZIPALIGN, "-f", "4", base_apk, aligned], "zipalign")
        run([APKSIGNER, "sign",
             "--ks", KEYSTORE, "--ks-pass", "pass:" + KS_PASS,
             "--ks-key-alias", KS_ALIAS, "--key-pass", "pass:" + KS_PASS,
             "--out", out_path, aligned], "apksigner sign")

        size = os.path.getsize(out_path)
        print(json.dumps({
            "result": "ok",
            "app_name": app_name,
            "package": package,
            "version": version_name,
            "orientation": orientation,
            "icon": icon_kind,
            "splash_native": bool(splash_json),
            "assets": sum(len(f) for _r, _d, f in os.walk(www)),
            "size": size,
            "runtime_zip": runtime_zip,
            "runtime_engine": runtime_engine,
            "runtime_match": runtime_match,
        }))
    finally:
        shutil.rmtree(work, ignore_errors=True)


if __name__ == "__main__":
    main()
