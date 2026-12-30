import { expect } from '@playwright/test';

export async function enterLobby(page) {
  await page.addInitScript(() => localStorage.setItem('mythic_welcome_seen', '1'));
  await page.goto('/');
  const mutedButton = page.getByRole('button', { name: 'Enter muted' });
  await expect(mutedButton.or(page.getByRole('button', { name: /^PLAY$/i })).first()).toBeVisible();
  if (await mutedButton.isVisible().catch(() => false)) {
    await mutedButton.click();
  }
  await expect(page.getByRole('button', { name: /^PLAY$/i })).toBeVisible();
}

export async function openModeSelector(page) {
  await enterLobby(page);
  await page.getByRole('button', { name: /^PLAY$/i }).click();
  const dialog = page.getByRole('dialog', { name: 'Select Mode' });
  await expect(dialog).toBeVisible();
  return dialog;
}

export async function startLocalMatch(page, format = 'Quick') {
  const dialog = await openModeSelector(page);
  await dialog.getByRole('button', { name: /PASS & PLAY/i }).click();
  const choice = page.getByRole('group', { name: 'Battle format' }).getByRole('button', { name: new RegExp(format, 'i') });
  await choice.click();
  await page.getByRole('button', { name: /^Start Battle$/i }).click();
  const board = page.getByRole('grid', { name: /Battlefield/i });
  await expect(board).toBeVisible({ timeout: 20_000 });
  return board;
}
