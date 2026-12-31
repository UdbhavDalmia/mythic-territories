import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TOTAL_JS_BUDGET_BYTES = 2600 * 1024;
const TOTAL_CSS_BUDGET_BYTES = 300 * 1024;

const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const assetsDir = path.join(distDir, 'assets');
if (!fs.existsSync(assetsDir)) {
  throw new Error('client/dist/assets is missing. Run the production build before bundle:check.');
}

const assetEntries = fs.readdirSync(assetsDir);
const jsAssets = assetEntries
  .filter((name) => name.endsWith('.js'))
  .map((name) => ({ name, bytes: fs.statSync(path.join(assetsDir, name)).size }));
const cssAssets = assetEntries
  .filter((name) => name.endsWith('.css'))
  .map((name) => ({ name, bytes: fs.statSync(path.join(assetsDir, name)).size }));

const firestore = jsAssets.find(({ name }) => name.startsWith('vendor-firebase-firestore-'));
if (!firestore) throw new Error('Expected a separately lazy-loaded Firestore chunk.');
if (firestore.bytes > 600 * 1024) {
  throw new Error(`Firestore chunk is ${(firestore.bytes / 1024).toFixed(1)} KiB; budget is 600 KiB.`);
}

const oversizedCore = jsAssets.filter(({ name, bytes }) =>
  !name.startsWith('vendor-firebase-firestore-') && bytes > 450 * 1024
);
if (oversizedCore.length > 0) {
  throw new Error(`Core bundle budget exceeded: ${oversizedCore.map(({ name, bytes }) =>
    `${name} (${(bytes / 1024).toFixed(1)} KiB)`).join(', ')}`);
}

const totalJsBytes = jsAssets.reduce((sum, asset) => sum + asset.bytes, 0);
if (totalJsBytes > TOTAL_JS_BUDGET_BYTES) {
  throw new Error(`Total JS budget exceeded: ${(totalJsBytes / 1024).toFixed(1)} KiB; budget is ${TOTAL_JS_BUDGET_BYTES / 1024} KiB.`);
}

const totalCssBytes = cssAssets.reduce((sum, asset) => sum + asset.bytes, 0);
if (totalCssBytes > TOTAL_CSS_BUDGET_BYTES) {
  throw new Error(`Total CSS budget exceeded: ${(totalCssBytes / 1024).toFixed(1)} KiB; budget is ${TOTAL_CSS_BUDGET_BYTES / 1024} KiB.`);
}

const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
const modulePreloads = [...indexHtml.matchAll(/<link[^>]+rel=["']modulepreload["'][^>]+href=["']([^"']+)["'][^>]*>/g)]
  .map((match) => match[1]);
for (const deferredChunk of ['vendor-firebase', 'multiplayer']) {
  if (modulePreloads.some((href) => href.includes(deferredChunk))) {
    throw new Error(`${deferredChunk} must not be preloaded on the local-play entry path.`);
  }
}

console.log(
  `Bundle budgets passed: ${jsAssets.length} JS chunks (${(totalJsBytes / 1024).toFixed(1)} KiB), ` +
  `${cssAssets.length} CSS chunks (${(totalCssBytes / 1024).toFixed(1)} KiB); ` +
  `Firestore ${(firestore.bytes / 1024).toFixed(1)} KiB and all vendor-firebase* deferred.`
);
