import { expect, test } from './fixtures';

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`navegação acessível em ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.waitForLoadState('networkidle');

    if (viewport.width === 390) {
      await page.getByRole('button', { name: 'Abrir menu' }).click();
    }

    for (const [name, path] of [
      ['Painel', '/'],
      ['Novo escrow', '/novo'],
      ['Tribunal', '/tribunal'],
      ['Recibos', '/recibos'],
      ['Reputação', '/reputacao'],
    ]) {
      const link = page.getByRole('navigation').getByRole('link', { name, exact: true });
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', path);
    }

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
  });
}

test('páginas principais não ultrapassam a largura em telas pequenas', async ({ page }) => {
  const width = 390;
  await page.setViewportSize({ width, height: 844 });

  for (const route of ['/', '/novo', '/tribunal', '/recibos', '/reputacao', '/deals/invalid']) {
    await page.goto(route);
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('main')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), route).toBeLessThanOrEqual(width);
  }
});
