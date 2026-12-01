// MSW Server for Playwright tests (Node.js environment)
import { setupServer } from 'msw/node';
import { rpcHandlers } from './handlers';

let server: ReturnType<typeof setupServer>;

export function startServer() {
  server = setupServer(...rpcHandlers);
  server.listen({
    onUnhandledRequest: 'bypass',
    quiet: true,
  });

  return server;
}

export function stopServer() {
  if (server) {
    server.close();
  }
}