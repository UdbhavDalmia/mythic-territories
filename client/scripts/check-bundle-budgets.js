import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'client/dist');
const assetsDir = path.join(distDir, 'assets');
if (!fs.existsSync(assetsDir)) {
  throw new Error('client/dist/assets is missing. Run the production build before bundle:check.');
}

const jsAssets = fs.readdirSync(assetsDir)
  .filter((name) => name.endsWith('.js'))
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

const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
const modulePreloads = [...indexHtml.matchAll(/<link[^>]+rel=["']modulepreload["'][^>]+href=["']([^"']+)["'][^>]*>/g)]
  .map((match) => match[1]);
for (const deferredChunk of ['vendor-firebase-firestore', 'multiplayer']) {
  if (modulePreloads.some((href) => href.includes(deferredChunk))) {
    throw new Error(`${deferredChunk} must not be preloaded on the local-play entry path.`);
  }
}

console.log(`Bundle budgets passed: ${jsAssets.length} JS chunks; Firestore ${(firestore.bytes / 1024).toFixed(1)} KiB and deferred.`);
