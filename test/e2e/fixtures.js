import { test as base, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const MIME_TYPES = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
};

export const test = base.extend({
  page: async ({ page }, use) => {
    if (process.env.PLAYWRIGHT_STATIC_DIST === '1') {
      const dist = path.resolve(process.cwd(), 'client/dist');
      await page.route('http://mythic.local/**', async (route) => {
        const url = new URL(route.request().url());
        const requested = decodeURIComponent(url.pathname).replace(/^\/+/, '');
        let file = path.resolve(dist, requested || 'index.html');
        if (!file.startsWith(`${dist}${path.sep}`) && file !== path.join(dist, 'index.html')) {
          return route.abort();
        }
        if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
          file = path.join(dist, 'index.html');
        }
        return route.fulfill({
          status: 200,
          contentType: MIME_TYPES[path.extname(file)] || 'application/octet-stream',
          body: fs.readFileSync(file)
        });
      });
    }
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use(page);
  }
});

export { expect };
