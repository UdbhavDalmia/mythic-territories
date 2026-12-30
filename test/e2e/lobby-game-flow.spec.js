import { test, expect } from './fixtures.js';
import { enterLobby, openModeSelector, startLocalMatch } from './helpers.js';

test.describe('Lobby-to-match browser flows', () => {
  test('keyboard users can open, traverse, and close the mode dialog', async ({ page }) => {
    await enterLobby(page);
    await page.getByRole('button', { name: /^PLAY$/i }).focus();
    await page.keyboard.press('Enter');

    const dialog = page.getByRole('dialog', { name: 'Select Mode' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: /PASS & PLAY/i })).toBeFocused();

    await page.keyboard.press('Shift+Tab');
    await expect(dialog.getByRole('button', { name: /RETURN TO MENU/i })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name: /PASS & PLAY/i })).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: /^PLAY$/i })).toBeFocused();
  });

  test('Pass & Play reaches an interactive keyboard battlefield', async ({ page }) => {
    const board = await startLocalMatch(page);
    await board.focus();
    await expect(board).toHaveAttribute('aria-activedescendant', 'board-cell-0');

    await page.keyboard.press('ArrowRight');
    await expect(board).toHaveAttribute('aria-activedescendant', 'board-cell-1');
    await expect(page.locator('#board-focused-cell-details')).toContainText(/Row \d+, column \d+/);

    await page.keyboard.press('End');
    await expect(board).toHaveAttribute('aria-activedescendant', 'board-cell-7');
    await page.keyboard.press('Home');
    await expect(board).toHaveAttribute('aria-activedescendant', 'board-cell-0');
    await page.keyboard.press('Space');
  });

  test('short landscape view keeps mode actions reachable', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'short-landscape', 'Short-height viewport contract');
    const dialog = await openModeSelector(page);
    const returnButton = dialog.getByRole('button', { name: /RETURN TO MENU/i });
    await returnButton.scrollIntoViewIfNeeded();
    await expect(returnButton).toBeInViewport();

    const dimensions = await dialog.evaluate((element) => ({
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
      overflowY: getComputedStyle(element).overflowY
    }));
    expect(dimensions.overflowY).toBe('auto');
    expect(dimensions.scrollHeight).toBeGreaterThanOrEqual(dimensions.clientHeight);
  });

  test('mobile match uses the compact layout without horizontal document overflow', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-chromium', 'Mobile-only compact-layout contract');
    await startLocalMatch(page);
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      documentWidth: document.documentElement.scrollWidth,
      boardWidth: document.querySelector('#gameBoard')?.getBoundingClientRect().width || 0,
      mobileHeaderVisible: getComputedStyle(document.querySelector('.mobile-only-header')).display !== 'none'
    }));
    expect(dimensions.documentWidth).toBeLessThanOrEqual(dimensions.viewport + 1);
    expect(dimensions.boardWidth).toBeLessThanOrEqual(dimensions.viewport + 1);
    expect(dimensions.mobileHeaderVisible).toBe(true);
  });
});
