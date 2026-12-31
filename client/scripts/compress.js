import crypto from 'node:crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'node:url';
import zlib from 'zlib';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(SCRIPT_DIR, '../dist');
const FIREBASE_CONFIG_PATH = path.resolve(SCRIPT_DIR, '../../firebase.json');

const INLINE_CSS_SCRIPT = "(function(){var l=document.getElementById('mt-async-css');if(!l)return;if(l.sheet){l.media='all';return;}l.addEventListener('load',function(){l.media='all';});})();";
const INLINE_CSS_SCRIPT_HASH = `'sha256-${crypto.createHash('sha256').update(INLINE_CSS_SCRIPT).digest('base64')}'`;

function assertCspHashMatches() {
  if (!fs.existsSync(FIREBASE_CONFIG_PATH)) {
    throw new Error(`firebase.json not found at ${FIREBASE_CONFIG_PATH}; cannot verify inline script CSP hash.`);
  }
  const config = JSON.parse(fs.readFileSync(FIREBASE_CONFIG_PATH, 'utf8'));
  const globalHeaders = config.hosting?.headers?.find((entry) => entry.source === '**')?.headers || [];
  const csp = globalHeaders.find((header) => header.key === 'Content-Security-Policy')?.value || '';
  if (!csp.includes(INLINE_CSS_SCRIPT_HASH)) {
    throw new Error(`Inline async CSS script hash ${INLINE_CSS_SCRIPT_HASH} is missing from firebase.json Content-Security-Policy.`);
  }
}

function getAllFiles(dir, fileList = []) {
  if (!fs.existsSync(dir)) return fileList;
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      getAllFiles(fullPath, fileList);
    } else {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

const EXTENSIONS = new Set(['.js', '.css', '.html', '.json', '.svg', '.webmanifest', '.xml', '.txt']);

console.log('⚡ Generating Brotli (level 11) and Gzip (level 9) pre-compressed assets...');

const indexPath = path.join(DIST_DIR, 'index.html');
let html = null;
let indexFd = null;
try {
  indexFd = fs.openSync(indexPath, fs.constants.O_RDWR | (fs.constants.O_NOFOLLOW || 0));
  html = fs.readFileSync(indexFd, 'utf8');
  const cssPattern = /<link rel="stylesheet" crossorigin href="(\/assets\/index-[^"]+\.css)">/;
  if (cssPattern.test(html)) {
    assertCspHashMatches();
    html = html.replace(
      cssPattern,
      `<link rel="preload" as="style" href="$1" crossorigin><link id="mt-async-css" rel="stylesheet" href="$1" crossorigin media="print"><noscript><link rel="stylesheet" href="$1" crossorigin></noscript><script>${INLINE_CSS_SCRIPT}</script>`
    );
  } else if (html.includes('id="mt-async-css"')) {
    assertCspHashMatches();
  } else {
    throw new Error('Expected Vite entry stylesheet tag in index.html; tag format may have changed.');
  }
  // Match entry module script tag and add modulepreload hint immediately before it to eliminate critical request chain warning
  const jsPattern = /<script(?:\s+async)?\s+type="module"\s+crossorigin\s+src="(\/assets\/index-[^"]+\.js)"><\/script>/;
  if (jsPattern.test(html)) {
    html = html.replace(
      jsPattern,
      '<link rel="modulepreload" crossorigin href="$1">\n  <script type="module" async crossorigin src="$1"></script>'
    );
  } else if (!/<script\s+type="module"\s+async\s+crossorigin\s+src="\/assets\/index-[^"]+\.js"><\/script>/.test(html)) {
    throw new Error('Expected Vite entry module script tag in index.html; tag format may have changed.');
  }
  const updated = Buffer.from(html, 'utf8');
  fs.ftruncateSync(indexFd, 0);
  let written = 0;
  while (written < updated.length) {
    written += fs.writeSync(indexFd, updated, written, updated.length - written, written);
  }
} catch (err) {
  if (err?.code !== 'ENOENT') throw err;
} finally {
  if (indexFd !== null) fs.closeSync(indexFd);
}

