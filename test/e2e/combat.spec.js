import { test, expect } from './fixtures.js';
import { startLocalMatch } from './helpers.js';

async function focusCell(page, board, row, col) {
  const target = board.getByRole('gridcell', { name: new RegExp(`^Row ${row + 1}, column ${col + 1}(?:,|$)`) });
  const targetId = await target.getAttribute('id');
  const indexOf = (id) => Number(id.replace('board-cell-', ''));
  const current = indexOf(await board.getAttribute('aria-activedescendant'));
  const next = indexOf(targetId);
  const size = Math.sqrt(await board.getByRole('gridcell').count());
  const rows = Math.floor(next / size) - Math.floor(current / size);
  const cols = (next % size) - (current % size);

  for (let i = 0; i < Math.abs(rows); i++) await page.keyboard.press(rows < 0 ? 'ArrowUp' : 'ArrowDown');
  for (let i = 0; i < Math.abs(cols); i++) await page.keyboard.press(cols < 0 ? 'ArrowLeft' : 'ArrowRight');
  await expect(board).toHaveAttribute('aria-activedescendant', targetId);
}

for (const format of ['Quick', 'Classic']) {
  test(format + ' resolves a keyboard attack and hands the turn to Ash', async ({ page }) => {
    const board = await startLocalMatch(page, format);
    const size = format === 'Quick' ? 8 : 9;
    await expect(board.getByRole('gridcell')).toHaveCount(size * size);
    await page.getByRole('button', { name: /^Start(?: battle)?$/i }).click();
    await board.focus();

    // Quick uses a one-cell offset in the shared coordinate space.
    const offset = size === 8 ? 1 : 0;
    const col = size === 8 ? 5 : 4;
    const details = page.locator('#board-focused-cell-details');
    async function act(row, column) {
      await focusCell(page, board, row - offset, column - offset);
      await page.keyboard.press('Enter');
    }
    const approachSteps = format === 'Quick'
      ? [
          [7, 4, 6, col, 'Yeti'], [2, col, 3, col, 'Furnace Golem'],
          [6, col, 5, col, 'Yeti'], [3, col, 4, col, 'Furnace Golem']
        ]
      : [
          [8, 6, 7, 6, 'Frost Archer'], [1, col, 2, col, 'Furnace Golem'],
          [7, 4, 6, 4, 'Yeti'], [2, col, 3, col, 'Furnace Golem'],
          [6, 4, 5, 4, 'Yeti'], [3, col, 4, col, 'Furnace Golem']
        ];
    for (const [fromR, fromC, toR, toC, unit] of approachSteps) {
      await act(fromR, fromC);
      await act(toR, toC);
      await expect(details).toContainText(unit);
    }
    const hp = async () => Number((await details.innerText()).match(/Health ([0-9.]+) of/)[1]);
    const before = await hp();
    await act(5, col);
    await act(4, col);
    await expect(details).toContainText('Furnace Golem, ash.');
    await expect.poll(hp).toBeLessThan(before);
    await expect(page.locator('#turnLabel .turn-main')).toContainText(/: ASH$/);
  });
}
