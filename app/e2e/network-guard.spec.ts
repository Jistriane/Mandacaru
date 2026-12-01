import { expect, test } from './fixtures';

test('permite apenas GET ao servidor local', async ({ page }) => {
  await page.goto('/');
  const results = await page.evaluate(async () => {
    const attempt = async (url: string, init?: RequestInit) => {
      try {
        await fetch(url, init);
        return 'fulfilled';
      } catch {
        return 'aborted';
      }
    };
    return [
      await attempt('/'),
      await attempt('/', { method: 'POST' }),
      await attempt('https://outside.invalid/', { mode: 'no-cors' }),
    ];
  });
  expect(results).toEqual(['fulfilled', 'aborted', 'aborted']);
});
