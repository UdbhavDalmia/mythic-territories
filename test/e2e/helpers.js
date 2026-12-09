import { expect } from '@playwright/test';

export async function enterLobby(page) {
  await page.goto('/');
  const mutedButton = page.getByRole('button', { name: 'Enter muted' });
  if (await mutedButton.isVisible().catch(() => false)) {
    await mutedButton.click();
  }
  await expect(page.getByRole('button', { name: 'PLAY' })).toBeVisible();
}

export async function openModeSelector(page) {
  await enterLobby(page);
  await page.getByRole('button', { name: 'PLAY' }).click();
  const dialog = page.getByRole('dialog', { name: 'Select Game Mode' });
  await expect(dialog).toBeVisible();
  return dialog;
}

export async function startLocalMatch(page) {
  const dialog = await openModeSelector(page);
  await dialog.getByRole('button', { name: /PASS & PLAY/i }).click();
  const board = page.getByRole('grid', { name: /Battlefield/i });
  await expect(board).toBeVisible({ timeout: 20_000 });
  return board;
}
