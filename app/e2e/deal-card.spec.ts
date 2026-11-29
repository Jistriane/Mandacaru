// E2E tests for DealCard interactions
import { test, expect } from '@playwright/test';

test.describe('Deal Card Interactions - Landing Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
  });

  test('should not show deals section when wallet not connected', async ({ page }) => {
    await expect(page.getByText(/your deals/i)).not.toBeVisible();
  });

  test('should not show deal cards when wallet not connected', async ({ page }) => {
    // Deal cards should not be visible without wallet
    const stateBadges = page.locator('.rounded-full.text-xs.font-medium');
    await expect(stateBadges).toHaveCount(0);
  });
});