import { test, expect } from './fixtures.js';
import { startLocalMatch } from './helpers.js';

async function focusCell(page, board, row, col) {
  const target = board.getByRole('gridcell', { name: new RegExp(`^Row ${row + 1}, column ${col + 1}(?:,|$)`) });
  const targetId = await target.getAttribute('id');
  const indexOf = (id) => Number(id.replace('board-cell-', ''));
  const current = indexOf(await board.getAttribute('aria-activedescendant'));
  const next = indexOf(targetId);
  const rows = Math.floor(next / 10) - Math.floor(current / 10);
  const cols = (next % 10) - (current % 10);

  for (let i = 0; i < Math.abs(rows); i++) await page.keyboard.press(rows < 0 ? 'ArrowUp' : 'ArrowDown');
  for (let i = 0; i < Math.abs(cols); i++) await page.keyboard.press(cols < 0 ? 'ArrowLeft' : 'ArrowRight');
  await expect(board).toHaveAttribute('aria-activedescendant', targetId);
}

test('a Pass & Play attack damages the defender and hands the turn to Ash', async ({ page }) => {
  const board = await startLocalMatch(page);
  await page.getByRole('button', { name: /^Start(?: battle)?$/i }).click();
  await board.focus();

  async function actOn([row, col]) {
    await focusCell(page, board, row, col);
    await page.keyboard.press('Enter');
  }

  // Bring the Ice Weaver and Blood Wing into range through normal alternating turns.
  const approaches = [
    { from: [9, 3], to: [8, 4], unit: 'Ice Weaver', nextTeam: 'ASH' },
    { from: [2, 8], to: [4, 7], unit: 'Blood Wing', nextTeam: 'FROST' },
    { from: [8, 4], to: [7, 5], unit: 'Ice Weaver', nextTeam: 'ASH' },
    { from: [4, 7], to: [6, 6], unit: 'Blood Wing', nextTeam: 'FROST' }
  ];
  const turn = page.locator('#turnLabel .turn-main');
  const details = page.locator('#board-focused-cell-details');
  for (const { from, to, unit, nextTeam } of approaches) {
    await actOn(from);
    await actOn(to);
    await expect(details).toContainText(unit);
    await expect(turn).toContainText(new RegExp(`: ${nextTeam}$`));
  }

  await expect(details).toContainText('Health 6.5 of 6.5.');
  await actOn([7, 5]);
  await actOn([6, 6]);
  await expect(details).toContainText('Blood Wing, ash.');
  await expect(details).toContainText('Health 5 of 6.5.');
  await expect(turn).toContainText(/: ASH$/);
});
