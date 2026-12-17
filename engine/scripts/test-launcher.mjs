/**
 * End-to-end smoke test for the game launcher.
 *
 * 1. Downloads a real published game zip from the storage server.
 * 2. Verifies the zip has `package.json` (the engine's aegame.zip format).
 * 3. Simulates what GameHubContext.launchGame() does:
 *    - Extract package.json
 *    - Parse it
 *    - Read manifest.json
 *    - Restore asset data URLs
 *    - Build the `window.__APPLET_GAME_PACKAGE__ = {...};` script
 * 4. Verifies the script is valid JS (parseable).
 * 5. Fetches the latest /export-runtime.js from the engine server.
 * 6. Verifies the runtime contains the boot function that reads
 *    `globalThis.__APPLET_GAME_PACKAGE__`.
 */

import JSZip from 'jszip';
import fs from 'node:fs';

const STORAGE = 'http://localhost:8440';

async function main() {
  // 1. List published games + pick the first one with a .aegame.zip
  const list = await fetch(`${STORAGE}/v1/users/default-user/objects?prefix=games%2F`, {
    headers: { 'X-User-Id': 'default-user' },
  }).then(r => r.json());
  const items = list.items || list.objects || [];
  const zipEntry = items.find(it => it.key.endsWith('.aegame.zip'));
  if (!zipEntry) {
    console.error('No .aegame.zip found on storage server. Publish a game first.');
    process.exit(1);
  }
  console.log('Found zip:', zipEntry.key);

  // 2. Download the zip
  const zipBuf = await fetch(`${STORAGE}/v1/users/default-user/objects/${zipEntry.key}`, {
    headers: { 'X-User-Id': 'default-user' },
  }).then(r => r.arrayBuffer());
  console.log('Downloaded zip:', zipBuf.byteLength, 'bytes');

  // 3. Inspect zip contents
  const zip = await JSZip.loadAsync(zipBuf);
  console.log('Zip contents:', Object.keys(zip.files).slice(0, 10));

  // 4. Verify package.json is present (engine format)
  const pkgFile = zip.file('package.json');
  if (!pkgFile) {
    console.error('FAIL: package.json not found in zip');
    process.exit(1);
  }
  console.log('PASS: package.json found');

  // 5. Parse the package
  const pkgJson = await pkgFile.async('string');
  const pkgObj = JSON.parse(pkgJson);
  console.log('Package format:', pkgObj.format, 'version:', pkgObj.version);

  // 6. Read manifest
  const manifestFile = zip.file('manifest.json');
  let manifest = null;
  if (manifestFile) {
    manifest = JSON.parse(await manifestFile.async('string'));
    console.log('Manifest assets:', manifest.assets?.length || 0);
  } else {
    console.log('No manifest.json (OK for old format)');
  }

  // 7. Restore asset data URLs (same logic as launchGame)
  let restoredCount = 0;
  if (pkgObj.project?.assets && manifest) {
    for (const asset of pkgObj.project.assets) {
      if (asset._zipRef !== true) continue;
      const entry = manifest.assets.find(a => a.id === asset.id);
      if (!entry || !entry.file) continue;
      const assetFile = zip.file(entry.file);
      if (!assetFile) continue;
      const bytes = await assetFile.async('uint8array');
      let binary = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
      }
      asset.url = `data:${entry.mime};base64,${Buffer.from(binary, 'binary').toString('base64')}`;
      delete asset._zipRef;
      restoredCount++;
    }
  }
  console.log(`Restored ${restoredCount} asset data URLs`);

  // 8. Build the package script
  const packageScript = `window.__APPLET_GAME_PACKAGE__ = ${JSON.stringify(pkgObj)};`;
  console.log('Built package script:', packageScript.length, 'chars');

  // 9. Verify the script is valid JS (parseable)
  try {
    // Use Function constructor to test parseability without running.
    new Function(packageScript);
    console.log('PASS: package script is valid JS');
  } catch (e) {
    console.error('FAIL: package script is invalid JS:', e.message);
    process.exit(1);
  }

  // 10. Fetch the runtime from the engine server
  const runtimeUrl = 'http://localhost:3000/export-runtime.js';
  const runtimeResp = await fetch(runtimeUrl, { cache: 'no-store' });
  if (!runtimeResp.ok) {
    console.error(`FAIL: runtime fetch returned ${runtimeResp.status}`);
    process.exit(1);
  }
  const runtimeScript = await runtimeResp.text();
  console.log('Runtime fetched:', runtimeScript.length, 'chars');

  // 11. Verify runtime contains the boot function
  if (!runtimeScript.includes('__APPLET_GAME_PACKAGE__')) {
    console.error('FAIL: runtime does not reference __APPLET_GAME_PACKAGE__');
    process.exit(1);
  }
  if (!runtimeScript.includes('getElementById("app")')) {
    console.error('FAIL: runtime does not call getElementById("app")');
    process.exit(1);
  }
  console.log('PASS: runtime reads __APPLET_GAME_PACKAGE__ and mounts into #app');

  // 12. Build the full player HTML (mirrors buildPlayerHtml)
  const safePackageScript = packageScript.replace(/<\/script>/gi, '<\\/script>');
  const safeRuntimeScript = runtimeScript.replace(/<\/script>/gi, '<\\/script>');
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><title>Test</title></head>
<body>
<div id="app"></div>
<script>${safePackageScript}</script>
<script>${safeRuntimeScript}</script>
</body></html>`;
  console.log('Built player HTML:', html.length, 'chars');

  // 13. Save the HTML for inspection
  fs.writeFileSync('/tmp/test-player.html', html);
  console.log('Wrote test player HTML to /tmp/test-player.html');

  console.log('\n=== ALL CHECKS PASSED ===');
  console.log('The launcher should work end-to-end. Click Play on an installed game to verify in the browser.');
}

main().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
