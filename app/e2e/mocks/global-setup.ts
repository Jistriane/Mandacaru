// Global setup for Playwright MSW integration
import { startServer } from './msw-worker';

export default async function globalSetup() {
  // Start the MSW server for API mocking (Node.js environment)
  startServer();

  // Give the server time to start
  await new Promise(resolve => setTimeout(resolve, 500));
}