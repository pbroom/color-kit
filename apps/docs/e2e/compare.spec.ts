import { expect, test } from '@playwright/test';
import summary from '../src/data/compare-summary.json' with { type: 'json' };

for (const width of [390, 1280]) {
  test(`comparison renders at ${width}px without page-wide horizontal scroll`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/', '/compare']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
}

test('the home section shows the summary and links to /compare', async ({
  page,
}) => {
  await page.goto('/');
  const section = page.getByRole('region', {
    name: 'Compared with other color libraries',
  });
  await expect(section).toBeVisible();
  const table = section.getByRole('table', {
    name: 'Selected features by library',
  });
  for (const feature of summary.features) {
    await expect(
      table.getByRole('rowheader', { name: feature.label }),
    ).toBeVisible();
  }
  await section.getByRole('link', { name: /Every feature/ }).click();
  await expect(page).toHaveURL(/\/compare$/);
  await expect(page.locator('h1')).toHaveText(
    'Compared with other color libraries',
  );
});
