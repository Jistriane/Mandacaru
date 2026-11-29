// E2E tests for creating a deal
import { test, expect } from '@playwright/test';

test.describe('Create Deal Flow - Landing Page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
  });

  test('should display landing page when wallet not connected', async ({ page }) => {
    await expect(page.getByText(/composable escrow with arbitration/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Connect Wallet to Start' })).toBeVisible();
  });

  test('should not show create deal form when wallet not connected', async ({ page }) => {
    // Create deal form should not be visible without wallet
    await expect(page.getByRole('heading', { name: /create new escrow deal/i })).not.toBeVisible();
  });

  test('should show wallet connect button', async ({ page }) => {
    // The "Connect Wallet to Start" button should be visible on landing page
    const connectButton = page.getByRole('button', { name: 'Connect Wallet to Start' });
    await expect(connectButton).toBeVisible();
  });

  test('should show learn more link', async ({ page }) => {
    const learnLink = page.getByRole('link', { name: /learn about caatinga/i });
    await expect(learnLink).toBeVisible();
  });
});

test.describe('Create Deal Form - Requires Wallet Connection', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
  });

  test('should not show validation errors when form not visible', async ({ page }) => {
    // Without wallet connected, the form is not rendered
    await expect(page.getByText(/invalid seller address/i)).not.toBeVisible();
    await expect(page.getByText(/amount must be positive/i)).not.toBeVisible();
  });
});