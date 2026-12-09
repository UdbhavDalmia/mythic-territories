import { test, expect } from './fixtures.js';
import AxeBuilder from '@axe-core/playwright';
import { enterLobby, openModeSelector, startLocalMatch } from './helpers.js';

async function expectNoSeriousViolations(page, label) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const blocking = results.violations.filter(({ impact }) => impact === 'critical' || impact === 'serious');
  expect(blocking, `${label}: ${blocking.map(({ id, help }) => `${id}: ${help}`).join('; ')}`).toEqual([]);
}

test.describe('Automated accessibility scans', () => {
  test('lobby and mode selector have no serious WCAG violations', async ({ page }) => {
    await enterLobby(page);
    await expectNoSeriousViolations(page, 'Lobby');
    await openModeSelector(page);
    await expectNoSeriousViolations(page, 'Mode selector');
  });

  test('settings have no serious WCAG violations', async ({ page }) => {
    await page.goto('/?page=settings');
    const mutedButton = page.getByRole('button', { name: 'Enter muted' });
    if (await mutedButton.isVisible().catch(() => false)) await mutedButton.click();
    await expect(page.getByRole('heading', { name: 'Settings & Controls' })).toBeVisible();
    await expectNoSeriousViolations(page, 'Settings');
  });

  test('local battlefield has no serious WCAG violations', async ({ page }) => {
    await startLocalMatch(page);
    await expectNoSeriousViolations(page, 'Battlefield');
  });
});