if (html !== null) {
  console.log('  ✓ Optimized dist/index.html: Made CSS non-render-blocking & entry JS async');

  const STATIC_ROUTES = [
    {
      dir: 'rules',
      url: 'https://mythic-territories.xyz/rules',
      title: 'Rulebook & Unit Guide — Mythic Territories',
      description: 'Master Mythic Territories rules, unit combat stats, faction traits, movement ranges, and special abilities for Frost and Ash.'
    },
    {
      dir: 'notes',
      url: 'https://mythic-territories.xyz/notes',
      title: 'Patch Notes & Changelog — Mythic Territories',
      description: 'Official patch notes, balance adjustments, unit reworks, and feature updates for Mythic Territories.'
    }
  ];

  for (const route of STATIC_ROUTES) {
    const routeHtml = html
      .replace(/<title>[^<]*<\/title>/, `<title>${route.title}</title>`)
      .replace(/(<meta\s+name="description"\s+content=")[^"]*(")/s, `$1${route.description}$2`)
      .replace(/(<link\s+rel="canonical"\s+href=")[^"]*(")/, `$1${route.url}$2`)
      .replace(/(<link\s+rel="alternate"\s+hreflang="x-default"\s+href=")[^"]*(")/, `$1${route.url}$2`)
      .replace(/(<link\s+rel="alternate"\s+hreflang="en"\s+href=")[^"]*(")/, `$1${route.url}$2`)
      .replace(/(<meta\s+property="og:title"\s+content=")[^"]*(")/, `$1${route.title}$2`)
      .replace(/(<meta\s+property="og:description"\s+content=")[^"]*(")/s, `$1${route.description}$2`)
      .replace(/(<meta\s+property="og:url"\s+content=")[^"]*(")/, `$1${route.url}$2`)
      .replace(/(<meta\s+name="twitter:title"\s+content=")[^"]*(")/, `$1${route.title}$2`)
      .replace(/(<meta\s+name="twitter:description"\s+content=")[^"]*(")/s, `$1${route.description}$2`);

    const routeDir = path.join(DIST_DIR, route.dir);
    fs.mkdirSync(routeDir, { recursive: true });
    fs.writeFileSync(path.join(routeDir, 'index.html'), routeHtml);
    console.log(`  ✓ Generated static SEO shell: dist/${route.dir}/index.html`);
  }
}

const files = getAllFiles(DIST_DIR);
let totalOriginal = 0;
let totalBrotli = 0;
let totalGzip = 0;
let count = 0;

for (const file of files) {
  const ext = path.extname(file).toLowerCase();
  if (!EXTENSIONS.has(ext)) continue;
  if (file.endsWith('.br') || file.endsWith('.gz')) continue;

  const content = fs.readFileSync(file);
  if (content.length < 256) continue; // skip tiny files

  const br = zlib.brotliCompressSync(content, {
    params: {
      [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
      [zlib.constants.BROTLI_PARAM_SIZE_HINT]: content.length
    }
  });

  const gz = zlib.gzipSync(content, { level: 9 });

  fs.writeFileSync(`${file}.br`, br);
  fs.writeFileSync(`${file}.gz`, gz);

  totalOriginal += content.length;
  totalBrotli += br.length;
  totalGzip += gz.length;
  count++;

  const rel = path.relative(DIST_DIR, file);
  if (rel.startsWith('assets/')) {
    const origKb = (content.length / 1024).toFixed(1);
    const brKb = (br.length / 1024).toFixed(1);
    const gzKb = (gz.length / 1024).toFixed(1);
    const savings = Math.round((1 - br.length / content.length) * 100);
    console.log(`  ✓ ${rel}: ${origKb} kB → br: ${brKb} kB (${savings}% smaller) [gz: ${gzKb} kB]`);
  }
}

const formatSavings = (compressed) => (
  totalOriginal > 0 ? Math.round((1 - compressed / totalOriginal) * 100) : 0
);
console.log(`\n🎉 Pre-compressed ${count} files:`);
console.log(`  Original: ${(totalOriginal / 1024).toFixed(1)} kB`);
console.log(`  Gzip (lvl 9):   ${(totalGzip / 1024).toFixed(1)} kB (${formatSavings(totalGzip)}% savings)`);
console.log(`  Brotli (lvl 11): ${(totalBrotli / 1024).toFixed(1)} kB (${formatSavings(totalBrotli)}% savings)\n`);
