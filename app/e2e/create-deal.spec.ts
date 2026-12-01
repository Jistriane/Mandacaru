// E2E: fluxo de criação de escrow em /novo (sem carteira conectada)
import { test, expect } from './fixtures';

test.describe('Novo escrow - sem carteira', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/novo');
    await page.waitForLoadState('networkidle');
  });

  test('exibe o título da página', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Novo escrow' })).toBeVisible();
  });

  test('exibe as quatro etapas do wizard', async ({ page }) => {
    const etapas = page.getByRole('list', { name: 'Etapas' }).getByRole('listitem');
    await expect(etapas).toHaveText(['1. Partes', '2. Valor e token', '3. Prazo', '4. Revisão']);
  });
});
