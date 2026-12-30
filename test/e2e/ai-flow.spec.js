import { test, expect } from './fixtures.js';
import { openModeSelector } from './helpers.js';

test('Ancient Trials opens with AI controls, allows opening trial settings, and stays responsive', async ({ page }) => {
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
  await expect(page.locator('#aiMobileStatus, #aiMatchStatusCard').filter({ hasText: /Your Turn/i }).and(page.locator(':visible')).first()).toBeVisible();

  const changeSettingsBtn = page.getByRole('button', { name: /Change settings/i });
  if (await changeSettingsBtn.isVisible().catch(() => false)) {
    await changeSettingsBtn.click();
    await expect(setupDialog).toBeVisible({ timeout: 10_000 });
    await setupDialog.getByRole('button', { name: /^Start Battle$/i }).click();
    await expect(setupDialog).toBeHidden({ timeout: 10_000 });
  } else {
    await expect(page.getByRole('button', { name: /Abilities/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Battle History/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Fallen Units/i })).toBeVisible();
  }

  await expect(board).toBeVisible();
});
