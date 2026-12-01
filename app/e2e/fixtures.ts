import { test as base, expect } from '@playwright/test';

// Page-level mocks take precedence over this context-level deny-by-default guard.
export const test = base.extend<{ networkGuard: void }>({
  networkGuard: [async ({ context }, use) => {
    // Every standard-suite navigation uses the mock wallet, including paths
    // that do not explicitly include the E2E query parameter.
    await context.addInitScript(() => {
      if (window.location.origin !== 'http://127.0.0.1:5198') return;
      const url = new URL(window.location.href);
      url.searchParams.set('e2e', 'true');
      window.history.replaceState(null, '', url.href);
    });
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === 'http://127.0.0.1:5198' && request.method() === 'GET') {
        await route.continue();
      } else {
        await route.abort();
      }
    });
    await context.routeWebSocket('**/*', (socket) => socket.close());
    await use();
  }, { auto: true }],
});

export { expect };
