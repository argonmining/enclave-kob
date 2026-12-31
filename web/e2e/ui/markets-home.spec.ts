import { expect, test } from '../fixtures';

test.use({ appPath: '/' });

for (const width of [320, 390, 760, 820, 1024, 1440]) {
  test(`markets open directly with usable identities at ${width}px`, async ({ appPage: page }) => {
    await page.setViewportSize({ width, height: 850 });
    const id = 'e5'.repeat(32);
    const link = page.getByTestId(`token-link-${id}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Markets' })).toBeVisible();
    await expect(link).toBeVisible();
    expect(await link.evaluate((el) => el.clientWidth >= el.scrollWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByTestId('markets-favorites').click();
    await expect(page.getByTestId('markets-favorites')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('token-list-empty')).toHaveText('No favorites yet.');
    await page.getByTestId('markets-reset').click();
    await expect(link).toBeVisible();
    await page.getByTestId('token-search').fill('nonexistent-token');
    await page.getByTestId('markets-reset').click();
    await expect(page.getByTestId('token-search')).toHaveValue('');
    await page.getByTestId(`token-last-${id}`).click();
    await expect(page).toHaveURL(new RegExp('#/market/' + id + '$'));
  });
}
