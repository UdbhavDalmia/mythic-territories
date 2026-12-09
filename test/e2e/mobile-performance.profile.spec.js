import { test, expect } from './fixtures.js';
import { startLocalMatch } from './helpers.js';

test('synthetic lower-powered mobile gameplay profile stays within budgets', async ({ page, context }, testInfo) => {
  const session = await context.newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await session.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 120,
    downloadThroughput: 1_600_000 / 8,
    uploadThroughput: 750_000 / 8,
    connectionType: 'cellular4g'
  });
  await page.addInitScript(() => {
    window.__longTasks = [];
    new PerformanceObserver((list) => {
      window.__longTasks.push(...list.getEntries().map((entry) => entry.duration));
    }).observe({ type: 'longtask', buffered: true });
  });

  const startedAt = Date.now();
  const board = await startLocalMatch(page);
  const boardReadyMs = Date.now() - startedAt;
  await board.focus();
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Enter']) {
    await page.keyboard.press(key);
  }
  await page.waitForTimeout(1_000);

  const metrics = await page.evaluate(() => ({
    boardReadyMs: 0,
    domNodes: document.getElementsByTagName('*').length,
    longTaskCount: window.__longTasks?.length || 0,
    longestTaskMs: Math.max(0, ...(window.__longTasks || [])),
    transferBytes: performance.getEntriesByType('resource')
      .reduce((total, entry) => total + (entry.transferSize || 0), 0),
    heapBytes: performance.memory?.usedJSHeapSize ?? null
  }));
  metrics.boardReadyMs = boardReadyMs;

  await testInfo.attach('mobile-profile.json', {
    body: JSON.stringify(metrics, null, 2),
    contentType: 'application/json'
  });

  expect(metrics.boardReadyMs).toBeLessThan(20_000);
  expect(metrics.domNodes).toBeLessThan(3_500);
  expect(metrics.longestTaskMs).toBeLessThan(2_000);
  if (metrics.heapBytes !== null) expect(metrics.heapBytes).toBeLessThan(180 * 1024 * 1024);
});
