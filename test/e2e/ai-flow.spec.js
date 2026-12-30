import { test, expect } from './fixtures.js';
import { openModeSelector } from './helpers.js';

test('Ancient Trials opens, exposes AI diagnostics tools, and reports a move without crashing', async ({ page }) => {
  const dialog = await openModeSelector(page);
  await dialog.getByRole('button', { name: /ANCIENT TRIALS/i }).click();

  const setupDialog = page.getByRole('dialog', { name: /Choose Your Trial/i });
  await expect(setupDialog).toBeVisible({ timeout: 15_000 });
  await setupDialog.getByRole('button', { name: /^Start Battle$/i }).click();
  await expect(setupDialog).toBeHidden({ timeout: 10_000 });

  const board = page.getByRole('grid', { name: /Battlefield/i });
  await expect(board).toBeVisible({ timeout: 20_000 });

  const expandDrawer = page.getByRole('button', { name: /Expand drawer/i });
  if (await expandDrawer.isVisible().catch(() => false)) {
    await expandDrawer.click();
  }

  const reportBtn = page.getByRole('button', { name: /Report move/i });
  const exportBtn = page.getByRole('button', { name: /Export AI log/i });
  await expect(reportBtn).toBeVisible();
  await expect(exportBtn).toBeVisible();

  await reportBtn.click();
  await expect(board).toBeVisible();
});
