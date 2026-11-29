// E2E tests for Dispute Flow
import { test, expect } from '@playwright/test';

test.describe('Dispute Flow - Landing Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
  });

  test('should not show dispute modal when wallet not connected', async ({ page }) => {
    await expect(page.getByText(/dispute:/i)).not.toBeVisible();
  });

  test('should not show dispute buttons when wallet not connected', async ({ page }) => {
    await expect(page.getByRole('button', { name: /open dispute/i })).not.toBeVisible();
  });
});