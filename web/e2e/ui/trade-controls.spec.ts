import { test, expect } from '../fixtures';
import { fund, openMarket } from '../helpers/env';
import { chooseOption } from '../helpers/dropdown';

test.use({ autoOpen: false, contextOptions: { reducedMotion: 'reduce' } });

for (const width of [320, 390, 820, 1280, 1440]) {
  test(`chart and order shortcuts at ${width}px preserve the draft and the selected side`, async ({ appPage: page, mock }) => {
    await page.setViewportSize({ width, height: 900 });
    await mock.seedHistory({ hours: 12, trades: 480, seed: 7 });
    await openMarket(page, mock, { connect: false });
    const by = (id: string) => page.getByTestId(id);
    await expect(by('chart-zoom-in')).toBeEnabled();
    await expect(by('chart-date')).toContainText('local');
    const legend = by('chart-legend');
    await expect(legend).toContainText('EXKCC');
    expect(await legend.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    const card = (await by('chart-section').boundingBox())!;
    for (const id of ['chart-expand', 'chart-zoom-reset']) {
      const control = (await by(id).boundingBox())!;
      expect(control.x + control.width).toBeLessThanOrEqual(card.x + card.width);
    }
    await by('order-side-buy').click();
    await by('order-amount').fill('3');
    await by('order-price').fill('0.0245');
    await expect(by('order-cost-preview')).toContainText('Available after connecting');
    await by('chart-zoom-in').click();
    await by('chart-zoom-out').click();
    await by('chart-zoom-reset').click();
    await expect(by('order-price')).toHaveValue('0.0245');
    await by('chart-interval-1d').click();
    await expect(by('chart-date')).toContainText('UTC');
    await by('order-quick-market').click();
    await expect(by('order-type')).toHaveAttribute('data-value', 'market');
    await expect(by('order-price-market')).toBeDisabled();
    await expect(by('order-amount')).toHaveValue('3');
    await by('order-quick-limit').click();
    await expect(by('order-quick-limit')).toHaveAttribute('aria-pressed', 'true');
    await expect(by('order-side-buy')).toHaveAttribute('aria-checked', 'true');
    await expect(by('order-amount')).toHaveValue('3');
    await chooseOption(by('order-type'), 'stopMarket');
    await expect(by('order-type')).toHaveAttribute('data-value', 'stopMarket');
    await chooseOption(by('order-type'), 'limit');
    await expect(by('order-quick-market')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('quick limit and market use the existing connected estimate and keep review separate', async ({ appPage: page, mock }) => {
  await fund(mock);
  await openMarket(page, mock);
  await page.getByTestId('order-side-buy').click();
  await page.getByTestId('order-amount').fill('3');
  await page.getByTestId('order-price').fill('0.0245');
  const total = page.getByTestId('order-cost-preview');
  await expect(total).toHaveText('0.0735 KAS');
  await page.getByTestId('order-quick-market').click();
  await expect(total).toContainText('KAS');
  await expect(total).not.toHaveText('0.0735 KAS');
  await expect(page.getByTestId('order-place')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('reset returns the same candle under a fixed cursor after zooming', async ({ appPage: page, mock }) => {
  await page.setViewportSize({ width: 1440, height: 940 });
  await mock.seedHistory({ hours: 24, trades: 900, seed: 23 });
  await openMarket(page, mock, { connect: false });
  const date = page.getByTestId('chart-date');
  await expect(page.getByTestId('chart-zoom-in')).toBeEnabled();
  await expect(date).toContainText('local');
  const box = (await page.locator('.chart-box').boundingBox())!;
  const inspect = async () => {
    await page.mouse.move(box.x + box.width * 0.35, box.y + 100);
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    return date.innerText();
  };
  const latest = await date.innerText();
  await expect.poll(inspect).not.toBe(latest);
  const start = await inspect();
  await page.getByTestId('chart-zoom-in').click();
  await expect.poll(inspect).not.toBe(start);
  expect(await inspect()).not.toBe(latest);
  await page.getByTestId('chart-zoom-reset').click();
  await expect.poll(inspect).toBe(start);
});
