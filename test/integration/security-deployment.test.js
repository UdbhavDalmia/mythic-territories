import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relative) => fs.readFileSync(path.resolve(root, relative), 'utf8');

describe('Integration: Firebase security boundaries', () => {
  test('full room documents require authenticated participant membership', () => {
    const rules = read('firestore.rules');
    assert.match(rules, /match \/rooms\/\{roomId\}/);
    assert.match(rules, /request\.auth != null/);
    assert.match(rules, /request\.auth\.uid in resource\.data\.playerUids/);
  });

  test('all direct client room writes are denied', () => {
    const rules = read('firestore.rules');
    const roomBlock = rules.slice(rules.indexOf('match /rooms/'), rules.indexOf('match /roomSummaries/'));
    assert.match(roomBlock, /allow write: if false/);
  });

  test('public summaries require auth, public waiting status, and deny client writes', () => {
    const rules = read('firestore.rules');
    const summaryBlock = rules.slice(rules.indexOf('match /roomSummaries/'), rules.indexOf('match /{document=**}'));
    assert.match(summaryBlock, /request\.auth != null/);
    assert.match(summaryBlock, /resource\.data\.isPublic == true/);
    assert.match(summaryBlock, /resource\.data\.status == 'WAITING'/);
    assert.match(summaryBlock, /allow write: if false/);
  });

  test('Firestore has a deny-by-default fallback', () => {
    assert.match(read('firestore.rules'), /match \/\{document=\*\*\}[\s\S]*allow read, write: if false/);
  });

  test('trusted room commands require authentication and restrict actions', () => {
    const fnSource = read('server/functions.js');
    const dispatchSource = read('server/dispatchAction.js');
    const roomsSource = read('server/rooms.js');
    assert.match(fnSource, /function requireAuth/);
    assert.match(fnSource, /Authentication is required/);
    assert.match(dispatchSource, /const ALLOWED_ACTIONS = new Set/);
    assert.match(dispatchSource, /permission-denied/);
    assert.match(roomsSource, /assertParticipant/);
  });

  test('server room codes use cryptographic randomness and strict validation', () => {
    const roomsSource = read('server/rooms.js');
    const configSource = read('shared/roomConfig.js');
    assert.match(roomsSource, /randomInt/);
    assert.match(configSource, /INVITE_ALPHABET/);
    assert.match(configSource, /VALID_CODE/);
    assert.match(configSource, /VALID_INVITE_CODE/);
    assert.doesNotMatch(roomsSource, /Math\.random\(\).*generateRoomCode/s);
  });

  test('server records authenticated UIDs separately from display player IDs', () => {
    const roomsSource = read('server/rooms.js');
    assert.match(roomsSource, /hostUid: uid/);
    assert.match(roomsSource, /playerUids: \[uid\]/);
    assert.match(roomsSource, /players: \[\{ id: playerId, uid/);
  });

  test('room summaries expose only public matchmaking metadata', () => {
    const roomsSource = read('server/rooms.js');
    const summary = roomsSource.slice(roomsSource.indexOf('function publicSummary'), roomsSource.indexOf('function writeSummary'));
    for (const field of ['id', 'status', 'isPublic', 'playerCount', 'hostFaction', 'createdAt', 'updatedAt']) {
      assert.ok(summary.includes(field));
    }
    const returnedPayload = summary.slice(summary.indexOf('return {'));
    for (const secret of ['gameState', 'playerUids', 'timers', 'hostUid']) {
      assert.doesNotMatch(returnedPayload, new RegExp(`\\b${secret}\\b`));
    }
  });

  test('Vercel endpoints enforce Firebase JWT auth, origin allowlist, and CRON_SECRET', () => {
    const roomApi = read('api/roomCommand.js');
    assert.match(roomApi, /jwtVerify/);
    assert.match(roomApi, /ALLOWED_ORIGINS/);
    assert.match(roomApi, /Access-Control-Allow-Origin/);
    const cronApi = read('api/cleanupStaleRooms.js');
    assert.match(cronApi, /CRON_SECRET/);
    assert.match(cronApi, /timingSafeEqual/);
  });
});

describe('Integration: hosting and offline delivery policy', () => {
  test('Project uses the pinned Node engine and configured Firestore rules', () => {
    const pkg = JSON.parse(read('package.json'));
    const config = JSON.parse(read('firebase.json'));
    assert.equal(pkg.engines.node, '>=24.0.0');
    assert.equal(config.firestore.rules, 'firestore.rules');
    assert.equal(config.hosting.public, 'client/dist');
  });

  test('hosting sends baseline browser security headers', () => {
    const config = JSON.parse(read('firebase.json'));
    const global = config.hosting.headers.find((entry) => entry.source === '**');
    const headers = Object.fromEntries(global.headers.map(({ key, value }) => [key, value]));
    for (const name of [
      'X-Content-Type-Options',
      'X-Frame-Options',
      'Referrer-Policy',
      'Permissions-Policy',
      'Strict-Transport-Security',
      'Cross-Origin-Opener-Policy',
      'Content-Security-Policy'
    ]) {
      assert.ok(headers[name], `${name} must be configured`);
    }
    assert.match(headers['Content-Security-Policy'], /default-src 'self'/);
    assert.match(headers['Content-Security-Policy'], /frame-ancestors 'self'/);
  });

  test('immutable assets are long cached while app shells and service worker are not', () => {
    const config = JSON.parse(read('firebase.json'));
    const bySource = Object.fromEntries(config.hosting.headers.map((entry) => [entry.source, entry.headers]));
    assert.match(bySource['/assets/**'][0].value, /immutable/);
    assert.match(bySource['/index.html'][0].value, /no-cache/);
    assert.match(bySource['/sw.js'][0].value, /no-cache/);
    assert.equal(bySource['/sw.js'][1].key, 'Service-Worker-Allowed');
  });

  test('service worker only intercepts same-origin GET requests', () => {
    const source = read('client/public/sw.js');
    assert.match(source, /event\.request\.method !== 'GET'/);
    assert.match(source, /url\.origin !== self\.location\.origin/);
  });

  test('service worker uses cache-first only for immutable assets and fonts', () => {
    const source = read('client/public/sw.js');
    assert.match(source, /pathname\.startsWith\('\/assets\/'\)/);
    assert.match(source, /pathname\.startsWith\('\/fonts\/'\)/);
    assert.match(source, /cacheFirst\(event\.request\)/);
  });

  test('large media uses stale-while-revalidate and navigation remains network-first', () => {
    const source = read('client/public/sw.js');
    for (const prefix of ['/images/', '/units/', '/badges/', '/sounds/']) {
      assert.ok(source.includes(`pathname.startsWith('${prefix}')`));
    }
    assert.match(source, /staleWhileRevalidate\(event\.request\)/);
    assert.match(source, /fetch\(event\.request\)\.catch\(\(\) => caches\.match/);
  });

  test('service worker activation removes obsolete cache versions', () => {
    const source = read('client/public/sw.js');
    assert.match(source, /caches\.keys\(\)/);
    assert.match(source, /key !== CACHE_NAME/);
    assert.match(source, /caches\.delete\(key\)/);
    assert.match(source, /self\.clients\.claim\(\)/);
  });
});
